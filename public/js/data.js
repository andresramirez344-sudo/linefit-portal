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

const DAY_MS = 86400000;
const isoToTime = (iso) => new Date(iso + "T12:00:00").getTime();
const addDaysISO = (iso, n) => dateISO(new Date(isoToTime(iso) + n * DAY_MS));

/** Texto de duración del bloque: "4–6 semanas" o "6 semanas". */
export const blockRange = (r) =>
  !r?.blockWeeks
    ? ""
    : (r.blockMinWeeks && r.blockMinWeeks < r.blockWeeks ? r.blockMinWeeks + "–" : "") + r.blockWeeks + (r.blockWeeks === 1 ? " semana" : " semanas");

/** En qué semana del bloque va el socio, cuándo termina y qué rutina sigue. */
export function routineBlock(m) {
  const r = routineById(m?.routineId);
  if (!r?.blockWeeks || !m.routineStarted) return null;
  const days = Math.floor((isoToTime(dateISO()) - isoToTime(m.routineStarted)) / DAY_MS);
  return {
    routine: r,
    week: Math.min(r.blockWeeks, Math.max(1, Math.floor(days / 7) + 1)),
    weeks: r.blockWeeks,
    endsOn: addDaysISO(m.routineStarted, r.blockWeeks * 7),
    next: routineById(r.nextRoutineId) || null,
  };
}

/**
 * Si el socio ya cumplió el bloque de su rutina, devuelve a qué rutina pasa
 * (siguiendo la cadena si cumplió varios bloques). Misma regla que
 * public.advance_routines() en la base de datos.
 */
export function dueRoutineChange(m, today = dateISO()) {
  let id = m.routineId;
  let start = m.routineStarted;
  let prev = null;
  let steps = 0;
  if (!id || !start) return null;
  for (;;) {
    const r = routineById(id);
    if (!r?.blockWeeks || !routineById(r.nextRoutineId) || steps >= 12) break;
    const end = addDaysISO(start, r.blockWeeks * 7);
    if (end > today) break;
    prev = id;
    id = r.nextRoutineId;
    start = end;
    steps++;
  }
  return steps ? { routineId: id, routineStarted: start, prevRoutineId: prev } : null;
}
