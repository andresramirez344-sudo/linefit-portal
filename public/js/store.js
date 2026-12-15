// Capa de datos de Linefit.
//
// Toda la app lee de `state` y escribe solo a través de las funciones de este
// módulo. Hay dos modos:
//   - demo:  sin Supabase configurado; los datos viven en localStorage.
//   - cloud: con Supabase; cada usuario inicia sesión y las políticas RLS de la
//            base de datos deciden qué puede leer y escribir.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { demoData, DEMO_DEFAULTS } from "./seed.js";
import { toast, daysAgoISO } from "./util.js";
import { dueRoutineChange } from "./data.js";

/** Colección en memoria → tabla en Supabase. */
const TABLES = {
  trainers: "trainers",
  members: "members",
  routines: "routines",
  appointments: "appointments",
  sessions: "workout_sessions",
  evaluations: "evaluations",
  posts: "posts",
  broadcasts: "broadcasts",
  coinTx: "fitcoin_transactions",
  evalBookings: "evaluation_bookings",
  groupClasses: "group_classes",
  classBookings: "class_bookings",
  trainerHours: "trainer_hours",
};

/** Campos que se calculan al leer y no existen como columna. */
const DERIVED = { posts: ["likes", "likedByMe", "comments"], groupClasses: ["booked"] };

const LOCAL_KEY = "linefit_portal_v5";
const PREFS_KEY = "linefit_prefs_v1";

const emptyState = () => ({
  trainers: [],
  members: [],
  routines: [],
  appointments: [],
  sessions: [],
  evaluations: [],
  posts: [],
  broadcasts: [],
  broadcastReads: [],
  coinTx: [],
  evalBookings: [],
  groupClasses: [],
  classBookings: [],
  trainerHours: [],
});

export const state = emptyState();

/** Quién está usando la app. */
export const ctx = { mode: "demo", role: "trainer", trainerId: null, memberId: null, userId: null, email: "" };

export const isCloud = () => ctx.mode === "cloud";

// ---------------------------------------------------------------------------
// Preferencias del dispositivo (no son datos del gimnasio).

export const prefs = (() => {
  try {
    return { communityTab: "muro", followingChannel: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
  } catch {
    return { communityTab: "muro", followingChannel: false };
  }
})();

export function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* el modo privado de algunos navegadores no permite guardar */
  }
}

// ---------------------------------------------------------------------------
// Errores en español.

export function friendlyError(e) {
  const msg = String(e?.message || e || "");
  const code = e?.code || "";
  if (code === "23505") return "Ese registro ya existe.";
  // Mensajes propios de las reglas de la base de datos (ya vienen en español).
  if (code === "22023" && msg) return msg + ".";
  if (code === "42501" || /row-level security|permission denied/i.test(msg)) return "No tienes permiso para hacer esto.";
  if (/Invalid login credentials/i.test(msg)) return "Correo o contraseña incorrectos.";
  if (/Email not confirmed/i.test(msg)) return "Confirma tu correo con el enlace que te enviamos antes de entrar.";
  if (/already registered|already been registered/i.test(msg)) return "Ese correo ya tiene una cuenta. Inicia sesión.";
  if (/Password should be|weak password/i.test(msg)) return "La contraseña debe tener al menos 8 caracteres.";
  if (/rate limit|too many/i.test(msg)) return "Demasiados intentos. Espera un momento y vuelve a intentarlo.";
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
  if (/quota|QuotaExceeded/i.test(msg)) return "No queda espacio para guardar en este navegador.";
  return "No se pudo completar la acción. Inténtalo de nuevo.";
}

function report(e) {
  console.error(e);
  toast(friendlyError(e));
}

// ---------------------------------------------------------------------------
// Conversión entre objetos de la app (camelCase) y filas (snake_case).

const snake = (k) => k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
const camel = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

function toRow(collection, obj) {
  const row = {};
  for (const [k, v] of Object.entries(obj)) {
    if (DERIVED[collection]?.includes(k) || v === undefined) continue;
    if (k === "createdAt") {
      if (v) row.created_at = new Date(v).toISOString();
      continue;
    }
    row[snake(k)] = v === "" ? null : v;
  }
  return row;
}

function fromRow(row) {
  const obj = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "created_at") obj.createdAt = Date.parse(v);
    else obj[camel(k)] = v;
  }
  return obj;
}

// ---------------------------------------------------------------------------
// Modo demostración.

function loadLocal() {
  let data = null;
  try {
    data = JSON.parse(localStorage.getItem(LOCAL_KEY));
  } catch {
    data = null;
  }
  if (data && !data.groupClasses) addDemoAgenda(data);
  if (data) renameDemoDays(data);
  if (data) addRoutineBlocks(data);
  if (data) useGymSchedule(data);
  if (data && !data.trainerHours) addTrainerHours(data);
  Object.assign(state, emptyState(), data || demoData());
  advanceDemoRoutines();
  const pick = (list, id) => (list.some((x) => x.id === id) ? id : list[0]?.id || null);
  ctx.mode = "demo";
  ctx.role = prefs.demoRole === "member" ? "member" : DEMO_DEFAULTS.role;
  ctx.trainerId = pick(state.trainers, prefs.demoTrainerId || DEMO_DEFAULTS.trainerId);
  ctx.memberId = pick(state.members, prefs.demoMemberId || DEMO_DEFAULTS.memberId);
}

/** Los datos de demostración guardados antes de existir las clases reciben ejemplos. */
function addDemoAgenda(data) {
  const seed = demoData();
  const members = new Set((data.members || []).map((m) => m.id));
  const trainers = new Set((data.trainers || []).map((t) => t.id));
  data.evalBookings = seed.evalBookings.filter((b) => members.has(b.memberId) && trainers.has(b.trainerId));
  data.classBookings = seed.classBookings.filter((b) => members.has(b.memberId));
  data.groupClasses = seed.groupClasses
    .filter((c) => trainers.has(c.trainerId))
    .map((c) => ({ ...c, booked: data.classBookings.filter((b) => b.classId === c.id).length }));
}

/** Los días de las rutinas de ejemplo ahora se llaman "Full body". */
function renameDemoDays(data) {
  const fix = (name) => (typeof name === "string" ? name.replace(/ · Cuerpo completo$/, " · Full body") : name);
  for (const r of data.routines || []) {
    if (!["r1", "r2"].includes(r.id)) continue;
    for (const d of r.sessions || []) d.name = fix(d.name);
  }
  for (const s of data.sessions || []) if (/^s\d+$/.test(s.id)) s.dayName = fix(s.dayName);
}

/** Los datos guardados antes de la progresión reciben el bloque de ejemplo. */
function addRoutineBlocks(data) {
  if ((data.routines || []).some((r) => "blockWeeks" in r)) return;
  const seed = demoData();
  for (const r of data.routines || []) {
    const s = seed.routines.find((x) => x.id === r.id);
    if (s) Object.assign(r, { blockName: s.blockName, blockMinWeeks: s.blockMinWeeks, blockWeeks: s.blockWeeks, nextRoutineId: s.nextRoutineId });
  }
  for (const m of data.members || []) {
    const s = seed.members.find((x) => x.id === m.id);
    if (s && m.routineId === s.routineId) m.routineStarted = s.routineStarted;
  }
  if ((data.members || []).some((m) => m.id === "m4"))
    data.sessions = [...(data.sessions || []), ...seed.sessions.filter((x) => x.id.startsWith("s-m4-"))];
}

/** Las clases de ejemplo antiguas se reemplazan por el horario oficial del gimnasio. */
function useGymSchedule(data) {
  if (data.scheduleVersion === 2) return;
  const seed = demoData();
  const isDemo = (c) => /^g\d+-\d+$/.test(c.id);
  const old = new Set((data.groupClasses || []).filter(isDemo).map((c) => c.id));
  const members = new Set((data.members || []).map((m) => m.id));
  const trainers = new Set((data.trainers || []).map((t) => t.id));
  data.classBookings = [
    ...(data.classBookings || []).filter((b) => !old.has(b.classId)),
    ...seed.classBookings.filter((b) => members.has(b.memberId)),
  ];
  data.groupClasses = [
    ...(data.groupClasses || []).filter((c) => !isDemo(c)),
    ...seed.groupClasses
      .filter((c) => trainers.has(c.trainerId))
      .map((c) => ({ ...c, booked: data.classBookings.filter((b) => b.classId === c.id).length })),
  ];
  data.scheduleVersion = 2;
}

/** Los datos guardados antes de los horarios de evaluación reciben los de ejemplo. */
function addTrainerHours(data) {
  const trainers = new Set((data.trainers || []).map((t) => t.id));
  data.trainerHours = demoData().trainerHours.filter((h) => trainers.has(h.trainerId));
}

/** Modo demostración: cambia de rutina a quien ya cumplió su bloque. */
function advanceDemoRoutines() {
  let changed = 0;
  for (const m of state.members) {
    const next = dueRoutineChange(m);
    if (next) {
      Object.assign(m, next);
      changed++;
    }
  }
  if (changed) persistLocal();
  return changed;
}

/**
 * Cambia de rutina a quien completó su bloque. Se llama al abrir la app y
 * después de guardar un entrenamiento. Devuelve cuántos socios cambiaron.
 */
export async function advanceRoutines() {
  if (!isCloud()) return advanceDemoRoutines();
  const { data, error } = await sb.rpc("advance_routines");
  if (error) {
    console.warn("advance_routines:", error.message);
    return 0;
  }
  if (data > 0) await loadCloud();
  return data || 0;
}

function persistLocal() {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
}

/** Cambia el perfil de prueba (solo modo demostración). */
export function setDemoIdentity({ role, trainerId, memberId }) {
  if (role) ctx.role = prefs.demoRole = role;
  if (trainerId) ctx.trainerId = prefs.demoTrainerId = trainerId;
  if (memberId) ctx.memberId = prefs.demoMemberId = memberId;
  savePrefs();
}

export function resetDemo() {
  localStorage.removeItem(LOCAL_KEY);
  location.reload();
}

// ---------------------------------------------------------------------------
// Modo nube (Supabase).

let sb = null;

function loadSupabaseLibrary() {
  if (window.supabase?.createClient) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "js/vendor/supabase.js";
    s.onload = resolve;
    s.onerror = () => reject(new Error("No se pudo cargar la librería de Supabase"));
    document.head.append(s);
  });
}

async function loadCloud() {
  const all = (table, build = (q) => q) => build(sb.from(table).select("*"));
  const results = await Promise.all([
    all("trainers"),
    all("members"),
    all("routines"),
    all("appointments", (q) => q.gte("date", daysAgoISO(120))),
    all("workout_sessions", (q) => q.gte("date", daysAgoISO(366))),
    all("evaluations"),
    sb.from("posts").select("*, post_comments(*), post_likes(user_id)").order("created_at", { ascending: false }).limit(100),
    all("broadcasts", (q) => q.order("created_at", { ascending: false }).limit(50)),
    sb.from("broadcast_reads").select("broadcast_id"),
    all("fitcoin_transactions"),
    all("evaluation_bookings", (q) => q.gte("date", daysAgoISO(120))),
    all("group_classes", (q) => q.gte("date", daysAgoISO(60))),
    all("class_bookings", (q) => q.gte("created_at", new Date(Date.now() - 120 * 86400000).toISOString())),
    all("trainer_hours"),
  ]);
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;
  const [trainers, members, routines, appointments, sessions, evaluations, posts, broadcasts, reads, coinTx, evalBookings, groupClasses, classBookings, trainerHours] =
    results.map((r) => r.data || []);
  const byNewest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
  Object.assign(state, {
    trainers: trainers.map(fromRow).sort((a, b) => a.name.localeCompare(b.name)),
    members: members.map(fromRow).sort((a, b) => a.name.localeCompare(b.name)),
    routines: routines.map(fromRow).sort(byNewest),
    appointments: appointments.map(fromRow),
    sessions: sessions.map(fromRow).sort(byNewest),
    evaluations: evaluations.map(fromRow),
    posts: posts
      .map((row) => {
        const { post_comments: comments = [], post_likes: likes = [], ...rest } = row;
        return {
          ...fromRow(rest),
          likes: likes.length,
          likedByMe: likes.some((l) => l.user_id === ctx.userId),
          comments: comments.map(fromRow).sort((a, b) => a.createdAt - b.createdAt),
        };
      })
      .sort(byNewest),
    broadcasts: broadcasts.map(fromRow).sort(byNewest),
    broadcastReads: reads.map((r) => r.broadcast_id),
    coinTx: coinTx.map(fromRow).sort(byNewest),
    evalBookings: evalBookings.map(fromRow),
    groupClasses: groupClasses.map(fromRow),
    classBookings: classBookings.map(fromRow),
    trainerHours: trainerHours.map(fromRow),
  });
}

/** Busca si el usuario conectado es entrenador o socio. */
async function resolveIdentity(user) {
  ctx.userId = user.id;
  ctx.email = user.email || "";
  // Cambia de rutina a quien ya cumplió su bloque (si la base aún no tiene la función, se ignora).
  const advanced = await sb.rpc("advance_routines");
  if (advanced.error) console.warn("advance_routines:", advanced.error.message);
  await loadCloud();
  const trainer = state.trainers.find((t) => t.userId === user.id);
  const member = state.members.find((m) => m.userId === user.id);
  if (trainer) Object.assign(ctx, { role: "trainer", trainerId: trainer.id, memberId: null });
  else if (member) Object.assign(ctx, { role: "member", memberId: member.id, trainerId: member.trainerId });
  else return { status: "unlinked", email: ctx.email };
  return { status: "ready" };
}

/**
 * Prepara los datos. Devuelve el estado:
 * ready | signed-out | unlinked | recovery (vino de un enlace para cambiar contraseña).
 */
export async function initStore() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    loadLocal();
    return { status: "ready" };
  }
  ctx.mode = "cloud";
  await loadSupabaseLibrary();
  const recovery = /type=recovery/.test(location.hash);
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) return { status: "signed-out" };
  if (recovery) return { status: "recovery" };
  return resolveIdentity(session.user);
}

/** Vuelve a leer todo desde la nube (por ejemplo, al volver a la app). */
export async function refresh() {
  if (!isCloud() || !ctx.userId) return false;
  try {
    await loadCloud();
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Autenticación.

export async function signIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return resolveIdentity(data.user);
}

export async function signUp(email, password) {
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: location.origin + location.pathname },
  });
  if (error) throw error;
  // Si el proyecto exige confirmar el correo, no hay sesión todavía.
  if (!data.session) return { status: "confirm-email" };
  return resolveIdentity(data.user);
}

export async function sendPasswordReset(email) {
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw error;
}

export async function updatePassword(password) {
  const { data, error } = await sb.auth.updateUser({ password });
  if (error) throw error;
  history.replaceState(null, "", location.pathname);
  return resolveIdentity(data.user);
}

export async function recheckIdentity() {
  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) return { status: "signed-out" };
  return resolveIdentity(session.user);
}

export async function signOut() {
  if (sb) await sb.auth.signOut();
  Object.assign(state, emptyState());
  Object.assign(ctx, { trainerId: null, memberId: null, userId: null, email: "" });
}

// ---------------------------------------------------------------------------
// Escritura. Cada función actualiza la memoria primero (la pantalla responde
// al instante) y deshace el cambio si la base de datos lo rechaza.

async function commit(cloudWrite, undo) {
  try {
    if (isCloud()) {
      const { error } = await cloudWrite();
      if (error) throw error;
    } else {
      persistLocal();
    }
    return true;
  } catch (e) {
    undo();
    if (!isCloud()) {
      try {
        persistLocal();
      } catch {
        /* ya se informó el error original */
      }
    }
    report(e);
    return false;
  }
}

/** Crea o actualiza un registro. */
export function save(collection, obj) {
  const list = state[collection];
  const i = list.findIndex((x) => x.id === obj.id);
  const prev = i >= 0 ? list[i] : null;
  if (i >= 0) list[i] = obj;
  else list.unshift(obj);
  const table = TABLES[collection];
  return commit(
    () => (prev ? expectRows(sb.from(table).update(toRow(collection, obj)).eq("id", obj.id).select("id")) : sb.from(table).insert(toRow(collection, obj))),
    () => {
      const j = list.indexOf(obj);
      if (prev) list[j] = prev;
      else list.splice(j, 1);
    },
  );
}

/** Crea muchos registros nuevos de una vez (un solo envío a la nube). */
export function insertMany(collection, objs) {
  if (!objs.length) return Promise.resolve(true);
  const list = state[collection];
  list.unshift(...objs);
  return commit(
    () => sb.from(TABLES[collection]).insert(objs.map((o) => toRow(collection, o))),
    () => {
      for (const o of objs) {
        const j = list.indexOf(o);
        if (j >= 0) list.splice(j, 1);
      }
    },
  );
}

/** Actualiza varios registros de una colección (p. ej. al borrar una rutina). */
export async function saveMany(collection, objs) {
  for (const obj of objs) if (!(await save(collection, obj))) return false;
  return true;
}

export function remove(collection, id) {
  const list = state[collection];
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return Promise.resolve(true);
  const [prev] = list.splice(i, 1);
  return commit(
    () => expectRows(sb.from(TABLES[collection]).delete().eq("id", id).select("id")),
    () => list.splice(i, 0, prev),
  );
}

/**
 * Si RLS no permite tocar una fila, Supabase responde sin error pero con 0
 * filas. Lo convertimos en un error de permisos para avisar y deshacer.
 */
async function expectRows(query) {
  const res = await query;
  if (!res.error && !(res.data || []).length) return { error: { code: "42501", message: "permission denied" } };
  return res;
}

export function togglePostLike(post) {
  const liked = !post.likedByMe;
  post.likedByMe = liked;
  post.likes = Math.max(0, (post.likes || 0) + (liked ? 1 : -1));
  return commit(
    () =>
      liked
        ? sb.from("post_likes").insert({ post_id: post.id })
        : sb.from("post_likes").delete().eq("post_id", post.id).eq("user_id", ctx.userId),
    () => {
      post.likedByMe = !liked;
      post.likes = Math.max(0, post.likes + (liked ? -1 : 1));
    },
  );
}

export function addComment(post, comment) {
  post.comments = post.comments || [];
  post.comments.push(comment);
  return commit(
    () =>
      sb.from("post_comments").insert({ id: comment.id, post_id: post.id, author_name: comment.authorName, text: comment.text }),
    () => post.comments.splice(post.comments.indexOf(comment), 1),
  );
}

export function markBroadcastRead(id) {
  if (state.broadcastReads.includes(id)) return Promise.resolve(true);
  state.broadcastReads.push(id);
  return commit(
    () => sb.from("broadcast_reads").insert({ broadcast_id: id }),
    () => state.broadcastReads.splice(state.broadcastReads.indexOf(id), 1),
  );
}

/** Reserva un cupo en una clase grupal. La base de datos vuelve a revisar el cupo. */
export function bookClass(cls, booking) {
  state.classBookings.push(booking);
  cls.booked = (cls.booked || 0) + 1;
  return commit(
    () => sb.from("class_bookings").insert(toRow("classBookings", booking)),
    () => {
      state.classBookings.splice(state.classBookings.indexOf(booking), 1);
      cls.booked = Math.max(0, cls.booked - 1);
    },
  );
}

/** Cancela una reserva y libera el cupo. */
export function cancelClassBooking(cls, booking) {
  const i = state.classBookings.indexOf(booking);
  if (i < 0) return Promise.resolve(true);
  state.classBookings.splice(i, 1);
  if (cls) cls.booked = Math.max(0, (cls.booked || 0) - 1);
  return commit(
    () => expectRows(sb.from("class_bookings").delete().eq("id", booking.id).select("id")),
    () => {
      state.classBookings.splice(i, 0, booking);
      if (cls) cls.booked += 1;
    },
  );
}

/** Borra una clase y sus reservas. */
export async function removeClass(id) {
  const kept = state.classBookings.filter((b) => b.classId !== id);
  const dropped = state.classBookings.filter((b) => b.classId === id);
  state.classBookings.splice(0, state.classBookings.length, ...kept);
  if (await remove("groupClasses", id)) return true;
  state.classBookings.push(...dropped);
  return false;
}
