/* =========================================================
   UI: pantallas, HUD, acciones y conexión
   ========================================================= */

(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const fmt = n => I18N.fmt(n);
  const T = I18N.t;

  // mensaje fijo que se vuelve a traducir si cambia el idioma
  function say(sel, key, vars) {
    const el = $(sel);
    el._i18n = key ? [key, vars] : null;
    el.textContent = key ? T(key, vars) : "";
  }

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
      backToMenu("kicked");
    }
  }

  function onLost() {
    if (reconnectTries++ < 6 && myTok) {
      toast(T("reconnecting", { n: reconnectTries }), 2500);
      setTimeout(() => joinRoom(room, true), 1500);
    } else {
      sessionStorage.removeItem("jp");
      backToMenu("lostHost");
    }
  }

  // msg: clave de texto o un Error de Net (con e.key / e.vars)
  function backToMenu(msg) {
    S = null;
    Table.reset();
    screen("menu");
    show("#actions", false); show("#muck", false); show("#waitMsg", false);
    if (msg && msg.key) say("#menuMsg", msg.key, msg.vars);
    else if (msg instanceof Error) { say("#menuMsg"); $("#menuMsg").textContent = msg.message; }
    else say("#menuMsg", msg);
    joining = false;
    history.replaceState(null, "", location.pathname);
  }

  async function hostRoom() {
    if (joining) return;
    joining = true;
    say("#menuMsg", "creating");
    try {
      await Net.host(handlers);
      Net.send({ t: "join", name: myName() });
    } catch (e) {
      if (e.key) say("#menuMsg", e.key, e.vars);
      else say("#menuMsg", "noBroker", { err: e.type || e.message });
    }
    joining = false;
  }

  async function joinRoom(code, silent) {
    code = String(code || "").trim().toUpperCase();
    if (code.length !== 4) { say("#menuMsg", "code4"); return; }
    if (joining) return;
    joining = true;
    if (!silent) say("#menuMsg", "connectingTo", { code });
    try {
      await Net.join(code, handlers);
      room = code;
      Net.send({ t: "join", name: myName(), tok: myTok });
    } catch (e) {
      if (silent && reconnectTries < 6 && myTok) { joining = false; return onLost(); }
      sessionStorage.removeItem("jp");
      backToMenu(e);
    }
    joining = false;
  }

  function myName() {
    const n = $("#name").value.trim() || T("player");
    localStorage.jpName = n;
    return n;
  }

  /* ---------------- efectos de red ---------------- */
  function onFx(m) {
    Table.fx(m);
    if (m.e === "act") {
      ({ fold: SFX.fold, check: SFX.check, call: () => SFX.chips(3), bet: () => { SFX.chips(5); SFX.mult(); }, raise: () => { SFX.chips(5); SFX.mult(); }, allin: SFX.allin }[m.a] || (() => {}))();
    } else if (m.e === "flip") SFX.flip();
    else if (m.e === "bust" && m.ids.includes(S && S.you)) { SFX.lose(); toast(T("busted")); }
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
        p.id === S.host ? `<span class="tag host">${T("tagHost")}</span>` : "",
        p.id === S.you ? `<span class="tag you">${T("tagYou")}</span>` : "",
        p.bot ? `<span class="tag bot">${T("tagBot")}</span>` : ""
      ].join("");
      const kick = isHost && p.id !== S.you ? `<button class="btn red small kick" data-kick="${p.id}">✕</button>` : "";
      return `<li><span class="nm">${esc(p.name)}</span>${tags}${kick}</li>`;
    });
    for (let i = S.players.length; i < S.max; i++) rows.push(`<li class="empty"><span class="nm">${T("freeSeat")}</span></li>`);
    $("#lPlayers").innerHTML = rows.join("");
    $("#lSpect").textContent = S.spect.length ? T("watching", { list: S.spect.join(", ") }) : "";
    show("#bBot", isHost);
    show("#bStart", isHost);
    $("#bBot").disabled = S.players.length >= S.max;
    $("#bStart").disabled = S.players.length < 2;
    $("#lMsg").textContent = isHost
      ? (S.players.length < 2 ? T("lobbyNeed") : "")
      : T("lobbyWait");
  }

  function renderOver(isHost) {
    const w = S.ranking.find(r => r.place === 1);
    $("#oWinner").textContent = w ? w.name : "-";
    $("#oRank").innerHTML = S.ranking.map(r => `<li><span class="pl">${I18N.ord(r.place)}</span><span>${esc(r.name)}</span></li>`).join("");
    show("#bAgain", isHost); show("#bBot2", isHost);
    $("#bBot2").disabled = S.players.length + S.spect.length >= S.max;
    $("#oMsg").textContent = isHost ? "" : T("overWait");
    if (w && w.id === S.you && !renderOver.cel) { renderOver.cel = true; SFX.win(); BG.pulse(5); }
    if (!w || w.id !== S.you) renderOver.cel = false;
  }

  const STREETS = ["PRE-FLOP", "FLOP", "TURN", "RIVER"];
  function renderSide(me) {
    const h = S.hand;
    $("#sCode").textContent = S.code;
    $("#sStreet").textContent = !h ? "—" : h.stage === "result" ? T("stEnd") : h.stage === "showdown" ? T("stShowdown") : STREETS[h.street] || "—";
    const pot = h ? (h.stage === "result" ? 0 : h.pot) : 0;
    $("#sPot").textContent = fmt(pot);
    if (pot !== lastPot) { bump($("#sPot").parentElement); lastPot = pot; }
    $("#sHand").textContent = h ? h.no : "-";
    $("#sAnte").textContent = S.ante;
    $("#sChips").textContent = me ? fmt(me.chips) : "—";
    const alive = S.players.filter(p => !p.out).length;
    $("#sAlive").textContent = alive + " / " + S.players.length;
  }

  function renderActions(me) {
    const h = S.hand;
    const myTurn = !!(me && h && h.turn === S.you && h.stage === "bet");
    const muck = !!(me && h && h.muckAsk === S.you);

    show("#actions", myTurn);
    show("#muck", muck);

    // mensaje de espera
    let wait = "";
    if (!me) wait = T("spectating");
    else if (me.out) wait = T("eliminated", { place: I18N.ord(me.place) });
    else if (h && h.turn && !myTurn) {
      const tp = S.players.find(p => p.id === h.turn);
      if (tp) wait = T("turnOf", { name: tp.name });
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

    $("#bCall").innerHTML = esc(toCall <= 0 ? T("check") : toCall >= me.chips ? T("allinN", { n: fmt(me.chips) }) : T("call", { n: fmt(toCall) })) + "<small>C</small>";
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
    const txt = amount >= maxTo ? T("allinN", { n: fmt(maxTo) }) : T(h.curBet === 0 ? "bet" : "raiseTo", { n: fmt(amount) });
    $("#bRaise").innerHTML = esc(txt) + "<small>R</small>";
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
    if ($("#actions").hidden || !$("#settings").hidden) return;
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
    try { await navigator.clipboard.writeText(url); toast(T("copied"), 1500); }
    catch (e) { prompt(T("copyThis"), url); }
  };

  function leave() {
    if (Net.isHost && !confirm(T("leaveHost"))) return;
    sessionStorage.removeItem("jp");
    Net.destroy();
    location.href = location.pathname;
  }
  $("#bLeave").onclick = $("#bLeave2").onclick = $("#bExit").onclick = leave;

  /* ---------------- ajustes (idioma y volumen) ---------------- */
  // selector estilo Balatro: ◀ [valor] ▶ con pips debajo
  function cycler(sel, { count, get, set, label, pips }) {
    const root = $(sel);
    const val = root.querySelector(".cyc-val");
    const pipBox = root.querySelector(".cyc-pips");
    const draw = () => {
      const i = get();
      val.textContent = label(i);
      const n = pips || count;
      pipBox.innerHTML = Array.from({ length: n }, (_, k) => `<i class="${(pips ? k < i : k === i) ? "on" : ""}"></i>`).join("");
    };
    const step = d => {
      const i = get(), n = (i + d + count) % count;   // da la vuelta, como en Balatro
      if (n === i) return;
      set(n);
      draw();
      bump(val);
      SFX.click();
    };
    root.querySelectorAll(".cyc-arrow").forEach(b => b.onclick = () => step(+b.dataset.dir));
    root.querySelector(".cyc-box").onclick = () => step(1);
    root.addEventListener("keydown", e => {
      if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    });
    return draw;
  }

  const drawLang = cycler("#cycLang", {
    count: I18N.LANGS.length,
    get: () => I18N.LANGS.indexOf(I18N.lang),
    set: i => I18N.set(I18N.LANGS[i]),
    label: i => I18N.NATIVE[I18N.LANGS[i]]
  });
  const drawVol = cycler("#cycVol", {
    count: 11, pips: 10,
    get: () => SFX.volume,
    set: v => SFX.setVolume(v),
    label: v => v * 10 + "%"
  });

  let setReturn = null;
  function openSettings() {
    SFX.click();
    setReturn = document.activeElement;
    drawLang(); drawVol();
    show("#settings", true);
    $("#cycLang .cyc-arrow.r").focus();
  }
  function closeSettings() {
    if ($("#settings").hidden) return;
    SFX.click();
    show("#settings", false);
    if (setReturn && setReturn.focus) setReturn.focus();
  }
  $("#bSettings").onclick = $("#bSet2").onclick = openSettings;
  $("#bSetBack").onclick = closeSettings;
  $("#settings").addEventListener("pointerdown", e => { if (e.target.id === "settings") closeSettings(); });
  addEventListener("keydown", e => { if (e.key === "Escape") closeSettings(); });

  // al cambiar de idioma: textos dinámicos, logo y estado actual
  I18N.onChange(() => {
    document.querySelectorAll("*").forEach(el => { if (el._i18n) el.textContent = T(el._i18n[0], el._i18n[1]); });
    if (S) render(S);
  });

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

    if (typeof Peer === "undefined" || typeof RTC === "undefined") {
      say("#menuMsg", "noPeer");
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
