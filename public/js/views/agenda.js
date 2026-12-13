// Agenda semanal del entrenador.
import { $, esc, uid, dateISO, prettyDate, capitalize, plural, toast } from "../util.js";
import { state, save, remove } from "../store.js";
import { isTrainer, memberById, visibleMembers, appointmentScope } from "../data.js";
import { actions, registerView, rerender } from "../app.js";
import { openModal, field, invalid } from "../modal.js";

let selectedDate = dateISO();

const weekDays = () => {
  const base = new Date(selectedDate + "T12:00:00");
  base.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    return dateISO(d);
  });
};

function render() {
  if (!isTrainer()) return;
  const labels = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];
  const days = weekDays();
  const today = dateISO();
  const mine = appointmentScope();
  $("week-title").textContent = days.includes(today) ? "Semana actual" : "Semana del " + prettyDate(days[0], { day: "numeric", month: "long" });
  $("plan-month").textContent = capitalize(new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" }).format(new Date(days[0] + "T12:00:00")));
  $("dayrow").innerHTML = days
    .map((d, i) => {
      const n = mine.filter((a) => a.date === d).length;
      const cls = d === selectedDate ? "today" : n ? "done" : "";
      return (
        '<button type="button" class="day ' + cls + '" data-act="agenda-day" data-id="' + d + '" aria-pressed="' + (d === selectedDate) +
        '"><span>' + labels[i] + "</span><b>" + d.slice(-2) + "</b>" + plural(n, "sesión", "sesiones") + "</button>"
      );
    })
    .join("");
  const items = mine.filter((a) => a.date === selectedDate).sort((a, b) => a.time.localeCompare(b.time));
  $("plan-appointments").innerHTML = items.length
    ? items
        .map(
          (a) =>
            '<div class="planitem"><div><b>' + esc(a.title) + " · " + esc(memberById(a.memberId)?.name || "Socio") + "</b><small>" +
            esc(a.place || "Linefit") + '</small></div><div class="row"><span class="time">' + esc(a.time) +
            '</span><button class="link" data-act="agenda-edit" data-id="' + esc(a.id) +
            '">Editar</button><button class="link danger" data-act="agenda-delete" data-id="' + esc(a.id) + '">Eliminar</button></div></div>',
        )
        .join("")
    : '<p class="empty">No hay sesiones agendadas para este día.</p>';
  const label = prettyDate(selectedDate);
  $("agenda-title").textContent = selectedDate === today ? "Agenda de hoy" : "Agenda del día";
  $("agenda-date").textContent = capitalize(label);
  $("agenda-count").textContent = plural(items.length, "sesión", "sesiones");
}

function appointmentModal(record = null) {
  const members = visibleMembers().filter((m) => m.active || m.id === record?.memberId);
  if (!members.length) return toast("Primero agrega socios para poder agendar");
  openModal(
    record ? "Editar sesión" : "Agendar sesión",
    field(
      "Socio",
      '<select id="f-member" required>' +
        members.map((m) => '<option value="' + esc(m.id) + '"' + (m.id === record?.memberId ? " selected" : "") + ">" + esc(m.name) + "</option>").join("") +
        "</select>",
    ) +
      field("Tipo de sesión", '<input id="f-title" required value="' + esc(record?.title || "Entrenamiento personal") + '">') +
      '<div class="row form-row">' +
      field("Fecha", '<input id="f-date" type="date" required value="' + esc(record?.date || selectedDate) + '">') +
      field("Hora", '<input id="f-time" type="time" required value="' + esc(record?.time || "18:00") + '">') +
      "</div>" +
      field("Sala o lugar", '<input id="f-place" value="' + esc(record?.place || "") + '" placeholder="Ej. Sala 1">') +
      '<button class="btn" type="submit">Guardar en la agenda</button>',
    async (f) => {
      const v = (id) => f.querySelector("#" + id).value.trim();
      if (!v("f-title")) return invalid(f, "f-title", "Escribe el tipo de sesión.");
      if (!v("f-date")) return invalid(f, "f-date", "Elige una fecha.");
      if (!v("f-time")) return invalid(f, "f-time", "Elige una hora.");
      const obj = {
        ...(record || { id: uid(), createdAt: Date.now() }),
        memberId: v("f-member"),
        title: v("f-title"),
        date: v("f-date"),
        time: v("f-time"),
        place: v("f-place"),
      };
      if (!(await save("appointments", obj))) return false;
      selectedDate = obj.date;
      rerender();
      toast(record ? "Sesión actualizada" : "Sesión agendada");
    },
  );
}

const shiftWeek = (n) => {
  const d = new Date(selectedDate + "T12:00:00");
  d.setDate(d.getDate() + 7 * n);
  selectedDate = dateISO(d);
  render();
};

export function initAgenda() {
  registerView(render);
  $("add-session").addEventListener("click", () => appointmentModal());
  $("prevweek").addEventListener("click", () => shiftWeek(-1));
  $("nextweek").addEventListener("click", () => shiftWeek(1));
  Object.assign(actions, {
    "agenda-day": (b, date) => {
      selectedDate = date;
      render();
    },
    "agenda-edit": (b, id) => appointmentModal(state.appointments.find((a) => a.id === id)),
    "agenda-delete": async (b, id) => {
      if (!confirm("¿Eliminar esta sesión de la agenda?")) return;
      if (await remove("appointments", id)) toast("Sesión eliminada de la agenda");
      rerender();
    },
  });
}
