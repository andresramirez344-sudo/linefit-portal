// Pantalla de acceso: iniciar sesión, crear cuenta y recuperar contraseña.
import { $, isEmail } from "./util.js";
import { signIn, signUp, sendPasswordReset, updatePassword, recheckIdentity, signOut, friendlyError } from "./store.js";

const MODES = {
  login: {
    title: "Inicia sesión",
    subtitle: "Entra con el correo que registró tu gimnasio.",
    submit: "Entrar",
    password: true,
    autocomplete: "current-password",
    links: ["forgot", "signup"],
  },
  signup: {
    title: "Crea tu cuenta",
    subtitle: "Usa el mismo correo que registró tu entrenador en Linefit.",
    submit: "Crear cuenta",
    password: true,
    autocomplete: "new-password",
    links: ["login"],
  },
  forgot: {
    title: "Recupera tu contraseña",
    subtitle: "Te enviaremos un enlace para crear una nueva.",
    submit: "Enviar enlace",
    password: false,
    links: ["login"],
  },
  recovery: {
    title: "Nueva contraseña",
    subtitle: "Escribe la contraseña que usarás desde ahora.",
    submit: "Guardar contraseña",
    password: true,
    email: false,
    autocomplete: "new-password",
    links: [],
  },
};

let mode = "login";
let onReady = () => {};

function message(text, kind = "error") {
  const el = $("auth-message");
  el.textContent = text;
  el.hidden = !text;
  el.dataset.kind = kind;
}

function setMode(next) {
  mode = next;
  const m = MODES[next];
  $("auth-title").textContent = m.title;
  $("auth-subtitle").textContent = m.subtitle;
  $("auth-submit").textContent = m.submit;
  $("auth-form").classList.remove("hidden");
  $("auth-pending").classList.add("hidden");
  $("auth-links").classList.remove("hidden");
  $("auth-email-wrap").classList.toggle("hidden", m.email === false);
  $("auth-password-wrap").classList.toggle("hidden", !m.password);
  $("auth-password").autocomplete = m.autocomplete || "current-password";
  document.querySelectorAll("[data-auth-mode]").forEach((b) => b.classList.toggle("hidden", !m.links.includes(b.dataset.authMode)));
  message("");
}

export function showAuth(status = "login", detail = {}) {
  document.body.classList.add("auth-open");
  $("auth").classList.remove("hidden");
  $("app").classList.add("hidden");
  if (status === "unlinked") {
    $("auth-title").textContent = "Cuenta sin vincular";
    $("auth-subtitle").textContent = "";
    $("auth-form").classList.add("hidden");
    $("auth-links").classList.add("hidden");
    $("auth-pending").classList.remove("hidden");
    $("auth-pending-email").textContent = detail.email || "";
    return;
  }
  setMode(status === "recovery" ? "recovery" : "login");
  requestAnimationFrame(() => (mode === "recovery" ? $("auth-password") : $("auth-email")).focus());
}

export function hideAuth() {
  document.body.classList.remove("auth-open");
  $("auth").classList.add("hidden");
  $("app").classList.remove("hidden");
}

/** Resultado de iniciar sesión o crear cuenta. */
function handleResult(result) {
  if (result.status === "ready") return onReady();
  if (result.status === "confirm-email") {
    setMode("login");
    return message("Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego inicia sesión aquí.", "info");
  }
  showAuth(result.status, result);
}

async function submit(e) {
  e.preventDefault();
  const email = $("auth-email").value.trim().toLowerCase();
  const password = $("auth-password").value;
  const m = MODES[mode];
  if (m.email !== false && !isEmail(email)) return message("Escribe un correo válido.");
  if (m.password && password.length < 8) return message("La contraseña debe tener al menos 8 caracteres.");
  const button = $("auth-submit");
  button.disabled = true;
  message("");
  try {
    if (mode === "login") handleResult(await signIn(email, password));
    else if (mode === "signup") handleResult(await signUp(email, password));
    else if (mode === "recovery") handleResult(await updatePassword(password));
    else if (mode === "forgot") {
      await sendPasswordReset(email);
      setMode("login");
      message("Si el correo está registrado, te llegará un enlace para crear una nueva contraseña.", "info");
    }
  } catch (err) {
    console.error(err);
    message(friendlyError(err));
  } finally {
    button.disabled = false;
  }
}

export function initAuth(ready) {
  onReady = ready;
  $("auth-form").addEventListener("submit", submit);
  document.querySelectorAll("[data-auth-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.authMode)));
  $("auth-pending-retry").addEventListener("click", async () => {
    try {
      handleResult(await recheckIdentity());
    } catch (err) {
      console.error(err);
      setMode("login");
      message(friendlyError(err));
    }
  });
  $("auth-pending-logout").addEventListener("click", async () => {
    await signOut();
    showAuth("login");
  });
}
