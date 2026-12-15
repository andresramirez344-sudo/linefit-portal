// Agenda de evaluaciones: calendario mensual del entrenador.
import { $, esc, uid, dateISO, prettyDate, capitalize, plural, toast } from "../util.js";
import { state, ctx, prefs, savePrefs, save, remove } from "../store.js";
import {
  isTrainer,
  memberById,
  trainerById,
  currentTrainer,
  myMembers,
  evalBookingScope,
  evaluationsOf,
  needsEvaluation,
  nextEvalBooking,
  EVAL_SLOT_MINUTES,
  toMinutes,
  fromMinutes,
  trainerHoursOf,
  trainerSlotsOn,
  trainerClassAt,
  freeEvalSlots,
  nextFreeEvalSlot,
  slotStarted,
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

/** Lunes de la semana de esa fecha. */
const mondayOf = (iso) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dateISO(d);
};
const addDays = (iso, n) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dateISO(d);
};
let weekStart = mondayOf(dateISO());

const DAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const COLORS = ["#e52430", "#3b82f6", "#22a865", "#f59e0b", "#a855f7", "#14b8a6", "#ec4899", "#84cc16"];
const trainerColor = (id) => COLORS[Math.max(0, state.trainers.findIndex((t) => t.id === id)) % COLORS.length];
/** "Andrés Ramírez" → "Andrés R." */
const shortName = (name) => {
  const p = String(name || "").trim().split(/\s+/);
  return p.length > 1 ? p[0] + " " + p[1][0] + "." : p[0] || "Profesor";
};
const slotEnd = (t) => fromMinutes(toMinutes(t) + EVAL_SLOT_MINUTES);
const shortDate = (iso) => prettyDate(iso, { weekday: "short", day: "numeric", month: "short" }).replace(/[.,]/g, "");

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
  $("evalweek-trainer").addEventListener("change", (e) => {
    prefs.evalTrainer = e.target.value;
    savePrefs();
    renderWeek();
  });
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


// --- Horarios de evaluación (semana) ------------------------------------------

function weekTrainers() {
  const f = prefs.evalTrainer;
  return f && f !== "all" && trainerById(f) ? [trainerById(f)] : state.trainers;
}

function renderTrainerFilter() {
  const sel = $("evalweek-trainer");
  const value = prefs.evalTrainer && trainerById(prefs.evalTrainer) ? prefs.evalTrainer : "all";
  sel.innerHTML =
    '<option value="all">Todos</option>' +
    state.trainers
      .map((t) => '<option value="' + esc(t.id) + '"' + (t.id === value ? " selected" : "") + ">" + esc(t.name) + "</option>")
      .join("");
  sel.value = value;
}

function renderWeek() {
  renderTrainerFilter();
  const trainers = weekTrainers();
  const ids = new Set(trainers.map((t) => t.id));
  const all = trainers.length === state.trainers.length;
  const single = trainers.length === 1 && !all;
  const today = dateISO();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const bookings = state.evalBookings.filter((b) => days.includes(b.date) && (ids.has(b.trainerId) || (all && !b.trainerId)));
  const shown = days.filter(
    (d, i) => i < 6 || bookings.some((b) => b.date === d) || trainers.some((t) => trainerSlotsOn(t.id, d).length),
  );
  const rowOf = (t) => Math.floor(toMinutes(t) / EVAL_SLOT_MINUTES) * EVAL_SLOT_MINUTES;
  const minutes = new Set();
  for (const d of shown) for (const t of trainers) for (const x of trainerSlotsOn(t.id, d)) minutes.add(rowOf(x));
  for (const b of bookings) minutes.add(rowOf(b.time));

  const end = addDays(weekStart, 6);
  const range =
    "Semana del " + Number(weekStart.slice(-2)) + (weekStart.slice(5, 7) === end.slice(5, 7) ? "" : " de " + prettyDate(weekStart, { month: "long" })) +
    " al " + prettyDate(end, { day: "numeric", month: "long" });
  let free = 0;
  for (const d of shown) for (const t of trainers) free += freeEvalSlots(t.id, d).length;
  const pending = bookings.filter((b) => b.status === "programada").length;
  $("evalweek-sub").textContent =
    range + " · " + plural(free, "hora libre", "horas libres") + " · " + plural(pending, "agendada", "agendadas");

  const grid = $("evalweek-grid");
  if (!minutes.size) {
    grid.style.gridTemplateColumns = "";
    grid.innerHTML =
      '<div class="empty-card evw-empty"><p class="empty">' +
      (single ? esc(trainers[0].name) + " aún no marca" : "Aún no hay") +
      " horas de evaluación. Toca <b>🕒 Editar horario</b> para marcar las horas en que se atiende.</p></div>";
    return;
  }
  const lo = Math.min(...minutes);
  const hi = Math.max(...minutes);
  grid.style.gridTemplateColumns = "58px repeat(" + shown.length + ", minmax(132px, 1fr))";
  let html = '<div class="evw-head evw-corner"></div>';
  for (const d of shown) {
    const i = days.indexOf(d);
    html +=
      '<div class="evw-head' + (d === today ? " is-today" : "") + '"><b>' + DAY_SHORT[i].toUpperCase() + "</b> " +
      d.slice(8, 10) + "/" + d.slice(5, 7) + "</div>";
  }
  for (let m = lo; m <= hi; m += EVAL_SLOT_MINUTES) {
    const time = fromMinutes(m);
    html += '<div class="evw-time"><b>' + time + "</b><small>" + fromMinutes(m + EVAL_SLOT_MINUTES - 1) + "</small></div>";
    for (const d of shown) {
      const here = bookings.filter((b) => b.date === d && rowOf(b.time) === m);
      const items = here.map((b) => {
        const member = memberById(b.memberId);
        const coach = trainerById(b.trainerId);
        const act = b.status === "programada" ? 'data-act="eval-book-edit" data-id="' + esc(b.id) + '"' : 'data-act="evalcal-day" data-id="' + d + '"';
        const label = (STATUS[b.status] || STATUS.programada).label;
        return (
          '<button type="button" class="evw-booking status-' + esc(b.status) + '" ' + act + ' style="--c:' + trainerColor(b.trainerId) +
          '" aria-label="' + esc(label + ": " + (member?.name || "Socio") + ", " + b.time + (coach ? ", con " + coach.name : "")) + '"><b>' +
          esc(member?.name || "Socio") + "</b><small>" + (b.time !== time ? esc(b.time) + " · " : "") +
          (single ? label : "Prof: " + esc(shortName(coach?.name))) + "</small></button>"
        );
      });
      let open = 0;
      for (const t of trainers) {
        if (!trainerSlotsOn(t.id, d).includes(time) || here.some((b) => b.trainerId === t.id && b.status === "programada")) continue;
        const name = single ? "Libre" : shortName(t.name);
        const cls = trainerClassAt(t.id, d, time);
        if (cls) {
          items.push('<span class="evw-slot is-busy" style="--c:' + trainerColor(t.id) + '"><i></i>' + esc(name) + " · " + esc(cls.name) + "</span>");
        } else if (slotStarted(d, time)) {
          items.push('<span class="evw-slot is-past" style="--c:' + trainerColor(t.id) + '"><i></i>' + esc(name) + "</span>");
        } else {
          open++;
          items.push(
            '<button type="button" class="evw-slot" data-act="eval-book-slot" data-id="' + esc(t.id + "|" + d + "|" + time) +
              '" style="--c:' + trainerColor(t.id) + '" aria-label="' + esc("Agendar con " + t.name + ", " + prettyDate(d) + " a las " + time) +
              '"><i></i>' + esc(name) + "</button>",
          );
        }
      }
      html +=
        '<div class="evw-cell' + (items.length ? "" : " is-empty") + (open ? " has-free" : "") + (here.length ? " has-booking" : "") + '">' +
        items.join("") + "</div>";
    }
  }
  grid.innerHTML = html;
}

// --- Editar el horario de un profesor ---------------------------------------

const HOUR_FROM = 7 * 60;
const HOUR_TO = 22 * 60;
const hourBlocks = () => {
  const out = [];
  for (let m = HOUR_FROM; m < HOUR_TO; m += EVAL_SLOT_MINUTES) out.push(fromMinutes(m));
  return out;
};

function hoursModal(trainerId = ctx.trainerId) {
  const me = currentTrainer();
  const admin = !!me?.isAdmin;
  if (!admin) trainerId = ctx.trainerId;
  const trainer = trainerById(trainerId);
  if (!trainer) return toast("No encontramos al profesor");
  const record = trainerHoursOf(trainerId);
  const picked = Array.from({ length: 7 }, (_, d) => new Set(record?.slots?.[d] || []));
  const blocks = hourBlocks();
  const timeOptions = (list, value) => list.map((t) => '<option value="' + t + '"' + (t === value ? " selected" : "") + ">" + t + "</option>").join("");
  const ends = blocks.map((t) => slotEnd(t));

  const form = openModal(
    admin && trainerId !== ctx.trainerId ? "Horario de " + trainer.name : "Mi horario de evaluaciones",
    (admin
      ? field(
          "Profesor",
          '<select id="f-hours-trainer">' +
            state.trainers.map((t) => '<option value="' + esc(t.id) + '"' + (t.id === trainerId ? " selected" : "") + ">" + esc(t.name) + "</option>").join("") +
            "</select>",
          "Como administrador puedes editar el horario de cualquier profesor.",
        )
      : "") +
      '<p class="field-hint hours-intro">Marca las horas en que atiendes evaluaciones. Cada bloque dura 30 minutos. ' +
      "Los socios solo se podrán agendar en estas horas.</p>" +
      '<fieldset class="hours-quick"><legend>Marcar varias horas de una vez</legend>' +
      '<div class="hours-days" role="group" aria-label="Días">' +
      DAY_SHORT.map((d, i) => '<button type="button" class="chip" data-qday="' + i + '" aria-pressed="' + (i < 5) + '">' + d + "</button>").join("") +
      "</div>" +
      '<div class="row hours-range">' +
      '<label>Desde<select id="f-q-from">' + timeOptions(blocks, "09:00") + "</select></label>" +
      '<label>Hasta<select id="f-q-to">' + timeOptions(ends, "13:00") + "</select></label>" +
      "</div>" +
      '<div class="row hours-quick-actions"><button type="button" class="btn light small" data-qmark="1">＋ Marcar</button>' +
      '<button type="button" class="btn light small" data-qmark="0">－ Quitar</button></div>' +
      "</fieldset>" +
      '<div class="hours-head"><b>Toca cada bloque para marcarlo o quitarlo</b><span class="pill" id="hours-count"></span></div>' +
      '<div class="hours-grid" role="grid" aria-label="Horario semanal">' +
      '<span class="hours-corner"></span>' +
      DAY_SHORT.map((d) => '<span class="hours-day">' + d + "</span>").join("") +
      blocks
        .map(
          (t) =>
            '<span class="hours-time">' + t + "</span>" +
            DAY_SHORT.map(
              (d, i) =>
                '<button type="button" class="hours-cell" data-d="' + i + '" data-t="' + t + '" aria-pressed="' + picked[i].has(t) +
                '" aria-label="' + d + " " + t + '"></button>',
            ).join(""),
        )
        .join("") +
      "</div>" +
      '<button class="btn" type="submit">Guardar horario</button>',
    async () => {
      const slots = {};
      picked.forEach((set, d) => {
        if (set.size) slots[d] = [...set].sort();
      });
      const obj = { ...(record || { id: uid(), trainerId }), trainerId, slots };
      if (!(await save("trainerHours", obj))) return false;
      rerender();
      toast("Horario de " + (trainerId === ctx.trainerId ? "evaluaciones guardado" : trainer.name + " guardado"));
    },
  );

  const paintCount = () => {
    const n = picked.reduce((a, set) => a + set.size, 0);
    form.querySelector("#hours-count").textContent = n ? formatHours(n) + " por semana" : "Sin horas marcadas";
  };
  const paintCell = (d, t) => {
    const cell = form.querySelector('.hours-cell[data-d="' + d + '"][data-t="' + t + '"]');
    if (cell) cell.setAttribute("aria-pressed", String(picked[d].has(t)));
  };
  paintCount();
  form.querySelector("#f-hours-trainer")?.addEventListener("change", (e) => hoursModal(e.target.value));
  form.addEventListener("click", (e) => {
    const cell = e.target.closest(".hours-cell");
    if (cell) {
      const d = Number(cell.dataset.d);
      const t = cell.dataset.t;
      if (picked[d].has(t)) picked[d].delete(t);
      else picked[d].add(t);
      paintCell(d, t);
      paintCount();
      return;
    }
    const day = e.target.closest("[data-qday]");
    if (day) {
      day.setAttribute("aria-pressed", String(day.getAttribute("aria-pressed") !== "true"));
      return;
    }
    const mark = e.target.closest("[data-qmark]");
    if (mark) {
      const on = mark.dataset.qmark === "1";
      const from = toMinutes(form.querySelector("#f-q-from").value);
      const to = toMinutes(form.querySelector("#f-q-to").value);
      const days = [...form.querySelectorAll('[data-qday][aria-pressed="true"]')].map((b) => Number(b.dataset.qday));
      const msg = form.querySelector(".hours-quick .form-error");
      msg?.remove();
      const fail = (text) => {
        const p = document.createElement("p");
        p.className = "form-error";
        p.setAttribute("role", "alert");
        p.textContent = text;
        form.querySelector(".hours-quick").append(p);
      };
      if (!days.length) return fail("Elige al menos un día.");
      if (to <= from) return fail("La hora «hasta» debe ser después de «desde».");
      for (const d of days)
        for (let m = from; m < to; m += EVAL_SLOT_MINUTES) {
          const t = fromMinutes(m);
          if (on) picked[d].add(t);
          else picked[d].delete(t);
          paintCell(d, t);
        }
      paintCount();
    }
  });
}

/** 5 bloques → "2 h 30 min". */
const formatHours = (blocks) => {
  const min = blocks * EVAL_SLOT_MINUTES;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return (h ? h + " h" : "") + (h && m ? " " : "") + (m ? m + " min" : "");
};

function render() {
  if (!isTrainer()) return;
  renderTabs();
  renderWeek();
  const bookings = evalBookingScope();
  renderCalendar(bookings);
  renderDay(bookings);
  renderPending();
}

function bookingModal(record = null, memberId = null, preset = null) {
  const roster = myMembers().filter((m) => m.active || m.id === record?.memberId);
  const others = state.members.filter((m) => m.active && !roster.includes(m) && (preset || m.id === memberId));
  const people = [...roster, ...others];
  if (!people.length) return toast("Primero agrega socios para agendar evaluaciones");
  if (!state.trainers.length) return toast("Primero agrega profesores");
  const selected = record?.memberId || memberId || people[0].id;
  const isNew = !record;
  const today = dateISO();
  const defaultDate = selectedDate >= today ? selectedDate : today;
  const reschedule = record?.status === "ausente";
  const coach =
    preset?.trainerId ||
    record?.trainerId ||
    [ctx.trainerId, memberById(selected)?.trainerId].find((id) => id && trainerHoursOf(id)) ||
    ctx.trainerId ||
    state.trainers[0].id;
  const startDate = preset?.date || (record && !reschedule ? record.date : defaultDate);
  const keepTime = (t, d) => (record && !reschedule && record.trainerId === t && record.date === d ? record.time : null);
  const slotsFor = (t, d) => {
    if (!t || !d) return [];
    const free = freeEvalSlots(t, d, record?.id);
    const keep = keepTime(t, d);
    return keep && !free.includes(keep) ? [...free, keep].sort() : free;
  };

  const form = openModal(
    reschedule ? "Reagendar evaluación" : record ? "Editar evaluación agendada" : "Agendar evaluación",
    field(
      "Socio",
      '<select id="f-member" required>' +
        people.map((m) => '<option value="' + esc(m.id) + '"' + (m.id === selected ? " selected" : "") + ">" + esc(m.name) + "</option>").join("") +
        "</select>",
    ) +
      field(
        "Profesor",
        '<select id="f-trainer" required>' +
          state.trainers.map((t) => '<option value="' + esc(t.id) + '"' + (t.id === coach ? " selected" : "") + ">" + esc(t.name) + "</option>").join("") +
          "</select>",
      ) +
      '<div class="row form-row">' +
      field("Fecha", '<input id="f-date" type="date" required min="' + today + '" value="' + esc(startDate) + '">') +
      field("Hora", '<select id="f-time" required></select>') +
      "</div>" +
      '<p class="field-hint slot-hint" id="f-slot-hint" aria-live="polite"></p>' +
      field("Lugar", '<input id="f-place" value="' + esc(record?.place ?? "Sala de evaluación") + '" placeholder="Ej. Sala de evaluación">') +
      field("Nota (opcional)", '<input id="f-note" maxlength="140" value="' + esc(record?.note || "") + '" placeholder="Ej. Venir en ayunas, sin entrenar antes">',
        "El socio ve esta nota en su sección InBody.") +
      '<button class="btn" type="submit">' + (isNew ? "Agendar evaluación" : "Guardar cambios") + "</button>",
    async (f) => {
      const v = (id) => f.querySelector("#" + id).value.trim();
      const date = v("f-date");
      const time = v("f-time");
      const member = v("f-member");
      const trainerId = v("f-trainer");
      if (!date) return invalid(f, "f-date", "Elige una fecha.");
      if (date < today && (isNew || date !== record.date || reschedule))
        return invalid(f, "f-date", "Elige una fecha desde hoy en adelante.");
      if (!time || !slotsFor(trainerId, date).includes(time))
        return invalid(f, "f-time", "Elige una de las horas libres de " + (trainerById(trainerId)?.name || "el profesor") + ".");
      const other = state.evalBookings.find(
        (b) => b.id !== record?.id && b.memberId === member && b.status === "programada" && b.date >= today,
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
      weekStart = mondayOf(date);
      rerender();
      toast(isNew ? "Evaluación agendada" : "Evaluación actualizada");
    },
  );

  const fillTimes = (want) => {
    const t = form.querySelector("#f-trainer").value;
    const d = form.querySelector("#f-date").value;
    const list = slotsFor(t, d);
    const sel = form.querySelector("#f-time");
    const hint = form.querySelector("#f-slot-hint");
    const name = trainerById(t)?.name || "El profesor";
    sel.innerHTML = list.length
      ? list.map((x) => '<option value="' + x + '"' + (x === want ? " selected" : "") + ">" + x + " – " + slotEnd(x) + "</option>").join("")
      : '<option value="">Sin horas libres</option>';
    sel.removeAttribute("aria-invalid");
    if (list.length) {
      hint.textContent = name + " tiene " + plural(list.length, "hora libre", "horas libres") + " este día.";
      return;
    }
    if (!trainerHoursOf(t) || !Object.values(trainerHoursOf(t).slots || {}).some((x) => x.length)) {
      hint.innerHTML = esc(name) + " aún no marca su horario de evaluaciones. Puedes marcarlo en <b>🕒 Editar horario</b>.";
      return;
    }
    const next = nextFreeEvalSlot(t, d && d > today ? d : today, record?.id);
    hint.innerHTML = next
      ? esc(name) + " no tiene horas libres este día. Próxima: " +
        '<button type="button" class="link" data-next-slot="' + next.date + "|" + next.time + '">' +
        esc(capitalize(shortDate(next.date)) + " · " + next.time) + "</button>"
      : esc(name) + " no tiene horas libres en las próximas 8 semanas.";
  };
  fillTimes(preset?.time || keepTime(coach, startDate) || record?.time);
  form.querySelector("#f-trainer").addEventListener("change", () => fillTimes(form.querySelector("#f-time").value));
  form.querySelector("#f-date").addEventListener("change", () => fillTimes(form.querySelector("#f-time").value));
  form.querySelector("#f-slot-hint").addEventListener("click", (e) => {
    const b = e.target.closest("[data-next-slot]");
    if (!b) return;
    const [d, t] = b.dataset.nextSlot.split("|");
    form.querySelector("#f-date").value = d;
    fillTimes(t);
  });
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
    "eval-book-slot": (b, id) => {
      const [trainerId, date, time] = String(id).split("|");
      bookingModal(null, null, { trainerId, date, time });
    },
    "eval-hours": () => hoursModal(ctx.trainerId),
    "evalweek-shift": (b, n) => {
      weekStart = addDays(weekStart, 7 * Number(n));
      renderWeek();
    },
    "evalweek-today": () => {
      weekStart = mondayOf(dateISO());
      renderWeek();
    },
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
  $("evalweek-trainer").addEventListener("change", (e) => {
    prefs.evalTrainer = e.target.value;
    savePrefs();
    renderWeek();
  });
  document.querySelectorAll("[data-plan-tab]").forEach((t) =>
    t.addEventListener("click", () => {
      prefs.planTab = t.dataset.planTab;
      savePrefs();
      renderTabs();
    }),
  );
}
