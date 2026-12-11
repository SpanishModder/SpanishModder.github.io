/* =========================================================
   ARTE: carga de sprites y utilidades de dibujo en canvas
   ---------------------------------------------------------
   sprites/deck.png                  13 x 4 celdas de 142x190
                                     columnas 2..A, filas ♥ ♣ ♦ ♠
   sprites/card_front_and_back.png   [reverso][anverso] 142x190
   sprites/chips.png                 5 x 2 celdas de 58x58
   ========================================================= */

const Art = (() => {
  const CW = 142, CH = 190, CHIP = 58;
  const FONT = "m6x11";

  const load = src => new Promise((ok, ko) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ko(new Error(I18N.t("loadFail", { src })));
    i.src = src;
  });

  const faces = [];   // canvas por carta
  let back = null;
  let chipImg = null;
  let blank = null;

  // índices en chips.png
  const CHIP_IDX = { white: 0, red: 1, green: 2, blue: 3, black: 4, purple: 5, brown: 6, yellow: 7, orange: 8, joker: 9 };
  const DENOMS = [
    [1000, "yellow"], [500, "purple"], [250, "orange"], [100, "black"],
    [50, "blue"], [25, "green"], [5, "red"], [1, "white"]
  ];

  function off(w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d");
    x.imageSmoothingEnabled = false;
    return [c, x];
  }

  async function init() {
    const [deck, fb, chips] = await Promise.all([
      load("sprites/deck.png"), load("sprites/card_front_and_back.png"), load("sprites/chips.png")
    ]);
    chipImg = chips;

    [back] = off(CW, CH);
    back.getContext("2d").drawImage(fb, 0, 0, CW, CH, 0, 0, CW, CH);

    [blank] = off(CW, CH);
    blank.getContext("2d").drawImage(fb, CW, 0, CW, CH, 0, 0, CW, CH);

    for (let c = 0; c < 52; c++) {
      const r = (c >> 2), s = c & 3;
      const [cv, x] = off(CW, CH);
      x.drawImage(fb, CW, 0, CW, CH, 0, 0, CW, CH);
      x.drawImage(deck, r * CW, s * CH, CW, CH, 0, 0, CW, CH);
      faces[c] = cv;
    }
    try { await document.fonts.load(`16px ${FONT}`); } catch (e) { }
  }

  /* ---------- cartas ---------- */
  // flip: 1 = boca arriba, -1 = boca abajo (pasa por 0 al girar)
  function card(g, c, x, y, h, { rot = 0, flip = 1, skewX = 0, skewY = 0, glow = 0, dim = 0, shadow = 1 } = {}) {
    const w = h * CW / CH;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    if (skewX || skewY) g.transform(1, skewY, skewX, 1, 0, 0);
    const sx = Math.max(0.02, Math.abs(flip));
    // sombra
    if (shadow) {
      g.fillStyle = "rgba(0,0,0,0.35)";
      rr(g, -w / 2 * sx + h * 0.035, -h / 2 + h * 0.05, w * sx, h, h * 0.06);
      g.fill();
    }
    g.scale(sx, 1);
    if (glow > 0) {
      g.fillStyle = `rgba(255,214,90,${0.35 * glow})`;
      rr(g, -w / 2 - h * 0.06, -h / 2 - h * 0.06, w + h * 0.12, h + h * 0.12, h * 0.1);
      g.fill();
      g.fillStyle = `rgba(255,214,90,${Math.min(1, 1.6 * glow)})`;
      rr(g, -w / 2 - h * 0.03, -h / 2 - h * 0.03, w + h * 0.06, h + h * 0.06, h * 0.08);
      g.fill();
    }
    const img = flip > 0 && c >= 0 ? faces[c] : back;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, -w / 2, -h / 2, w, h);
    if (dim > 0) {
      g.fillStyle = `rgba(20,30,35,${0.55 * dim})`;
      rr(g, -w / 2 + 1, -h / 2 + 1, w - 2, h - 2, h * 0.05);
      g.fill();
    }
    g.restore();
  }

  function slot(g, x, y, h) {
    const w = h * CW / CH;
    g.save();
    g.strokeStyle = "rgba(255,255,255,0.12)";
    g.fillStyle = "rgba(0,0,0,0.18)";
    g.lineWidth = Math.max(2, h * 0.025);
    rr(g, x - w / 2, y - h / 2, w, h, h * 0.07);
    g.fill(); g.stroke();
    g.restore();
  }

  /* ---------- fichas ---------- */
  function breakdown(amount) {
    const out = [];
    for (const [v, col] of DENOMS) {
      let n = Math.floor(amount / v);
      amount -= n * v;
      while (n-- > 0) out.push(col);
    }
    return out;
  }

  function chip(g, color, x, y, size) {
    const i = CHIP_IDX[color] ?? 0;
    g.imageSmoothingEnabled = false;
    g.drawImage(chipImg, (i % 5) * CHIP, Math.floor(i / 5) * CHIP, CHIP, CHIP, x - size / 2, y - size / 2, size, size);
  }

  // pila(s) de fichas centradas en x,y (la base de la pila en y)
  function stack(g, amount, x, y, size, maxPer = 8) {
    if (amount <= 0) return;
    let list = breakdown(amount);
    if (list.length > 24) list = list.slice(0, 24);
    // agrupa por color en columnas
    const cols = [];
    for (const c of list) {
      let col = cols.find(k => k[0] === c && k.length < maxPer);
      if (!col) { col = []; cols.push(col); }
      col.push(c);
    }
    const n = Math.min(cols.length, 4);
    const gap = size * 0.8;
    const step = size * 0.13;
    for (let i = 0; i < n; i++) {
      const cx = x + (i - (n - 1) / 2) * gap;
      cols[i].forEach((c, k) => {
        g.fillStyle = "rgba(0,0,0,0.3)";
        if (k === 0) { g.beginPath(); g.ellipse(cx + size * 0.06, y + size * 0.1, size * 0.48, size * 0.4, 0, 0, 7); g.fill(); }
        chip(g, c, cx, y - k * step, size);
      });
    }
  }

  /* ---------- texto y paneles estilo Balatro ---------- */
  function text(g, str, x, y, size, color = "#fff", align = "center", { shadow = true, base = "middle", outline = 0 } = {}) {
    g.font = `${Math.round(size)}px ${FONT}, monospace`;
    g.textAlign = align;
    g.textBaseline = base;
    if (shadow) {
      g.fillStyle = "rgba(0,0,0,0.45)";
      g.fillText(str, x + size * 0.08, y + size * 0.1);
    }
    if (outline) {
      g.lineWidth = outline;
      g.strokeStyle = "rgba(0,0,0,0.6)";
      g.strokeText(str, x, y);
    }
    g.fillStyle = color;
    g.fillText(str, x, y);
  }

  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // panel con "sombra" inferior sólida como los de Balatro
  function panel(g, x, y, w, h, fill = "#3a5055", shade = "#1e2b2d", r = 8, depth = 4) {
    g.fillStyle = shade;
    rr(g, x, y + depth, w, h, r); g.fill();
    g.fillStyle = fill;
    rr(g, x, y, w, h, r); g.fill();
  }

  return { init, card, slot, chip, stack, text, rr, panel, CW, CH, get ready() { return !!back; } };
})();
