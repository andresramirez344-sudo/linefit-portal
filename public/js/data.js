// Consultas sobre el estado según quién está conectado.
import { state, ctx } from "./store.js";
import { dateISO, weekStartISO } from "./util.js";

export const isTrainer = () => ctx.role === "trainer";
export const isMember = () => ctx.role === "member";

export const memberById = (id) => state.members.find((x) => x.id === id);
export const routineById = (id) => state.routines.find((x) => x.id === id);
export const trainerById = (id) => state.trainers.find((x) => x.id === id);

export const currentTrainer = () => trainerById(ctx.trainerId) || state.trainers[0] || null;
export const currentMember = () => memberById(ctx.memberId) || null;

/** Nombre de quien usa la app. */
export const currentName = () => (isMember() ? currentMember()?.name : currentTrainer()?.name) || "Linefit";
export const currentRoleLabel = () => (isMember() ? "Socio Linefit" : "Entrenador Linefit");

/** Socios asignados al entrenador conectado. */
export const myMembers = () => state.members.filter((m) => m.trainerId === ctx.trainerId);

/** Socios que corresponde mostrar en listas del entrenador. */
export const visibleMembers = () => (isTrainer() ? myMembers() : state.members.filter((m) => m.id === ctx.memberId));

const inScope = (memberId) => (isMember() ? memberId === ctx.memberId : myMembers().some((m) => m.id === memberId));

export const sessionScope = () => state.sessions.filter((s) => inScope(s.memberId));
export const evaluationScope = () => state.evaluations.filter((e) => inScope(e.memberId));
export const appointmentScope = () => state.appointments.filter((a) => inScope(a.memberId));

export const evaluationsOf = (memberId) =>
  state.evaluations.filter((e) => e.memberId === memberId).sort((a, b) => b.date.localeCompare(a.date));

export const sessionsOf = (memberId) =>
  state.sessions.filter((s) => s.memberId === memberId).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

/** Días de una rutina; las rutinas antiguas solo tienen una lista de ejercicios. */
export const routineDays = (r) =>
  !r ? [] : r.sessions?.length ? r.sessions : [{ name: "Día 1", exercises: r.exercises || [] }];

export const exerciseCount = (r) => routineDays(r).reduce((n, d) => n + d.exercises.length, 0);

/** Un socio necesita evaluación si no tiene una en los últimos 30 días. */
export const needsEvaluation = (memberId) => {
  const last = evaluationsOf(memberId)[0];
  return !last || Date.now() - new Date(last.date + "T12:00:00").getTime() > 30 * 86400000;
};

/** Última vez que el socio registró un ejercicio con este nombre. */
export const lastSetsFor = (memberId, exerciseName) => {
  for (const s of sessionsOf(memberId)) {
    const ex = (s.exercises || []).find((x) => x.name === exerciseName && (x.sets || []).some((set) => set.kg || set.reps));
    if (ex) return { date: s.date, sets: ex.sets };
  }
  return null;
};

// --- Fitcoins ---------------------------------------------------------------

export const COIN_RULES = {
  checkin: { amount: 5, label: "Asistencia diaria" },
  session: { amount: 20, label: "Entrenamiento guardado" },
  post: { amount: 10, label: "Publicación en comunidad" },
  weekly: { amount: 60, label: "Reto semanal completado" },
};

export const myCoinTx = () => state.coinTx.filter((x) => x.memberId === ctx.memberId);
export const coinBalance = () => myCoinTx().reduce((n, x) => n + Number(x.amount || 0), 0);
export const earnedToday = (kind) => myCoinTx().some((x) => x.kind === kind && x.date === dateISO());
export const weeklyBonusDone = () => myCoinTx().some((x) => x.kind === "weekly" && x.date === weekStartISO());
export const sessionsThisWeek = () => sessionScope().filter((s) => s.date >= weekStartISO()).length;

// --- Agenda de evaluaciones ---------------------------------------------------

/** Evaluaciones agendadas que le tocan a quien usa la app. */
export const evalBookingScope = () =>
  state.evalBookings.filter((b) => (isMember() ? b.memberId === ctx.memberId : b.trainerId === ctx.trainerId || inScope(b.memberId)));

/** Próxima evaluación agendada de un socio (de hoy en adelante). */
export const nextEvalBooking = (memberId) =>
  state.evalBookings
    .filter((b) => b.memberId === memberId && b.status === "programada" && b.date >= dateISO())
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0] || null;

// --- Horarios de evaluación de cada profesor ---------------------------------

/** Cada evaluación usa un bloque de 30 minutos. */
export const EVAL_SLOT_MINUTES = 30;
export const toMinutes = (t) => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
export const fromMinutes = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
/** 0 = lunes … 6 = domingo. */
export const weekdayIndex = (iso) => (new Date(iso + "T12:00:00").getDay() + 6) % 7;

export const trainerHoursOf = (trainerId) => state.trainerHours.find((h) => h.trainerId === trainerId) || null;

/** Horas (inicio de cada bloque) en que el profesor atiende evaluaciones ese día. */
export const trainerSlotsOn = (trainerId, date) =>
  [...(trainerHoursOf(trainerId)?.slots?.[weekdayIndex(date)] || [])].sort();

/** Clase grupal que el profesor dicta y que choca con ese bloque. */
export const trainerClassAt = (trainerId, date, time) => {
  const start = toMinutes(time);
  return (
    state.groupClasses.find((c) => {
      if (c.trainerId !== trainerId || c.date !== date) return false;
      const cs = toMinutes(c.time || "00:00");
      return cs < start + EVAL_SLOT_MINUTES && start < cs + Number(c.duration || 0);
    }) || null
  );
};

/** Evaluación agendada del profesor en ese bloque. */
export const evalBookingAt = (trainerId, date, time, exceptId = null) =>
  state.evalBookings.find(
    (b) => b.id !== exceptId && b.status === "programada" && b.trainerId === trainerId && b.date === date && b.time === time,
  ) || null;

export const slotStarted = (date, time) => new Date(date + "T" + time + ":00").getTime() <= Date.now();

/** Bloques libres del profesor ese día: en su horario, sin otra evaluación, sin clase y sin haber pasado. */
export const freeEvalSlots = (trainerId, date, exceptId = null) =>
  trainerSlotsOn(trainerId, date).filter(
    (t) => !slotStarted(date, t) && !evalBookingAt(trainerId, date, t, exceptId) && !trainerClassAt(trainerId, date, t),
  );

/** Próximo día (hasta 8 semanas) en que el profesor tiene un bloque libre. */
export function nextFreeEvalSlot(trainerId, from = dateISO(), exceptId = null) {
  const d = new Date(from + "T12:00:00");
  for (let i = 0; i < 56; i++, d.setDate(d.getDate() + 1)) {
    const date = dateISO(d);
    const free = freeEvalSlots(trainerId, date, exceptId);
    if (free.length) return { date, time: free[0] };
  }
  return null;
}

// --- Clases grupales ----------------------------------------------------------

export const classById = (id) => state.groupClasses.find((c) => c.id === id);
export const bookingsOfClass = (classId) => state.classBookings.filter((b) => b.classId === classId);
export const myClassBooking = (classId) => state.classBookings.find((b) => b.classId === classId && b.memberId === ctx.memberId);
export const spotsLeft = (c) => Math.max(0, Number(c.capacity || 0) - Number(c.booked || 0));

/** Fecha y hora de inicio de la clase. */
export const classStart = (c) => new Date(c.date + "T" + (c.time || "00:00") + ":00");
export const classEnd = (c) => new Date(classStart(c).getTime() + Number(c.duration || 0) * 60000);
export const classStarted = (c) => classStart(c).getTime() <= Date.now();

/** Clases reservadas por el socio conectado que aún no terminan. */
export const myUpcomingClasses = () =>
  state.classBookings
    .filter((b) => b.memberId === ctx.memberId)
    .map((b) => ({ booking: b, cls: classById(b.classId) }))
    .filter((x) => x.cls && classEnd(x.cls).getTime() > Date.now())
    .sort((a, b) => classStart(a.cls) - classStart(b.cls));

// --- Progresión de rutinas ----------------------------------------------------

/** Texto de duración del bloque: "4–6 semanas" o "6 semanas". */
export const blockRange = (r) =>
  !r?.blockWeeks
    ? ""
    : (r.blockMinWeeks && r.blockMinWeeks < r.blockWeeks ? r.blockMinWeeks + "–" : "") + r.blockWeeks + (r.blockWeeks === 1 ? " semana" : " semanas");

/** Entrenamientos que el socio registró con esta rutina desde que se le asignó. */
export const blockSessions = (m, r) =>
  state.sessions.filter(
    (s) =>
      s.memberId === m.id &&
      (s.routineId ? s.routineId === r.id : s.routineName === r.name) &&
      (!m.routineStarted || s.date >= m.routineStarted),
  ).length;

/**
 * Avance del bloque según los entrenamientos registrados: el bloque se
 * completa con (semanas máximas × días por semana) entrenamientos.
 */
export function routineBlock(m) {
  const r = routineById(m?.routineId);
  if (!r?.blockWeeks) return null;
  const perWeek = Math.max(1, routineDays(r).length);
  const target = r.blockWeeks * perWeek;
  const done = Math.min(target, blockSessions(m, r));
  return {
    routine: r,
    done,
    target,
    perWeek,
    week: Math.min(r.blockWeeks, Math.floor(done / perWeek) + 1),
    weeks: r.blockWeeks,
    left: target - done,
    next: routineById(r.nextRoutineId) || null,
  };
}

/**
 * Si el socio ya registró todos los entrenamientos de su bloque, devuelve a qué
 * rutina pasa. Misma regla que public.advance_routines() en la base de datos.
 */
export function dueRoutineChange(m) {
  const b = routineBlock(m);
  if (!b?.next || b.left > 0) return null;
  return { routineId: b.next.id, routineStarted: dateISO(), prevRoutineId: b.routine.id };
}
