// Progreso: constancia de entrenamiento y composición corporal.
import { $, esc, dateISO, firstName, formatMinutes } from "../util.js";
import { state } from "../store.js";
import { isMember, isTrainer, memberById, myMembers, sessionScope, evaluationScope } from "../data.js";
import { registerView } from "../app.js";

/** Sesiones por semana que se esperan de cada socio. */
const WEEKLY_TARGET = 3;

function buckets(range) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const start = new Date(today);
  start.setDate(today.getDate() - (range - 1));
  if (range === 7) {
    const names = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { start: dateISO(d), end: dateISO(d), label: names[d.getDay()] };
    });
  }
  const size = range === 30 ? 7 : 30;
  const count = Math.ceil(range / size);
  return Array.from({ length: count }, (_, i) => {
    const a = new Date(start);
    a.setDate(start.getDate() + i * size);
    const b = new Date(a);
    b.setDate(a.getDate() + size - 1);
    if (b > today) b.setTime(today.getTime());
    return { start: dateISO(a), end: dateISO(b), label: (range === 30 ? "Sem " : "Mes ") + (i + 1) };
  });
}

function renderSummary() {
  const range = Number($("progress-range").value || 7);
  const scoped = sessionScope();
  const list = buckets(range);
  const counts = list.map((b) => scoped.filter((s) => s.date >= b.start && s.date <= b.end).length);
  const max = Math.max(1, ...counts);
  $("progress-chart").innerHTML = list
    .map(
      (b, i) =>
        '<div class="barcol"><b>' + counts[i] + '</b><div class="bar" style="height:' + Math.max(6, (counts[i] / max) * 86) +
        '%"></div><small>' + b.label + "</small></div>",
    )
    .join("");
  const label = { 7: "Esta semana", 30: "Último mes", 90: "Últimos 3 meses" }[range];
  $("progress-chart-pill").textContent = label;
  $("progress-chart-sub").textContent = range === 7 ? "Actividad por día" : range === 30 ? "Actividad por semana" : "Actividad por mes";

  const from = list[0].start;
  const inRange = scoped.filter((s) => s.date >= from && s.date <= dateISO());
  const minutes = inRange.reduce((n, s) => n + (Number(s.duration) || 0), 0);
  const people = isMember() ? 1 : myMembers().filter((m) => m.active).length;
  const expected = Math.max(1, ((people * WEEKLY_TARGET) * range) / 7);
  $("progress-sessions").textContent = inRange.length;
  $("progress-time").textContent = inRange.length ? formatMinutes(minutes) : "—";
  $("progress-adherence").textContent = people ? Math.min(100, Math.round((inRange.length / expected) * 100)) + "%" : "—";
}

function renderBodyTrend() {
  let list = [...evaluationScope()].sort((a, b) => a.date.localeCompare(b.date));
  // Para el entrenador, la última evaluación de cada socio.
  if (isTrainer()) list = [...new Map(list.map((e) => [e.memberId, e])).values()];
  list = list.slice(-7);
  const fats = list.map((e) => Number(e.fat) || 0);
  const max = Math.max(1, ...fats);
  const min = Math.min(...fats, max) * 0.85;
  $("inbody-trend").innerHTML = list.length
    ? list
        .map(
          (e) =>
            '<div class="barcol"><b>' + Number(e.weight).toFixed(1) + ' kg</b><div class="bar" style="height:' +
            Math.max(12, ((Number(e.fat) - min) / (max - min || 1)) * 78) + '%"></div><small>' +
            esc(isMember() ? e.date.slice(5).split("-").reverse().join("/") : firstName(memberById(e.memberId)?.name)) + " · " +
            Number(e.fat).toFixed(1) + "%</small></div>",
        )
        .join("")
    : '<p class="empty">Cuando haya evaluaciones InBody verás aquí la evolución.</p>';
}

function renderFollowUp() {
  if (!isTrainer()) return;
  const since = new Date();
  since.setDate(since.getDate() - 7);
  const sinceISO = dateISO(since);
  const recent = new Set(state.sessions.filter((s) => s.date >= sinceISO).map((s) => s.memberId));
  const pending = myMembers().filter((m) => m.active && !recent.has(m.id));
  $("followup-list").innerHTML = pending.length
    ? pending
        .map(
          (m) =>
            '<div class="session"><div class="sessionico">!</div><div><strong>' + esc(m.name) + "</strong><small>" +
            (state.sessions.some((s) => s.memberId === m.id) ? "Sin registros en los últimos 7 días" : "Aún no registra entrenamientos") +
            '</small></div><button class="link push-right" data-act="member-profile" data-id="' + esc(m.id) + '">Revisar →</button></div>',
        )
        .join("")
    : '<p class="empty">Todos tus socios activos entrenaron esta semana. 🎉</p>';
}

function render() {
  $("progress-title").textContent = isMember() ? "Mi progreso" : "Progreso";
  renderSummary();
  renderBodyTrend();
  renderFollowUp();
}

export function initProgress() {
  registerView(render);
  $("progress-range").addEventListener("change", render);
}
