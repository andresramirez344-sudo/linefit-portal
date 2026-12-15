// Registro de un entrenamiento: series, cargas, repeticiones y esfuerzo.
import { $, esc, uid, dateISO, plural, toast, weekStartISO } from "../util.js";
import { state, ctx, save, advanceRoutines } from "../store.js";
import {
  isMember,
  visibleMembers,
  memberById,
  routineById,
  routineDays,
  sessionsOf,
  lastSetsFor,
  earnedToday,
  weeklyBonusDone,
  sessionsThisWeek,
  COIN_RULES,
} from "../data.js";
import { actions, registerView, rerender } from "../app.js";
import { openModal } from "../modal.js";

let activeMemberId = "";
let activeDay = 0;
let startedAt = 0;
/** Clave de lo que está dibujado, para no borrar lo que el usuario está escribiendo. */
let renderedKey = "";

/** Prepara la pantalla para registrar el entrenamiento de un socio. */
export function startTrainingFor(memberId, day = 0) {
  if (memberId !== activeMemberId || day !== activeDay) renderedKey = "";
  activeMemberId = memberId || "";
  activeDay = day;
  startedAt = Date.now();
}

function renderControls() {
  const select = $("trainee");
  if (isMember()) {
    activeMemberId = ctx.memberId;
    select.classList.add("hidden");
    $("training-page-title").textContent = "Mi entrenamiento";
    $("training-page-description").textContent = "Registra tus series y guarda la sesión al terminar.";
  } else {
    select.classList.remove("hidden");
    const members = visibleMembers().filter((m) => m.active);
    select.innerHTML =
      '<option value="">Seleccionar socio</option>' +
      members.map((m) => '<option value="' + esc(m.id) + '">' + esc(m.name) + "</option>").join("");
    if (!members.some((m) => m.id === activeMemberId)) activeMemberId = "";
    select.value = activeMemberId;
    $("training-page-title").textContent = "Registro en sala";
    $("training-page-description").textContent = "Elige al socio, carga su rutina y registra la sesión.";
  }
}

function renderExercises() {
  const m = memberById(activeMemberId);
  const r = m && routineById(m.routineId);
  const days = routineDays(r);
  if (activeDay >= days.length) activeDay = 0;
  const key = [activeMemberId, r?.id, activeDay, JSON.stringify(days[activeDay] || null)].join("|");

  const daySelect = $("training-day");
  daySelect.innerHTML = days.map((d, i) => '<option value="' + i + '">' + esc(d.name) + "</option>").join("");
  daySelect.disabled = !days.length;
  daySelect.classList.toggle("hidden", days.length < 2);
  daySelect.value = String(activeDay);

  $("training-name").textContent = r ? r.name : m ? "Rutina pendiente de asignación" : "Entrenamiento";
  $("training-sub").textContent = r
    ? (isMember() ? "Tu plan" : "Plan de " + m.name) + " · " + plural(days.length, "sesión", "sesiones") + " por semana"
    : m
      ? (isMember() ? "Aún no tienes" : "Este socio aún no tiene") + " una rutina asignada."
      : "Elige un socio para cargar su plan y registrar sus series.";
  $("finish-training").disabled = !r;
  document.querySelector(".finish-bottom").disabled = !r;

  if (key === renderedKey) return;
  renderedKey = key;
  if (!startedAt) startedAt = Date.now();
  const exercises = days[activeDay]?.exercises || [];
  $("exercise-list").innerHTML = exercises.length
    ? exercises
        .map((name, i) => {
          const last = lastSetsFor(activeMemberId, name);
          const ph = (n, k, fallback) => esc(last?.sets?.[n]?.[k] || fallback);
          return (
            '<div class="exercise" data-exercise="' + esc(name) + '"><div class="exercise-header"><span class="exnum">' +
            String(i + 1).padStart(2, "0") + "</span><div><strong>" + esc(name) + "</strong><small>" +
            (last ? "Última vez: " + esc(last.date) : "3 series · 8–12 repeticiones") +
            '</small></div><button type="button" class="donecheck" aria-pressed="false" aria-label="Marcar ' + esc(name) +
            ' como completado" data-act="training-check">✓</button></div><div class="sets-table"><div class="sets-head"><span>Serie</span><span>Kg</span><span>Reps</span><span>RPE</span></div>' +
            [0, 1, 2]
              .map(
                (n) =>
                  '<div class="set-row"><span>' + (n + 1) +
                  '</span><input type="number" inputmode="decimal" min="0" step="0.5" data-k="kg" placeholder="' + ph(n, "kg", "kg") +
                  '" aria-label="Serie ' + (n + 1) + ': kilos"><input type="number" inputmode="numeric" min="0" data-k="reps" placeholder="' +
                  ph(n, "reps", "reps") + '" aria-label="Serie ' + (n + 1) + ': repeticiones"><input type="number" inputmode="numeric" min="1" max="10" data-k="rpe" placeholder="' +
                  ph(n, "rpe", "RPE") + '" aria-label="Serie ' + (n + 1) + ': esfuerzo de 1 a 10"></div>',
              )
              .join("") +
            "</div></div>"
          );
        })
        .join("")
    : '<p class="empty">' + (m ? "No hay ejercicios asignados en esta sesión." : "Selecciona un socio para comenzar.") + "</p>";
  updateCount();
}

function updateCount() {
  const total = document.querySelectorAll("#exercise-list .donecheck").length;
  const done = document.querySelectorAll("#exercise-list .donecheck.done").length;
  $("exercise-count").textContent = done + " / " + total;
}

function renderHistory() {
  const items = isMember()
    ? sessionsOf(ctx.memberId)
    : activeMemberId
      ? sessionsOf(activeMemberId)
      : visibleMembers().flatMap((m) => sessionsOf(m.id)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  $("training-history").innerHTML = items.length
    ? items
        .slice(0, 6)
        .map(
          (s) =>
            '<div class="session"><div class="sessionico">✓</div><div class="grow"><strong>' +
            (isMember() ? "" : esc(memberById(s.memberId)?.name || "Socio") + " · ") + esc(s.dayName || s.routineName) +
            "</strong><small>" + esc(s.date) + " · " + s.completed + "/" + s.total + " ejercicios · " +
            (s.duration ? s.duration + " min" : "") + (s.notes ? " · " + esc(s.notes) : "") +
            '</small></div><button class="link" data-act="training-detail" data-id="' + esc(s.id) + '">Ver registro</button></div>',
        )
        .join("")
    : '<p class="empty">Cuando guardes una sesión aparecerá aquí.</p>';
}

function render() {
  renderControls();
  renderExercises();
  renderHistory();
}

/** Da Fitcoins al socio por entrenar y, si corresponde, el bono semanal. */
export async function rewardSession() {
  const rewards = [];
  const add = async (kind, date) => {
    const rule = COIN_RULES[kind];
    const ok = await save("coinTx", {
      id: uid(), memberId: ctx.memberId, kind, label: rule.label, amount: rule.amount, date, createdAt: Date.now(),
    });
    if (ok) rewards.push("+" + rule.amount);
  };
  if (!earnedToday("session")) await add("session", dateISO());
  if (sessionsThisWeek() >= 3 && !weeklyBonusDone()) await add("weekly", weekStartISO());
  return rewards;
}

async function finishTraining() {
  const m = memberById(activeMemberId);
  if (!m) return toast("Selecciona un socio para guardar");
  const r = routineById(m.routineId);
  const day = routineDays(r)[activeDay];
  const rows = [...document.querySelectorAll("#exercise-list .exercise")];
  const exercises = rows.map((row) => ({
    name: row.dataset.exercise,
    done: row.querySelector(".donecheck").classList.contains("done"),
    sets: [...row.querySelectorAll(".set-row")]
      .map((set) => Object.fromEntries([...set.querySelectorAll("input")].map((i) => [i.dataset.k, i.value === "" ? null : Number(i.value)])))
      .filter((s) => s.kg !== null || s.reps !== null || s.rpe !== null),
  }));
  // Un ejercicio con series anotadas cuenta como hecho aunque no se haya marcado.
  for (const ex of exercises) if (ex.sets.length) ex.done = true;
  const completed = exercises.filter((x) => x.done).length;
  if (!completed) return toast("Marca al menos un ejercicio como completado");
  const minutes = Math.round((Date.now() - (startedAt || Date.now())) / 60000);
  const session = {
    id: uid(),
    memberId: m.id,
    routineId: r?.id || null,
    routineName: r?.name || "Entrenamiento libre",
    dayName: day?.name || "",
    date: dateISO(),
    duration: Math.min(240, Math.max(1, minutes)),
    completed,
    total: exercises.length,
    notes: $("notes").value.trim(),
    exercises,
    createdAt: Date.now(),
  };
  const button = $("finish-training");
  button.disabled = true;
  const ok = await save("sessions", session);
  button.disabled = false;
  if (!ok) return;
  const rewards = isMember() ? await rewardSession() : [];
  const moved = await advanceRoutines();
  $("notes").value = "";
  renderedKey = "";
  startedAt = Date.now();
  rerender();
  toast(
    moved
      ? "Sesión guardada · " + m.name + " completó su bloque y pasa a " + (routineById(memberById(m.id)?.routineId)?.name || "su nueva rutina")
      : "Sesión guardada" + (rewards.length ? " · " + rewards.join(" ") + " Fitcoins" : ""),
  );
}

function detailModal(s) {
  const m = memberById(s.memberId);
  const rows = (s.exercises || [])
    .map(
      (ex) =>
        '<div class="detail-exercise"><b>' + (ex.done ? "✓ " : "") + esc(ex.name) + "</b>" +
        ((ex.sets || []).length
          ? ex.sets.map((set, i) => "<small>Serie " + (i + 1) + ": " + esc(set.kg ?? "—") + " kg · " + esc(set.reps ?? "—") + " reps · RPE " + esc(set.rpe ?? "—") + "</small>").join("")
          : "<small>Sin series anotadas</small>") +
        "</div>",
    )
    .join("");
  openModal(
    "Registro de entrenamiento",
    '<div class="detail"><b>' + esc(m?.name || "Socio") + '</b><p class="muted">' + esc(s.date) + " · " + esc(s.dayName || s.routineName) +
      (s.duration ? " · " + s.duration + " min" : "") + "</p>" + rows +
      '<p><b>Observaciones:</b> ' + esc(s.notes || "Sin observaciones") + '</p><button type="button" class="btn light" data-modal-close>Cerrar</button></div>',
  );
}

export function initTraining() {
  registerView(render);
  $("trainee").addEventListener("change", (e) => {
    startTrainingFor(e.target.value, 0);
    render();
  });
  $("training-day").addEventListener("change", (e) => {
    startTrainingFor(activeMemberId, Number(e.target.value) || 0);
    render();
  });
  $("finish-training").addEventListener("click", finishTraining);
  Object.assign(actions, {
    "training-save": finishTraining,
    "training-check": (b) => {
      const done = b.classList.toggle("done");
      b.setAttribute("aria-pressed", String(done));
      updateCount();
    },
    "training-detail": (b, id) => {
      const s = state.sessions.find((x) => x.id === id);
      if (s) detailModal(s);
    },
  });
}
