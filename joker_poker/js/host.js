/* =========================================================
   HOST: servidor autoritativo de la partida
   ---------------------------------------------------------
   Se ejecuta en el navegador de quien crea la sala. Recibe
   "sockets" (de PeerJS o el local del propio host) con:
     sock.send(obj), sock.onmsg = fn(obj), sock.onclose = fn()
   Cada jugador recibe sólo SUS cartas ocultas.
   ========================================================= */

const Host = (() => {
  const ANTE = 25;
  const START_CHIPS = 1000;
  const MAX_SEATS = 8;
  const TURN_MS = 30000;
  const AWAY_MS = 8000;      // tiempo si el jugador está desconectado
  const MUCK_MS = 7000;
  // mezcla internacional (lo elige el anfitrión: todos ven los mismos nombres)
  const BOT_NAMES = ["Paco", "Lola", "Rocío", "Manolo", "Jack", "Lucy", "Hans", "Yuki",
    "Marco", "Amara", "Ivan", "Chloe", "Diego", "Ingrid", "Kenji", "Zoe", "Omar", "Elsa"];

  let code = "";
  let hostId = null;
  let members = [];          // todos (sentados y espectadores)
  let phase = "lobby";       // lobby | playing | over
  let H = null;              // estado de la mano actual
  let dealerSeat = -1;
  let handNo = 0;
  let gen = 0;               // invalida temporizadores antiguos
  let timers = [];
  let nextId = 1;
  let ranking = [];
  let active = false;

  /* ---------------- utilidades ---------------- */

  const later = (ms, fn) => {
    const g = gen;
    const h = setTimeout(() => { if (g === gen) fn(); }, ms);
    timers.push(h);
    return h;
  };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  const tokGen = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join("");

  const seated = () => members.filter(m => m.seat != null).sort((a, b) => a.seat - b.seat);
  const inHand = () => seated().filter(p => p.inHand);
  const live = () => inHand().filter(p => !p.folded);
  const canAct = p => p.inHand && !p.folded && !p.allin;
  const byId = id => members.find(m => m.id === id);

  /* Recorrido en sentido horario a partir de un asiento */
  function clockwise(fromSeat, filter) {
    const s = seated();
    if (!s.length) return [];
    let i = s.findIndex(p => p.seat > fromSeat);
    if (i < 0) i = 0;
    const out = [];
    for (let k = 0; k < s.length; k++) {
      const p = s[(i + k) % s.length];
      if (!filter || filter(p)) out.push(p);
    }
    return out;
  }

  function freeSeat() {
    const used = new Set(seated().map(p => p.seat));
    for (let i = 0; i < MAX_SEATS; i++) if (!used.has(i)) return i;
    return null;
  }

  function uniqueName(n) {
    const def = I18N.t("player");
    n = String(n || def).replace(/\s+/g, " ").trim().slice(0, 12) || def;
    let out = n, k = 2;
    while (members.some(m => m.name.toLowerCase() === out.toLowerCase())) out = n.slice(0, 10) + " " + k++;
    return out;
  }

  /* ---------------- vista personalizada ---------------- */

  function potsOf(ps) {
    const levels = [...new Set(ps.filter(p => !p.folded).map(p => p.total))].sort((a, b) => a - b);
    const out = [];
    let prev = 0;
    for (const lv of levels) {
      let amt = 0;
      for (const p of ps) amt += Math.max(0, Math.min(p.total, lv) - prev);
      const elig = ps.filter(p => !p.folded && p.total >= lv).map(p => p.id);
      const last = out[out.length - 1];
      if (last && last.elig.join() === elig.join()) last.amt += amt;
      else if (amt > 0) out.push({ amt, elig });
      prev = lv;
    }
    // dinero de retirados por encima del último nivel
    let extra = 0;
    for (const p of ps) extra += Math.max(0, p.total - prev);
    if (extra && out.length) out[out.length - 1].amt += extra;
    return out;
  }

  function view(forId) {
    const me = byId(forId);
    const s = {
      t: "s",
      code, phase, you: forId, host: hostId, ante: ANTE, max: MAX_SEATS,
      players: seated().map(p => {
        const seeCards = p.inHand && (p.id === forId || p.shown) && !(p.folded && p.id !== forId);
        return {
          id: p.id, name: p.name, seat: p.seat, chips: p.chips,
          bot: !!p.bot, on: p.bot || p.connected, out: !!p.out, place: p.place || null,
          inHand: !!p.inHand, bet: p.bet || 0, total: p.total || 0,
          folded: !!(p.inHand && p.folded), allin: !!(p.inHand && p.allin), shown: !!p.shown, mucked: !!p.mucked,
          cards: !p.inHand || (p.folded && p.id !== forId) ? [] : seeCards ? p.cards : p.cards.map(() => -1),
          last: p.last || null
        };
      }),
      spect: members.filter(m => m.seat == null).map(m => m.name),
      ranking
    };
    if (H) {
      const ps = inHand();
      const tp = byId(H.turn);
      s.hand = {
        no: H.no, board: H.board, street: H.street, dealer: H.dealerId,
        turn: H.turn, left: H.turn ? Math.max(0, H.deadline - Date.now()) : 0,
        turnMs: tp && !tp.bot && !tp.connected ? AWAY_MS : TURN_MS,
        curBet: H.curBet, minRaise: H.minRaise, stage: H.stage,
        pot: ps.reduce((a, p) => a + p.total, 0),
        pots: H.potsShown || [],
        result: H.result || null,
        muckAsk: H.muckAsk || null,
        muckLeft: H.muckAsk ? Math.max(0, H.muckDeadline - Date.now()) : 0
      };
      if (me && H.turn === forId) {
        s.hand.canRaise = me.canRaise && clockwise(me.seat, p => p !== me && canAct(p)).length > 0;
      }
    }
    return s;
  }

  function broadcast() {
    for (const m of members) {
      if (!m.bot && m.sock && m.connected) {
        try { m.sock.send(view(m.id)); } catch (e) { }
      }
    }
  }

  const sendTo = (m, o) => { try { m.sock && m.sock.send(o); } catch (e) { } };
  const fx = (o) => members.forEach(m => !m.bot && m.connected && sendTo(m, { t: "fx", ...o }));

  /* ---------------- conexiones ---------------- */

  function connect(sock, local) {
    let me = null;
    sock.onmsg = msg => {
      try { handle(msg); } catch (e) { console.error("[HOST]", e); }
    };
    sock.onclose = () => {
      if (!me || me.sock !== sock) return;   // ya reconectó con otro socket
      me.connected = false;
      me.sock = null;
      if (phase !== "playing" || me.seat == null) {
        // en el lobby, al final o espectando: se elimina
        members = members.filter(m => m !== me);
      } else if (H && H.turn === me.id) {
        // acelera su turno
        H.deadline = Math.min(H.deadline, Date.now() + AWAY_MS);
        armTurnTimer();
      }
      broadcast();
    };

    function handle(m) {
      if (m.t === "join") {
        const old = m.tok && members.find(x => x.tok === m.tok && !x.bot);
        if (old) {
          me = old;
          me.sock = sock; me.connected = true; me.lastSeen = Date.now();
        } else {
          me = {
            id: nextId++, tok: tokGen(), name: uniqueName(m.name), sock,
            connected: true, chips: 0, seat: null, lastSeen: Date.now()
          };
          if (local) hostId = me.id;
          if (phase === "lobby") me.seat = freeSeat();
          members.push(me);
        }
        sendTo(me, { t: "hi", id: me.id, tok: me.tok, code });
        broadcast();
        return;
      }
      if (!me) return;
      me.lastSeen = Date.now();
      if (m.t === "ping") return;
      if (m.t === "act") return onAction(me, m);
      if (m.t === "show" || m.t === "muck") return onMuck(me, m.t === "show");
      if (m.t === "emote") return;

      /* comandos del anfitrión */
      if (me.id !== hostId) return;
      if (m.t === "addbot" && phase !== "playing") addBot();
      else if (m.t === "kick" && phase === "lobby") {
        const k = byId(m.id);
        if (k && k.id !== hostId) {
          members = members.filter(x => x !== k);
          if (!k.bot) sendTo(k, { t: "kicked" });
        }
        broadcast();
      }
      else if (m.t === "start" && phase !== "playing") startGame();
    }
  }

  function addBot() {
    const seat = freeSeat();
    if (seat == null) return;
    const used = new Set(members.map(m => m.name));
    const free = BOT_NAMES.filter(n => !used.has("Bot " + n));
    const nm = "Bot " + (free[Math.floor(Math.random() * free.length)] || nextId);
    members.push({
      id: nextId++, name: nm, bot: true, seat, chips: 0,
      style: { aggro: 0.6 + Math.random() * 0.8, loose: 0.7 + Math.random() * 0.6 }
    });
    broadcast();
  }

  /* Latido: detecta clientes caídos sin evento close */
  setInterval(() => {
    if (!active) return;
    const now = Date.now();
    for (const m of members) {
      if (!m.bot && m.connected && m.id !== hostId && now - (m.lastSeen || 0) > 20000) {
        try { m.sock && m.sock.close && m.sock.close(); } catch (e) { }
        m.sock && m.sock.onclose && m.sock.onclose();
      }
    }
  }, 5000);

  /* ---------------- partida ---------------- */

  function startGame() {
    // quita desconectados y sienta espectadores
    members = members.filter(m => m.bot || m.connected);
    for (const m of members) if (m.seat == null) m.seat = freeSeat();
    if (seated().length < 2) return;
    gen++; clearTimers();
    for (const p of seated()) {
      p.chips = START_CHIPS; p.out = false; p.place = null;
      p.inHand = false; p.last = null;
    }
    ranking = [];
    handNo = 0;
    const s = seated();
    dealerSeat = s[Math.floor(Math.random() * s.length)].seat - 1;
    phase = "playing";
    H = null;
    broadcast();
    later(800, startHand);
  }

  function startHand() {
    const alive = seated().filter(p => p.chips > 0 && !p.out);
    if (alive.length < 2) return gameOver();

    // botón del crupier al siguiente jugador con fichas
    const d = clockwise(dealerSeat, p => p.chips > 0 && !p.out)[0];
    dealerSeat = d.seat;
    handNo++;

    for (const p of seated()) {
      Object.assign(p, {
        inHand: p.chips > 0 && !p.out, cards: [], bet: 0, total: 0, folded: false,
        allin: false, acted: false, canRaise: true, shown: false, mucked: false, last: null
      });
    }

    H = {
      no: handNo, deck: Cards.shuffled(), board: [], street: 0, dealerId: d.id,
      curBet: 0, minRaise: ANTE, turn: null, deadline: 0, lastAgg: null,
      stage: "deal", result: null, muckAsk: null, potsShown: []
    };

    // entrada obligatoria (sin ciegas)
    for (const p of inHand()) {
      const a = Math.min(ANTE, p.chips);
      p.chips -= a; p.total += a;
      if (p.chips === 0) { p.allin = true; p.last = { a: "allin", v: a }; }
    }

    // reparto: una carta a cada uno, dos vueltas, empezando a la izquierda del botón
    const order = clockwise(dealerSeat, p => p.inHand);
    for (let r = 0; r < 2; r++) for (const p of order) p.cards.push(H.deck.pop());

    fx({ e: "ante", v: ANTE });
    broadcast();
    later(600 + order.length * 2 * 160, () => startStreet(0));
  }

  function startStreet(street) {
    H.street = street;
    H.curBet = 0;
    H.minRaise = ANTE;
    H.lastAgg = null;
    for (const p of inHand()) {
      p.bet = 0; p.acted = false; p.canRaise = true;
      if (!p.folded && !p.allin) p.last = null;
    }
    const actors = live().filter(canAct);
    if (actors.length < 2 && H.stage !== "runout") {
      // nadie más puede apostar: todas las cartas boca arriba y se reparte el resto
      for (const p of live()) p.shown = true;
      H.stage = "runout";
      fx({ e: "reveal" });
    }
    if (street === 1) { H.deck.pop(); H.board.push(H.deck.pop(), H.deck.pop(), H.deck.pop()); }
    if (street === 2 || street === 3) { H.deck.pop(); H.board.push(H.deck.pop()); }

    if (actors.length < 2) {
      broadcast();
      return later(street === 0 ? 900 : 1500, () => endStreet());
    }
    H.stage = "bet";
    const first = clockwise(dealerSeat, canAct)[0];
    later(street === 0 ? 0 : 700, () => setTurn(first));
    if (street > 0) broadcast();
  }

  function setTurn(p) {
    H.turn = p.id;
    H.deadline = Date.now() + (p.bot || p.connected ? TURN_MS : AWAY_MS);
    armTurnTimer();
    broadcast();
    if (p.bot) {
      const t = 900 + Math.random() * 1500;
      later(t, () => { if (H && H.turn === p.id) botAct(p); });
    }
  }

  let turnTimer = null;
  function armTurnTimer() {
    clearTimeout(turnTimer);
    const id = H.turn, g = gen, no = H.no, st = H.street;
    turnTimer = setTimeout(() => {
      if (g !== gen || !H || H.no !== no || H.street !== st || H.turn !== id) return;
      const p = byId(id);
      if (!p) return;
      doAction(p, p.bet === H.curBet ? { a: "check" } : { a: "fold" }, true);
    }, Math.max(0, H.deadline - Date.now()) + 50);
  }

  function onAction(p, m) {
    if (!H || H.stage !== "bet" || H.turn !== p.id) return;
    doAction(p, m, false);
  }

  function doAction(p, m, timeout) {
    const toCall = H.curBet - p.bet;
    let a = m.a;

    if (a === "check" && toCall > 0) a = "fold";
    if (a === "call" && toCall === 0) a = "check";

    if (a === "fold") {
      p.folded = true;
      p.last = { a: "fold" };
    } else if (a === "check") {
      p.last = { a: "check" };
    } else if (a === "call") {
      const v = Math.min(toCall, p.chips);
      put(p, v);
      p.last = { a: p.allin ? "allin" : "call", v: p.bet };
    } else if (a === "raise" || a === "allin") {
      const maxTo = p.bet + p.chips;
      const others = clockwise(p.seat, x => x !== p && canAct(x)).length;
      if (!p.canRaise || !others) {
        // no puede subir: iguala
        return doAction(p, { a: "call" }, timeout);
      }
      let to = a === "allin" ? maxTo : Math.floor(Number(m.to) || 0);
      const minTo = H.curBet + H.minRaise;
      if (to >= maxTo) to = maxTo;
      else if (to < minTo) to = Math.min(minTo, maxTo);
      if (to <= H.curBet) return doAction(p, { a: "call" }, timeout);

      const inc = to - H.curBet;
      put(p, to - p.bet);
      if (inc >= H.minRaise) {
        // subida completa: reabre la acción
        H.minRaise = inc;
        for (const o of inHand()) if (o !== p) o.canRaise = true;
      }
      const wasBet = H.curBet === 0;
      H.curBet = to;
      H.lastAgg = p.id;
      p.last = { a: p.allin ? "allin" : wasBet ? "bet" : "raise", v: to };
    } else return;

    p.acted = true;
    p.canRaise = false;
    H.turn = null;
    fx({ e: "act", id: p.id, a: p.last.a, v: p.last.v || 0, timeout });

    if (live().length === 1) return uncontested();

    const n = clockwise(p.seat, x => canAct(x) && (!x.acted || x.bet < H.curBet))[0];
    if (n) setTurn(n);
    else { broadcast(); later(700, endStreet); }
  }

  function put(p, v) {
    v = Math.max(0, Math.min(v, p.chips));
    p.chips -= v; p.bet += v; p.total += v;
    if (p.chips === 0) p.allin = true;
  }

  /* Devuelve la apuesta que nadie ha igualado */
  function refundUncalled() {
    const ps = inHand();
    const sorted = ps.slice().sort((a, b) => b.bet - a.bet);
    if (sorted.length < 2) return;
    const [a, b] = sorted;
    const diff = a.bet - b.bet;
    if (diff > 0) {
      a.bet -= diff; a.total -= diff; a.chips += diff;
      if (a.chips > 0) a.allin = false;
    }
  }

  function endStreet() {
    H.turn = null;
    refundUncalled();
    for (const p of inHand()) p.bet = 0;
    H.potsShown = potsOf(inHand()).map(x => x.amt);

    if (H.street >= 3) return showdown();

    broadcast();
    later(H.stage === "runout" ? 300 : 500, () => startStreet(H.street + 1));
  }

  function uncontested() {
    H.turn = null;
    refundUncalled();
    const w = live()[0];
    const pot = inHand().reduce((a, p) => a + p.total, 0);
    for (const p of inHand()) p.bet = 0;
    w.chips += pot;
    H.stage = "result";
    H.potsShown = [pot];
    H.result = { winners: [{ id: w.id, amt: pot, hand: null, best: [] }], uncontested: true };
    broadcast();
    later(3200, finishHand);
  }

  /* ---------------- enfrentamiento ---------------- */

  function showdown() {
    H.stage = "showdown";
    const ps = live();
    for (const p of ps) p.eval = Cards.evaluate(p.cards.concat(H.board));

    // muestra primero el último agresor del river; si no hubo, el primero a la izquierda del botón
    let start = H.lastAgg ? byId(H.lastAgg) : clockwise(dealerSeat, x => x.inHand && !x.folded)[0];
    if (!start || start.folded) start = clockwise(dealerSeat, x => x.inHand && !x.folded)[0];
    const order = [start, ...clockwise(start.seat, x => x.inHand && !x.folded && x !== start)];

    let i = 0;
    const step = () => {
      if (i >= order.length) { H.muckAsk = null; return award(); }
      const p = order[i++];
      if (p.shown) return step();
      if (mustShow(p)) {
        p.shown = true;
        fx({ e: "flip", id: p.id });
        broadcast();
        return later(900, step);
      }
      if (p.bot || !p.connected) {
        p.mucked = true;
        p.last = { a: "muck" };
        broadcast();
        return later(500, step);
      }
      H.muckAsk = p.id;
      H.muckDeadline = Date.now() + MUCK_MS;
      H.muckResolve = show => {
        H.muckAsk = null; H.muckResolve = null;
        if (show) { p.shown = true; fx({ e: "flip", id: p.id }); }
        else { p.mucked = true; p.last = { a: "muck" }; }
        broadcast();
        later(700, step);
      };
      broadcast();
      const no = H.no;
      later(MUCK_MS, () => { if (H && H.no === no && H.muckAsk === p.id) H.muckResolve(false); });
    };
    broadcast();
    later(600, step);
  }

  function onMuck(p, show) {
    if (H && H.muckAsk === p.id && H.muckResolve) H.muckResolve(show);
  }

  /* ¿Puede ganar (o empatar) algún bote contra las manos ya mostradas? */
  function mustShow(p) {
    for (const pot of potsOf(inHand())) {
      if (!pot.elig.includes(p.id)) continue;
      const shown = pot.elig.map(byId).filter(x => x.shown && !x.mucked);
      if (!shown.length) return true;
      const best = Math.max(...shown.map(x => x.eval.score));
      if (p.eval.score >= best) return true;
    }
    return false;
  }

  function award() {
    const pots = potsOf(inHand());
    const won = {};
    const oddOrder = clockwise(dealerSeat, x => x.inHand);
    for (const pot of pots) {
      const cands = pot.elig.map(byId).filter(x => x.shown && !x.mucked);
      if (!cands.length) continue;
      const best = Math.max(...cands.map(x => x.eval.score));
      const ws = cands.filter(x => x.eval.score === best);
      const share = Math.floor(pot.amt / ws.length);
      let rem = pot.amt - share * ws.length;
      for (const w of ws) won[w.id] = (won[w.id] || 0) + share;
      for (const o of oddOrder) {
        if (!rem) break;
        if (ws.includes(o)) { won[o.id]++; rem--; }
      }
    }
    const winners = [];
    for (const id in won) {
      const p = byId(+id);
      p.chips += won[id];
      winners.push({ id: p.id, amt: won[id], hand: p.eval.name, cat: p.eval.cat, best: p.eval.best });
    }
    winners.sort((a, b) => b.amt - a.amt);
    H.stage = "result";
    H.potsShown = pots.map(x => x.amt);
    H.result = { winners, uncontested: false };
    broadcast();
    later(5200, finishHand);
  }

  function finishHand() {
    const busted = seated().filter(p => p.inHand && p.chips === 0 && !p.out);
    const remaining = seated().filter(p => !p.out && p.chips > 0).length;
    // los que caen en la misma mano: mejor puesto el que empezó con más fichas
    busted.sort((a, b) => b.total - a.total);
    busted.forEach((p, i) => {
      p.out = true;
      p.place = remaining + 1 + i;
      ranking.push({ id: p.id, name: p.name, place: p.place });
    });
    for (const p of seated()) { p.inHand = false; p.last = null; }
    H = null;
    broadcast();
    if (busted.length) fx({ e: "bust", ids: busted.map(p => p.id) });

    const alive = seated().filter(p => !p.out && p.chips > 0);
    if (alive.length < 2) return gameOver();
    later(1200, startHand);
  }

  function gameOver() {
    const w = seated().find(p => !p.out && p.chips > 0);
    if (w) { w.place = 1; ranking.push({ id: w.id, name: w.name, place: 1 }); }
    ranking.sort((a, b) => a.place - b.place);
    phase = "over";
    H = null;
    broadcast();
  }

  /* ---------------- bots ---------------- */

  function preflopStrength(c) {
    // aproximación tipo Chen normalizada 0..1
    const [a, b] = c.map(Cards.R).sort((x, y) => y - x);
    const suited = Cards.S(c[0]) === Cards.S(c[1]);
    const base = { 14: 10, 13: 8, 12: 7, 11: 6 }[a] || a / 2;
    let s = base;
    if (a === b) s = Math.max(5, base * 2);
    if (suited) s += 2;
    const gap = a - b - 1;
    if (a !== b) s -= [0, 1, 2, 4, 5][Math.min(gap, 4)];
    if (a !== b && gap <= 1 && a < 12) s += 1;
    return Math.max(0, Math.min(1, s / 20));
  }

  function botAct(p) {
    const toCall = H.curBet - p.bet;
    const pot = inHand().reduce((a, x) => a + x.total, 0);
    const opp = live().length - 1;
    const st = p.style;
    let eq;
    if (H.board.length === 0) {
      // mezcla de fuerza preflop y equity simulada
      eq = 0.5 * Cards.equity(p.cards, [], opp, 150) + 0.5 * preflopStrength(p.cards) * (opp > 2 ? 0.8 : 1);
    } else eq = Cards.equity(p.cards, H.board, opp, 220);

    const odds = toCall / (pot + toCall || 1);
    const r = Math.random();
    const raiseTo = mult => {
      const target = H.curBet + Math.max(H.minRaise, Math.round(pot * mult * st.aggro / 5) * 5);
      return { a: "raise", to: target };
    };
    const fair = 1 / (opp + 1);                    // equity "justa"
    const edge = x => fair + (1 - fair) * x;        // umbral relativo al nº de rivales

    let act;
    if (toCall === 0) {
      if (eq > edge(0.35) && r < 0.8 * st.aggro) act = raiseTo(0.5 + Math.random() * 0.5);
      else if (eq > edge(0.15) && r < 0.45 * st.aggro) act = raiseTo(0.35 + Math.random() * 0.3);
      else if (r < 0.08 * st.aggro) act = raiseTo(0.5); // farol
      else act = { a: "check" };
    } else {
      const committed = toCall >= p.chips;
      if (eq > edge(0.45) && r < 0.6 * st.aggro && !committed) act = raiseTo(0.7 + Math.random() * 0.6);
      else if (eq * st.loose > odds * 1.05 || (toCall <= ANTE && r < 0.7)) act = { a: "call" };
      else if (r < 0.04) act = { a: "call" };
      else act = { a: "fold" };
    }
    if (act.a === "raise" && act.to >= p.bet + p.chips * 0.85) act = { a: "allin" };
    doAction(p, act, false);
  }

  /* ---------------- API ---------------- */

  function init(c) {
    code = c;
    active = true;
    members = []; phase = "lobby"; H = null; ranking = [];
    gen++; clearTimers();
  }

  return { init, connect, MAX_SEATS };
})();
