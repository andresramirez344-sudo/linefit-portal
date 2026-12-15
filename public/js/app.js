// Estructura de la app: navegación, perfil activo y acciones de botones.
import { $, initials, prettyDate, capitalize, dateISO } from "./util.js";
import { state, ctx, isCloud, prefs, setDemoIdentity } from "./store.js";
import { isMember, isTrainer, currentMember, currentName, currentRoleLabel } from "./data.js";

/** Acciones de botones con `data-act`. Cada vista agrega las suyas. */
export const actions = {};

const renderers = [];
export const registerView = (render) => renderers.push(render);

/** Vuelve a dibujar todas las vistas con el estado actual. */
export function rerender() {
  applyRole();
  for (const render of renderers) render();
}

const PAGE_NAMES = {
  inicio: "Inicio",
  socios: "Socios",
  rutinas: "Entrenar",
  clases: "Clases grupales",
  entrenamiento: "Entrenamiento",
  comunidad: "Comunidad",
  progreso: "Progreso",
  evaluaciones: "Evaluaciones InBody",
  plan: "Agenda",
};
const TRAINER_ONLY_PAGES = ["socios", "plan"];
/** En la barra inferior del celular, qué botón se marca para cada página. */
const BOTTOM_NAV_PAGE = { entrenamiento: "rutinas", socios: "inicio", evaluaciones: "progreso" };

export let currentPage = "inicio";

export function go(page, { push = true } = {}) {
  if (!PAGE_NAMES[page]) page = "inicio";
  if (isMember() && TRAINER_ONLY_PAGES.includes(page)) page = "inicio";
  // El socio registra sus series dentro de "Mi entrenamiento" (página de rutinas).
  if (isMember() && page === "entrenamiento") page = "rutinas";
  currentPage = page;
  document.querySelectorAll(".section").forEach((x) => x.classList.toggle("active", x.id === "page-" + page));
  document.querySelectorAll("#nav [data-page]").forEach((x) => x.classList.toggle("active", x.dataset.page === page));
  const bottom = BOTTOM_NAV_PAGE[page] || page;
  document.querySelectorAll("#bottomnav [data-page]").forEach((x) => {
    const on = x.dataset.page === bottom;
    x.classList.toggle("active", on);
    if (on) x.setAttribute("aria-current", "page");
    else x.removeAttribute("aria-current");
  });
  const name = isMember() && page === "rutinas" ? "Mi entrenamiento" : PAGE_NAMES[page];
  $("crumb").textContent = name;
  document.title = name + " · Linefit";
  $("sidebar").classList.remove("open");
  if (push && location.hash !== "#/" + page) history.pushState(null, "", "#/" + page);
  else if (!push && location.hash.startsWith("#/") && location.hash !== "#/" + page) history.replaceState(null, "", "#/" + page);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export const pageFromHash = () => (location.hash.startsWith("#/") ? location.hash.slice(2) : "inicio");

/** Ajusta la interfaz al perfil conectado (entrenador o socio). */
export function applyRole() {
  const member = currentMember();
  const name = currentName();
  const photo = isMember() ? member?.photo || "" : "";
  document.body.classList.toggle("member-mode", isMember());
  document.body.classList.toggle("cloud-mode", isCloud());

  $("side-name").textContent = name;
  $("side-role").textContent = currentRoleLabel();
  for (const el of [$("side-avatar"), $("top-avatar"), $("home-avatar")]) {
    el.textContent = photo ? "" : initials(name);
    el.style.backgroundImage = photo ? 'url("' + photo + '")' : "";
    el.classList.toggle("with-photo", !!photo);
    el.setAttribute("aria-label", currentRoleLabel() + ": " + name);
  }

  document.querySelectorAll(".trainer-only").forEach((el) => el.classList.toggle("hidden", !isTrainer()));
  document.querySelectorAll(".member-only").forEach((el) => el.classList.toggle("hidden", !isMember()));
  document.querySelectorAll(".demo-only").forEach((el) => el.classList.toggle("hidden", isCloud()));
  document.querySelectorAll('[data-page="rutinas"]').forEach((b) => {
    b.lastChild.textContent = isMember() ? "Mi entrenamiento" : "Entrenar";
  });
  const logoutLabel = isCloud() ? "Cerrar sesión" : "Restablecer datos de demostración";
  $("logout").title = logoutLabel;
  $("logout").setAttribute("aria-label", logoutLabel);

  const unread = state.broadcasts.filter((b) => !state.broadcastReads.includes(b.id)).length;
  $("bell").classList.toggle("has-unread", unread > 0);
  $("bell").setAttribute("aria-label", unread ? "Avisos del gimnasio: " + unread + " sin leer" : "Avisos del gimnasio");

  if (!isCloud()) renderDemoSwitcher();
  if (isMember() && TRAINER_ONLY_PAGES.includes(currentPage)) go("inicio");
  if (isMember() && currentPage === "entrenamiento") go("rutinas");
}

function renderDemoSwitcher() {
  $("role-mode").value = ctx.role;
  $("member-account").innerHTML = state.members
    .map((m) => '<option value="' + m.id + '">' + m.name.replace(/</g, "") + (m.active ? "" : " · inactivo") + "</option>")
    .join("");
  $("member-account").value = ctx.memberId || "";
  $("trainer-account").innerHTML = state.trainers
    .map((t) => '<option value="' + t.id + '">' + t.name.replace(/</g, "") + "</option>")
    .join("");
  $("trainer-account").value = ctx.trainerId || "";
  $("trainer-account-wrap").classList.toggle("hidden", !isTrainer());
  $("member-account-wrap").classList.toggle("hidden", !isMember());
  $("role-description").textContent = isMember() ? "Viendo como socio" : "Viendo como entrenador";
}

export function initShell({ onLogout }) {
  // Navegación: delegada, para que también funcione en contenido dibujado después.
  document.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-page],[data-goto]");
    if (nav && !nav.closest("#modal-form")) {
      go(nav.dataset.page || nav.dataset.goto);
      return;
    }
    const b = e.target.closest("[data-act]");
    if (b && actions[b.dataset.act]) {
      e.preventDefault();
      actions[b.dataset.act](b, b.dataset.id, e);
    }
  });
  // Las tarjetas navegables también responden al teclado.
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".card[data-goto]")) {
      e.preventDefault();
      e.target.click();
    }
  });
  document.querySelectorAll(".card[data-goto]").forEach((c) => {
    c.tabIndex = 0;
    c.setAttribute("role", "link");
  });
  window.addEventListener("popstate", () => go(pageFromHash(), { push: false }));

  $("hamb").addEventListener("click", () => $("sidebar").classList.toggle("open"));
  $("today").textContent = capitalize(prettyDate(dateISO()));
  $("bell").addEventListener("click", () => {
    prefs.communityTab = "avisos";
    rerender();
    go("comunidad");
  });
  $("logout").addEventListener("click", onLogout);

  // Selector de perfiles de prueba (solo modo demostración).
  $("role-mode").addEventListener("change", (e) => {
    setDemoIdentity({ role: e.target.value });
    rerender();
    go(isTrainer() ? "socios" : "inicio");
  });
  $("member-account").addEventListener("change", (e) => {
    setDemoIdentity({ memberId: e.target.value });
    rerender();
  });
  $("trainer-account").addEventListener("change", (e) => {
    setDemoIdentity({ trainerId: e.target.value });
    rerender();
  });
}
