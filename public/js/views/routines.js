// Rutinas: plantillas del entrenador y vista guiada "Mi entrenamiento" del socio (con registro de series).
import { $, esc, uid, plural, toast, dateISO, prettyDate } from "../util.js";
import { state, save, saveMany, remove, prefs, savePrefs, advanceRoutines } from "../store.js";
import {
  isMember,
  currentMember,
  memberById,
  routineById,
  routineDays,
  exerciseCount,
  lastSetsFor,
  visibleMembers,
  blockRange,
  routineBlock,
} from "../data.js";
import { actions, registerView, rerender } from "../app.js";
import { openModal, field, invalid } from "../modal.js";
import { rewardSession } from "./training.js";

// Día de la rutina que el socio está viendo.

/** Zonas de esfuerzo RPE: leve (1–4), medio (5–7) y difícil (8–10). */
const RPE_LEVELS = [
  { key: "leve", label: "Leve", from: 1, to: 4, help: "esfuerzo suave, puedes hablar sin problema. Ideal para calentar y cuidar la técnica." },
  { key: "medio", label: "Medio", from: 5, to: 7, help: "cuesta, pero lo controlas bien." },
  { key: "dificil", label: "Difícil", from: 8, to: 10, help: "muy exigente, las últimas repeticiones cuestan bastante." },
];
const rpeLevel = (n) => RPE_LEVELS.find((l) => n >= l.from && n <= l.to);

/** Indicaciones de cada ejercicio: series, repeticiones, esfuerzo (RPE) y descanso. */
const RPE_RANGE = [5, 6];

/** Repeticiones que deberían quedar "en reserva" al terminar la serie (10 − RPE). */
function reserve(min, max) {
  if (max <= 4) return "";
  const a = 10 - max;
  const b = 10 - min;
  if (b === 0) return " Llegas al máximo: no te queda ninguna repetición.";
  if (a === 0) return " Llega al límite o deja como máximo " + b + (b === 1 ? " repetición" : " repeticiones") + " en reserva, sin perder la técnica.";
  const text = a === b ? String(a) : a + " o " + b;
  return " Termina cada serie sintiendo que te quedaban " + text + (b === 1 ? " repetición" : " repeticiones") + " más, sin perder la técnica.";
}

function rpeBlock([min, max]) {
  const levels = [...new Set([rpeLevel(min), rpeLevel(max)])];
  const name = levels.map((l) => l.label).join(" a ").toLowerCase();
  const cls = levels.map((l) => "rpe-" + l.key).join(" ");
  const range = min === max ? String(min) : min + "–" + max;
  return (
    '<div class="rx rx-rpe ' + cls + (levels.length > 1 ? " rpe-mixed" : "") + '"><small>RPE</small><b>' + range + "</b><span>" +
    name.charAt(0).toUpperCase() + name.slice(1) + "</span></div></div>" +
    '<div class="rpe-scale" role="img" aria-label="Esfuerzo RPE ' + range + " de 10: " + name + '">' +
    Array.from({ length: 10 }, (_, i) => {
      const n = i + 1;
      return '<i class="rpe-' + rpeLevel(n).key + (n >= min && n <= max ? " on" : "") + '"><em>' + n + "</em></i>";
    }).join("") +
    '</div><div class="rpe-legend">' +
    RPE_LEVELS.map((l) => '<span class="rpe-' + l.key + (levels.includes(l) ? " is-current" : "") + '" style="grid-column:span ' + (l.to - l.from + 1) + '">' + l.label + "</span>").join("") +
    '</div><p class="rpe-help"><b>RPE ' + range + " · " + name + ":</b> " + (levels.length > 1 ? "exigente, pero controlado." : levels[0].help) + reserve(min, max) + "</p>"
  );
}

const PRESCRIPTION =
  '<div class="member-prescription"><div class="prescription-head"><span class="prescription-label">Lo que te toca hoy</span>' +
  '<span class="prescription-tag">◷ Sugerido 2:30</span></div>' +
  '<div class="prescription-values">' +
  '<div class="rx"><small>Series</small><b>3</b><span>bloques</span></div>' +
  '<div class="rx"><small>Repeticiones</small><b>8–12</b><span>por serie</span></div>' +
  rpeBlock(RPE_RANGE) +
  "</div>";

/** Tiempos de descanso que el socio puede elegir (segundos). 2:30 es lo sugerido. */
const REST_OPTIONS = [90, 120, 150, 180];
const REST_DEFAULT = 150;
const mmss = (sec) => Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
const restChoice = () => (REST_OPTIONS.includes(prefs.restSeconds) ? prefs.restSeconds : REST_DEFAULT);

function restBlock() {
  const sel = restChoice();
  return (
    '<div class="member-rest-box"><div class="rest-options" role="group" aria-label="Tiempo de descanso"><span>Descanso</span>' +
    REST_OPTIONS.map((v) => '<button type="button" data-act="routine-rest-time" data-id="' + v + '" aria-pressed="' + (v === sel) + '">' + mmss(v) + "</button>").join("") +
    '</div><button type="button" class="member-rest" data-act="routine-rest"><span class="rest-fill" aria-hidden="true"></span><span class="rest-text">◷ &nbsp; Iniciar descanso · ' + mmss(sel) + "</span></button>" +
    '<div class="rest-controls hidden"><button type="button" data-act="routine-rest-pause">⏸ &nbsp;Pausar</button><button type="button" data-act="routine-rest-skip">⏭ &nbsp;Omitir</button></div></div>'
  );
}

let memberDay = 0;
let memberDayRoutine = null;
let sessionStartedAt = Date.now();
/** Clave de lo dibujado y sesiones guardadas, para redibujar solo cuando hace falta. */
let renderedKey = "";
let savedCount = 0;
const restTimers = new Set();

/** "⟳ Bloque de adaptación · 4–6 semanas → Torso / Pierna" en la tarjeta de la rutina. */
function progressionLine(r) {
  if (!r.blockWeeks) return "";
  const next = routineById(r.nextRoutineId);
  return (
    '<p class="routine-progression"><span aria-hidden="true">⟳</span> ' + esc(r.blockName || "Bloque") + " · " + esc(blockRange(r)) +
    (next ? ' <b>→ ' + esc(next.name) + "</b>" : "") + "</p>"
  );
}

function renderTrainerGrid() {
  $("routine-title").textContent = "Rutinas";
  $("routine-description").textContent = "Usa plantillas, ajusta los ejercicios y asígnalas a tus socios.";
  $("member-routine-view").classList.add("hidden");
  const q = ($("routine-search").value || "").trim().toLowerCase();
  const filter = $("routine-category-filter");
  const categories = [...new Set(state.routines.map((r) => r.category).filter(Boolean))].sort();
  const prev = filter.value;
  filter.innerHTML =
    '<option value="all">Todas las categorías</option>' +
    categories.map((c) => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
  filter.value = categories.includes(prev) ? prev : "all";
  const list = state.routines.filter((r) => {
    const text = (r.name + " " + r.category + " " + routineDays(r).flatMap((d) => d.exercises).join(" ")).toLowerCase();
    return text.includes(q) && (filter.value === "all" || filter.value === r.category);
  });
  if (!state.routines.length) {
    $("routine-grid").innerHTML =
      '<div class="card empty-card"><b>Aún no hay rutinas</b><p>Crea tu primera plantilla con “Crear rutina”.</p></div>';
    return;
  }
  $("routine-grid").innerHTML = list.length
    ? list
        .map((r, i) => {
          const days = routineDays(r);
          const assigned = state.members.filter((m) => m.routineId === r.id).length;
          return (
            '<div class="card routine"><div class="routinebanner ' + (i % 2 === 0 ? "redbg" : "") + '"><h3>' + esc(r.name) +
            '</h3><span aria-hidden="true">↗</span></div><div class="routinebody"><p>' + esc(r.category || "General") + " · " +
            plural(days.length, "día", "días") + " por semana · " + plural(exerciseCount(r), "ejercicio", "ejercicios") +
            " · " + plural(assigned, "socio", "socios") + "</p>" + progressionLine(r) + '<div class="template-label">' + esc(days[0]?.name || "Día 1") +
            '</div><div class="routine-preview">' +
            (days[0]?.exercises || [])
              .slice(0, 4)
              .map((x, j) => "<div><span>" + (j + 1) + "</span><b>" + esc(x) + "</b><small>3×8–12</small></div>")
              .join("") +
            '</div><div class="row"><span class="pill">' + esc(r.category || "General") + '</span><div>' +
            '<button class="link" data-act="routine-assign" data-id="' + esc(r.id) + '">Asignar</button>' +
            '<button class="link" data-act="routine-edit" data-id="' + esc(r.id) + '">Editar</button>' +
            '<button class="link danger" data-act="routine-delete" data-id="' + esc(r.id) + '">Eliminar</button>' +
            "</div></div></div></div>"
          );
        })
        .join("")
    : '<div class="card empty-card"><p>No hay rutinas que coincidan con el filtro.</p></div>';
}

/** Etiqueta del bloque en la tarjeta de sesión: nombre, duración, semana actual y qué sigue. */
function blockPill(m, r) {
  if (!r.blockWeeks) return "";
  const b = routineBlock(m);
  return (
    '<p class="member-workout-block"><span aria-hidden="true">◫</span> ' + esc(r.blockName || "Bloque") + " · <b>" + esc(blockRange(r)) + "</b></p>" +
    (b
      ? '<p class="member-workout-week">Semana ' + b.week + " de " + b.weeks + " · " + b.done + " de " + b.target + " entrenamientos" +
        (b.next ? '<span class="member-workout-next">Al completarlos pasas a ' + esc(b.next.name.replace(/ · \d+ días?$/, "")) + "</span>" : "") + "</p>"
      : "")
  );
}

/** Aviso al socio cuando pasa automáticamente a una nueva rutina. */
function newStageNotice(m, r) {
  const prev = routineById(m.prevRoutineId);
  const key = m.id + ":" + r.id + ":" + m.routineStarted;
  if (!prev || !m.routineStarted || prefs.stageSeen === key) return "";
  return (
    '<div class="member-new-stage" role="status"><span aria-hidden="true">🎉</span><div><b>¡Nueva etapa!</b><p>Completaste ' +
    esc(prev.blockName ? "el " + prev.blockName.toLowerCase() : prev.name) + ". Desde ahora entrenas <b>" + esc(r.name) +
    '</b>.</p></div><button type="button" data-act="routine-stage-ok" data-id="' + esc(key) + '" aria-label="Cerrar aviso">✕</button></div>'
  );
}

function renderMemberRoutine() {
  $("routine-title").textContent = "Mi entrenamiento";
  $("routine-description").textContent = "Tu rutina del día: sigue cada ejercicio, anota tus series y guarda la sesión.";
  const holder = $("member-routine-view");
  holder.classList.remove("hidden");
  const m = currentMember();
  const r = m && routineById(m.routineId);
  if (!r) {
    holder.innerHTML =
      '<div class="member-no-routine"><span aria-hidden="true">▤</span><h2>Aún no tienes una rutina asignada</h2><p>Cuando tu entrenador te asigne un plan, aquí verás tus sesiones y ejercicios.</p></div>';
    return;
  }
  if (memberDayRoutine !== r.id) {
    memberDayRoutine = r.id;
    memberDay = 0;
  }
  const days = routineDays(r);
  if (memberDay >= days.length) memberDay = 0;
  const day = days[memberDay];
  // Si nada de la rutina cambió, no se redibuja: así no se borra lo que el socio está anotando.
  const key = [m.id, r.id, m.routineStarted, r.blockName, r.blockMinWeeks, r.blockWeeks, r.nextRoutineId, memberDay, JSON.stringify(day), savedCount].join("|");
  if (key === renderedKey && holder.querySelector(".member-exercise-list")) return;
  renderedKey = key;
  for (const t of restTimers) clearInterval(t);
  restTimers.clear();
  restState.clear();
  const title = day.name.replace(/^Día \d+ · /i, "") || day.name;
  holder.innerHTML =
    newStageNotice(m, r) +
    '<div class="member-workout-hero"><div class="member-workout-main"><span class="member-workout-kicker">Sesión ' + (memberDay + 1) + " de " + days.length +
    '</span><h2 class="member-workout-title">' + esc(title.toUpperCase()) + "</h2>" +
    '<p class="member-workout-slogan">Rutina ' + esc((r.category || "general").toLowerCase()) + " / " + plural(days.length, "día", "días") + "</p>" +
    blockPill(m, r) +
    '<div class="member-workout-chips"><span>◷ ' + Math.max(30, day.exercises.length * 10) + " min</span><span>" + plural(day.exercises.length, "ejercicio", "ejercicios") +
    '</span><span class="chip-rpe">RPE ' + RPE_RANGE.join("–") + "</span></div></div>" +
    '<div class="member-progress-ring is-empty" id="member-progress-ring" style="--p:0"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="ring-fill" cx="22" cy="22" r="19" pathLength="100"/></svg>' +
    '<b id="member-progress-num">0/' + day.exercises.length + '</b><span class="sr-only" id="member-progress-copy">0 de ' + day.exercises.length + " ejercicios completados</span></div></div>" +
    (days.length > 1
      ? '<div class="member-day-tabs" role="tablist" aria-label="Días de la rutina">' +
        days.map((d, i) => '<button role="tab" data-act="routine-day" data-id="' + i + '" aria-selected="' + (i === memberDay) + '"' + (i === memberDay ? ' class="active"' : "") + ">Día " + (i + 1) + "</button>").join("") +
        "</div>"
      : "") +
    '<button class="member-warmup-toggle" data-act="routine-warmup" aria-expanded="false"><span class="warm-icon" aria-hidden="true">♨</span><span><b>Calentamiento sugerido</b><small>' +
    esc(r.category || "General") + ' · activación general · 5–8 min</small></span><span class="chev" aria-hidden="true">⌄</span></button>' +
    '<div class="member-warmup hidden" id="member-warmup"><b>Antes de comenzar</b><p>Realiza movilidad suave y 1–2 series de aproximación del primer ejercicio. Ajusta la carga con tu entrenador.</p></div>' +
    '<div class="member-exercise-list">' +
    day.exercises
      .map(
        (x, i) =>
          '<article class="member-routine-exercise" data-exercise="' + esc(x) + '"><button class="member-exercise-head" data-act="routine-expand" aria-expanded="false"><span class="member-exercise-num">' +
          (i + 1) + '</span><span class="member-exercise-title"><b>' + esc(x) +
          '</b><small>3 series × 8–12 reps <em class="chip-rpe">RPE ' + RPE_RANGE.join("–") + "</em></small></span>" + '<span class="member-exercise-chevron" aria-hidden="true">⌄</span></button>' +
          '<div class="member-exercise-details hidden"><div class="member-exercise-media"><div class="member-exercise-photo" role="img" aria-label="Zona de entrenamiento Linefit"></div>' +
          '<aside class="member-coach-tip"><b>💡 TIP DEL ENTRENADOR</b><p>Controla el movimiento y mantén una técnica estable en cada repetición.</p></aside></div>' +
          '<div class="member-approach"><b>♨ &nbsp;Aproximación</b><span>1 × 10 reps · carga ligera</span></div>' +
          PRESCRIPTION +
          setsBlock(x) +
          '<button class="member-mark-done" data-act="routine-done">✓ &nbsp; Marcar ejercicio terminado</button>' +
          '<button class="member-skip" data-act="routine-skip">⊘ &nbsp; Omitir ejercicio</button></div></article>',
      )
      .join("") +
    '</div><div class="member-routine-foot"><span>¿Terminaste? Guarda tu sesión y suma Fitcoins.</span><button class="btn" data-act="routine-save">Guardar sesión</button></div>';
}

/** Registro de series: kilos, repeticiones y RPE (5 o 6), con lo que hizo la última vez en cada serie. */
function setsBlock(name) {
  const last = lastSetsFor(currentMember()?.id, name);
  const when = last ? prettyDate(last.date, { day: "numeric", month: "short" }).replace(".", "") : "";
  const before = (n) => {
    const set = last?.sets?.[n];
    if (!set || (!set.kg && !set.reps)) return "<small>—</small>";
    return "<small>" + esc(set.kg ?? "—") + "×" + esc(set.reps ?? "—") + "</small>";
  };
  const label = (n, what) => esc(name) + ", serie " + (n + 1) + ": " + what;
  return (
    '<div class="member-log"><div class="member-log-head"><b>✎ &nbsp;Registra tus series</b><span class="member-log-when">' +
    (last ? "Última vez · " + esc(when) : "Primera vez") + "</span></div>" +
    '<div class="member-log-cols" aria-hidden="true"><span>Serie</span><span>Kg</span><span>Reps</span><span>RPE</span></div>' +
    [0, 1, 2]
      .map(
        (n) =>
          '<div class="member-set"><span class="member-set-num"><b>' + (n + 1) + "</b>" + (last ? before(n) : "") + "</span>" +
          '<label class="member-set-field"><input type="number" inputmode="decimal" min="0" step="0.5" data-k="kg" placeholder="0" aria-label="' + label(n, "kilos") + '"></label>' +
          '<label class="member-set-field"><input type="number" inputmode="numeric" min="0" data-k="reps" placeholder="0" aria-label="' + label(n, "repeticiones") + '"></label>' +
          '<span class="member-set-rpe" role="group" aria-label="' + label(n, "esfuerzo RPE") + '">' +
          RPE_RANGE.map((v) => '<button type="button" data-act="routine-rpe" data-id="' + v + '" aria-pressed="false">' + v + "</button>").join("") +
          "</span></div>",
      )
      .join("") +
    restBlock() +
    "</div>"
  );
}

/** Guarda la sesión del socio con lo anotado en cada ejercicio. */
async function saveMemberSession(button) {
  const m = currentMember();
  const r = m && routineById(m.routineId);
  if (!r) return;
  const day = routineDays(r)[memberDay];
  const exercises = [...document.querySelectorAll(".member-routine-exercise")].map((item) => {
    const sets = [...item.querySelectorAll(".member-set")]
      .map((row) => {
        const num = (k) => {
          const v = row.querySelector('[data-k="' + k + '"]').value;
          return v === "" ? null : Number(v);
        };
        const rpe = row.querySelector('[data-act="routine-rpe"][aria-pressed="true"]');
        return { kg: num("kg"), reps: num("reps"), rpe: rpe ? Number(rpe.dataset.id) : null };
      })
      .filter((x) => x.kg !== null || x.reps !== null || x.rpe !== null);
    const skipped = item.classList.contains("is-skipped");
    return { name: item.dataset.exercise, done: !skipped && (item.classList.contains("is-done") || sets.length > 0), sets };
  });
  const completed = exercises.filter((x) => x.done).length;
  if (!completed) return toast("Anota tus series o marca al menos un ejercicio como terminado");
  button.disabled = true;
  const ok = await save("sessions", {
    id: uid(),
    memberId: m.id,
    routineId: r.id,
    routineName: r.name,
    dayName: day?.name || "",
    date: dateISO(),
    duration: Math.min(240, Math.max(1, Math.round((Date.now() - sessionStartedAt) / 60000))),
    completed,
    total: exercises.length,
    notes: "",
    exercises,
    createdAt: Date.now(),
  });
  button.disabled = false;
  if (!ok) return;
  const rewards = await rewardSession();
  const moved = await advanceRoutines();
  sessionStartedAt = Date.now();
  savedCount++;
  if (moved) memberDay = 0;
  rerender();
  if (moved) window.scrollTo({ top: 0, behavior: "smooth" });
  toast(
    moved
      ? "¡Bloque completado! Tu nueva rutina ya está lista 🎉"
      : "Sesión guardada" + (rewards.length ? " · " + rewards.join(" ") + " Fitcoins" : "") + " 💪",
  );
}

/** Estado de cada contador de descanso en marcha o en pausa. */
const restState = new Map();

function paintRest(box) {
  const st = restState.get(box);
  box.querySelector(".rest-text").textContent = (st.timer ? "◷  Descanso · " : "⏸  En pausa · ") + mmss(Math.max(st.left, 0));
  box.querySelector(".rest-fill").style.width = Math.round(((st.total - Math.max(st.left, 0)) / st.total) * 100) + "%";
}

function runRest(box) {
  const st = restState.get(box);
  const tick = () => {
    paintRest(box);
    if (st.left-- <= 0) {
      stopRest(box);
      navigator.vibrate?.(300);
      toast("¡Descanso terminado! A la siguiente serie 💪");
    }
  };
  st.timer = setInterval(tick, 1000);
  restTimers.add(st.timer);
  tick();
}

function stopRest(box) {
  const st = restState.get(box);
  if (!st) return;
  clearInterval(st.timer);
  restTimers.delete(st.timer);
  restState.delete(box);
  box.classList.remove("is-running", "is-paused");
  const btn = box.querySelector(".member-rest");
  btn.disabled = false;
  box.querySelector(".rest-text").textContent = "◷  Iniciar descanso · " + mmss(restChoice());
  box.querySelector(".rest-fill").style.width = "0";
  box.querySelector(".rest-controls").classList.add("hidden");
  box.querySelector('[data-act="routine-rest-pause"]').innerHTML = "⏸ &nbsp;Pausar";
  box.querySelectorAll(".rest-options button").forEach((x) => (x.disabled = false));
}

/** Marca la serie como anotada cuando tiene peso y repeticiones. */
function markSet(el) {
  const row = el.closest(".member-set");
  if (!row) return;
  const filled = [...row.querySelectorAll("input")].every((i) => i.value !== "");
  row.classList.toggle("is-filled", filled);
}

function updateMemberProgress() {
  const items = document.querySelectorAll(".member-routine-exercise");
  const done = document.querySelectorAll(".member-routine-exercise.is-done").length;
  const bar = $("member-progress-bar");
  if (bar) bar.style.width = (items.length ? Math.round((done / items.length) * 100) : 0) + "%";
  const copy = $("member-progress-copy");
  if (copy) copy.textContent = done + " de " + items.length + " ejercicios completados";
  const ring = $("member-progress-ring");
  if (ring) {
    ring.style.setProperty("--p", items.length ? Math.round((done / items.length) * 100) : 0);
    ring.classList.toggle("is-empty", !done);
    ring.classList.toggle("is-complete", !!items.length && done === items.length);
  }
  const num = $("member-progress-num");
  if (num) num.textContent = done + "/" + items.length;
}

function render() {
  if (isMember()) renderMemberRoutine();
  else renderTrainerGrid();
}

// --- Formularios -----------------------------------------------------------

function dayBlock(i, day) {
  return (
    '<fieldset class="day-block" data-day="' + i + '"><legend>Día ' + (i + 1) + "</legend>" +
    field("Nombre del día", '<input class="f-day-name" value="' + esc(day?.name || "Día " + (i + 1)) + '" placeholder="Ej. Torso A">') +
    field(
      "Ejercicios (uno por línea)",
      '<textarea class="f-day-exercises" rows="5" placeholder="Press banca&#10;Remo sentado&#10;Sentadilla">' + esc((day?.exercises || []).join("\n")) + "</textarea>",
    ) +
    "</fieldset>"
  );
}

/** Campos del bloque: cuántas semanas dura y a qué rutina pasa el socio al terminar. */
function progressionFields(record) {
  const others = state.routines.filter((r) => r.id !== record?.id);
  return (
    '<fieldset class="progression-block"><legend>Duración y progresión</legend>' +
    field("Nombre del bloque", '<input id="f-block-name" value="' + esc(record?.blockName || "") + '" placeholder="Ej. Bloque de adaptación">') +
    '<div class="form-row">' +
    field("Semanas mínimas", '<input id="f-block-min" type="number" min="1" max="52" value="' + esc(record?.blockMinWeeks ?? "") + '" placeholder="4">') +
    field("Semanas máximas", '<input id="f-block-weeks" type="number" min="1" max="52" value="' + esc(record?.blockWeeks ?? "") + '" placeholder="6">') +
    "</div>" +
    field(
      "Al completar las semanas máximas, pasar a",
      '<select id="f-next"><option value="">No cambiar automáticamente</option>' +
        others.map((r) => '<option value="' + esc(r.id) + '"' + (r.id === record?.nextRoutineId ? " selected" : "") + ">" + esc(r.name) + "</option>").join("") +
        "</select>",
    ) +
    '<p class="field-hint">Cuenta los entrenamientos que registra el socio: semanas máximas × días por semana (6 × 3 = 18). Al guardar el último, pasa solo a la rutina siguiente.</p></fieldset>'
  );
}

function readProgression(f) {
  const num = (id) => {
    const v = f.querySelector("#" + id).value.trim();
    return v === "" ? null : Math.round(Number(v));
  };
  const blockMinWeeks = num("f-block-min");
  const blockWeeks = num("f-block-weeks");
  const nextRoutineId = f.querySelector("#f-next").value || null;
  for (const [id, v] of [["f-block-min", blockMinWeeks], ["f-block-weeks", blockWeeks]])
    if (v !== null && !(v >= 1 && v <= 52)) return invalid(f, id, "Usa un número de semanas entre 1 y 52.");
  if (nextRoutineId && !blockWeeks) return invalid(f, "f-block-weeks", "Indica cuántas semanas dura, para saber cuándo cambiar de rutina.");
  if (blockMinWeeks && blockWeeks && blockMinWeeks > blockWeeks) return invalid(f, "f-block-min", "Las semanas mínimas no pueden ser más que las máximas.");
  return { blockName: f.querySelector("#f-block-name").value.trim() || null, blockMinWeeks, blockWeeks, nextRoutineId };
}

function routineModal(record = null) {
  const days = routineDays(record);
  const form = openModal(
    record ? "Editar rutina" : "Crear rutina",
    field("Nombre de la rutina", '<input id="f-name" required value="' + esc(record?.name || "") + '" placeholder="Ej. Torso / Pierna · 4 días">') +
      field("Enfoque o nivel", '<input id="f-category" value="' + esc(record?.category || "") + '" placeholder="Principiante, Intermedio, Fuerza…">') +
      field("Días por semana", '<input id="f-days" type="number" min="1" max="7" value="' + (days.length || 3) + '">') +
      progressionFields(record) +
      '<div id="f-day-blocks">' +
      Array.from({ length: days.length || 3 }, (_, i) => dayBlock(i, days[i])).join("") +
      "</div>" +
      '<button class="btn" type="submit">Guardar rutina</button>',
    async (f) => {
      const name = f.querySelector("#f-name").value.trim();
      if (!name) return invalid(f, "f-name", "Escribe un nombre para la rutina.");
      const sessions = [...f.querySelectorAll(".day-block")].map((b, i) => ({
        name: b.querySelector(".f-day-name").value.trim() || "Día " + (i + 1),
        exercises: b
          .querySelector(".f-day-exercises")
          .value.split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
      }));
      const empty = sessions.findIndex((d) => !d.exercises.length);
      if (empty >= 0) {
        const ta = f.querySelectorAll(".f-day-exercises")[empty];
        ta.id = "f-empty-day";
        return invalid(f, "f-empty-day", "Agrega al menos un ejercicio al día " + (empty + 1) + ".");
      }
      const block = readProgression(f, record);
      if (!block) return false;
      const obj = {
        ...(record || { id: uid(), createdAt: Date.now() }),
        ...block,
        name,
        category: f.querySelector("#f-category").value.trim() || "General",
        days: sessions.length,
        sessions,
        exercises: sessions[0].exercises,
      };
      if (!(await save("routines", obj))) return false;
      rerender();
      toast(record ? "Rutina actualizada" : "Rutina creada");
    },
  );
  // Al cambiar los días, agrega o quita bloques sin perder lo escrito.
  form.querySelector("#f-days").addEventListener("input", (e) => {
    const n = Math.min(7, Math.max(1, Number(e.target.value) || 1));
    const holder = form.querySelector("#f-day-blocks");
    const blocks = holder.querySelectorAll(".day-block");
    for (let i = blocks.length; i < n; i++) holder.insertAdjacentHTML("beforeend", dayBlock(i, null));
    for (let i = blocks.length - 1; i >= n; i--) blocks[i].remove();
  });
}

export function assignRoutineModal({ memberId = "", routineId = "" } = {}) {
  const member = memberById(memberId);
  const options = (list, selected, label) =>
    list.map((x) => '<option value="' + esc(x.id) + '"' + (x.id === selected ? " selected" : "") + ">" + esc(x[label]) + "</option>").join("");
  openModal(
    "Asignar rutina",
    field("Socio", '<select id="f-member" required>' + options(visibleMembers(), memberId, "name") + "</select>") +
      field("Rutina", '<select id="f-routine" required>' + options(state.routines, routineId || member?.routineId, "name") + "</select>") +
      '<button class="btn" type="submit">Asignar rutina</button>',
    async (f) => {
      const m = memberById(f.querySelector("#f-member").value);
      if (!m) return invalid(f, "f-member", "Elige un socio.");
      const routine = routineById(f.querySelector("#f-routine").value);
      if (!routine) return invalid(f, "f-routine", "Elige una rutina.");
      const restart = m.routineId !== routine.id;
      const obj = restart ? { ...m, routineId: routine.id, routineStarted: dateISO(), prevRoutineId: null } : m;
      if (!(await save("members", obj))) return false;
      rerender();
      toast("Rutina asignada a " + m.name);
    },
  );
}

export function initRoutines() {
  registerView(render);
  $("routine-search").addEventListener("input", render);
  $("routine-category-filter").addEventListener("change", render);
  $("new-routine").addEventListener("click", () => routineModal());
  $("member-routine-view").addEventListener("input", (e) => markSet(e.target));
  Object.assign(actions, {
    "routine-edit": (b, id) => routineModal(routineById(id)),
    "routine-assign": (b, id) => assignRoutineModal({ routineId: id }),
    "routine-delete": async (b, id) => {
      const r = routineById(id);
      if (!r) return;
      const assigned = state.members.filter((m) => m.routineId === id);
      const warning = assigned.length ? "\n" + plural(assigned.length, "socio quedará", "socios quedarán") + " sin rutina." : "";
      if (!confirm("¿Eliminar la rutina “" + r.name + "”?" + warning)) return;
      if (!(await saveMany("members", assigned.map((m) => ({ ...m, routineId: null, routineStarted: null }))))) return;
      const pointing = state.routines.filter((x) => x.nextRoutineId === id);
      if (!(await saveMany("routines", pointing.map((x) => ({ ...x, nextRoutineId: null }))))) return;
      if (await remove("routines", id)) toast("Rutina eliminada");
      rerender();
    },
    "routine-warmup": (b) => {
      const open = $("member-warmup").classList.toggle("hidden") === false;
      b.setAttribute("aria-expanded", String(open));
    },
    "routine-day": (b, i) => {
      memberDay = Number(i) || 0;
      sessionStartedAt = Date.now();
      render();
    },
    "routine-next-day": () => {
      const r = routineById(currentMember()?.routineId);
      memberDay = (memberDay + 1) % Math.max(1, routineDays(r).length);
      render();
    },
    "routine-expand": (b) => {
      const item = b.closest(".member-routine-exercise");
      const open = item.classList.toggle("expanded");
      item.querySelector(".member-exercise-details").classList.toggle("hidden", !open);
      b.setAttribute("aria-expanded", String(open));
    },
    "routine-done": (b) => {
      const item = b.closest(".member-routine-exercise");
      const done = item.classList.toggle("is-done");
      b.textContent = done ? "✓  Ejercicio completado" : "✓  Marcar ejercicio terminado";
      updateMemberProgress();
    },
    "routine-skip": (b) => {
      const item = b.closest(".member-routine-exercise");
      item.classList.add("is-done", "is-skipped");
      updateMemberProgress();
      toast("Ejercicio omitido en esta sesión");
    },
    "routine-rpe": (b) => {
      const on = b.getAttribute("aria-pressed") !== "true";
      for (const x of b.parentElement.children) x.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-pressed", String(on));
      markSet(b);
    },
    "routine-save": (b) => saveMemberSession(b),
    "routine-stage-ok": (b, key) => {
      prefs.stageSeen = key;
      savePrefs();
      b.closest(".member-new-stage").remove();
    },
    "routine-rest": (b) => {
      const box = b.closest(".member-rest-box");
      if (b.disabled || restState.has(box)) return;
      const total = restChoice();
      restState.set(box, { total, left: total, timer: null });
      box.classList.add("is-running");
      b.disabled = true;
      box.querySelector(".rest-controls").classList.remove("hidden");
      box.querySelectorAll(".rest-options button").forEach((x) => (x.disabled = true));
      runRest(box);
    },
    "routine-rest-pause": (b) => {
      const box = b.closest(".member-rest-box");
      const st = restState.get(box);
      if (!st) return;
      if (st.timer) {
        clearInterval(st.timer);
        restTimers.delete(st.timer);
        st.timer = null;
        box.classList.add("is-paused");
        b.innerHTML = "▶ &nbsp;Reanudar";
        paintRest(box);
      } else {
        box.classList.remove("is-paused");
        b.innerHTML = "⏸ &nbsp;Pausar";
        runRest(box);
      }
    },
    "routine-rest-skip": (b) => {
      stopRest(b.closest(".member-rest-box"));
      toast("Descanso omitido · ¡a la siguiente serie! 💪");
    },
    "routine-rest-time": (b, v) => {
      prefs.restSeconds = Number(v);
      savePrefs();
      // El tiempo elegido se aplica a todos los ejercicios.
      document.querySelectorAll(".member-rest-box").forEach((box) => {
        box.querySelectorAll(".rest-options button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.id === v)));
        if (!restState.has(box)) box.querySelector(".rest-text").textContent = "◷  Iniciar descanso · " + mmss(Number(v));
      });
    },
  });
}
