// Agenda de evaluaciones: calendario mensual del entrenador.
import { $, esc, uid, dateISO, prettyDate, capitalize, plural, toast } from "../util.js";
import { state, ctx, prefs, savePrefs, save, remove } from "../store.js";
import {
  isTrainer,
  memberById,
  trainerById,
  myMembers,
  evalBookingScope,
  evaluationsOf,
  needsEvaluation,
  nextEvalBooking,
} from "../data.js";
import { actions, registerView, rerender, go } from "../app.js";
import { openModal, field, invalid } from "../modal.js";
import { evaluationModal } from "./evaluations.js";

const STATUS = {
  programada: { label: "Agendada", pill: "pill blue" },
  realizada: { label: "Realizada", pill: "pill" },
  ausente: { label: "No asistió", pill: "pill red" },
};
const WEEKDAYS = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];

let selectedDate = dateISO();
let monthStart = selectedDate.slice(0, 8) + "01";

const monthLabel = (iso) =>
  capitalize(new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" }).format(new Date(iso + "T12:00:00")));

function shiftMonth(n) {
  const d = new Date(monthStart + "T12:00:00");
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  monthStart = dateISO(d);
}

/** Días que muestra el calendario: semanas completas de lunes a domingo. */
function calendarDays() {
  const first = new Date(monthStart + "T12:00:00");
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12);
  const end = new Date(last);
  end.setDate(last.getDate() + (6 - ((last.getDay() + 6) % 7)));
  const days = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) days.push(dateISO(d));
  return days;
}

const byTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);

function renderTabs() {
  const tab = prefs.planTab === "evaluaciones" ? "evaluaciones" : "sesiones";
  $("page-plan").dataset.planTab = tab;
  document.querySelectorAll("[data-plan-tab]").forEach((t) => {
    const on = t.dataset.planTab === tab;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", String(on));
  });
}

function renderCalendar(bookings) {
  const today = dateISO();
  const month = monthStart.slice(0, 7);
  const inMonth = bookings.filter((b) => b.date.startsWith(month));
  $("evalcal-month").textContent = monthLabel(monthStart);
  $("evalcal-sub").textContent = inMonth.length
    ? plural(inMonth.length, "evaluación", "evaluaciones") + " · " +
      plural(inMonth.filter((b) => b.status === "programada").length, "pendiente", "pendientes")
    : "Sin evaluaciones este mes";
  $("evalcal-grid").innerHTML =
    WEEKDAYS.map((d) => '<span class="calendar-weekday" role="columnheader">' + d + "</span>").join("") +
    calendarDays()
      .map((d) => {
        const items = bookings.filter((b) => b.date === d).sort(byTime);
        const cls = ["calendar-day"];
        if (!d.startsWith(month)) cls.push("outside");
        if (d === today) cls.push("is-today");
        if (d === selectedDate) cls.push("selected");
        if (items.length) cls.push("has-items");
        const dots = items
          .slice(0, 3)
          .map((b) => '<i class="dot ' + esc(b.status) + '"></i>')
          .join("");
        const more = items.length > 3 ? "<em>+" + (items.length - 3) + "</em>" : "";
        const label = prettyDate(d) + ": " + (items.length ? plural(items.length, "evaluación", "evaluaciones") : "sin evaluaciones");
        return (
          '<button type="button" class="' + cls.join(" ") + '" data-act="evalcal-day" data-id="' + d +
          '" aria-pressed="' + (d === selectedDate) + '" aria-label="' + esc(label) + '"><b>' + Number(d.slice(-2)) +
          '</b><span class="dots">' + dots + more + "</span></button>"
        );
      })
      .join("");
}

function bookingItem(b) {
  const member = memberById(b.memberId);
  const coach = trainerById(b.trainerId);
  const status = STATUS[b.status] || STATUS.programada;
  const past = b.date <= dateISO();
  const buttons = [];
  if (b.status === "programada") {
    if (past) {
      buttons.push('<button class="link" data-act="eval-book-result" data-id="' + esc(b.id) + '">Registrar resultado</button>');
      buttons.push('<button class="link" data-act="eval-book-absent" data-id="' + esc(b.id) + '">No asistió</button>');
    }
    buttons.push('<button class="link" data-act="eval-book-edit" data-id="' + esc(b.id) + '">Editar</button>');
  } else if (b.status === "ausente") {
    buttons.push('<button class="link" data-act="eval-book-edit" data-id="' + esc(b.id) + '">Reagendar</button>');
  }
  buttons.push('<button class="link danger" data-act="eval-book-delete" data-id="' + esc(b.id) + '">Eliminar</button>');
  const detail = [b.place || "Linefit", coach && coach.id !== ctx.trainerId ? "con " + coach.name : "", b.note].filter(Boolean).join(" · ");
  return (
    '<div class="planitem eval-item status-' + esc(b.status) + '"><div><b>' + esc(member?.name || "Socio") +
    "</b><small>" + esc(detail) + '</small></div><div class="row eval-item-actions"><span class="time">' + esc(b.time) +
    '</span><span class="' + status.pill + '">' + status.label + "</span>" + buttons.join("") + "</div></div>"
  );
}

function renderDay(bookings) {
  const items = bookings.filter((b) => b.date === selectedDate).sort(byTime);
  $("evalday-title").textContent = selectedDate === dateISO() ? "Evaluaciones de hoy" : "Evaluaciones del día";
  $("evalday-date").textContent = capitalize(prettyDate(selectedDate));
  $("evalday-count").textContent = plural(items.length, "evaluación", "evaluaciones");
  $("evalday-list").innerHTML = items.length
    ? items.map(bookingItem).join("")
    : '<div class="empty-card"><p class="empty">No hay evaluaciones agendadas para este día.</p>' +
      '<button class="btn light" data-act="eval-book-new">＋ Agendar en este día</button></div>';
}

function renderPending() {
  const pending = myMembers().filter((m) => m.active && needsEvaluation(m.id) && !nextEvalBooking(m.id));
  $("evalpending-list").innerHTML = pending.length
    ? pending
        .map((m) => {
          const last = evaluationsOf(m.id)[0];
          return (
            '<div class="planitem"><div><b>' + esc(m.name) + "</b><small>" +
            (last ? "Última evaluación: " + prettyDate(last.date, { day: "numeric", month: "long" }) : "Aún no tiene evaluaciones") +
            '</small></div><button class="btn light" data-act="eval-book-new" data-id="' + esc(m.id) + '">Agendar</button></div>'
          );
        })
        .join("")
    : '<p class="empty">Todos tus socios activos están al día o ya tienen hora. 👌</p>';
}

function render() {
  if (!isTrainer()) return;
  renderTabs();
  const bookings = evalBookingScope();
  renderCalendar(bookings);
  renderDay(bookings);
  renderPending();
}

function bookingModal(record = null, memberId = null) {
  const roster = myMembers().filter((m) => m.active || m.id === record?.memberId);
  if (!roster.length) return toast("Primero agrega socios para agendar evaluaciones");
  const selected = record?.memberId || memberId || roster[0].id;
  const isNew = !record;
  const defaultDate = selectedDate >= dateISO() ? selectedDate : dateISO();
  openModal(
    record?.status === "ausente" ? "Reagendar evaluación" : record ? "Editar evaluación agendada" : "Agendar evaluación",
    field(
      "Socio",
      '<select id="f-member" required>' +
        roster.map((m) => '<option value="' + esc(m.id) + '"' + (m.id === selected ? " selected" : "") + ">" + esc(m.name) + "</option>").join("") +
        "</select>",
    ) +
      '<div class="row form-row">' +
      field(
        "Fecha",
        '<input id="f-date" type="date" required min="' + dateISO() + '" value="' +
          esc(record && record.status !== "ausente" ? record.date : defaultDate) + '">',
      ) +
      field("Hora", '<input id="f-time" type="time" required step="900" value="' + esc(record?.time || "10:00") + '">') +
      "</div>" +
      field("Lugar", '<input id="f-place" value="' + esc(record?.place ?? "Sala de evaluación") + '" placeholder="Ej. Sala de evaluación">') +
      field("Nota (opcional)", '<input id="f-note" maxlength="140" value="' + esc(record?.note || "") + '" placeholder="Ej. Venir en ayunas, sin entrenar antes">',
        "El socio ve esta nota en su sección InBody.") +
      '<button class="btn" type="submit">' + (isNew ? "Agendar evaluación" : "Guardar cambios") + "</button>",
    async (f) => {
      const v = (id) => f.querySelector("#" + id).value.trim();
      const date = v("f-date");
      const time = v("f-time");
      const member = v("f-member");
      if (!date) return invalid(f, "f-date", "Elige una fecha.");
      if (date < dateISO() && (isNew || date !== record.date || record.status === "ausente"))
        return invalid(f, "f-date", "Elige una fecha desde hoy en adelante.");
      if (!time) return invalid(f, "f-time", "Elige una hora.");
      const trainerId = record?.trainerId || ctx.trainerId;
      const clash = state.evalBookings.find(
        (b) => b.id !== record?.id && b.status === "programada" && b.trainerId === trainerId && b.date === date && b.time === time,
      );
      if (clash) return invalid(f, "f-time", "Ya hay una evaluación a esa hora (" + (memberById(clash.memberId)?.name || "otro socio") + ").");
      const other = state.evalBookings.find(
        (b) => b.id !== record?.id && b.memberId === member && b.status === "programada" && b.date >= dateISO(),
      );
      if (other)
        return invalid(f, "f-member", (memberById(member)?.name || "El socio") + " ya tiene una evaluación el " +
          prettyDate(other.date, { day: "numeric", month: "long" }) + " a las " + other.time + ".");
      const obj = {
        ...(record || { id: uid(), createdAt: Date.now() }),
        memberId: member,
        trainerId,
        date,
        time,
        place: v("f-place"),
        note: v("f-note"),
        status: "programada",
        evaluationId: null,
      };
      if (!(await save("evalBookings", obj))) return false;
      selectedDate = date;
      monthStart = date.slice(0, 8) + "01";
      rerender();
      toast(isNew ? "Evaluación agendada" : "Evaluación actualizada");
    },
  );
}

const findBooking = (id) => state.evalBookings.find((b) => b.id === id);

export function initEvalAgenda() {
  registerView(render);
  Object.assign(actions, {
    "evalcal-day": (b, date) => {
      selectedDate = date;
      if (!date.startsWith(monthStart.slice(0, 7))) monthStart = date.slice(0, 8) + "01";
      render();
    },
    "evalcal-shift": (b, n) => {
      shiftMonth(Number(n));
      render();
    },
    "evalcal-today": () => {
      selectedDate = dateISO();
      monthStart = selectedDate.slice(0, 8) + "01";
      render();
    },
    "eval-book-new": (b, memberId) => bookingModal(null, memberId || null),
    "eval-book-edit": (b, id) => bookingModal(findBooking(id)),
    "eval-book-delete": async (b, id) => {
      if (!confirm("¿Eliminar esta evaluación de la agenda?")) return;
      if (await remove("evalBookings", id)) toast("Evaluación eliminada de la agenda");
      rerender();
    },
    "eval-book-absent": async (b, id) => {
      const booking = findBooking(id);
      if (!booking) return;
      if (await save("evalBookings", { ...booking, status: "ausente" })) toast("Marcada como no asistió");
      rerender();
    },
    "eval-book-result": (b, id) => {
      const booking = findBooking(id);
      if (!booking) return;
      evaluationModal(null, {
        memberId: booking.memberId,
        date: booking.date,
        onSaved: (ev) => save("evalBookings", { ...findBooking(id), status: "realizada", evaluationId: ev.id }),
      });
    },
    "open-eval-agenda": () => {
      prefs.planTab = "evaluaciones";
      savePrefs();
      go("plan");
      rerender();
    },
  });
  document.querySelectorAll("[data-plan-tab]").forEach((t) =>
    t.addEventListener("click", () => {
      prefs.planTab = t.dataset.planTab;
      savePrefs();
      renderTabs();
    }),
  );
}
