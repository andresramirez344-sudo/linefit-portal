// Utilidades compartidas: DOM, texto, fechas y avisos.

export const $ = (id) => document.getElementById(id);

export const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const uid = () =>
  globalThis.crypto?.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/** Fecha local en formato AAAA-MM-DD. */
export const dateISO = (d = new Date()) => {
  const x = new Date(d);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const daysAgoISO = (n) => dateISO(new Date(Date.now() - n * 86400000));

/** Lunes de la semana de la fecha dada, como AAAA-MM-DD. */
export const weekStartISO = (d = new Date()) => {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return dateISO(x);
};

export const prettyDate = (d, opts = { weekday: "long", day: "numeric", month: "long" }) =>
  new Intl.DateTimeFormat("es-CL", opts).format(new Date(d + "T12:00:00"));

export const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export const initials = (name) =>
  String(name || "LF")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0] || "")
    .join("")
    .toUpperCase();

export const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "";

export const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

export const formatMinutes = (total) => {
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  return h ? h + " h " + m + " min" : m + " min";
};

/** "hace 5 min", "ayer", "12 dic." a partir de una marca de tiempo en ms. */
export const timeAgo = (ms) => {
  const diff = (Date.now() - ms) / 1000;
  if (diff < 60) return "Ahora";
  if (diff < 3600) return "Hace " + Math.floor(diff / 60) + " min";
  if (diff < 86400) return "Hace " + Math.floor(diff / 3600) + " h";
  if (diff < 172800) return "Ayer";
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short" }).format(new Date(ms));
};

let toastTimer;
export function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

/** Reduce una imagen a un JPEG de como máximo `max` píxeles por lado. */
export function compressImage(file, max = 640, quality = 0.78) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      image.onerror = () => resolve("");
      image.src = reader.result;
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || "").trim());
