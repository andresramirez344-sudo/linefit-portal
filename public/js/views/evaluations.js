// Evaluaciones InBody.
import { $, esc, uid, dateISO, prettyDate, capitalize, toast } from "../util.js";
import { state, ctx, save, remove } from "../store.js";
import { isTrainer, isMember, memberById, trainerById, visibleMembers, evaluationScope, nextEvalBooking } from "../data.js";
import { actions, registerView, rerender } from "../app.js";
import { openModal, field, invalid } from "../modal.js";

const METRICS = [
  ["Peso", "weight", " kg", 1],
  ["Grasa corporal", "fat", "%", 1],
  ["Masa muscular", "muscle", " kg", 1],
  ["Grasa visceral", "visceral", "", 0],
];

function scoped() {
  const filter = $("evaluation-filter").value;
  return evaluationScope()
    .filter((e) => !isTrainer() || filter === "all" || !filter || e.memberId === filter)
    .sort((a, b) => b.date.localeCompare(a.date));
}

function renderFilter() {
  const filter = $("evaluation-filter");
  const prev = filter.value || "all";
  const members = visibleMembers();
  filter.innerHTML =
    '<option value="all">Todos mis socios</option>' +
    members.map((m) => '<option value="' + esc(m.id) + '">' + esc(m.name) + "</option>").join("");
  filter.value = members.some((m) => m.id === prev) ? prev : "all";
}

function renderSummary(list) {
  const latest = list[0];
  const previous = latest && list.find((x) => x.memberId === latest.memberId && x.id !== latest.id);
  const who = latest && isTrainer() && $("evaluation-filter").value === "all" ? " · " + (memberById(latest.memberId)?.name || "") : "";
  $("inbody-summary").innerHTML = METRICS.map(([label, key, unit, decimals]) => {
    const value = latest ? Number(latest[key]).toFixed(decimals) + unit : "—";
    let note = latest ? "Última medición" + who : "Sin mediciones";
    if (latest && previous) {
      const diff = Number(latest[key]) - Number(previous[key]);
      note = (diff > 0 ? "+" : "") + diff.toFixed(decimals) + (key === "fat" ? " pts" : unit) + " vs. anterior";
    }
    return '<div class="card bodymetric"><small>' + label + "</small><strong>" + value + "</strong><small>" + esc(note) + "</small></div>";
  }).join("");
}

function renderNextEval() {
  const card = $("next-eval");
  const booking = isMember() ? nextEvalBooking(ctx.memberId) : null;
  card.classList.toggle("hidden", !booking);
  if (!booking) return;
  const coach = trainerById(booking.trainerId)?.name;
  card.innerHTML =
    '<div class="next-eval-icon" aria-hidden="true">📅</div><div><small>Tu próxima evaluación</small><strong>' +
    esc(capitalize(prettyDate(booking.date))) + " · " + esc(booking.time) + "</strong><span>" +
    esc([booking.place || "Linefit", coach ? "con " + coach : ""].filter(Boolean).join(" · ")) +
    "</span>" + (booking.note ? "<span>" + esc(booking.note) + "</span>" : "") + "</div>";
}

function render() {
  renderNextEval();
  if (isTrainer()) renderFilter();
  const list = scoped();
  renderSummary(list);
  $("evaluation-description").textContent = isMember()
    ? "Tus mediciones InBody registradas por tu entrenador."
    : "Registra y revisa los cambios en la composición corporal de tus socios.";
  $("evaluation-list").innerHTML = list.length
    ? list
        .map(
          (e) =>
            '<div class="evaluation-item"><div><strong>' + esc(memberById(e.memberId)?.name || "Socio") + "</strong><small>" +
            prettyDate(e.date, { day: "numeric", month: "short", year: "numeric" }) + "</small></div>" +
            METRICS.map(([label, key, unit, d]) => "<div><small>" + label.split(" ")[0] + '</small><div class="evaluation-value">' + Number(e[key]).toFixed(d) + unit + "</div></div>").join("") +
            (isTrainer()
              ? '<div class="evaluation-actions"><button class="link" data-act="evaluation-edit" data-id="' + esc(e.id) +
                '">Editar</button><button class="link danger" data-act="evaluation-delete" data-id="' + esc(e.id) + '">Eliminar</button></div>'
              : "") +
            "</div>",
        )
        .join("")
    : '<p class="empty">' + (isMember() ? "Aún no tienes evaluaciones registradas." : "No hay evaluaciones para mostrar.") + "</p>";
}

/**
 * Ficha para registrar o editar una evaluación.
 * `preset` permite venir desde la agenda: { memberId, date, onSaved(evaluation) }.
 */
export function evaluationModal(record = null, preset = {}) {
  const members = visibleMembers().filter((m) => m.active || m.id === record?.memberId || m.id === preset.memberId);
  const presetMember = preset.memberId && !members.some((m) => m.id === preset.memberId) ? memberById(preset.memberId) : null;
  if (presetMember) members.unshift(presetMember);
  if (!members.length) return toast("Primero agrega socios para registrar evaluaciones");
  const filter = $("evaluation-filter").value;
  const selected = record?.memberId || preset.memberId || (filter && filter !== "all" ? filter : members[0].id);
  const num = (id, label, value, attrs) =>
    field(label, '<input id="' + id + '" type="number" inputmode="decimal" ' + attrs + ' value="' + esc(value ?? "") + '">');
  openModal(
    record ? "Editar evaluación InBody" : "Nueva evaluación InBody",
    field(
      "Socio",
      '<select id="f-member" required>' +
        members.map((m) => '<option value="' + esc(m.id) + '"' + (m.id === selected ? " selected" : "") + ">" + esc(m.name) + "</option>").join("") +
        "</select>",
    ) +
      field("Fecha", '<input id="f-date" type="date" required max="' + dateISO() + '" value="' + esc(record?.date || preset.date || dateISO()) + '">') +
      '<div class="row form-row">' +
      num("f-weight", "Peso (kg)", record?.weight, 'min="20" max="300" step="0.1" required placeholder="68.4"') +
      num("f-fat", "Grasa corporal (%)", record?.fat, 'min="2" max="70" step="0.1" required placeholder="28.5"') +
      "</div><div class=\"row form-row\">" +
      num("f-muscle", "Masa muscular (kg)", record?.muscle, 'min="5" max="120" step="0.1" required placeholder="25.1"') +
      num("f-visceral", "Grasa visceral", record?.visceral, 'min="1" max="30" step="1" required placeholder="7"') +
      "</div>" +
      num("f-waist", "Cintura (cm, opcional)", record?.waist, 'min="30" max="250" step="0.1" placeholder="Opcional"') +
      field("Observación", '<input id="f-note" value="' + esc(record?.note || "") + '" placeholder="Notas del seguimiento">') +
      '<button class="btn" type="submit">Guardar evaluación</button>',
    async (f) => {
      for (const id of ["f-weight", "f-fat", "f-muscle", "f-visceral", "f-waist"]) {
        const el = f.querySelector("#" + id);
        if (!el.checkValidity()) return invalid(f, id, "Revisa el valor de “" + el.closest("label").firstChild.textContent + "”.");
      }
      if (!f.querySelector("#f-date").value) return invalid(f, "f-date", "Elige la fecha de la evaluación.");
      const n = (id) => Number(f.querySelector("#" + id).value);
      const obj = {
        ...(record || { id: uid(), createdAt: Date.now() }),
        memberId: f.querySelector("#f-member").value,
        date: f.querySelector("#f-date").value,
        weight: n("f-weight"),
        fat: n("f-fat"),
        muscle: n("f-muscle"),
        visceral: n("f-visceral"),
        waist: f.querySelector("#f-waist").value ? n("f-waist") : null,
        note: f.querySelector("#f-note").value.trim(),
      };
      if (!(await save("evaluations", obj))) return false;
      if (preset.onSaved) await preset.onSaved(obj);
      rerender();
      toast(record ? "Evaluación actualizada" : "Evaluación InBody guardada");
    },
  );
}

export function initEvaluations() {
  registerView(render);
  $("evaluation-filter").addEventListener("change", render);
  $("add-evaluation").addEventListener("click", () => evaluationModal());
  Object.assign(actions, {
    "evaluation-edit": (b, id) => evaluationModal(state.evaluations.find((e) => e.id === id)),
    "evaluation-delete": async (b, id) => {
      if (!confirm("¿Eliminar esta evaluación InBody?")) return;
      if (await remove("evaluations", id)) toast("Evaluación eliminada");
      rerender();
    },
  });
}
