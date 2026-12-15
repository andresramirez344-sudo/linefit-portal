// Datos de ejemplo del modo demostración. No se usan con Supabase.
import { dateISO, daysAgoISO, weekStartISO } from "./util.js";
import { GYM_SCHEDULE, classDefaults } from "./schedule.js";

const DAY = 86400000;
const month = (y, m) => new Date(y, m - 1, 5, 12).getTime();

/** Fecha a `n` días de `from` (AAAA-MM-DD). */
const plusDays = (from, n) => {
  const d = new Date(from + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dateISO(d);
};

/** Quién dicta cada clase en la demostración. */
const COACH = { "Energy Cycling": "t2", GAP: "t1", Zumba: "t1", Yoga: "t1", "Body Pump": "t1", "Cross Training": "t3", HIIT: "t3" };

/** Bloques de 30 minutos entre cada par [desde, hasta) para los días indicados (0 = lunes). */
function demoHours(days, ranges, days2 = [], ranges2 = []) {
  const blocks = (list) =>
    list.flatMap(([from, to]) => {
      const out = [];
      const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
      for (let m = toMin(from); m < toMin(to); m += 30) out.push(String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"));
      return out;
    });
  const slots = {};
  for (const d of days) slots[d] = blocks(ranges);
  for (const d of days2) slots[d] = blocks(ranges2);
  return slots;
}

/** Dos semanas del horario oficial (esta y la próxima), con algunas reservas de ejemplo. */
function demoClasses(now) {
  const groupClasses = [];
  const classBookings = [];
  for (const week of [0, 1]) {
    GYM_SCHEDULE.forEach(([day, time, name], i) => {
      const id = "g" + week + "-" + i;
      groupClasses.push({
        id, seriesId: "serie-" + i, trainerId: COACH[name] || "t1", name, date: plusDays(weekStartISO(), week * 7 + day), time,
        ...classDefaults(name), description: "", booked: 0, createdAt: now,
      });
      // Algunos socios ya reservaron.
      ["m2", "m3", "m5"].slice(0, (i + week) % 4).forEach((memberId) => classBookings.push({ id: id + "-" + memberId, classId: id, memberId, createdAt: now }));
    });
  }
  for (const c of groupClasses) c.booked = classBookings.filter((b) => b.classId === c.id).length;
  return { groupClasses, classBookings };
}

export function demoData() {
  const today = dateISO();
  const now = Date.now();
  const routine = (id, name, category, sessions) => ({
    id,
    name,
    category,
    days: sessions.length,
    sessions,
    exercises: sessions[0].exercises,
    createdAt: month(2026, 1),
  });
  // Valentina (m4) ya registró los 18 entrenamientos de su bloque de adaptación (6 semanas × 3 días).
  const blockLog = (memberId) =>
    Array.from({ length: 18 }, (_, k) => {
      const ago = 44 - Math.floor(k / 3) * 7 - (k % 3) * 2;
      return {
        id: "s-" + memberId + "-" + (k + 1), memberId, routineId: "r1", routineName: "Full body inicial · 3 días",
        dayName: "Día " + ((k % 3) + 1) + " · Full body", date: daysAgoISO(ago), duration: 45, completed: 5, total: 5, notes: "",
        exercises: [], createdAt: now - ago * DAY,
      };
    });
  return {
    trainers: [
      { id: "t1", name: "Andrés Ramírez", email: "andres@linefit.cl", specialty: "Preparación física", isAdmin: true },
      { id: "t2", name: "Paula Méndez", email: "paula@linefit.cl", specialty: "Entrenamiento personal" },
      { id: "t3", name: "Nicolás Soto", email: "nicolas@linefit.cl", specialty: "Fuerza e hipertrofia" },
    ],
    members: [
      { id: "m1", name: "Camila Rojas", email: "camila@linefit.cl", active: true, routineId: "r1", routineStarted: daysAgoISO(9), trainerId: "t1", createdAt: month(2026, 3) },
      { id: "m2", name: "Diego Castillo", email: "diego@linefit.cl", active: true, routineId: "r2", routineStarted: daysAgoISO(20), trainerId: "t2", createdAt: month(2026, 1) },
      { id: "m3", name: "Matías Fuentes", email: "matias@linefit.cl", active: true, routineId: "r3", routineStarted: daysAgoISO(30), trainerId: "t3", createdAt: month(2026, 4) },
      { id: "m4", name: "Valentina Soto", email: "valentina@linefit.cl", active: true, routineId: "r1", routineStarted: daysAgoISO(44), trainerId: "t1", createdAt: month(2026, 5) },
      { id: "m5", name: "Joaquín Pérez", email: "joaquin@linefit.cl", active: true, routineId: "r2", routineStarted: daysAgoISO(5), trainerId: "t2", createdAt: month(2026, 6) },
    ],
    routines: [
      {
        ...routine("r1", "Full body inicial · 3 días", "Principiante", [
          { name: "Día 1 · Full body", exercises: ["Prensa", "Press de pecho en máquina", "Jalón al pecho", "Curl femoral sentado", "Plancha frontal"] },
          { name: "Día 2 · Full body", exercises: ["Sentadilla goblet", "Press inclinado con mancuernas", "Remo sentado", "Peso muerto rumano con mancuernas", "Pallof press"] },
          { name: "Día 3 · Full body", exercises: ["Extensión de rodilla", "Press de hombros en máquina", "Jalón al pecho agarre estrecho", "Hip thrust", "Dead bug"] },
        ]),
        blockName: "Bloque de adaptación",
        blockMinWeeks: 4,
        blockWeeks: 6,
        nextRoutineId: "r3",
      },
      routine("r2", "Full body práctico · 2 días", "General", [
        { name: "Día 1 · Full body", exercises: ["Prensa", "Press inclinado en máquina", "Remo sentado", "Curl femoral sentado", "Elevación lateral"] },
        { name: "Día 2 · Full body", exercises: ["Peso muerto rumano con mancuernas", "Jalón al pecho", "Press de pecho en máquina", "Extensión de cuádriceps", "Plancha frontal"] },
      ]),
      routine("r3", "Torso / Pierna · 4 días", "Intermedio", [
        { name: "Día 1 · Torso A", exercises: ["Press banca con barra", "Remo en máquina", "Press inclinado con mancuernas", "Jalón al pecho", "Elevación lateral"] },
        { name: "Día 2 · Pierna A", exercises: ["Prensa", "Peso muerto rumano", "Extensión de rodilla", "Curl femoral sentado", "Gemelos en máquina"] },
        { name: "Día 3 · Torso B", exercises: ["Jalón al pecho", "Press de hombros en máquina", "Remo sentado", "Cruce de poleas", "Curl de bíceps"] },
        { name: "Día 4 · Pierna B", exercises: ["Sentadilla goblet", "Hip thrust", "Curl femoral sentado", "Extensión de cuádriceps", "Gemelos en máquina"] },
      ]),
    ],
    appointments: [
      { id: "a1", memberId: "m1", title: "Evaluación inicial", date: today, time: "16:00", place: "Sala 2" },
      { id: "a2", memberId: "m4", title: "Entrenamiento personal", date: today, time: "17:30", place: "Zona fuerza" },
      { id: "a3", memberId: "m2", title: "Seguimiento mensual", date: today, time: "19:00", place: "Sala 1" },
    ],
    sessions: [
      {
        id: "s1", memberId: "m1", routineId: "r1", routineName: "Full body inicial · 3 días", dayName: "Día 1 · Full body", date: daysAgoISO(3), duration: 45, completed: 3, total: 5, notes: "",
        exercises: [{ name: "Prensa", done: true, sets: [{ kg: 80, reps: 12, rpe: 7 }, { kg: 85, reps: 10, rpe: 8 }, { kg: 85, reps: 9, rpe: 9 }] }],
        createdAt: now - 3 * DAY,
      },
      {
        id: "s2", memberId: "m1", routineId: "r1", routineName: "Full body inicial · 3 días", dayName: "Día 2 · Full body", date: daysAgoISO(1), duration: 48, completed: 4, total: 5, notes: "",
        exercises: [{ name: "Sentadilla goblet", done: true, sets: [{ kg: 16, reps: 12, rpe: 7 }, { kg: 18, reps: 10, rpe: 8 }, { kg: 18, reps: 10, rpe: 8 }] }],
        createdAt: now - 1 * DAY,
      },
      {
        id: "s3", memberId: "m2", routineId: "r2", routineName: "Full body práctico · 2 días", dayName: "Día 1 · Full body", date: daysAgoISO(2), duration: 50, completed: 5, total: 5, notes: "",
        exercises: [{ name: "Prensa", done: true, sets: [{ kg: 120, reps: 10, rpe: 8 }, { kg: 120, reps: 9, rpe: 8 }, { kg: 120, reps: 8, rpe: 9 }] }],
        createdAt: now - 2 * DAY,
      },
      ...blockLog("m4"),
    ],
    evaluations: [
      { id: "e1", memberId: "m1", date: "2026-10-01", weight: 66.0, fat: 19.7, muscle: 26.1, visceral: 8, waist: 80, note: "" },
      { id: "e2", memberId: "m1", date: "2026-12-01", weight: 64.1, fat: 17.2, muscle: 26.5, visceral: 7, waist: 76, note: "" },
      { id: "e3", memberId: "m2", date: "2026-11-15", weight: 84.1, fat: 25.8, muscle: 34.2, visceral: 8, waist: 91, note: "" },
      { id: "e4", memberId: "m3", date: "2026-11-25", weight: 79.6, fat: 24.8, muscle: 31.9, visceral: 6, waist: 88, note: "" },
    ],
    posts: [
      {
        id: "p1", authorName: "Camila Rojas", authorRole: "Socio Linefit", memberId: "m1",
        text: "¡Entrenamiento completado! 💪 Full body 3 días, Día 1. Cada vez con más energía. 🔥",
        attachments: [], likes: 42, likedByMe: false,
        comments: [{ id: "c1", authorName: "Diego Castillo", text: "¡Vamos con todo! 💪", createdAt: now - 20 * 3600000 }],
        createdAt: now - DAY,
      },
    ],
    broadcasts: [
      {
        id: "b1", title: "Horario de fiestas",
        message: "El 24 y el 31 de diciembre el gimnasio abrirá de 8:00 a 14:00. ¡Felices fiestas!",
        authorName: "Equipo Linefit", createdAt: now - 2 * DAY,
      },
    ],
    broadcastReads: [],
    evalBookings: [
      { id: "eb1", memberId: "m4", trainerId: "t1", date: plusDays(today, 2), time: "10:00", place: "Sala de evaluación", note: "Primera evaluación", status: "programada", createdAt: now },
      { id: "eb2", memberId: "m1", trainerId: "t1", date: plusDays(today, 16), time: "16:30", place: "Sala de evaluación", note: "Control mensual", status: "programada", createdAt: now },
      { id: "eb3", memberId: "m2", trainerId: "t2", date: plusDays(today, 5), time: "11:00", place: "Sala de evaluación", note: "", status: "programada", createdAt: now },
      { id: "eb4", memberId: "m3", trainerId: "t3", date: plusDays(today, 1), time: "20:00", place: "Sala de evaluación", note: "", status: "programada", createdAt: now },
      { id: "eb5", memberId: "m5", trainerId: "t2", date: plusDays(today, 3), time: "17:30", place: "Sala de evaluación", note: "Control mensual", status: "programada", createdAt: now },
    ],
    trainerHours: [
      { id: "h-t1", trainerId: "t1", slots: demoHours([0, 1, 2, 3, 4], [["10:00", "13:00"], ["16:00", "18:00"]], [5], [["10:00", "12:00"]]) },
      { id: "h-t2", trainerId: "t2", slots: demoHours([0, 1, 2, 3, 4], [["11:00", "14:00"], ["17:00", "19:00"]], [5], [["07:30", "09:00"]]) },
      { id: "h-t3", trainerId: "t3", slots: demoHours([0, 1, 2, 3, 4], [["07:30", "09:30"], ["14:00", "16:00"], ["20:00", "22:00"]]) },
    ],
    ...demoClasses(now),
    scheduleVersion: 2,
    coinTx: [
      { id: "x1", memberId: "m1", kind: "bonus", label: "Bienvenida a Linefit", amount: 300, date: daysAgoISO(30), createdAt: now - 30 * DAY },
      { id: "x2", memberId: "m1", kind: "session", label: "Entrenamiento guardado", amount: 20, date: daysAgoISO(1), createdAt: now - DAY },
      { id: "x3", memberId: "m2", kind: "bonus", label: "Bienvenida a Linefit", amount: 300, date: daysAgoISO(30), createdAt: now - 30 * DAY },
    ],
  };
}

export const DEMO_DEFAULTS = { role: "trainer", trainerId: "t1", memberId: "m1" };
