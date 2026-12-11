/* =========================================================
   UI: pantallas, HUD, acciones y conexión
   ========================================================= */

(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const fmt = n => Number(n || 0).toLocaleString("es-ES");

  let S = null;            // último estado
  let myTok = "";
  let room = "";
  let joining = false;
  let reconnectTries = 0;
  let amount = 0;          // cantidad elegida para subir
  let turnKey = "";        // detecta inicio de mi turno
  let lastPot = 0;

  /* ---------------- logo ---------------- */
  $(".logo").innerHTML = [..."JOKER"].map((c, i) => `<span class="j" style="animation-delay:${-i * 0.18}s">${c}</span>`).join("")
    + "<br>" + [..."POKER"].map((c, i) => `<span class="p" style="animation-delay:${-(i + 5) * 0.18}s">${c}</span>`).join("");

  /* ---------------- utilidades ---------------- */
  let toastT = 0;
  function toast(m, ms = 3200) {
    const t = $("#toast");
    t.textContent = m; t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => t.hidden = true, ms);
  }
  const show = (id, v) => { $(id).hidden = !v; };
  function bump(el) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }

  let curScreen = "";
  function screen(name) {
    const changed = name !== curScreen;
    curScreen = name;
    show("#menu", name === "menu");
    show("#lobby", name === "lobby");
    show("#over", name === "over");
    show("#side", name === "game" || name === "over");
    BG.set(name === "menu" || name === "lobby" ? "menu" : "felt");
    if (changed) requestAnimationFrame(() => {
      if (name === "over") Ads.refresh("#over .ad-refresh");   // nuevo anuncio en cada final de partida
      Ads.scan();
      if (name === "game") layoutReserve();
    });
  }

  /* ---------------- conexión ---------------- */
  const handlers = { msg: onMsg, lost: onLost };

  function onMsg(m) {
    if (m.t === "hi") {
      myTok = m.tok; room = m.code;
      if (!Net.isHost) sessionStorage.jp = JSON.stringify({ code: room, tok: myTok });
      reconnectTries = 0;
    } else if (m.t === "s") {
      const prev = S;
      S = m;
      Table.setState(S, prev);
      render(prev);
    } else if (m.t === "fx") {
      onFx(m);
    } else if (m.t === "kicked") {
      sessionStorage.removeItem("jp");
      Net.destroy();
      backToMenu("El anfitrión te ha expulsado de la sala.");
    }
  }

  function onLost() {
    if (reconnectTries++ < 6 && myTok) {
      toast("Conexión perdida. Reconectando... (" + reconnectTries + ")", 2500);
      setTimeout(() => joinRoom(room, true), 1500);
    } else {
      sessionStorage.removeItem("jp");
      backToMenu("Se perdió la conexión con el anfitrión.");
    }
  }

  function backToMenu(msg) {
    S = null;
    Table.reset();
    screen("menu");
    show("#actions", false); show("#muck", false); show("#waitMsg", false);
    $("#menuMsg").textContent = msg || "";
    joining = false;
    history.replaceState(null, "", location.pathname);
  }

  async function hostRoom() {
    if (joining) return;
    joining = true;
    $("#menuMsg").textContent = "Creando sala...";
    try {
      await Net.host(handlers);
      Net.send({ t: "join", name: myName() });
    } catch (e) {
      $("#menuMsg").textContent = "No se pudo contactar con el servidor de emparejamiento (" + (e.type || e.message) + ").";
    }
    joining = false;
  }

  async function joinRoom(code, silent) {
    code = String(code || "").trim().toUpperCase();
    if (code.length !== 4) { $("#menuMsg").textContent = "El código tiene 4 letras."; return; }
    if (joining) return;
    joining = true;
    if (!silent) $("#menuMsg").textContent = "Conectando con la sala " + code + "...";
    try {
      await Net.join(code, handlers);
      room = code;
      Net.send({ t: "join", name: myName(), tok: myTok });
    } catch (e) {
      if (silent && reconnectTries < 6 && myTok) { joining = false; return onLost(); }
      sessionStorage.removeItem("jp");
      backToMenu(e.message);
    }
    joining = false;
  }

  function myName() {
    const n = $("#name").value.trim() || "Jugador";
    localStorage.jpName = n;
    return n;
  }

  /* ---------------- efectos de red ---------------- */
  function onFx(m) {
    Table.fx(m);
    if (m.e === "act") {
      ({ fold: SFX.fold, check: SFX.check, call: () => SFX.chips(3), bet: () => { SFX.chips(5); SFX.mult(); }, raise: () => { SFX.chips(5); SFX.mult(); }, allin: SFX.allin }[m.a] || (() => {}))();
    } else if (m.e === "flip") SFX.flip();
    else if (m.e === "bust" && m.ids.includes(S && S.you)) { SFX.lose(); toast("¡Te has quedado sin fichas! Ahora miras la partida."); }
  }

  /* ---------------- render ---------------- */
  function render(prev) {
    if (!S) return;
    const me = S.players.find(p => p.id === S.you);
    const isHost = S.you === S.host;

    if (S.phase === "lobby") {
      screen("lobby");
      renderLobby(isHost);
      show("#actions", false); show("#muck", false); show("#waitMsg", false);
      history.replaceState(null, "", "?sala=" + S.code);
      return;
    }
    if (S.phase === "over") {
      screen("over");
      renderOver(isHost);
      show("#actions", false); show("#muck", false); show("#waitMsg", false);
      renderSide(me);
      return;
    }
    screen("game");
    renderSide(me);
    renderActions(me);
    layoutReserve();
  }

  function renderLobby(isHost) {
    $("#lCode").textContent = S.code;
    $("#lCount").textContent = `(${S.players.length}/${S.max})`;
    const rows = S.players.map(p => {
      const tags = [
        p.id === S.host ? '<span class="tag host">ANFITRIÓN</span>' : "",
        p.id === S.you ? '<span class="tag you">TÚ</span>' : "",
        p.bot ? '<span class="tag bot">BOT</span>' : ""
      ].join("");
      const kick = isHost && p.id !== S.you ? `<button class="btn red small kick" data-kick="${p.id}">✕</button>` : "";
      return `<li><span class="nm">${esc(p.name)}</span>${tags}${kick}</li>`;
    });
    for (let i = S.players.length; i < S.max; i++) rows.push('<li class="empty"><span class="nm">— libre —</span></li>');
    $("#lPlayers").innerHTML = rows.join("");
    $("#lSpect").textContent = S.spect.length ? "Mirando: " + S.spect.join(", ") : "";
    show("#bBot", isHost);
    show("#bStart", isHost);
    $("#bBot").disabled = S.players.length >= S.max;
    $("#bStart").disabled = S.players.length < 2;
    $("#lMsg").textContent = isHost
      ? (S.players.length < 2 ? "Comparte el código o añade bots para empezar." : "")
      : "Esperando a que el anfitrión empiece la partida...";
  }

  function renderOver(isHost) {
    const w = S.ranking.find(r => r.place === 1);
    $("#oWinner").textContent = w ? w.name : "-";
    $("#oRank").innerHTML = S.ranking.map(r => `<li><span class="pl">${r.place}º</span><span>${esc(r.name)}</span></li>`).join("");
    show("#bAgain", isHost); show("#bBot2", isHost);
    $("#bBot2").disabled = S.players.length + S.spect.length >= S.max;
    $("#oMsg").textContent = isHost ? "" : "Esperando a que el anfitrión empiece otra partida...";
    if (w && w.id === S.you && !renderOver.cel) { renderOver.cel = true; SFX.win(); BG.pulse(5); }
    if (!w || w.id !== S.you) renderOver.cel = false;
  }

  const STREETS = ["PRE-FLOP", "FLOP", "TURN", "RIVER"];
  function renderSide(me) {
    const h = S.hand;
    $("#sCode").textContent = S.code;
    $("#sStreet").textContent = !h ? "—" : h.stage === "result" ? "FIN" : h.stage === "showdown" ? "SHOWDOWN" : STREETS[h.street] || "—";
    const pot = h ? (h.stage === "result" ? 0 : h.pot) : 0;
    $("#sPot").textContent = fmt(pot);
    if (pot !== lastPot) { bump($("#sPot").parentElement); lastPot = pot; }
    $("#sHand").textContent = h ? h.no : "-";
    $("#sAnte").textContent = S.ante;
    $("#sChips").textContent = me ? fmt(me.chips) : "—";
    const alive = S.players.filter(p => !p.out).length;
    $("#sAlive").textContent = alive + " / " + S.players.length;
    $("#bMute").textContent = SFX.muted ? "SIN SONIDO" : "SONIDO";
  }

  function renderActions(me) {
    const h = S.hand;
    const myTurn = !!(me && h && h.turn === S.you && h.stage === "bet");
    const muck = !!(me && h && h.muckAsk === S.you);

    show("#actions", myTurn);
    show("#muck", muck);

    // mensaje de espera
    let wait = "";
    if (!me) wait = "Estás mirando. Entrarás en la próxima partida.";
    else if (me.out) wait = `Eliminado (${me.place}º). Mirando la partida...`;
    else if (h && h.turn && !myTurn) {
      const tp = S.players.find(p => p.id === h.turn);
      if (tp) wait = "Turno de " + tp.name;
    }
    $("#waitMsg").textContent = wait;
    show("#waitMsg", !!wait && !myTurn && !muck);

    if (muck) {
      const left = Math.ceil(h.muckLeft / 1000);
      $("#muckT").textContent = left + "s";
    }
    if (!myTurn) { turnKey = ""; return; }

    const key = h.no + ":" + h.street + ":" + h.curBet + ":" + me.bet;
    const toCall = h.curBet - me.bet;
    const maxTo = me.bet + me.chips;
    const canRaise = !!h.canRaise && maxTo > h.curBet;
    const minTo = Math.min(maxTo, h.curBet + h.minRaise);

    if (key !== turnKey) {
      if (!turnKey) SFX.turn();
      turnKey = key;
      amount = minTo;
    }
    amount = Math.max(minTo, Math.min(maxTo, amount));

    $("#bCall").innerHTML = (toCall <= 0 ? "PASAR" : toCall >= me.chips ? "ALL-IN " + fmt(me.chips) : "IGUALAR " + fmt(toCall)) + "<small>C</small>";
    show("#raiseBox", canRaise);
    show("#bRaise", canRaise);

    const r = $("#amt");
    r.min = minTo; r.max = maxTo; r.value = amount;
    r.disabled = minTo >= maxTo;
    updateRaiseLabel();
  }

  function updateRaiseLabel() {
    const me = S.players.find(p => p.id === S.you);
    const h = S.hand;
    if (!me || !h) return;
    const maxTo = me.bet + me.chips;
    const txt = amount >= maxTo ? "ALL-IN " + fmt(maxTo) : (h.curBet === 0 ? "APOSTAR " : "SUBIR A ") + fmt(amount);
    $("#bRaise").innerHTML = txt + "<small>R</small>";
  }

  // reserva de espacio para el HUD
  function layoutReserve() {
    const side = $("#side");
    const narrow = matchMedia("(max-width: 820px), (max-height: 520px)").matches;
    if (narrow) Table.setReserve({ left: 0, top: side.offsetHeight + 12, bottom: 175, actW: 0 });
    else Table.setReserve({ left: side.offsetWidth + 24, top: 0, bottom: 8, actW: 500 });
  }
  addEventListener("resize", () => S && layoutReserve());

  // refresca contadores (temporizador de mostrar/tirar)
  setInterval(() => {
    if (S && S.hand && S.hand.muckAsk === S.you) {
      S.hand.muckLeft = Math.max(0, S.hand.muckLeft - 250);
      $("#muckT").textContent = Math.ceil(S.hand.muckLeft / 1000) + "s";
    }
  }, 250);

  /* ---------------- acciones ---------------- */
  function act(a) {
    if (!S || !S.hand || S.hand.turn !== S.you) return;
    SFX.click();
    Net.send({ t: "act", a, to: amount });
    show("#actions", false);
  }

  function quick(q) {
    const me = S.players.find(p => p.id === S.you);
    const h = S.hand;
    const maxTo = me.bet + me.chips;
    const minTo = Math.min(maxTo, h.curBet + h.minRaise);
    const toCall = h.curBet - me.bet;
    const potAfterCall = h.pot + toCall;
    let v = minTo;
    if (q === "half") v = h.curBet + Math.round(potAfterCall * 0.5);
    if (q === "pot") v = h.curBet + potAfterCall;
    if (q === "max") v = maxTo;
    amount = Math.max(minTo, Math.min(maxTo, v));
    $("#amt").value = amount;
    updateRaiseLabel();
    SFX.click();
  }

  $("#bFold").onclick = () => act("fold");
  $("#bCall").onclick = () => act("call");
  $("#bRaise").onclick = () => act("raise");
  document.querySelectorAll("[data-q]").forEach(b => b.onclick = () => quick(b.dataset.q));
  $("#amt").oninput = e => {
    const me = S.players.find(p => p.id === S.you);
    const max = me.bet + me.chips;
    let v = +e.target.value;
    if (v < max) v = Math.round(v / 5) * 5;
    amount = Math.max(+e.target.min, Math.min(max, v));
    updateRaiseLabel();
  };
  const stepAmt = d => {
    const me = S.players.find(p => p.id === S.you);
    const step = Math.max(5, Math.round(S.hand.minRaise / 25) * 5);
    amount = Math.max(+$("#amt").min, Math.min(me.bet + me.chips, amount + d * step));
    $("#amt").value = amount;
    updateRaiseLabel();
    SFX.click();
  };
  $("#bMinus").onclick = () => stepAmt(-1);
  $("#bPlus").onclick = () => stepAmt(1);

  addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" && e.target.type !== "range") return;
    if ($("#actions").hidden) return;
    const k = e.key.toLowerCase();
    if (k === "f") act("fold");
    else if (k === "c" || k === " ") { e.preventDefault(); act("call"); }
    else if (k === "r" && !$("#bRaise").hidden) act("raise");
  });

  $("#bShow").onclick = () => { SFX.click(); Net.send({ t: "show" }); show("#muck", false); };
  $("#bMuck").onclick = () => { SFX.click(); Net.send({ t: "muck" }); show("#muck", false); };

  /* ---------------- menú / sala ---------------- */
  $("#bHost").onclick = () => { SFX.click(); hostRoom(); };
  $("#bJoin").onclick = () => { SFX.click(); myTok = ""; joinRoom($("#code").value); };
  $("#code").addEventListener("keydown", e => { if (e.key === "Enter") $("#bJoin").click(); });
  $("#code").addEventListener("input", e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });

  $("#bBot").onclick = $("#bBot2").onclick = () => { SFX.click(); Net.send({ t: "addbot" }); };
  $("#bStart").onclick = $("#bAgain").onclick = () => { SFX.click(); Net.send({ t: "start" }); };
  $("#lPlayers").onclick = e => {
    const b = e.target.closest("[data-kick]");
    if (b) { SFX.click(); Net.send({ t: "kick", id: +b.dataset.kick }); }
  };
  $("#bCopy").onclick = async () => {
    const url = location.origin + location.pathname + "?sala=" + S.code;
    try { await navigator.clipboard.writeText(url); toast("¡Enlace copiado!", 1500); }
    catch (e) { prompt("Copia este enlace:", url); }
  };

  function leave() {
    if (Net.isHost && !confirm("Eres el anfitrión: si sales, la partida se cierra para todos. ¿Salir?")) return;
    sessionStorage.removeItem("jp");
    Net.destroy();
    location.href = location.pathname;
  }
  $("#bLeave").onclick = $("#bLeave2").onclick = $("#bExit").onclick = leave;
  $("#bMute").onclick = () => { SFX.toggle(); SFX.click(); $("#bMute").textContent = SFX.muted ? "SIN SONIDO" : "SONIDO"; };

  addEventListener("beforeunload", e => {
    if (Net.isHost && S && S.players.some(p => !p.bot && p.id !== S.you)) { e.preventDefault(); e.returnValue = ""; }
  });

  /* ---------------- arranque ---------------- */
  (async () => {
    $("#name").value = localStorage.jpName || "";
    const q = new URLSearchParams(location.search).get("sala");
    if (q) $("#code").value = q.toUpperCase().slice(0, 4);
    screen("menu");

    try { await Art.init(); }
    catch (e) { toast(e.message, 8000); }
    $("#loading").hidden = true;
    Ads.start();   // los anuncios, después de que el juego esté listo

    if (typeof Peer === "undefined") {
      $("#menuMsg").textContent = "No se pudo cargar PeerJS (¿sin conexión o bloqueado?).";
      return;
    }
    // reconexión automática tras recargar
    try {
      const saved = JSON.parse(sessionStorage.jp || "null");
      if (saved && saved.code && saved.tok) {
        myTok = saved.tok;
        joinRoom(saved.code);
      }
    } catch (e) { }
  })();
})();
