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
