// Horario oficial de clases grupales de Linefit ("Tu energía, nuestro propósito").
// Días: 0 = lunes … 5 = sábado. Se usa en la demostración y para cargarlo de una vez
// desde el portal del entrenador (Clases → Cargar horario del gimnasio).

/** Duración, cupo, sala, etiqueta, color y foto de cada clase (duración, cupo y sala se pueden editar después). */
export const CLASS_TYPES = {
  "Energy Cycling": { duration: 45, capacity: 20, place: "Sala cycling", tag: "Cardio", color: "#ff7a1a", image: "assets/img/clases/energy-cycling.webp", focus: "78% 40%" },
  GAP: { duration: 45, capacity: 25, place: "Sala de clases", tag: "Tonificación", color: "#ec4899", image: "assets/img/clases/gap.webp", focus: "40% 45%" },
  "Cross Training": { duration: 45, capacity: 20, place: "Zona funcional", tag: "Funcional", color: "#ef4444", image: "assets/img/clases/cross-training.webp", focus: "62% 45%" },
  "Body Pump": { duration: 45, capacity: 25, place: "Sala de clases", tag: "Fuerza", color: "#8b5cf6", image: "assets/img/clases/body-pump.webp", focus: "52% 40%" },
  Zumba: { duration: 45, capacity: 30, place: "Sala de clases", tag: "Baile", color: "#facc15", image: "assets/img/clases/zumba.webp", focus: "48% 25%" },
  HIIT: { duration: 45, capacity: 20, place: "Zona funcional", tag: "Alta intensidad", color: "#f97316", image: "assets/img/clases/hiit.webp", focus: "62% 30%" },
  Yoga: { duration: 60, capacity: 20, place: "Sala de clases", tag: "Movilidad", color: "#14b8a6", image: "assets/img/clases/yoga.webp", focus: "62% 60%" },
};

const EC = "Energy Cycling";

/** [día, hora, clase] */
export const GYM_SCHEDULE = [
  // Mañana
  [0, "08:00", EC], [1, "08:00", "GAP"], [2, "08:00", EC], [3, "08:00", "GAP"], [4, "08:00", EC],
  [1, "08:30", EC], [3, "08:30", EC],
  [0, "09:00", "Zumba"], [2, "09:00", "Zumba"], [4, "09:00", "Zumba"],
  [0, "09:15", "Cross Training"], [1, "09:15", "Body Pump"], [2, "09:15", "Cross Training"], [3, "09:15", "Body Pump"],
  [4, "09:15", "Cross Training"], [5, "09:15", EC], [5, "09:15", "Cross Training"],
  [5, "10:30", "HIIT"],
  [5, "11:00", EC],
  // Tarde
  [1, "18:00", "Yoga"], [3, "18:00", "Yoga"],
  [0, "19:00", EC], [0, "19:00", "GAP"], [1, "19:00", EC], [1, "19:00", "HIIT"], [2, "19:00", EC], [2, "19:00", "GAP"],
  [3, "19:00", EC], [3, "19:00", "HIIT"], [4, "19:00", EC], [4, "19:00", "Body Pump"],
  [1, "19:30", "Zumba"], [3, "19:30", "Zumba"],
  [0, "20:00", "Body Pump"], [2, "20:00", "Body Pump"], [4, "20:00", EC],
  [0, "20:15", EC], [1, "20:15", EC], [2, "20:15", EC], [3, "20:15", EC],
];

/** Datos que se guardan en la clase (sin etiqueta ni color, que son solo visuales). */
export const classDefaults = (name) => {
  const { duration, capacity, place } = CLASS_TYPES[name] || {};
  return { duration, capacity, place };
};
