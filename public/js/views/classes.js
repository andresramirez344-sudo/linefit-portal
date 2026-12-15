// Clases grupales: horario semanal, cupos y reservas.
import { $, esc, uid, dateISO, weekStartISO, prettyDate, capitalize, plural, toast } from "../util.js";
import { state, ctx, save, saveMany, insertMany, bookClass, cancelClassBooking, removeClass } from "../store.js";
import { GYM_SCHEDULE, CLASS_TYPES } from "../schedule.js";
import {
  isTrainer,
  isMember,
  currentMember,
  memberById,
  trainerById,
  classById,
  bookingsOfClass,
  myClassBooking,
  spotsLeft,
  classStart,
  classEnd,
  classStarted,
  myUpcomingClasses,
} from "../data.js";
import { actions, registerView, rerender } from "../app.js";
import { openModal, closeModal, field, invalid } from "../modal.js";

const CLASS_NAMES = [...Object.keys(CLASS_TYPES), "Funcional", "Pilates", "Core", "Movilidad"];
const WEEKDAYS = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];

let selectedDate = dateISO();

const plusDays = (iso, n) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dateISO(d);
};

const byStart = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
const endTime = (c) => classEnd(c).toTimeString().slice(0, 5);
const shortDate = (iso) => prettyDate(iso, { weekday: "short", day: "numeric", month: "short" });

function renderWeek() {
  const start = weekStartISO(new Date(selectedDate + "T12:00:00"));
  const days = Array.from({ length: 7 }, (_, i) => plusDays(start, i));
  const today = dateISO();
  $("classes-week-title").textContent = days.includes(today) ? "Semana actual" : "Semana del " + prettyDate(days[0], { day: "numeric", month: "long" });
  $("classes-month").textContent = capitalize(new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" }).format(new Date(days[0] + "T12:00:00")));
  $("classes-dayrow").innerHTML = days
    .map((d, i) => {
      const list = state.groupClasses.filter((c) => c.date === d);
      const mine = isMember() && list.some((c) => myClassBooking(c.id));
      const cls = ["day", d === selectedDate ? "today" : list.length ? "done" : "", mine ? "has-booking" : ""].join(" ");
      return (
        '<button type="button" class="' + cls + '" data-act="classes-day" data-id="' + d + '" aria-pressed="' + (d === selectedDate) +
        '"><span>' + WEEKDAYS[i] + "</span><b>" + d.slice(-2) + "</b>" + plural(list.length, "clase", "clases") + "</button>"
      );
    })
    .join("");
}

function memberButtons(c) {
  const booking = myClassBooking(c.id);
  if (classEnd(c).getTime() <= Date.now()) return '<span class="pill neutral">Finalizada</span>';
  if (booking) {
    return (
      '<span class="pill">✓ Reservada</span>' +
      (classStarted(c) ? "" : '<button class="btn light" data-act="class-cancel" data-id="' + esc(c.id) + '">Cancelar reserva</button>')
    );
  }
  if (classStarted(c)) return '<span class="pill neutral">En curso</span>';
  if (!spotsLeft(c)) return '<span class="pill red">Sin cupos</span>';
  return '<button class="btn" data-act="class-book" data-id="' + esc(c.id) + '">Reservar</button>';
}

function trainerButtons(c) {
  const n = bookingsOfClass(c.id).length;
  return (
    '<button class="btn light" data-act="class-attendees" data-id="' + esc(c.id) + '">Asistentes (' + n + ")</button>" +
    '<button class="link" data-act="class-edit" data-id="' + esc(c.id) + '">Editar</button>' +
    '<button class="link danger" data-act="class-delete" data-id="' + esc(c.id) + '">Eliminar</button>'
  );
}

function classCard(c) {
  const coach = trainerById(c.trainerId);
  const capacity = Number(c.capacity || 0);
  const booked = Math.min(capacity, Number(c.booked || 0));
  const pct = capacity ? Math.round((booked / capacity) * 100) : 0;
  const left = spotsLeft(c);
  const ended = classEnd(c).getTime() <= Date.now();
  const flags = [ended ? "is-past" : "", isMember() && myClassBooking(c.id) ? "is-booked" : "", !left ? "is-full" : ""].join(" ");
  return (
    '<article class="class-card ' + flags + '"><div class="class-time"><b>' + esc(c.time) + "</b><small>" + esc(endTime(c)) +
    "</small></div>" +
    '<div class="class-info"><h3>' + esc(c.name) + "</h3><small>" +
    esc([c.place || "Linefit", coach ? "con " + coach.name : "", c.duration + " min"].filter(Boolean).join(" · ")) + "</small>" +
    (c.description ? '<p class="class-description">' + esc(c.description) + "</p>" : "") +
    '<div class="capacity" title="' + booked + " de " + capacity + ' cupos ocupados"><div class="bar"><i style="width:' + pct + '%"></i></div><span>' +
    (left ? plural(left, "cupo libre", "cupos libres") : "Clase llena") + " · " + booked + "/" + capacity + "</span></div></div>" +
    '<div class="class-actions">' + (isTrainer() ? trainerButtons(c) : memberButtons(c)) + "</div></article>"
  );
}

function renderDay() {
  const items = state.groupClasses.filter((c) => c.date === selectedDate).sort(byStart);
  $("classes-day-title").textContent = selectedDate === dateISO() ? "Clases de hoy" : "Clases del día";
  $("classes-day-date").textContent = capitalize(prettyDate(selectedDate));
  $("classes-day-count").textContent = plural(items.length, "clase", "clases");
  $("classes-list").innerHTML = items.length
    ? items.map(classCard).join("")
    : '<p class="empty">' + (isTrainer() ? "No hay clases este día. Crea una con “＋ Nueva clase”." : "No hay clases programadas este día.") + "</p>";
}

function renderMine() {
  if (!isMember()) return;
  const list = myUpcomingClasses();
  $("my-classes").innerHTML = list.length
    ? list
        .map(
          ({ cls }) =>
            '<div class="planitem"><div><b>' + esc(cls.name) + "</b><small>" + esc(capitalize(shortDate(cls.date)) + " · " + (cls.place || "Linefit")) +
            '</small></div><div class="row"><span class="time">' + esc(cls.time) + "</span>" +
            (classStarted(cls) ? '<span class="pill neutral">En curso</span>' : '<button class="link danger" data-act="class-cancel" data-id="' + esc(cls.id) + '">Cancelar</button>') +
            "</div></div>",
        )
        .join("")
    : '<p class="empty">Aún no tienes clases reservadas. Elige un día y reserva tu cupo.</p>';
}

function render() {
  $("classes-description").textContent = isTrainer()
    ? "Programa las clases grupales del gimnasio y revisa quién reservó."
    : "Revisa el horario de la semana y reserva tu cupo.";
  renderWeek();
  renderDay();
  renderMine();
}

function classModal(record = null) {
  const trainers = state.trainers;
  const isNew = !record;
  const booked = Number(record?.booked || 0);
  openModal(
    isNew ? "Nueva clase grupal" : "Editar clase",
    field(
      "Clase",
      '<input id="f-name" required maxlength="40" list="class-names" value="' + esc(record?.name || "") + '" placeholder="Ej. Funcional">' +
        '<datalist id="class-names">' + CLASS_NAMES.map((n) => '<option value="' + n + '">').join("") + "</datalist>",
    ) +
      field(
        "Entrenador a cargo",
        '<select id="f-trainer">' +
          trainers
            .map((t) => '<option value="' + esc(t.id) + '"' + (t.id === (record?.trainerId || ctx.trainerId) ? " selected" : "") + ">" + esc(t.name) + "</option>")
            .join("") +
          "</select>",
      ) +
      '<div class="row form-row">' +
      field("Fecha", '<input id="f-date" type="date" required ' + (isNew ? 'min="' + dateISO() + '" ' : "") + 'value="' + esc(record?.date || (selectedDate >= dateISO() ? selectedDate : dateISO())) + '">') +
      field("Hora", '<input id="f-time" type="time" required step="300" value="' + esc(record?.time || "19:00") + '">') +
      "</div>" +
      '<div class="row form-row">' +
      field("Duración (min)", '<input id="f-duration" type="number" inputmode="numeric" required min="10" max="240" step="5" value="' + esc(record?.duration || 45) + '">') +
      field(
        "Cupos",
        '<input id="f-capacity" type="number" inputmode="numeric" required min="' + Math.max(1, booked) + '" max="200" value="' + esc(record?.capacity || 15) + '">',
        booked ? plural(booked, "reserva hecha", "reservas hechas") : "",
      ) +
      "</div>" +
      field("Sala", '<input id="f-place" maxlength="40" value="' + esc(record?.place || "") + '" placeholder="Ej. Sala funcional">') +
      field("Descripción (opcional)", '<input id="f-description" maxlength="140" value="' + esc(record?.description || "") + '" placeholder="Ej. Trae toalla y botella de agua">') +
      (isNew
        ? field(
            "Repetir",
            '<select id="f-repeat"><option value="1">Solo esta vez</option><option value="4">Cada semana, por 4 semanas</option>' +
              '<option value="8">Cada semana, por 8 semanas</option><option value="12">Cada semana, por 12 semanas</option></select>',
          )
        : "") +
      '<button class="btn" type="submit">' + (isNew ? "Crear clase" : "Guardar cambios") + "</button>",
    async (f) => {
      const v = (id) => f.querySelector("#" + id).value.trim();
      if (!v("f-name")) return invalid(f, "f-name", "Escribe el nombre de la clase.");
      if (!v("f-date")) return invalid(f, "f-date", "Elige una fecha.");
      if (isNew && v("f-date") < dateISO()) return invalid(f, "f-date", "Elige una fecha desde hoy en adelante.");
      if (!v("f-time")) return invalid(f, "f-time", "Elige una hora.");
      const duration = Number(v("f-duration"));
      if (!(duration >= 10 && duration <= 240)) return invalid(f, "f-duration", "La duración debe estar entre 10 y 240 minutos.");
      const capacity = Number(v("f-capacity"));
      if (!(Number.isInteger(capacity) && capacity >= 1 && capacity <= 200)) return invalid(f, "f-capacity", "Los cupos deben estar entre 1 y 200.");
      if (capacity < booked) return invalid(f, "f-capacity", "Ya hay " + booked + " reservas; el cupo no puede ser menor.");
      const base = {
        name: v("f-name"),
        trainerId: v("f-trainer"),
        time: v("f-time"),
        duration,
        capacity,
        place: v("f-place"),
        description: v("f-description"),
      };
      if (!isNew) {
        if (!(await save("groupClasses", { ...record, ...base, date: v("f-date") }))) return false;
        selectedDate = v("f-date");
        rerender();
        toast("Clase actualizada");
        return;
      }
      const weeks = Number(v("f-repeat")) || 1;
      const seriesId = weeks > 1 ? uid() : null;
      const created = Array.from({ length: weeks }, (_, i) => ({
        id: uid(),
        seriesId,
        ...base,
        date: plusDays(v("f-date"), 7 * i),
        booked: 0,
        createdAt: Date.now(),
      }));
      const ok = await saveMany("groupClasses", created);
      selectedDate = v("f-date");
      rerender();
      if (!ok) return false;
      toast(weeks > 1 ? plural(weeks, "clase creada", "clases creadas") : "Clase creada");
    },
  );
}

/** Clases del horario oficial para `weeks` semanas desde el lunes `start`, sin repetir las que ya existen ni las que ya pasaron. */
function scheduleClasses(start, weeks, trainerId) {
  const exists = new Set(state.groupClasses.map((c) => c.name.toLowerCase() + "|" + c.date + "|" + c.time));
  const series = GYM_SCHEDULE.map(() => uid());
  const out = [];
  for (let w = 0; w < weeks; w++) {
    GYM_SCHEDULE.forEach(([day, time, name], i) => {
      const date = plusDays(start, w * 7 + day);
      const c = { date, time, duration: CLASS_TYPES[name].duration };
      if (classStart(c).getTime() <= Date.now() || exists.has(name.toLowerCase() + "|" + date + "|" + time)) return;
      out.push({
        id: uid(), seriesId: weeks > 1 ? series[i] : null, trainerId, name, description: "", date, time, ...CLASS_TYPES[name],
        booked: 0, createdAt: Date.now(),
      });
    });
  }
  return out;
}

function scheduleModal() {
  const thisWeek = weekStartISO();
  const form = openModal(
    "Cargar horario del gimnasio",
    '<p class="muted">Crea de una vez las ' + GYM_SCHEDULE.length + " clases semanales del horario oficial (mañana y tarde, de lunes a sábado). " +
      "Las clases que ya existen o que ya pasaron no se repiten.</p>" +
      '<div class="form-row">' +
      field("Desde", '<select id="f-from"><option value="' + thisWeek + '">Esta semana</option><option value="' + plusDays(thisWeek, 7) + '">La próxima semana</option></select>') +
      field("Cuántas semanas", '<select id="f-weeks"><option value="1">1 semana</option><option value="2">2 semanas</option><option value="4" selected>4 semanas</option><option value="8">8 semanas</option></select>') +
      "</div>" +
      field(
        "Entrenador a cargo",
        '<select id="f-coach">' + state.trainers.map((t) => '<option value="' + esc(t.id) + '"' + (t.id === ctx.trainerId ? " selected" : "") + ">" + esc(t.name) + "</option>").join("") + "</select>",
      ) +
      '<p class="field-hint" id="f-schedule-count"></p>' +
      '<button class="btn" type="submit">Cargar horario</button>',
    async (f) => {
      const list = scheduleClasses(f.querySelector("#f-from").value, Number(f.querySelector("#f-weeks").value), f.querySelector("#f-coach").value || ctx.trainerId);
      if (!list.length) return invalid(f, "f-weeks", "Esas semanas ya tienen todas las clases del horario.");
      const ok = await insertMany("groupClasses", list);
      selectedDate = list[0].date;
      rerender();
      if (!ok) return false;
      toast(plural(list.length, "clase creada", "clases creadas") + " con el horario del gimnasio");
    },
  );
  const count = () => {
    const n = scheduleClasses(form.querySelector("#f-from").value, Number(form.querySelector("#f-weeks").value), "").length;
    form.querySelector("#f-schedule-count").textContent = n ? "Se crearán " + plural(n, "clase", "clases") + "." : "Esas semanas ya tienen todas las clases del horario.";
  };
  form.querySelector("#f-from").addEventListener("change", count);
  form.querySelector("#f-weeks").addEventListener("change", count);
  count();
}

function attendeesModal(c) {
  const bookings = bookingsOfClass(c.id);
  const booked = new Set(bookings.map((b) => b.memberId));
  const available = state.members.filter((m) => m.active && !booked.has(m.id)).sort((a, b) => a.name.localeCompare(b.name));
  const canAdd = available.length && spotsLeft(c) > 0;
  openModal(
    c.name + " · " + capitalize(shortDate(c.date)) + " " + c.time,
    '<p class="muted">' + plural(bookings.length, "reserva", "reservas") + " de " + c.capacity + " cupos.</p>" +
      '<div class="attendee-list">' +
      (bookings.length
        ? bookings
            .map((b) => {
              const m = memberById(b.memberId);
              return (
                '<div class="attendee"><span>' + esc(m?.name || "Socio") + '</span><button type="button" class="link danger" data-act="class-attendee-remove" data-id="' +
                esc(b.id) + '">Quitar</button></div>'
              );
            })
            .join("")
        : '<p class="empty">Todavía nadie reservó esta clase.</p>') +
      "</div>" +
      (canAdd
        ? field(
            "Agregar socio",
            '<select id="f-attendee">' + available.map((m) => '<option value="' + esc(m.id) + '">' + esc(m.name) + "</option>").join("") + "</select>",
          ) + '<button class="btn" type="submit">Agregar a la clase</button>'
        : '<p class="muted">' + (spotsLeft(c) ? "No quedan socios activos por agregar." : "La clase está llena.") + "</p>" +
          '<button class="btn light" type="button" data-modal-close>Cerrar</button>'),
    async (f) => {
      const memberId = f.querySelector("#f-attendee").value;
      const ok = await bookClass(c, { id: uid(), classId: c.id, memberId, createdAt: Date.now() });
      rerender();
      if (ok) {
        toast((memberById(memberId)?.name || "Socio") + " agregado a la clase");
        attendeesModal(c);
      }
      return false;
    },
  );
}

function deleteModal(c) {
  const later = c.seriesId ? state.groupClasses.filter((x) => x.seriesId === c.seriesId && x.date >= c.date) : [c];
  const bookings = later.reduce((n, x) => n + Number(x.booked || 0), 0);
  openModal(
    "Eliminar clase",
    "<p>" + esc(c.name) + " · " + esc(capitalize(prettyDate(c.date))) + " a las " + esc(c.time) + ".</p>" +
      (Number(c.booked) ? '<p class="muted">Se cancelarán ' + plural(Number(c.booked), "reserva", "reservas") + " de esta clase.</p>" : "") +
      '<div class="modal-actions">' +
      '<button type="button" class="btn danger-btn" data-act="class-delete-one" data-id="' + esc(c.id) + '">Eliminar solo esta clase</button>' +
      (later.length > 1
        ? '<button type="button" class="btn light" data-act="class-delete-series" data-id="' + esc(c.id) + '">Eliminar esta y las ' +
          (later.length - 1) + " siguientes" + (bookings ? " (" + plural(bookings, "reserva", "reservas") + ")" : "") + "</button>"
        : "") +
      '<button type="button" class="btn light" data-modal-close>No eliminar</button></div>',
  );
}

async function removeClasses(list) {
  closeModal();
  let n = 0;
  for (const c of list) if (await removeClass(c.id)) n++;
  rerender();
  if (n) toast(n > 1 ? plural(n, "clase eliminada", "clases eliminadas") : "Clase eliminada");
}

export function initClasses() {
  registerView(render);
  Object.assign(actions, {
    "classes-day": (b, date) => {
      selectedDate = date;
      render();
    },
    "classes-week": (b, n) => {
      selectedDate = plusDays(selectedDate, 7 * Number(n));
      render();
    },
    "class-new": () => classModal(),
    "class-schedule": () => scheduleModal(),
    "class-edit": (b, id) => classById(id) && classModal(classById(id)),
    "class-delete": (b, id) => classById(id) && deleteModal(classById(id)),
    "class-delete-one": (b, id) => removeClasses([classById(id)].filter(Boolean)),
    "class-delete-series": (b, id) => {
      const c = classById(id);
      if (c) removeClasses(state.groupClasses.filter((x) => x.seriesId === c.seriesId && x.date >= c.date));
    },
    "class-attendees": (b, id) => classById(id) && attendeesModal(classById(id)),
    "class-attendee-remove": async (b, bookingId) => {
      const booking = state.classBookings.find((x) => x.id === bookingId);
      if (!booking) return;
      const c = classById(booking.classId);
      if (await cancelClassBooking(c, booking)) toast("Reserva quitada");
      rerender();
      if (c) attendeesModal(c);
    },
    "class-book": async (b, id) => {
      const c = classById(id);
      if (!c) return;
      if (!currentMember()?.active) return toast("Tu cuenta de socio no está activa. Habla con tu entrenador.");
      if (classStarted(c)) return toast("Esta clase ya comenzó.");
      if (!spotsLeft(c)) return toast("La clase está llena.");
      if (myClassBooking(id)) return;
      const clash = myUpcomingClasses().find(({ cls }) => cls.id !== c.id && classStart(cls) < classEnd(c) && classStart(c) < classEnd(cls));
      if (clash && !confirm("Ya tienes " + clash.cls.name + " a las " + clash.cls.time + ". ¿Reservar igual?")) return;
      b.disabled = true;
      if (await bookClass(c, { id: uid(), classId: c.id, memberId: ctx.memberId, createdAt: Date.now() }))
        toast("¡Listo! Reservaste " + c.name + " · " + shortDate(c.date) + " " + c.time);
      rerender();
    },
    "class-cancel": async (b, id) => {
      const c = classById(id);
      const booking = myClassBooking(id);
      if (!c || !booking) return;
      if (classStarted(c)) return toast("La clase ya comenzó; ya no se puede cancelar.");
      if (!confirm("¿Cancelar tu reserva en " + c.name + " (" + shortDate(c.date) + ", " + c.time + ")?")) return;
      if (await cancelClassBooking(c, booking)) toast("Reserva cancelada. Liberaste tu cupo.");
      rerender();
    },
  });
}
