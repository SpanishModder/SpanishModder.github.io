/* =========================================================
   CARTAS Y EVALUACIÓN DE MANOS (compartido host / cliente)
   ---------------------------------------------------------
   Una carta es un entero 0..51:
     rango = (c >> 2) + 2   -> 2..14 (14 = As)
     palo  =  c & 3         -> 0 ♥, 1 ♣, 2 ♦, 3 ♠
   (mismo orden de filas que sprites/deck.png)
   ========================================================= */

const Cards = (() => {
  const R = c => (c >> 2) + 2;
  const S = c => c & 3;

  const RANK_TXT = { 11: "J", 12: "Q", 13: "K", 14: "A" };
  const SUIT_TXT = ["♥", "♣", "♦", "♠"];
  const name = c => (RANK_TXT[R(c)] || R(c)) + SUIT_TXT[S(c)];

  const HAND_NAMES = [
    "Carta alta", "Pareja", "Doble pareja", "Trío", "Escalera",
    "Color", "Full", "Póker", "Escalera de color"
  ];

  /* Baraja barajada con aleatoriedad criptográfica (Fisher-Yates) */
  function shuffled() {
    const d = Array.from({ length: 52 }, (_, i) => i);
    const rnd = new Uint32Array(52);
    crypto.getRandomValues(rnd);
    for (let i = 51; i > 0; i--) {
      const j = rnd[i] % (i + 1);
      [d[i], d[j]] = [d[j], d[i]];
    }
    return d;
  }

  const desc = (a, b) => R(b) - R(a);

  function straightHigh(rankSet) {
    for (let h = 14; h >= 5; h--) {
      let ok = true;
      for (let k = 0; k < 5; k++) {
        let r = h - k;
        if (r === 1) r = 14;
        if (!rankSet.has(r)) { ok = false; break; }
      }
      if (ok) return h;
    }
    return 0;
  }

  function pickStraight(cards, h) {
    const out = [];
    for (let k = 0; k < 5; k++) {
      let r = h - k;
      if (r === 1) r = 14;
      out.push(cards.find(c => R(c) === r));
    }
    return out;
  }

  function mk(cat, tb, best) {
    let score = cat;
    for (let i = 0; i < 5; i++) score = score * 15 + (tb[i] || 0);
    let label = HAND_NAMES[cat];
    if (cat === 8 && tb[0] === 14) label = "Escalera real";
    return { cat, score, best, name: label };
  }

  /* Mejor mano de 5 cartas a partir de 1..7 cartas */
  function evaluate(cards) {
    cards = cards.filter(c => c >= 0).slice().sort(desc);
    if (!cards.length) return null;

    const suits = [[], [], [], []];
    cards.forEach(c => suits[S(c)].push(c));
    const fl = suits.find(s => s.length >= 5);

    if (fl) {
      const h = straightHigh(new Set(fl.map(R)));
      if (h) return mk(8, [h], pickStraight(fl, h));
    }

    const groups = {};
    cards.forEach(c => (groups[R(c)] = groups[R(c)] || []).push(c));
    const g = Object.values(groups).sort(
      (a, b) => b.length - a.length || R(b[0]) - R(a[0])
    );
    const rest = used => cards.filter(c => !used.includes(c));

    if (g[0].length === 4) {
      const k = rest(g[0]).slice(0, 1);
      return mk(7, [R(g[0][0]), ...k.map(R)], [...g[0], ...k]);
    }
    if (g[0].length === 3 && g[1] && g[1].length >= 2) {
      return mk(6, [R(g[0][0]), R(g[1][0])], [...g[0], ...g[1].slice(0, 2)]);
    }
    if (fl) {
      const top = fl.slice(0, 5);
      return mk(5, top.map(R), top);
    }
    const sh = straightHigh(new Set(cards.map(R)));
    if (sh) return mk(4, [sh], pickStraight(cards, sh));

    if (g[0].length === 3) {
      const k = rest(g[0]).slice(0, 2);
      return mk(3, [R(g[0][0]), ...k.map(R)], [...g[0], ...k]);
    }
    if (g[0].length === 2 && g[1] && g[1].length === 2) {
      const used = [...g[0], ...g[1]];
      const k = rest(used).slice(0, 1);
      return mk(2, [R(g[0][0]), R(g[1][0]), ...k.map(R)], [...used, ...k]);
    }
    if (g[0].length === 2) {
      const k = rest(g[0]).slice(0, 3);
      return mk(1, [R(g[0][0]), ...k.map(R)], [...g[0], ...k]);
    }
    const top = cards.slice(0, 5);
    return mk(0, top.map(R), top);
  }

  /* Probabilidad de ganar (Monte Carlo) contra `opp` rivales */
  function equity(hole, board, opp, iters = 250) {
    if (opp < 1) return 1;
    const known = new Set([...hole, ...board]);
    const pool = [];
    for (let c = 0; c < 52; c++) if (!known.has(c)) pool.push(c);

    let total = 0;
    const need = 5 - board.length;
    for (let it = 0; it < iters; it++) {
      // muestreo parcial de Fisher-Yates
      const n = need + opp * 2;
      for (let i = 0; i < n; i++) {
        const j = i + Math.floor(Math.random() * (pool.length - i));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const b = board.concat(pool.slice(0, need));
      const mine = evaluate(hole.concat(b)).score;
      let best = 0, ties = 0, lost = false;
      for (let o = 0; o < opp; o++) {
        const s = evaluate([pool[need + o * 2], pool[need + o * 2 + 1], ...b]).score;
        if (s > mine) { lost = true; break; }
        if (s === mine) ties++;
        best = Math.max(best, s);
      }
      if (!lost) total += 1 / (ties + 1);
    }
    return total / iters;
  }

  return { R, S, name, shuffled, evaluate, equity, HAND_NAMES };
})();
