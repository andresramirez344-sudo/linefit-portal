// Inicio: panel del entrenador y resumen del socio.
import { $, esc, initials, firstName, dateISO, daysAgoISO, plural } from "../util.js";
import {
  isTrainer,
  isMember,
  currentTrainer,
  currentMember,
  myMembers,
  memberById,
  routineById,
  routineDays,
  exerciseCount,
  evaluationsOf,
  sessionsOf,
  sessionScope,
  evaluationScope,
  appointmentScope,
  evalBookingScope,
} from "../data.js";
import { state, ctx } from "../store.js";
import { registerView } from "../app.js";

function renderHeader() {
  const member = currentMember();
  if (isTrainer()) {
    const coach = currentTrainer();
    $("home-eyebrow").textContent = "Panel de entrenador";
    $("home-title").textContent = "Hola, " + firstName(coach?.name) + " 👋";
    $("home-description").textContent =
      plural(myMembers().length, "socio asignado", "socios asignados") + " · Rutinas, evaluaciones y seguimiento.";
  } else {
    $("home-eyebrow").textContent = "Tu espacio Linefit";
    $("home-title").textContent = "Hola, " + (firstName(member?.name) || "socio") + " 👋";
    $("home-description").textContent = "Revisa tu rutina, consulta tu último InBody y sigue tu progreso.";
  }
}

function renderTrainerStats() {
  const roster = myMembers().filter((m) => m.active);
  const withRoutine = roster.filter((m) => routineById(m.routineId)).length;
  const withInbody = roster.filter((m) => evaluationsOf(m.id).length).length;
  const since = daysAgoISO(6);
  const attended = new Set(sessionScope().filter((s) => s.date >= since).map((s) => s.memberId));
  const attendedActive = roster.filter((m) => attended.has(m.id)).length;
  $("stat-members").textContent = roster.length;
  $("stat-routines").textContent = withRoutine;
  $("stat-inbody").textContent = withInbody;
  $("stat-inbody-note").textContent = roster.length
    ? withInbody + " de " + roster.length + " socios evaluados"
    : "Sin socios asignados";
  $("stat-adherence").textContent = (roster.length ? Math.round((attendedActive / roster.length) * 100) : 0) + "%";
  $("stat-adherence-note").textContent = roster.length
    ? attendedActive + " de " + roster.length + " socios · últimos 7 días"
    : "Asigna socios para iniciar el seguimiento";
}

function renderActivity() {
  const recent = [...sessionScope()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 8);
  $("activity-tbody").innerHTML = recent.length
    ? recent
        .map((s) => {
          const name = memberById(s.memberId)?.name || "Socio";
          const full = s.completed >= s.total;
          return (
            '<tr><td><div class="person"><span class="mini">' + esc(initials(name)) + "</span>" + esc(name) +
            "</div></td><td>" + esc(s.dayName || s.routineName || "Entrenamiento") +
            "</td><td>" + (s.duration ? s.duration + " min" : "—") +
            '</td><td><span class="pill' + (full ? "" : " red") + '">' +
            (full ? "Completado" : s.completed + "/" + s.total + " ejercicios") + "</span></td></tr>"
          );
        })
        .join("")
    : '<tr><td colspan="4" class="empty-cell">Aún no hay entrenamientos registrados por tus socios.</td></tr>';
}

function renderHomeAgenda() {
  const today = dateISO();
  const items = [
    ...appointmentScope()
      .filter((a) => a.date === today)
      .map((a) => ({ time: a.time, icon: "◷", title: a.title, detail: (memberById(a.memberId)?.name || "Socio") + " · " + (a.place || "Linefit") })),
    ...evalBookingScope()
      .filter((b) => b.date === today && b.status === "programada")
      .map((b) => ({ time: b.time, icon: "◎", title: "Evaluación InBody", detail: (memberById(b.memberId)?.name || "Socio") + " · " + (b.place || "Linefit") })),
    ...state.groupClasses
      .filter((c) => c.date === today && c.trainerId === ctx.trainerId)
      .map((c) => ({ time: c.time, icon: "◉", title: "Clase de " + c.name, detail: c.booked + "/" + c.capacity + " cupos · " + (c.place || "Linefit") })),
  ].sort((a, b) => a.time.localeCompare(b.time));
  $("home-agenda").innerHTML = items.length
    ? items
        .map(
          (x) =>
            '<div class="session"><div class="sessionico">' + x.icon + "</div><div><strong>" + esc(x.title) + "</strong><small>" +
            esc(x.detail) + '</small></div><span class="time">' + esc(x.time) + "</span></div>",
        )
        .join("")
    : '<p class="empty">No tienes sesiones, evaluaciones ni clases para hoy.</p>';
}

function renderMemberSummary() {
  const m = currentMember();
  if (!m) return;
  const r = routineById(m.routineId);
  const ev = evaluationsOf(m.id)[0];
  const logs = sessionsOf(m.id);
  $("member-greeting").textContent = "Hola, " + firstName(m.name) + " 👋";
  $("member-welcome-text").textContent = "Aquí puedes revisar tu rutina, registrar entrenamientos y ver tus evaluaciones.";
  $("member-routine-name").textContent = r?.name || "Sin rutina asignada";
  $("member-routine-meta").textContent = r
    ? plural(routineDays(r).length, "día", "días") + " · " + plural(exerciseCount(r), "ejercicio", "ejercicios")
    : "Pídele a tu entrenador que te asigne un plan.";
  $("member-inbody-weight").textContent = ev ? Number(ev.weight).toFixed(1) + " kg" : "Sin evaluación";
  $("member-inbody-fat").textContent = ev
    ? Number(ev.fat).toFixed(1) + "% grasa · " + Number(ev.muscle).toFixed(1) + " kg músculo"
    : "Tu entrenador registrará tu primera evaluación";
  $("member-session-count").textContent = plural(logs.length, "sesión", "sesiones");
  $("member-last-session").textContent = logs[0] ? "Última sesión: " + logs[0].date : "Aún no hay registros";
}

function renderLatestInbody() {
  const latest = [...evaluationScope()].sort((a, b) => b.date.localeCompare(a.date))[0];
  $("home-inbody-weight").textContent = latest ? Number(latest.weight).toFixed(1) + " kg" : "—";
  $("home-inbody-fat").textContent = latest ? Number(latest.fat).toFixed(1) + "%" : "—";
}

function render() {
  renderHeader();
  $("member-home").classList.toggle("hidden", !isMember());
  if (isTrainer()) {
    renderTrainerStats();
    renderActivity();
    renderHomeAgenda();
  } else {
    renderMemberSummary();
  }
  renderLatestInbody();
}

export function initHome() {
  registerView(render);
}
