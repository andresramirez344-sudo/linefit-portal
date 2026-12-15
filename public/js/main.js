// Punto de entrada de Linefit.
import { $, toast } from "./util.js";
import { initStore, isCloud, refresh, resetDemo, signOut } from "./store.js";
import { initShell, rerender, go, pageFromHash } from "./app.js";
import { initModal } from "./modal.js";
import { initAuth, showAuth, hideAuth } from "./auth.js";
import { initHome } from "./views/home.js";
import { initMembers } from "./views/members.js";
import { initRoutines } from "./views/routines.js";
import { initTraining } from "./views/training.js";
import { initAgenda } from "./views/agenda.js";
import { initProgress } from "./views/progress.js";
import { initEvaluations } from "./views/evaluations.js";
import { initCommunity } from "./views/community.js";
import { initEvalAgenda } from "./views/evalagenda.js";
import { initClasses } from "./views/classes.js";

function dismissSplash() {
  $("linefit-splash")?.classList.add("is-dismissed");
}

function showApp() {
  hideAuth();
  rerender();
  go(pageFromHash(), { push: false });
  dismissSplash();
}

async function logout() {
  if (isCloud()) {
    if (!confirm("¿Cerrar sesión en este dispositivo?")) return;
    await signOut();
    history.replaceState(null, "", location.pathname);
    showAuth("login");
  } else if (confirm("¿Restablecer los datos de demostración? Se perderán los cambios hechos en este navegador.")) {
    resetDemo();
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker no registrado", e));
}

async function start() {
  const logo = document.querySelector(".sidebar-logo");
  if (logo) $("linefit-splash").querySelector(".linefit-splash-logo").append(logo.cloneNode());
  $("linefit-splash-skip").addEventListener("click", dismissSplash);

  initModal();
  initShell({ onLogout: logout });
  initHome();
  initMembers();
  initRoutines();
  initTraining();
  initAgenda();
  initProgress();
  initEvaluations();
  initCommunity();
  initEvalAgenda();
  initClasses();
  initAuth(showApp);

  let result;
  try {
    result = await initStore();
  } catch (e) {
    console.error(e);
    dismissSplash();
    showAuth("login");
    toast("No se pudo conectar con el servidor. Revisa tu conexión.");
    return;
  }
  if (result.status === "ready") {
    // La animación de bienvenida dura un momento aunque los datos ya estén.
    setTimeout(showApp, isCloud() ? 0 : 1200);
  } else {
    dismissSplash();
    showAuth(result.status, result);
  }

  // Al volver a la app después de un rato, trae los cambios de otros usuarios.
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 60000 && (await refresh())) rerender();
  });
  window.addEventListener("online", () => toast("Conexión recuperada"));
  window.addEventListener("offline", () => toast("Sin conexión: algunos cambios no se guardarán"));
  registerServiceWorker();
}

start();
