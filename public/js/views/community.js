// Comunidad: muro de publicaciones, canal de avisos y Fitcoins.
import { $, esc, uid, dateISO, initials, timeAgo, toast, compressImage, plural } from "../util.js";
import { state, ctx, prefs, savePrefs, save, remove, togglePostLike, addComment, markBroadcastRead } from "../store.js";
import {
  isTrainer,
  isMember,
  memberById,
  currentName,
  currentRoleLabel,
  myCoinTx,
  coinBalance,
  earnedToday,
  sessionsThisWeek,
  COIN_RULES,
} from "../data.js";
import { actions, registerView, rerender } from "../app.js";

const MAX_PHOTOS = 4;
let attachments = [];
let coinsTemplate = "";

// --- Avisos ------------------------------------------------------------------

function renderTabs() {
  $("page-comunidad").dataset.communityTab = prefs.communityTab;
  document.querySelectorAll(".community-tab").forEach((t) => {
    const on = t.dataset.communityTab === prefs.communityTab;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", String(on));
  });
}

function renderBroadcasts() {
  const trainer = isTrainer();
  $("channel-follow").classList.toggle("hidden", trainer);
  $("channel-compose-toggle").classList.toggle("hidden", !trainer);
  if (!trainer) $("channel-compose").classList.add("hidden");
  $("channel-follow-status").textContent = trainer
    ? "Los avisos los ven todos los socios"
    : prefs.followingChannel
      ? "Sigues el canal de avisos"
      : "Sigue el canal para no perderte los comunicados";
  $("channel-follow").textContent = prefs.followingChannel ? "✓ Siguiendo" : "Seguir canal";
  $("channel-follow").classList.toggle("following", !!prefs.followingChannel);
  const unread = state.broadcasts.filter((b) => !state.broadcastReads.includes(b.id)).length;
  $("channel-unread").textContent = unread + " nuevo" + (unread === 1 ? "" : "s");
  $("channel-unread").classList.toggle("hidden", !unread);
  $("tab-unread").textContent = unread;
  $("tab-unread").classList.toggle("hidden", !unread);
  $("broadcast-list").innerHTML = state.broadcasts.length
    ? state.broadcasts
        .map((b) => {
          const read = state.broadcastReads.includes(b.id);
          return (
            '<article class="broadcast-item ' + (read ? "read" : "unread") + '"><div class="broadcast-item-top"><span class="broadcast-kind">AVISO LINEFIT</span><small>' +
            esc(timeAgo(b.createdAt)) + "</small></div><h3>" + esc(b.title) + "</h3><p>" + esc(b.message) +
            '</p><div class="broadcast-item-foot"><span>' + esc(b.authorName || "Equipo Linefit") + "</span>" +
            (read
              ? '<span class="read-label">Leído ✓</span>'
              : '<button class="text-action" data-act="broadcast-read" data-id="' + esc(b.id) + '">Marcar como leído</button>') +
            (trainer ? '<button class="text-action danger" data-act="broadcast-delete" data-id="' + esc(b.id) + '">Eliminar</button>' : "") +
            "</div></article>"
          );
        })
        .join("")
    : '<div class="channel-empty"><span aria-hidden="true">📣</span><b>Aún no hay comunicados</b><small>Los avisos del gimnasio aparecerán aquí.</small></div>';
}

// --- Muro --------------------------------------------------------------------

function renderAttachmentPreview() {
  const host = $("community-attachment-preview");
  host.classList.toggle("hidden", !attachments.length);
  host.innerHTML = attachments
    .map(
      (a, i) =>
        '<div class="attachment-chip"><img src="' + esc(a.data) + '" alt="Foto adjunta"><span>' + esc(a.label) +
        '</span><button type="button" data-remove-attachment="' + i + '" aria-label="Quitar foto">×</button></div>',
    )
    .join("");
}

const canDelete = (p) => isTrainer() || (isMember() && p.memberId === ctx.memberId) || (p.userId && p.userId === ctx.userId);

function postHtml(p) {
  const photos = (p.attachments || []).filter((a) => a.type === "image");
  return (
    '<article class="card post"><div class="post-head"><div class="bigavatar">' + esc(initials(p.authorName)) + "</div><div><strong>" +
    esc(p.authorName) + "</strong><small>" + esc(p.authorRole || "Socio Linefit") + " · " + esc(timeAgo(p.createdAt)) +
    "</small></div>" +
    (canDelete(p) ? '<button class="text-action danger push-right" data-act="post-delete" data-id="' + esc(p.id) + '">Eliminar</button>' : "") +
    "</div><p>" + esc(p.text) + "</p>" +
    (photos.length
      ? '<div class="post-attachments">' + photos.map((a) => '<img class="post-attachment-image" src="' + esc(a.data) + '" alt="Foto compartida" loading="lazy">').join("") + "</div>"
      : "") +
    '<div class="post-actions"><button data-act="post-like" data-id="' + esc(p.id) + '" class="' + (p.likedByMe ? "liked" : "") +
    '" aria-pressed="' + !!p.likedByMe + '">♥ <span>' + Number(p.likes || 0) + '</span> Me gusta</button><button data-act="post-comments" data-id="' +
    esc(p.id) + '" aria-expanded="false">▢ ' + plural(p.comments?.length || 0, "comentario", "comentarios") + "</button></div>" +
    '<div class="comment-area hidden" id="comments-' + esc(p.id) + '"><div class="comment-list">' +
    (p.comments || []).map((c) => '<div class="comment"><b>' + esc(c.authorName) + "</b> " + esc(c.text) + "</div>").join("") +
    '</div><form class="comment-form" data-post="' + esc(p.id) + '"><input class="search" maxlength="180" placeholder="Escribe un comentario…" aria-label="Comentario"><button class="btn light" type="submit">Enviar</button></form></div></article>'
  );
}

function renderPosts() {
  // Conserva los comentarios abiertos al volver a dibujar.
  const open = [...document.querySelectorAll(".comment-area:not(.hidden)")].map((x) => x.id);
  $("community-avatar").textContent = initials(currentName());
  $("community-posts").innerHTML = state.posts.length
    ? state.posts.map(postHtml).join("")
    : '<div class="card empty-card"><b>Todavía no hay publicaciones</b><p>Sé el primero en compartir un logro con la comunidad.</p></div>';
  for (const id of open) $(id)?.classList.remove("hidden");
}

async function publishPost() {
  const input = $("community-input");
  const text = input.value.trim();
  if (!text && !attachments.length) return toast("Escribe algo o agrega una foto para publicar");
  const button = $("community-post");
  button.disabled = true;
  const post = {
    id: uid(),
    authorName: currentName(),
    authorRole: currentRoleLabel(),
    memberId: isMember() ? ctx.memberId : null,
    text: text || "Compartió una foto con la comunidad.",
    attachments: attachments.slice(),
    likes: 0,
    likedByMe: false,
    comments: [],
    createdAt: Date.now(),
  };
  const ok = await save("posts", post);
  button.disabled = false;
  if (!ok) return;
  input.value = "";
  attachments = [];
  renderAttachmentPreview();
  let reward = "";
  if (isMember() && !earnedToday("post")) {
    const rule = COIN_RULES.post;
    if (await save("coinTx", { id: uid(), memberId: ctx.memberId, kind: "post", label: rule.label, amount: rule.amount, date: dateISO(), createdAt: Date.now() }))
      reward = " · +" + rule.amount + " Fitcoins";
  }
  rerender();
  toast("Publicación compartida" + reward);
}

async function addPhotos(input) {
  const files = [...(input.files || [])].filter((f) => f.type.startsWith("image/"));
  input.value = "";
  for (const file of files) {
    if (attachments.length >= MAX_PHOTOS) {
      toast("Puedes adjuntar hasta " + MAX_PHOTOS + " fotos");
      break;
    }
    const data = await compressImage(file, 1080, 0.75);
    if (data) attachments.push({ type: "image", label: file.name, data });
  }
  renderAttachmentPreview();
  $("community-attachment-sheet").classList.add("hidden");
  $("community-attach-toggle").setAttribute("aria-expanded", "false");
}

// --- Fitcoins ----------------------------------------------------------------

function renderMemberCoins(card) {
  if (card.dataset.view !== "member") {
    card.innerHTML = coinsTemplate;
    card.dataset.view = "member";
  }
  $("fitcoin-balance").textContent = coinBalance();
  const checkin = card.querySelector('[data-act="coin-checkin"]');
  const done = earnedToday("checkin");
  checkin.disabled = done;
  checkin.classList.toggle("complete", done);
  checkin.querySelector("strong").textContent = done ? "Listo" : "+" + COIN_RULES.checkin.amount;
  $("weekly-workouts").textContent = Math.min(sessionsThisWeek(), 3) + "/3";
  const recent = myCoinTx().slice(0, 5);
  $("fitcoin-history").innerHTML = recent.length
    ? recent
        .map((x) => '<div class="coin-move"><span>' + esc(x.label) + '</span><b class="' + (x.amount < 0 ? "spent" : "earned") + '">' + (x.amount > 0 ? "+" : "") + x.amount + "</b></div>")
        .join("")
    : '<small class="empty-coin">Tus movimientos aparecerán aquí.</small>';
}

function renderTrainerCoins(card) {
  card.dataset.view = "trainer";
  const redeems = state.coinTx.filter((x) => x.kind === "redeem").sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const totals = new Map();
  for (const x of state.coinTx) totals.set(x.memberId, (totals.get(x.memberId) || 0) + Number(x.amount || 0));
  const ranking = [...totals.entries()].filter(([id]) => memberById(id)).sort((a, b) => b[1] - a[1]).slice(0, 5);
  card.innerHTML =
    '<div class="eyebrow">PROGRAMA LINEFIT</div><h3 class="reward-title">Canjes solicitados</h3>' +
    (redeems.length
      ? redeems
          .slice(0, 10)
          .map((x) => '<div class="coin-move"><span>' + esc(memberById(x.memberId)?.name || "Socio") + " · " + esc(x.label.replace(/^Canje: /, "")) + "<br><small>" + esc(x.date) + '</small></span><b class="spent">' + x.amount + "</b></div>")
          .join("")
      : '<small class="empty-coin">Cuando un socio canjee Fitcoins aparecerá aquí para que lo entregues.</small>') +
    '<h3 class="reward-title">Socios con más Fitcoins</h3>' +
    (ranking.length
      ? ranking.map(([id, n], i) => '<div class="coin-move"><span>' + (i + 1) + ". " + esc(memberById(id).name) + '</span><b class="earned">' + n + "</b></div>").join("")
      : '<small class="empty-coin">Aún no hay movimientos.</small>');
}

function renderCoins() {
  const card = document.querySelector(".coins-card");
  if (isTrainer()) renderTrainerCoins(card);
  else renderMemberCoins(card);
}

function render() {
  renderTabs();
  renderBroadcasts();
  renderPosts();
  renderCoins();
}

export function initCommunity() {
  coinsTemplate = document.querySelector(".coins-card").innerHTML;
  // Los botones de Fitcoins usan acciones con nombre propio.
  coinsTemplate = coinsTemplate.replace('data-act="earn-checkin"', 'data-act="coin-checkin"').replaceAll('data-act="redeem"', 'data-act="coin-redeem"');
  registerView(render);

  document.querySelectorAll(".community-tab").forEach((t) =>
    t.addEventListener("click", () => {
      prefs.communityTab = t.dataset.communityTab;
      savePrefs();
      renderTabs();
    }),
  );
  $("channel-compose-toggle").addEventListener("click", () => {
    const open = $("channel-compose").classList.toggle("hidden") === false;
    if (open) $("broadcast-title").focus();
  });
  $("broadcast-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $("broadcast-title").value.trim();
    const message = $("broadcast-message").value.trim();
    if (!title || !message) return toast("Completa el título y el mensaje");
    const ok = await save("broadcasts", { id: uid(), title, message, authorName: currentName(), createdAt: Date.now() });
    if (!ok) return;
    e.target.reset();
    $("channel-compose").classList.add("hidden");
    rerender();
    toast("Aviso publicado para todos los socios");
  });

  $("community-post").addEventListener("click", publishPost);
  $("community-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      publishPost();
    }
  });
  $("community-attach-toggle").addEventListener("click", () => {
    const open = $("community-attachment-sheet").classList.toggle("hidden") === false;
    $("community-attach-toggle").setAttribute("aria-expanded", String(open));
  });
  document.querySelectorAll("[data-attach]").forEach((b) =>
    b.addEventListener("click", () => (b.dataset.attach === "camera" ? $("community-camera-picker") : $("community-photo-picker")).click()),
  );
  $("community-photo-picker").addEventListener("change", (e) => addPhotos(e.currentTarget));
  $("community-camera-picker").addEventListener("change", (e) => addPhotos(e.currentTarget));
  $("community-attachment-preview").addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove-attachment]");
    if (!b) return;
    attachments.splice(Number(b.dataset.removeAttachment), 1);
    renderAttachmentPreview();
  });
  document.body.addEventListener("submit", async (e) => {
    const form = e.target.closest(".comment-form");
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector("input");
    const text = input.value.trim();
    const post = state.posts.find((p) => p.id === form.dataset.post);
    if (!text || !post) return;
    input.value = "";
    if (await addComment(post, { id: uid(), authorName: currentName(), text, createdAt: Date.now() })) {
      renderPosts();
      $("comments-" + post.id)?.classList.remove("hidden");
      toast("Comentario publicado");
    }
  });

  Object.assign(actions, {
    "follow-channel": () => {
      prefs.followingChannel = !prefs.followingChannel;
      savePrefs();
      renderBroadcasts();
      toast(prefs.followingChannel ? "Ahora sigues los avisos de Linefit" : "Dejaste de seguir los avisos");
    },
    "broadcast-read": async (b, id) => {
      await markBroadcastRead(id);
      rerender();
    },
    "broadcast-delete": async (b, id) => {
      if (!confirm("¿Eliminar este aviso para todos los socios?")) return;
      if (await remove("broadcasts", id)) toast("Aviso eliminado");
      rerender();
    },
    "post-like": async (b, id) => {
      const post = state.posts.find((p) => p.id === id);
      if (post) await togglePostLike(post);
      renderPosts();
    },
    "post-comments": (b, id) => {
      const open = $("comments-" + id)?.classList.toggle("hidden") === false;
      b.setAttribute("aria-expanded", String(open));
      if (open) $("comments-" + id).querySelector("input")?.focus();
    },
    "post-delete": async (b, id) => {
      if (!confirm("¿Eliminar esta publicación?")) return;
      if (await remove("posts", id)) toast("Publicación eliminada");
      renderPosts();
    },
    "coin-checkin": async (b) => {
      if (earnedToday("checkin")) return toast("Ya registraste tu asistencia de hoy");
      b.disabled = true;
      const rule = COIN_RULES.checkin;
      if (await save("coinTx", { id: uid(), memberId: ctx.memberId, kind: "checkin", label: rule.label, amount: rule.amount, date: dateISO(), createdAt: Date.now() }))
        toast("Asistencia registrada · +" + rule.amount + " Fitcoins");
      renderCoins();
    },
    "coin-redeem": async (b) => {
      const cost = Number(b.dataset.cost);
      const balance = coinBalance();
      if (balance < cost) return toast("Te faltan " + (cost - balance) + " Fitcoins para este canje");
      if (!confirm("¿Canjear " + cost + " Fitcoins por “" + b.dataset.reward + "”?")) return;
      const ok = await save("coinTx", {
        id: uid(), memberId: ctx.memberId, kind: "redeem", label: "Canje: " + b.dataset.reward, amount: -cost, date: dateISO(), createdAt: Date.now(),
      });
      if (ok) toast("¡Canje solicitado! Retíralo en recepción");
      renderCoins();
    },
  });
}
