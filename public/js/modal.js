// Ventana modal reutilizable para formularios y fichas.
import { $ } from "./util.js";

let lastFocus = null;
let submitHandler = null;

/**
 * Abre la ventana con `html` dentro del formulario.
 * `onSubmit(form)` puede devolver una promesa; si resuelve `false`, la ventana sigue abierta.
 */
export function openModal(title, html, onSubmit = null) {
  lastFocus = document.activeElement;
  $("modal-title").textContent = title;
  const form = $("modal-form");
  form.innerHTML = html;
  submitHandler = onSubmit;
  $("modalback").classList.add("open");
  document.body.classList.add("modal-open");
  const first = form.querySelector("input:not([type=file]):not([type=hidden]),select,textarea,button");
  if (first) requestAnimationFrame(() => first.focus());
  return form;
}

export function closeModal() {
  $("modalback").classList.remove("open");
  document.body.classList.remove("modal-open");
  submitHandler = null;
  if (lastFocus?.focus) lastFocus.focus();
}

export const isModalOpen = () => $("modalback").classList.contains("open");

export function initModal() {
  $("closemodal").addEventListener("click", closeModal);
  $("modalback").addEventListener("click", (e) => {
    if (e.target === $("modalback")) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isModalOpen()) closeModal();
  });
  $("modal-form").addEventListener("click", (e) => {
    if (e.target.closest("[data-modal-close]")) closeModal();
  });
  $("modal-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!submitHandler) return;
    const form = e.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    if (button?.disabled) return;
    if (button) button.disabled = true;
    try {
      const keepOpen = (await submitHandler(form)) === false;
      if (!keepOpen) closeModal();
    } finally {
      if (button) button.disabled = false;
    }
  });
}

/** Etiqueta con campo, para armar formularios. */
export const field = (label, control, hint = "") =>
  "<label>" + label + control + (hint ? "<small>" + hint + "</small>" : "") + "</label>";

/** Marca un campo como inválido, lo enfoca y devuelve false. */
export function invalid(form, id, message) {
  const el = form.querySelector("#" + id);
  if (el) {
    el.setAttribute("aria-invalid", "true");
    el.focus();
    el.addEventListener("input", () => el.removeAttribute("aria-invalid"), { once: true });
  }
  let msg = form.querySelector(".form-error");
  if (!msg) {
    msg = document.createElement("p");
    msg.className = "form-error";
    msg.setAttribute("role", "alert");
    form.querySelector('button[type="submit"]')?.before(msg);
  }
  msg.textContent = message;
  return false;
}
