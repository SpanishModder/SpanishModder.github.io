/* =========================================================
   MESA: render en canvas con animaciones
   ========================================================= */

const Table = (() => {
  const cv = document.getElementById("cv");
  const g = cv.getContext("2d");

  let S = null;              // estado actual
  let recvAt = 0;            // performance.now() al recibir el estado
  let L = null;              // layout del frame
  const views = new Map();   // cartas animadas
  let flyers = [];           // fichas volando
  let floats = [];           // textos flotantes
  let banner = null;         // cartel de mano ganadora
  let shake = 0;
  let mouse = { x: -1, y: -1 };
  let reserve = { left: 0, top: 0, bottom: 0, actW: 0 };
  let lastHandNo = null;
  let lastTick = -1;
  let myBest = null;

  const now = () => performance.now() / 1000;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const fmt = n => I18N.fmt(n);
  const T = I18N.t;
  const live = v => typeof v === "function" ? v() : v;   // textos que se traducen al dibujar

  addEventListener("pointermove", e => { mouse.x = e.clientX; mouse.y = e.clientY; });
  addEventListener("pointerleave", () => { mouse.x = mouse.y = -1; });

  /* ---------------- layout ---------------- */

  function computeLayout() {
    const W = innerWidth, Hh = innerHeight;
    const ax = reserve.left, ay = reserve.top;
    const aw = W - ax, ah = Hh - ay - reserve.bottom;
    const portrait = aw < ah;
    const big = clamp(portrait ? Math.min(ah * 0.18, aw * 0.28) : Math.min(ah * 0.22, aw * 0.16), 64, 170);
    const cx = ax + aw / 2;
    const plateW = portrait ? clamp(aw / 4.4, 80, 120) : clamp(big * 1.05, 92, 168);
    const plateH = Math.round(plateW * 0.46);
    const small = portrait ? big * 0.45 : big * 0.52;

    // vertical: los rivales van en filas arriba (grid)
    let grid = null, cy = ay + ah * 0.42;
    if (portrait) {
      const nSeated = S ? S.players.length : 2;
      const meIn = S && S.players.some(p => p.id === S.you);
      const m = Math.max(1, nSeated - (meIn ? 1 : 0));
      const perRow = Math.min(m, Math.max(2, Math.floor(aw / (plateW + 8))));
      const rows = Math.ceil(m / perRow);
      const rowH = small * 0.8 + plateH + 48;
      grid = { m, perRow, rows, rowH, top: ay + small * 0.8 + 8 };
      const gridBottom = grid.top - small * 0.8 + rows * rowH;
      cy = gridBottom + big * 0.42 + big * 0.35 + 10 + Math.min(big * 0.78, (aw * 0.86 / 5.6) * Art.CH / Art.CW) * 0.5;
    }
    const rx = portrait ? aw * 0.47 : Math.max(aw * 0.36, 140);
    const ry = portrait ? ah * 0.46 : Math.max(ah * 0.27, 90);
    const boardH = Math.min(big * 0.78, (aw * 0.86 / 5.6) * Art.CH / Art.CW);
    // mis cartas: centradas en el hueco libre a la izquierda del panel de acciones
    let myX = cx;
    if (reserve.actW) {
      const cardsW = big * (Art.CW / Art.CH) * 2.1;
      const groupW = plateW * 1.25 + cardsW;
      const free = aw - reserve.actW - 24;
      if (free > groupW) myX = ax + free / 2 + plateW * 0.6;
    }
    return {
      portrait, grid, tcy: portrait ? ay + ah * 0.5 : cy,
      W, Hh, ax, ay, aw, ah, cx, cy, rx, ry, big,
      small, boardH, plateW, plateH,
      pot: { x: cx, y: cy - boardH * 0.5 - big * 0.42 },
      myCards: { x: myX, y: ay + ah - big * 0.55 }
    };
  }

  function seatOf(p) {
    const ps = S.players;
    const n = ps.length;
    let base = ps.findIndex(x => x.id === S.you);
    const meSeated = base >= 0;
    if (base < 0) base = 0;
    const i = ps.indexOf(p);
    const k = (i - base + n) % n;
    const isMe = meSeated && k === 0;

    if (isMe) {
      const cardsW = L.big * (Art.CW / Art.CH) * 2.1;
      const mx = L.myCards.x;
      return {
        me: true,
        plate: { x: mx - cardsW / 2 - L.plateW * 0.62, y: L.myCards.y + L.big * 0.05 },
        cards: L.myCards,
        bet: { x: L.cx, y: (L.cy + L.boardH * 0.6 + L.myCards.y - L.big * 0.85) / 2 },
        dealer: { x: mx + cardsW / 2 + L.plateH * 0.5, y: L.myCards.y + L.big * 0.3 }
      };
    }
    // reparte el resto sobre la elipse (deja hueco abajo para mí)
    const slots = meSeated ? n : n + 1;
    const kk = meSeated ? k : k + 1;
    let a = Math.PI / 2 + kk * 2 * Math.PI / slots;
    let ex = Math.cos(a), ey = Math.sin(a);
    let plate = { x: L.cx + ex * L.rx * 1.06, y: L.cy + ey * L.ry * 1.18 };
    if (L.portrait) {
      // vertical: filas arriba, en orden horario (abajo-izq -> arriba -> abajo-der)
      const G = L.grid, j = kk - 1;
      let row, col, inRow;
      if (G.rows === 1) { row = 0; col = j; inRow = G.m; }
      else {
        const b = G.m - G.perRow, bl = Math.ceil(b / 2);
        if (j < bl) { row = 1; col = bl - 1 - j; inRow = b; }
        else if (j < bl + G.perRow) { row = 0; col = j - bl; inRow = G.perRow; }
        else { row = 1; inRow = b; col = b - 1 - (j - bl - G.perRow); }
      }
      const cellW = L.aw / inRow;
      plate = { x: L.ax + cellW * (col + 0.5), y: G.top + L.plateH / 2 + row * G.rowH };
      const bet = { x: plate.x + L.plateW * 0.28, y: plate.y + L.plateH / 2 + L.big * 0.22 };
      return {
        me: false, plate,
        cards: { x: plate.x, y: plate.y - L.plateH * 0.5 - L.small * 0.3 },
        bet,
        dealer: { x: Math.min(plate.x + L.plateW * 0.5 + 4, L.W - 12), y: plate.y - L.plateH * 0.35 }
      };
    }
    plate.x = clamp(plate.x, L.ax + L.plateW * 0.6, L.W - L.plateW * 0.6);
    plate.y = clamp(plate.y, L.ay + L.plateH / 2 + L.small * 0.82 + 6, L.ay + L.ah - L.plateH);
    return {
      me: false,
      plate,
      cards: { x: plate.x, y: plate.y - L.plateH * 0.5 - L.small * 0.3 },
      bet: betSpot(ex, ey),
      dealer: { x: plate.x + L.plateW * 0.5 + 4, y: plate.y - L.plateH * 0.35 }
    };
  }

  // posición de la apuesta: anillo interior, evitando tablero y bote
  function betSpot(ex, ey) {
    const bw = L.boardH * Art.CW / Art.CH;
    let x = L.cx + ex * L.rx * 0.74, y = L.cy + ey * L.ry * 0.66;
    const boardHalf = bw * 2.9;
    if (Math.abs(ey) < 0.55) x = L.cx + Math.sign(ex || 1) * Math.max(Math.abs(x - L.cx), boardHalf);
    if (ey < -0.3 && Math.abs(x - L.cx) < L.big * 0.85) x = L.cx + L.big * 1.05; // no tapar el bote
    return { x, y };
  }

  // punto desde el que se reparten las cartas: el botón del crupier
  function dealFrom() {
    const p = S && S.hand && S.players.find(x => x.id === S.hand.dealer);
    return p ? seatOf(p).dealer : { x: L.cx, y: L.cy };
  }

  /* ---------------- estado entrante ---------------- */

  function setState(s, prev) {
    S = s;
    recvAt = performance.now();
    if (!s.hand) myBest = null;

    // fichas que van de las apuestas al bote cuando acaba la calle
    if (prev && prev.hand && s.hand && prev.hand.no === s.hand.no) {
      L = L || computeLayout();
      for (const pp of prev.players) {
        const p = s.players.find(x => x.id === pp.id);
        if (p && pp.bet > 0 && p.bet === 0 && !(p.chips > pp.chips)) {
          const st = seatOf(p);
          fly(st.bet, L.pot, pp.bet, 0);
        }
      }
    }
    // nueva mano: las entradas vuelan al bote
    if (s.hand && s.hand.no !== lastHandNo) {
      lastHandNo = s.hand.no;
      banner = null;
      L = L || computeLayout();
      s.players.filter(p => p.inHand).forEach((p, i) => {
        fly(seatOf(p).plate, L.pot, Math.min(s.ante, p.total), i * 0.05);
      });
      SFX.chips(5);
    }
    // resultado
    if (s.hand && s.hand.result && !(prev && prev.hand && prev.hand.result && prev.hand.no === s.hand.no)) {
      onResult(s);
    }
  }

  function onResult(s) {
    const r = s.hand.result;
    const ws = r.winners;
    ws.forEach((w, i) => {
      const p = s.players.find(x => x.id === w.id);
      if (!p) return;
      const st = seatOf(p);
      fly(L.pot, st.plate, w.amt, 0.5 + i * 0.25);
      floats.push({ text: "+" + fmt(w.amt), x: st.plate.x, y: st.plate.y - L.plateH, t0: now() + 0.9 + i * 0.25, dur: 1.8, color: "#ffd65a", size: L.big * 0.26 });
    });
    const w0 = ws[0] && s.players.find(x => x.id === ws[0].id);
    const iWon = ws.some(w => w.id === s.you);
    if (r.uncontested) {
      banner = { title: w0 ? w0.name : "", sub: () => T("takesPot"), t0: now(), color: "#009dff", small: true };
    } else {
      const names = ws.map(w => s.players.find(x => x.id === w.id)?.name).filter(Boolean);
      banner = {
        title: () => ws[0] ? I18N.handName(ws[0].cat, ws[0].best).toUpperCase() : "",
        sub: () => ws.length > 1 ? T("splitPot", { list: names.join(", ") }) : T("wins", { name: names[0] || "" }),
        t0: now() + 0.2, color: ["#5a7a80", "#009dff", "#009dff", "#4bc292", "#fda200", "#fda200", "#fe5f55", "#c04ef5", "#ffd65a"][ws[0]?.cat || 0]
      };
      if ((ws[0]?.cat || 0) >= 6) { shake = 10; BG.pulse(4); }
    }
    if (iWon) { SFX.win(); BG.set("win"); setTimeout(() => BG.set("felt"), 3500); }
    else if (s.players.some(p => p.id === s.you && p.inHand && !p.folded)) SFX.lose();
    else SFX.chips(4);
  }

  function fx(e) {
    if (e.e === "act" && e.a === "allin") { shake = 8; BG.pulse(3.5); BG.set("allin"); setTimeout(() => BG.set("felt"), 1600); }
    if (e.e === "reveal") { BG.pulse(2.5); }
  }

  function fly(from, to, amt, delay) {
    if (!amt || amt <= 0) return;
    flyers.push({ fx: from.x, fy: from.y, tx: to.x, ty: to.y, amt, t0: now() + delay, dur: 0.45 + Math.random() * 0.1, sound: true });
  }

  /* ---------------- cartas deseadas ---------------- */

  function desiredCards() {
    const out = [];
    if (!S || !S.hand) return out;
    const h = S.hand;
    const res = h.result && !h.result.uncontested ? h.result : null;
    const winBest = new Set();
    if (res) res.winners.forEach(w => (w.best || []).forEach(c => winBest.add(c)));
    const winIds = new Set(res ? res.winners.map(w => w.id) : []);

    // mano propia (ayuda)
    const me = S.players.find(p => p.id === S.you);
    myBest = null;
    if (me && me.inHand && me.cards.length && me.cards[0] >= 0) {
      myBest = Cards.evaluate(me.cards.concat(h.board));
    }
    const myBestSet = new Set(myBest && !res && !me.folded ? madeCards(myBest) : []);

    // orden de reparto (izquierda del botón)
    const ps = S.players;
    const di = ps.findIndex(p => p.id === h.dealer);
    const order = [];
    for (let k = 1; k <= ps.length; k++) { const p = ps[(di + k) % ps.length]; if (p.inHand) order.push(p); }

    order.forEach((p, oi) => {
      const st = seatOf(p);
      const hh = st.me ? L.big : L.small;
      p.cards.forEach((c, i) => {
        const w = hh * Art.CW / Art.CH;
        const spread = st.me ? w * 1.05 : w * 0.55;
        const isWin = winIds.has(p.id) && winBest.has(c);
        out.push({
          key: `h${h.no}_${p.id}_${i}`,
          c, h: hh,
          x: st.cards.x + (i - 0.5) * spread,
          y: st.cards.y - (isWin ? hh * 0.15 : 0),
          rot: st.me ? (i - 0.5) * 0.12 : (i - 0.5) * 0.18,
          delay: (i * order.length + oi) * 0.16,
          mine: st.me,
          glow: isWin ? 1 : (st.me && myBestSet.has(c) ? 0.3 : 0),
          dim: (res && !winIds.has(p.id)) || (st.me && p.folded) ? 1 : 0,
          sway: oi * 1.3 + i
        });
      });
    });

    const bh = L.boardH, bw = bh * Art.CW / Art.CH;
    h.board.forEach((c, i) => {
      const isWin = winBest.has(c);
      out.push({
        key: `b${h.no}_${i}`, c, h: bh,
        x: L.cx + (i - 2) * bw * 1.12, y: L.cy + bh * 0.1 - (isWin ? bh * 0.12 : 0),
        rot: 0, delay: i < 3 ? i * 0.14 : 0, board: true,
        glow: isWin ? 1 : (myBestSet.has(c) ? 0.3 : 0),
        dim: res && winBest.size && !isWin ? 0.6 : 0,
        sway: 10 + i
      });
    });
    return out;
  }

  // cartas que forman la jugada (sin los "kickers")
  function madeCards(ev) {
    if (!ev || ev.cat === 0) return [];
    if ([4, 5, 8].includes(ev.cat)) return ev.best;
    const cnt = {};
    ev.best.forEach(c => cnt[Cards.R(c)] = (cnt[Cards.R(c)] || 0) + 1);
    return ev.best.filter(c => cnt[Cards.R(c)] >= 2);
  }

  function syncViews(t) {
    const want = desiredCards();
    const keys = new Set();
    for (const d of want) {
      keys.add(d.key);
      let v = views.get(d.key);
      if (!v) {
        const from = dealFrom();
        v = {
          x: from.x, y: from.y, rot: -0.3, flip: -1, h: d.h * 0.5, c: d.c,
          born: t + d.delay, arrived: false, alpha: 1, leaving: false, sound: false
        };
        views.set(d.key, v);
      }
      // carta descubierta (enfrentamiento): voltear
      if (v.c !== d.c) {
        if (v.c < 0 && d.c >= 0) { v.flip = -Math.abs(v.flip || 1); SFX.flip(); }
        v.c = d.c;
      }
      Object.assign(v, { tx: d.x, ty: d.y, trot: d.rot, th: d.h, mine: d.mine, glowT: d.glow, dimT: d.dim, sway: d.sway, board: d.board, leaving: false });
    }
    for (const [k, v] of views) {
      if (!keys.has(k) && !v.leaving) {
        v.leaving = true;
        v.tx = L.cx; v.ty = L.cy - L.ry * 0.2; v.trot = 0.6;
        v.glowT = 0; v.dimT = 0; v.th = v.h * 0.7;
      }
    }
  }

  /* ---------------- dibujo ---------------- */

  function drawTable() {
    const { cx, rx, ry } = L, cy = L.tcy;
    g.save();
    // sombra
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.beginPath(); g.ellipse(cx + 6, cy + 12, rx + 18, ry + 18, 0, 0, 7); g.fill();
    // borde
    g.fillStyle = "#1e2b2d";
    g.beginPath(); g.ellipse(cx, cy + 6, rx + 18, ry + 18, 0, 0, 7); g.fill();
    g.fillStyle = "#3a5055";
    g.beginPath(); g.ellipse(cx, cy, rx + 18, ry + 18, 0, 0, 7); g.fill();
    // tapete translúcido
    g.fillStyle = "rgba(8,40,30,0.55)";
    g.beginPath(); g.ellipse(cx, cy, rx + 4, ry + 4, 0, 0, 7); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.08)";
    g.lineWidth = 3;
    g.setLineDash([10, 8]);
    g.beginPath(); g.ellipse(cx, cy, rx - 14, ry - 14, 0, 0, 7); g.stroke();
    g.setLineDash([]);
    g.restore();

    // huecos del tablero
    const bh = L.boardH, bw = bh * Art.CW / Art.CH;
    for (let i = 0; i < 5; i++) Art.slot(g, cx + (i - 2) * bw * 1.12, L.cy + bh * 0.1, bh);

  }

  function drawPot() {
    if (!S.hand) return;
    const h = S.hand;
    const bets = S.players.reduce((a, p) => a + p.bet, 0);
    let pot = h.stage === "result" ? 0 : h.pot - bets;
    const inflight = flyers.filter(f => f.ty === L.pot.y && f.tx === L.pot.x && now() < f.t0 + f.dur).reduce((a, f) => a + f.amt, 0);
    const shownPot = Math.max(0, pot - inflight);
    Art.stack(g, shownPot, L.pot.x, L.pot.y, L.big * 0.2);

    // etiqueta estilo "fichas" de Balatro
    const lw = L.big * 1.15, lh = L.big * 0.24;
    const lx = L.pot.x - lw / 2, ly = L.pot.y + L.big * 0.1;
    Art.panel(g, lx, ly, lw, lh, "#009dff", "#0057a1", 6, 3);
    Art.text(g, T("pot", { n: fmt(Math.max(0, pot)) }), L.pot.x, ly + lh / 2, lh * 0.72, "#fff");
    if (h.pots && h.pots.length > 1 && h.stage !== "result") {
      Art.text(g, h.pots.map((v, i) => T(i ? "sidePot" : "mainPot", { n: fmt(v) })).join(" · "), L.pot.x, ly + lh * 1.6, lh * 0.5, "#cfe");
    }
  }

  function drawPlate(p, st, t) {
    const { plateW: w, plateH: h } = L;
    const x = st.plate.x - w / 2, y = st.plate.y - h / 2;
    const isTurn = S.hand && S.hand.turn === p.id;
    const out = p.out;
    g.save();
    if (out || p.folded) g.globalAlpha = 0.55;

    if (isTurn) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      g.fillStyle = `rgba(255,214,90,${0.5 + pulse * 0.5})`;
      Art.rr(g, x - 4, y - 4, w + 8, h + 12, 10); g.fill();
    }
    Art.panel(g, x, y, w, h, st.me ? "#4a6a70" : "#3a5055", "#1e2b2d", 8, 4);
    // nombre
    Art.text(g, p.name, x + w / 2, y + h * 0.28, h * 0.32, p.on ? "#fff" : "#9aa", "center");
    // fichas
    const bx = x + w * 0.08, bw = w * 0.84, by = y + h * 0.52, bh = h * 0.38;
    g.fillStyle = "#1e2b2d"; Art.rr(g, bx, by, bw, bh, 5); g.fill();
    Art.chip(g, "red", bx + bh * 0.55, by + bh / 2, bh * 0.85);
    Art.text(g, out ? (p.place ? I18N.ord(p.place) : T("out")) : fmt(p.chips), bx + bw / 2 + bh * 0.25, by + bh / 2, bh * 0.78, out ? "#fe5f55" : "#ffd65a");

    // temporizador
    if (isTurn && S.hand.left > 0) {
      const left = Math.max(0, S.hand.left - (performance.now() - recvAt));
      const f = left / (S.hand.turnMs || 30000);
      g.fillStyle = "#1e2b2d"; Art.rr(g, x, y + h + 6, w, 6, 3); g.fill();
      g.fillStyle = f < 0.2 ? "#fe5f55" : "#ffd65a"; Art.rr(g, x, y + h + 6, w * f, 6, 3); g.fill();
      if (p.id === S.you && left < 5000) {
        const sec = Math.ceil(left / 1000);
        if (sec !== lastTick) { lastTick = sec; SFX.tick(); }
      }
    }
    g.restore();

    // etiqueta de acción / estado
    let tag = null;
    if (!p.on && !p.bot && !out) tag = [T("offline"), "#5a5a5a", "#333"];
    else if (p.allin && p.inHand && !p.folded) tag = [T("aAllin"), "#fe5f55", "#a02721"];
    else if (p.last) {
      const L2 = {
        fold: [T("aFold"), "#7a7a7a", "#444"], check: [T("aCheck"), "#009dff", "#0057a1"],
        call: [T("aCall"), "#009dff", "#0057a1"], bet: [T("aBet"), "#fda200", "#a66a00"],
        raise: [T("aRaise"), "#fda200", "#a66a00"], muck: [T("aMuck"), "#7a7a7a", "#444"], allin: [T("aAllin"), "#fe5f55", "#a02721"]
      }[p.last.a];
      if (L2) tag = L2;
    }
    if (tag) {
      const th = h * 0.34, tw = Math.max(w * 0.55, tag[0].length * th * 0.55);
      const tx = st.plate.x - tw / 2, ty = y - th - 6;
      if (L.portrait && !st.me && !p.folded && p.inHand) {
        const tw2 = w * 0.52;
        Art.panel(g, x, y + h + 8, tw2, th, tag[1], tag[2], 5, 2);
        Art.text(g, tag[0], x + tw2 / 2, y + h + 8 + th / 2, Math.min(th * 0.75, tw2 / tag[0].length * 1.7), "#fff");
      } else if (st.me || p.folded || !p.inHand) {
        Art.panel(g, tx, ty, tw, th, tag[1], tag[2], 5, 2);
        Art.text(g, tag[0], st.plate.x, ty + th / 2, th * 0.75, "#fff");
      } else {
        Art.panel(g, tx, y + h + 14, tw, th, tag[1], tag[2], 5, 2);
        Art.text(g, tag[0], st.plate.x, y + h + 14 + th / 2, th * 0.75, "#fff");
      }
    }
  }

  function drawBets() {
    for (const p of S.players) {
      if (!p.bet) continue;
      const st = seatOf(p);
      Art.stack(g, p.bet, st.bet.x, st.bet.y, L.big * 0.17);
      Art.text(g, fmt(p.bet), st.bet.x, st.bet.y + L.big * 0.17, L.big * 0.13, "#fff");
    }
  }

  function drawDealer() {
    if (!S.hand) return;
    const p = S.players.find(x => x.id === S.hand.dealer);
    if (!p) return;
    const st = seatOf(p);
    Art.chip(g, "joker", st.dealer.x, st.dealer.y, L.plateH * 0.62);
  }

  function drawCards(t, dt, mine) {
    const k = Math.min(1, dt * 11);
    const list = [...views.entries()].filter(([, v]) => !!v.mine === mine);
    for (const [key, v] of list) {
      if (t < v.born) continue;
      if (!v.sound) { v.sound = true; SFX.deal(); }
      const prog = t - v.born;
      v.x = lerp(v.x, v.tx, k); v.y = lerp(v.y, v.ty, k);
      v.rot = lerp(v.rot, v.trot, k); v.h = lerp(v.h, v.th, k);
      v.glow = lerp(v.glow || 0, v.glowT || 0, k * 0.6);
      v.dim = lerp(v.dim || 0, v.dimT || 0, k * 0.5);
      // voltear tras llegar (tablero y mis cartas)
      const close = Math.hypot(v.x - v.tx, v.y - v.ty) < 6;
      const wantFace = (v.mine || v.board) ? (close && prog > 0.2 ? 1 : -1) : 1;
      if (v.flip < wantFace) {
        const before = v.flip;
        v.flip = Math.min(wantFace, v.flip + dt * 7);
        if (before <= 0 && v.flip > 0 && (v.mine || v.board) && v.c >= 0 && !v.flipped) { v.flipped = true; SFX.flip(); }
      }
      if (v.leaving) {
        v.alpha -= dt * 4;
        if (v.alpha <= 0) { views.delete(key); continue; }
      }
      // balanceo y efecto 3D con el ratón para mis cartas
      let rot = v.rot + Math.sin(t * 1.4 + v.sway) * 0.018;
      let y = v.y + Math.sin(t * 1.9 + v.sway * 2) * v.h * 0.012;
      let skX = 0, skY = 0, sc = 1;
      if (v.mine && !v.leaving) {
        const w = v.h * Art.CW / Art.CH;
        const dx = (mouse.x - v.x) / (w / 2), dy = (mouse.y - y) / (v.h / 2);
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
          skX = -dx * 0.08; skY = dy * 0.05; sc = 1.06; y -= v.h * 0.06;
          if (!v.hover) { v.hover = true; SFX.hover(); }
        } else v.hover = false;
      }
      g.save();
      g.globalAlpha = clamp(v.alpha, 0, 1);
      Art.card(g, v.c, v.x, y, v.h * sc, { rot, flip: v.flip, skewX: skX, skewY: skY, glow: v.glow * (0.75 + 0.25 * Math.sin(t * 5)), dim: v.dim });
      g.restore();
    }
  }

  function drawHandHelper(t) {
    const me = S.players.find(p => p.id === S.you);
    if (!myBest || !me || me.folded || !S.hand) return;
    const y = L.myCards.y - L.big * 0.72;
    const txt = myBest.name.toUpperCase();
    const h = L.big * 0.22, w = Math.max(L.big * 1.3, txt.length * h * 0.58 + h);
    const bob = Math.sin(t * 2.2) * 1.5;
    Art.panel(g, L.cx - w / 2, y - h / 2 + bob, w, h, "#fe5f55", "#a02721", 6, 3);
    Art.text(g, txt, L.cx, y + bob, h * 0.72, "#fff");
  }

  function drawFlyers(t) {
    flyers = flyers.filter(f => {
      const p = (t - f.t0) / f.dur;
      if (p < 0) return true;
      if (f.sound) { f.sound = false; SFX.chip(); }
      if (p >= 1) return false;
      const e = easeOut(p);
      const x = lerp(f.fx, f.tx, e), y = lerp(f.fy, f.ty, e) - Math.sin(p * Math.PI) * 30;
      Art.stack(g, Math.min(f.amt, 300), x, y, L.big * 0.17, 4);
      return true;
    });
  }

  function drawFloats(t) {
    floats = floats.filter(f => {
      const p = (t - f.t0) / f.dur;
      if (p < 0) return true;
      if (p >= 1) return false;
      g.save();
      g.globalAlpha = p > 0.7 ? (1 - p) / 0.3 : 1;
      const s = p < 0.15 ? lerp(0.4, 1.2, p / 0.15) : lerp(1.2, 1, Math.min(1, (p - 0.15) * 4));
      Art.text(g, f.text, f.x, f.y - p * 40, f.size * s, f.color, "center", { outline: 4 });
      g.restore();
      return true;
    });
  }

  function drawBanner(t) {
    if (!banner || t < banner.t0) return;
    const p = t - banner.t0;
    if (p > 4.6) return;
    const pop = p < 0.25 ? easeOut(p / 0.25) * 1.15 : lerp(1.15, 1, Math.min(1, (p - 0.25) * 5));
    const alpha = p > 4.1 ? (4.6 - p) / 0.5 : 1;
    const y = L.cy - L.boardH * 0.95;
    const h = L.big * (banner.small ? 0.3 : 0.42);
    g.save();
    g.globalAlpha = clamp(alpha, 0, 1);
    g.translate(L.cx, y);
    g.rotate(Math.sin(t * 3) * 0.025);
    g.scale(pop, pop);
    g.font = `${Math.round(h * 0.8)}px m6x11, monospace`;
    const w = Math.max(g.measureText(live(banner.title)).width + h * 1.2, L.big * 1.8);
    Art.panel(g, -w / 2, -h / 2, w, h, banner.color, "rgba(0,0,0,0.45)", 10, 5);
    Art.text(g, live(banner.title), 0, 0, h * 0.8, "#fff", "center", { outline: 0 });
    Art.text(g, live(banner.sub), 0, h * 0.98, h * 0.42, "#fff", "center", { outline: 4 });
    g.restore();
  }

  /* ---------------- bucle ---------------- */

  let last = performance.now();
  function frame(nowMs) {
    const dt = Math.min(0.05, (nowMs - last) / 1000);
    last = nowMs;
    const t = nowMs / 1000;

    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = innerWidth, Hh = innerHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, Hh);
    g.imageSmoothingEnabled = false;

    if (S && S.phase !== "lobby" && Art.ready) {
      L = computeLayout();
      shake *= Math.pow(0.02, dt);
      if (shake > 0.3) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

      syncViews(t);
      drawTable();
      drawPot();
      drawBets();
      drawCards(t, dt, false);
      for (const p of S.players) drawPlate(p, seatOf(p), t);
      drawDealer();
      drawCards(t, dt, true);
      drawHandHelper(t);
      drawFlyers(t);
      drawFloats(t);
      drawBanner(t);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    setState, fx,
    setReserve(r) { reserve = r; },
    reset() { views.clear(); flyers = []; floats = []; banner = null; S = null; lastHandNo = null; },
    get myBest() { return myBest; }
  };
})();
