// Socios: lista, ficha, alta y edición.
import { $, esc, uid, initials, plural, compressImage, isEmail, toast, dateISO } from "../util.js";
import { state, ctx, save, isCloud } from "../store.js";
import {
  visibleMembers,
  memberById,
  routineById,
  trainerById,
  needsEvaluation,
  sessionsOf,
  evaluationsOf,
  isTrainer,
  routineBlock,
} from "../data.js";
import { actions, registerView, rerender, go } from "../app.js";
import { openModal, closeModal, field, invalid } from "../modal.js";
import { assignRoutineModal } from "./routines.js";
import { startTrainingFor } from "./training.js";

const avatarHtml = (m, cls = "member-photo") =>
  m.photo
    ? '<span class="' + cls + ' has-photo"><img src="' + esc(m.photo) + '" alt=""></span>'
    : '<span class="' + cls + ' no-photo" aria-hidden="true">' + esc(initials(m.name)) + "</span>";

function render() {
  if (!isTrainer()) return;
  const q = ($("member-search").value || "").trim().toLowerCase();
  const status = $("member-status-filter").value;
  const list = visibleMembers().filter(
    (m) =>
      (m.name + " " + (m.email || "")).toLowerCase().includes(q) &&
      (status === "all" || (status === "active") === !!m.active),
  );
  $("member-count").textContent = plural(list.length, "socio", "socios");
  if (!visibleMembers().length) {
    $("member-grid").innerHTML =
      '<div class="card empty-card"><b>Todavía no tienes socios asignados</b><p>Agrega a tu primer socio con el botón “Nuevo socio”. Con su correo podrá crear su cuenta y entrar a Linefit.</p></div>';
    return;
  }
  $("member-grid").innerHTML = list.length
    ? '<div class="member-list-card">' +
      list
        .map((m) => {
          const due = needsEvaluation(m.id);
          const label = !m.active ? "Inactivo" : due ? "Evaluación pendiente" : "Al día";
          const linked = isCloud() ? (m.userId ? "" : " · sin cuenta aún") : "";
          const block = routineBlock(m);
          return (
            '<button class="member-row" data-act="member-profile" data-id="' + esc(m.id) + '">' + avatarHtml(m) +
            '<span class="member-info"><b>' + esc(m.name) + '</b><small class="' + (due || !m.active ? "pending" : "") +
            '">● ' + label + linked + "</small>" +
            (block ? '<small class="member-block">◫ Semana ' + block.week + " de " + block.weeks + " · " + block.done + "/" + block.target + " entrenamientos</small>" : "") +
            '</span><span class="member-chevron" aria-hidden="true">›</span></button>'
          );
        })
        .join("") +
      "</div>"
    : '<div class="card empty-card"><p>No hay socios que coincidan con la búsqueda.</p></div>';
}

/** Pasar al socio a la rutina siguiente antes de terminar el bloque (desde las semanas mínimas). */
const minSessions = (b) => (b.routine.blockMinWeeks || b.weeks) * b.perWeek;

function advanceBox(m, b) {
  if (!b?.next) return "";
  const need = minSessions(b);
  const ready = b.done >= need;
  const nextName = esc(b.next.name.replace(/ · \d+ días?$/, ""));
  return (
    '<div class="profile-advance' + (ready ? " is-ready" : "") + '"><p>' +
    (ready
      ? "Ya completó " + (b.routine.blockMinWeeks || b.weeks) + " semanas (" + b.done + " de " + b.target + " entrenamientos). Si lo ves listo, puedes pasarlo antes."
      : "Podrás adelantar el cambio cuando complete " + (b.routine.blockMinWeeks || b.weeks) + " semanas: le faltan " + (need - b.done) + " entrenamientos.") +
    '</p><button type="button" class="btn small' + (ready ? "" : " light") + '" data-act="member-advance" data-id="' + esc(m.id) + '"' + (ready ? "" : " disabled") +
    ">⏭ Pasar a " + nextName + " ahora</button></div>"
  );
}

const sinceLabel = (ms) =>
  ms ? "Desde " + new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" }).format(new Date(ms)) : "";

function profileModal(m) {
  const r = routineById(m.routineId);
  const block = routineBlock(m);
  const logs = sessionsOf(m.id);
  const ev = evaluationsOf(m.id)[0];
  const coach = trainerById(m.trainerId);
  const row = (label, value) => '<div class="profile-row"><span>' + label + "</span><b>" + value + "</b></div>";
  openModal(
    "Ficha del socio",
    '<div class="profile-head">' + avatarHtml(m, "profile-photo") + "<div><b>" + esc(m.name) + "</b><small>" +
      esc(m.email || "Sin correo") + "</small><small>" + esc(sinceLabel(m.createdAt)) + "</small></div></div>" +
      '<div class="profile-rows">' +
      row("Estado", m.active ? "Activo" : "Inactivo") +
      (isCloud() ? row("Cuenta", m.userId ? "Vinculada" : "Aún no crea su cuenta") : "") +
      row("Entrenador", esc(coach?.name || "Sin entrenador")) +
      row("Rutina", esc(r?.name || "Sin rutina asignada")) +
      (block ? row("Bloque", "Semana " + block.week + " de " + block.weeks + " · " + block.done + "/" + block.target + " entrenamientos" + (block.next ? " · luego " + esc(block.next.name) : "")) : "") +
      row("Entrenamientos", logs.length + (logs[0] ? " · último " + esc(logs[0].date) : "")) +
      row("Último InBody", ev ? Number(ev.weight).toFixed(1) + " kg · " + Number(ev.fat).toFixed(1) + "% grasa" : "Sin evaluación") +
      "</div>" +
      advanceBox(m, block) +
      '<div class="profile-actions">' +
      '<button type="button" class="btn" data-act="member-train" data-id="' + esc(m.id) + '">▶ Registrar entrenamiento</button>' +
      '<button type="button" class="btn light" data-act="member-assign" data-id="' + esc(m.id) + '">Asignar rutina</button>' +
      '<button type="button" class="btn light" data-act="member-edit" data-id="' + esc(m.id) + '">Editar ficha</button>' +
      '<button type="button" class="link" data-act="member-toggle" data-id="' + esc(m.id) + '">' +
      (m.active ? "Marcar como inactivo" : "Reactivar socio") + "</button></div>",
  );
}

function routineOptions(selected) {
  return state.routines
    .map((r) => '<option value="' + esc(r.id) + '"' + (r.id === selected ? " selected" : "") + ">" + esc(r.name) + "</option>")
    .join("");
}

function trainerOptions(selected) {
  return state.trainers
    .map((t) => '<option value="' + esc(t.id) + '"' + (t.id === selected ? " selected" : "") + ">" + esc(t.name) + "</option>")
    .join("");
}

export function memberModal(record = null) {
  const form = openModal(
    record ? "Editar socio" : "Nuevo socio",
    field("Nombre completo", '<input id="f-name" required autocomplete="off" value="' + esc(record?.name || "") + '" placeholder="Ej. Daniela González">') +
      field(
        "Correo electrónico",
        '<input id="f-email" type="email" inputmode="email" required autocomplete="off" value="' + esc(record?.email || "") + '" placeholder="nombre@correo.cl">',
        isCloud() ? "Con este correo el socio creará su cuenta para entrar a Linefit." : "",
      ) +
      field(
        "Foto (opcional)",
        '<input id="f-photo" type="file" accept="image/*"><div class="photo-preview-wrap ' + (record?.photo ? "" : "hidden") +
          '"><img id="photo-preview" src="' + esc(record?.photo || "") + '" alt="Vista previa de la foto"></div>',
      ) +
      field(
        "Rutina",
        '<select id="f-routine"><option value="">Sin rutina asignada</option>' +
          routineOptions(record ? record.routineId : state.routines[0]?.id) + "</select>",
        "Puedes cambiarla después.",
      ) +
      field("Entrenador asignado", '<select id="f-trainer">' + trainerOptions(record?.trainerId || ctx.trainerId) + "</select>") +
      '<button class="btn" type="submit">Guardar socio</button>',
    async (f) => {
      const name = f.querySelector("#f-name").value.trim();
      const email = f.querySelector("#f-email").value.trim().toLowerCase();
      if (!name) return invalid(f, "f-name", "Escribe el nombre del socio.");
      if (!isEmail(email)) return invalid(f, "f-email", "Escribe un correo válido.");
      if (state.members.some((x) => x.id !== record?.id && String(x.email || "").toLowerCase() === email))
        return invalid(f, "f-email", "Ese correo ya está registrado.");
      let photo = record?.photo || "";
      const file = f.querySelector("#f-photo").files?.[0];
      if (file) {
        photo = await compressImage(file, 480);
        if (!photo) return invalid(f, "f-photo", "No se pudo leer la foto. Prueba con otra imagen.");
      }
      const obj = {
        ...(record || { id: uid(), active: true, createdAt: Date.now() }),
        name,
        email,
        photo,
        routineId: f.querySelector("#f-routine").value || null,
      };
      // Al cambiar de rutina, el bloque de semanas comienza hoy.
      if (obj.routineId !== record?.routineId) {
        obj.routineStarted = obj.routineId ? dateISO() : null;
        obj.prevRoutineId = null;
      }
      Object.assign(obj, {
        trainerId: f.querySelector("#f-trainer").value || ctx.trainerId,
      });
      if (!(await save("members", obj))) return false;
      if (!record) {
        $("member-search").value = "";
        $("member-status-filter").value = "all";
      }
      rerender();
      toast(record ? "Socio actualizado" : "Socio agregado");
    },
  );
  form.querySelector("#f-photo").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const preview = form.querySelector("#photo-preview");
    preview.src = URL.createObjectURL(file);
    preview.parentElement.classList.remove("hidden");
  });
}

export function initMembers() {
  registerView(render);
  $("member-search").addEventListener("input", render);
  $("member-status-filter").addEventListener("change", render);
  $("add-member").addEventListener("click", () => memberModal());
  Object.assign(actions, {
    "member-profile": (b, id) => {
      const m = memberById(id);
      if (m) profileModal(m);
    },
    "member-edit": (b, id) => memberModal(memberById(id)),
    "member-assign": (b, id) => assignRoutineModal({ memberId: id }),
    "member-train": (b, id) => {
      closeModal();
      startTrainingFor(id);
      go("entrenamiento");
    },
    "member-advance": async (b, id) => {
      const m = memberById(id);
      const block = routineBlock(m);
      if (!block?.next || block.done < minSessions(block)) return;
      if (!confirm("¿Pasar a " + m.name + " a " + block.next.name + " ahora? Su bloque actual terminará hoy.")) return;
      const obj = { ...m, routineId: block.next.id, routineStarted: dateISO(), prevRoutineId: block.routine.id };
      if (!(await save("members", obj))) return;
      closeModal();
      rerender();
      toast(m.name + " pasó a " + block.next.name);
    },
    "member-toggle": async (b, id) => {
      const m = memberById(id);
      if (!m) return;
      if (await save("members", { ...m, active: !m.active })) {
        closeModal();
        rerender();
        toast(m.active ? "Socio marcado como inactivo" : "Socio reactivado");
      }
    },
  });
}
