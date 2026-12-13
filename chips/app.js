/* =========================================================
   LA BANCA — contador de fichas de partidas de póker reales
   ---------------------------------------------------------
   Los datos viven en chips/data.json dentro del repositorio.
   Cualquiera puede verlos; para modificarlos hace falta un
   token de GitHub con permiso de escritura (se guarda solo en
   el navegador de quien lo pega). Cada cambio es un commit.

   Reglas de una partida, por jugador:
     inicio   = lo que tenga, entre 0 y 455
     banca    = préstamos de la banca; solo mientras
                saldo − inicio − banca ≥ −2000
     cambio   = final − inicio − banca
     saldo'   = saldo + cambio
   Préstamos entre jugadores (el prestamista da fichas de su
   montón): no tocan los saldos de la partida; quedan como
   deuda y al saldarla se pasan fichas de un saldo al otro.
   ========================================================= */

(() => {
  "use strict";

  const REPO = { owner: "SpanishModder", repo: "SpanishModder.github.io", branch: "main", path: "chips/data.json" };
  const START = 455;
  const LIMIT = -2000;
  const API_REPO = `https://api.github.com/repos/${REPO.owner}/${REPO.repo}`;
  const API_FILE = `${API_REPO}/contents/${REPO.path}`;
  const LS_TOKEN = "chips.token";
  const LS_DRAFT = "chips.draft";

  let data = { version: 1, players: [], matches: [], debts: [] };
  let sha = null;
  let token = localStorage.getItem(LS_TOKEN) || "";
  let busy = false;
  let draft = loadDraft();

  const $ = s => document.querySelector(s);
  const fmt = n => Number(n).toLocaleString("es-ES", { useGrouping: "always" });
  const signed = n => (n > 0 ? "+" : n < 0 ? "−" : "±") + fmt(Math.abs(n));
  const tone = n => (n > 0 ? "win" : n < 0 ? "loss" : "flat");
  const sum = a => a.reduce((x, y) => x + y, 0);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const startOf = p => Math.max(0, Math.min(START, p.balance));
  const dateStr = iso => new Date(iso).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const dayStr = iso => new Date(iso).toLocaleDateString("es-ES");
  const player = id => data.players.find(p => p.id === id);
  const pending = d => d.amount - (d.paid || 0);
  const openDebts = () => data.debts.filter(d => pending(d) > 0);

  // base64 compatible con UTF-8 (nombres con tildes, emojis…)
  const toB64 = s => { let b = ""; for (const x of new TextEncoder().encode(s)) b += String.fromCharCode(x); return btoa(b); };
  const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));

  let statusTimer = 0;
  function status(msg, kind = "") {
    const el = $("#status");
    el.textContent = msg;
    el.className = "status " + kind;
    clearTimeout(statusTimer);
    if (kind === "ok") statusTimer = setTimeout(() => status(""), 2500);
  }
  // remolino del fondo (/joker_poker/js/bg.js), si está cargado
  const pulse = () => { if (typeof BG !== "undefined") BG.pulse(3); };

  function headers() {
    const h = { Accept: "application/vnd.github+json" };
    if (token) h.Authorization = "Bearer " + token;
    return h;
  }

  function normalize(d) {
    d = d && typeof d === "object" ? d : {};
    const arr = x => (Array.isArray(x) ? x : []);
    return { version: 1, players: arr(d.players), matches: arr(d.matches), debts: arr(d.debts) };
  }

  /* ---------- carga / guardado ---------- */

  async function fetchRemote() {
    const r = await fetch(`${API_FILE}?ref=${REPO.branch}&t=${Date.now()}`, { headers: headers(), cache: "no-store" });
    if (!r.ok) throw new Error("GitHub " + r.status);
    const j = await r.json();
    return { sha: j.sha, data: normalize(JSON.parse(fromB64(j.content))) };
  }

  async function load() {
    status("Cargando…");
    try {
      const res = await fetchRemote();
      sha = res.sha; data = res.data;
      status("");
    } catch (e) {
      // sin API (límite de peticiones, etc.): archivo publicado, puede ir ~1 min por detrás
      try {
        const r = await fetch("data.json?t=" + Date.now(), { cache: "no-store" });
        data = normalize(await r.json()); sha = null;
        status("");
      } catch (e2) {
        status("No se pudieron cargar los datos", "err");
      }
    }
    render();
  }

  // sube `next` (copia ya modificada de data) como commit
  async function commit(next, message) {
    if (busy) return false;
    busy = true;
    status("Guardando…");
    try {
      if (!sha) sha = (await fetchRemote()).sha;
      const body = { message: "chips: " + message, content: toB64(JSON.stringify(next, null, 2) + "\n"), sha, branch: REPO.branch };
      const r = await fetch(API_FILE, { method: "PUT", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (r.status === 409 || r.status === 422) {
        await load();
        status("Los datos cambiaron en otro sitio. Recargados: revisa y repite.", "err");
        return false;
      }
      if (r.status === 401 || r.status === 403 || r.status === 404) {
        status("El token no tiene permiso de escritura (" + r.status + ")", "err");
        return false;
      }
      if (!r.ok) throw new Error("GitHub " + r.status);
      sha = (await r.json()).content.sha;
      data = next;
      status("Guardado ✓", "ok");
      pulse();
      render();
      return true;
    } catch (e) {
      status("Error al guardar: " + e.message, "err");
      return false;
    } finally {
      busy = false;
    }
  }

  const clone = () => JSON.parse(JSON.stringify(data));

  /* ---------- borrador de la partida (local) ---------- */

  function loadDraft() {
    try { return JSON.parse(localStorage.getItem(LS_DRAFT)) || {}; } catch (e) { return {}; }
  }
  function saveDraft() { localStorage.setItem(LS_DRAFT, JSON.stringify(draft)); }
  function draftOf(pid) {
    const d = draft[pid] || (draft[pid] = {});
    if (d.play === undefined) d.play = true;
    if (!Array.isArray(d.loans)) d.loans = [];
    if (!Array.isArray(d.p2p)) d.p2p = [];
    if (d.final === undefined) d.final = "";
    return d;
  }

  // cuánto puede prestar aún la banca a este jugador
  function bankRoom(p, d) {
    return Math.max(0, p.balance - startOf(p) - sum(d.loans) - LIMIT);
  }

  /* ---------- render ---------- */

  const editing = () => !!token;

  function lastDeltas() {
    const m = data.matches[data.matches.length - 1];
    const out = {};
    if (m) for (const e of m.entries) out[e.pid] = e.after - e.before;
    return out;
  }

  function sortedPlayers() {
    return [...data.players].sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, "es"));
  }

  const initials = n => n.trim().split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();

  function renderStandings() {
    const dl = lastDeltas();
    const debts = openDebts();
    const html = sortedPlayers().map((p, i) => {
      const dv = dl[p.id];
      const owes = sum(debts.filter(d => d.debtor === p.id).map(pending));
      const owed = sum(debts.filter(d => d.creditor === p.id).map(pending));
      const sub = [];
      if (owes) sub.push(`<span class="owe">debe ${fmt(owes)} a jugadores</span>`);
      if (owed) sub.push(`<span class="owed">le deben ${fmt(owed)}</span>`);
      let meter = "";
      if (p.balance < 0) {
        const pct = Math.min(100, (p.balance / LIMIT) * 100);
        sub.push(p.balance <= LIMIT ? `<span class="owe">sin crédito de la banca</span>` : `crédito: ${fmt(p.balance - LIMIT)}`);
        meter = `<span class="meter" title="Deuda con la banca"><i style="width:${pct}%"></i></span>`;
      }
      return `<li>
        <span class="chip c${i < 3 ? i + 1 : (i % 3) + 4}">${i + 1}</span>
        <div class="who"><div class="nm">${esc(p.name)}</div>${sub.length ? `<div class="sub">${sub.join(" · ")}</div>` : ""}${meter}</div>
        <span class="bal${p.balance < 0 ? " neg" : ""}">${fmt(p.balance)}</span>
        <span class="dl ${dv === undefined ? "flat" : tone(dv)}">${dv === undefined ? "—" : signed(dv)}</span>
      </li>`;
    }).join("");
    $("#standings").innerHTML = html;
    $("#standings").hidden = !html;
    $("#noPlayers").hidden = !!html;
  }

  function renderDebts() {
    const list = openDebts();
    $("#debtsCard").hidden = !list.length;
    $("#debts").innerHTML = list.map(d =>
      `<li data-id="${d.id}">
        <span class="chip sm i0">${esc(initials(d.debtorName))}</span>
        <span class="txt"><b>${esc(d.debtorName)}</b> debe <span class="amt">${fmt(pending(d))}</span> a <b>${esc(d.creditorName)}</b>
          <span class="when">Préstamo del ${dayStr(d.date)}${d.paid ? ` · ya devueltas ${fmt(d.paid)} de ${fmt(d.amount)}` : ""}</span></span>
        ${editing() ? `<button class="btn mini green" type="button" data-act="pay">Saldar</button>` : ""}
      </li>`
    ).join("");
  }

  function renderPlayers() {
    $("#playerList").innerHTML = data.players.map((p, i) =>
      `<li data-pid="${p.id}"><span class="chip sm i${i % 6}">${esc(initials(p.name))}</span><span class="name">${esc(p.name)}</span><span class="v${p.balance < 0 ? " neg" : ""}">${fmt(p.balance)}</span>` +
      `<button class="btn mini dark" data-act="rename" type="button">Renombrar</button>` +
      `<button class="btn mini red" data-act="delete" type="button">Borrar</button></li>`
    ).join("");
  }

  function renderMatch() {
    // limpia del borrador jugadores que ya no existen
    for (const pid of Object.keys(draft)) if (!player(pid)) delete draft[pid];
    for (const pid of Object.keys(draft)) draft[pid].p2p = (draft[pid].p2p || []).filter(l => player(l.from));
    saveDraft();

    $("#matchRows").innerHTML = data.players.length ? data.players.map((p, i) => {
      const d = draftOf(p.id);
      const room = bankRoom(p, d);
      const bank = d.loans.map((l, k) => `<span class="token">${fmt(l)}<button type="button" data-act="rmloan" data-i="${k}" aria-label="Quitar préstamo">×</button></span>`).join("");
      const p2p = d.p2p.map((l, k) => `<span class="token p2p">${fmt(l.amount)} de ${esc(player(l.from).name)}<button type="button" data-act="rmp2p" data-i="${k}" aria-label="Quitar préstamo">×</button></span>`).join("");
      const lenders = data.players.filter(x => x.id !== p.id).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
      return `<div class="seat${d.play ? "" : " out"}" data-pid="${p.id}">
        <div class="seat-head">
          <span class="chip sm i${i % 6}">${esc(initials(p.name))}</span>
          <label class="toggle"><input type="checkbox" data-act="play"${d.play ? " checked" : ""}><span class="tg"></span>${esc(p.name)}</label>
          <span class="meta">saldo ${fmt(p.balance)}<br>empieza con <b>${fmt(startOf(p))}</b></span>
        </div>
        <div class="seat-body">
          <div class="fld">
            <label>Préstamo de la banca</label>
            <div class="inline">
              <input type="number" min="1" max="${room}" step="1" inputmode="numeric" placeholder="${room ? "Cantidad" : "Sin crédito"}" data-act="loanval"${room ? "" : " disabled"}>
              <button class="btn blue add-btn" type="button" data-act="addloan" aria-label="Añadir préstamo de la banca"${room ? "" : " disabled"}>+</button>
            </div>
            <div class="note${room ? "" : " stop"}">${room ? `puede pedir hasta ${fmt(room)}` : "Llegó a −2.000: solo le pueden prestar jugadores"}</div>
            <div class="tokens">${bank}</div>
          </div>
          <div class="fld">
            <label>Préstamo de jugador</label>
            <div class="inline">
              <select data-act="lender"${lenders ? "" : " disabled"}>${lenders}</select>
            </div>
            <div class="inline p2p-amt">
              <input type="number" min="1" step="1" inputmode="numeric" placeholder="Cantidad" data-act="p2pval"${lenders ? "" : " disabled"}>
              <button class="btn purple add-btn" type="button" data-act="addp2p" aria-label="Añadir préstamo de jugador"${lenders ? "" : " disabled"}>+</button>
            </div>
            <div class="tokens">${p2p}</div>
          </div>
          <div class="fld">
            <label>Fichas al final</label>
            <input type="number" min="0" step="1" inputmode="numeric" placeholder="0" data-act="final" value="${esc(d.final)}">
          </div>
          <div class="result" data-role="result"></div>
        </div>
      </div>`;
    }).join("") : `<p class="empty">Sienta a algún jugador abajo para empezar.</p>`;
    updateCalc();
  }

  // recalcula resultados sin repintar los inputs (no se pierde el foco)
  function updateCalc() {
    let given = 0, back = 0, players = 0, missing = 0;
    for (const p of data.players) {
      const d = draftOf(p.id);
      const row = document.querySelector(`.seat[data-pid="${p.id}"]`);
      if (!d.play) continue;
      players++;
      const start = startOf(p), loans = sum(d.loans);
      given += start + loans;
      const res = row && row.querySelector('[data-role="result"]');
      if (d.final === "") {
        missing++;
        if (res) res.innerHTML = `Inicio ${fmt(start)}${loans ? ` + banca ${fmt(loans)}` : ""} · falta el recuento final`;
        continue;
      }
      const fin = +d.final, delta = fin - start - loans;
      back += fin;
      if (res) res.innerHTML = `${fmt(fin)} − ${fmt(start)}${loans ? ` − ${fmt(loans)}` : ""} = <b class="${tone(delta)}">${signed(delta)}</b> → saldo <b>${fmt(p.balance + delta)}</b>`;
    }

    const box = $("#matchCheck");
    if (!players) { box.className = "tray"; box.textContent = "Nadie juega esta partida."; return; }
    if (missing) {
      box.className = "tray";
      box.textContent = `En la mesa: ${fmt(given)} fichas · faltan ${missing} recuento${missing > 1 ? "s" : ""}`;
      return;
    }
    const diff = back - given;
    box.className = "tray " + (diff ? "bad" : "ok");
    box.textContent = diff
      ? `⚠ Repartidas ${fmt(given)}, contadas ${fmt(back)}: ${diff > 0 ? "sobran" : "faltan"} ${fmt(Math.abs(diff))}`
      : `✓ Cuadra: ${fmt(given)} repartidas = ${fmt(back)} contadas`;
  }

  function renderHistory() {
    const ms = [...data.matches].reverse();
    $("#noHistory").hidden = !!ms.length;
    $("#history").innerHTML = ms.map((m, i) => {
      const rows = [...m.entries].sort((a, b) => (b.after - b.before) - (a.after - a.before)).map(e => {
        const dv = e.after - e.before;
        const p2p = (e.p2p || []).map(l => `${fmt(l.amount)} de ${esc(l.fromName)}`).join(", ");
        return `<tr><td>${esc(e.name)}</td><td>${fmt(e.before)}</td><td>${fmt(e.start)}</td>` +
          `<td>${e.loans.length ? fmt(sum(e.loans)) : "—"}</td><td class="small">${p2p || "—"}</td><td>${fmt(e.final)}</td>` +
          `<td class="${tone(dv)}"><b>${signed(dv)}</b></td><td><b>${fmt(e.after)}</b></td></tr>`;
      }).join("");
      const undo = i === 0 && editing() ? `<div class="actions"><button class="btn mini red" type="button" data-act="undo">Deshacer esta partida</button></div>` : "";
      return `<details class="match"${i === 0 ? " open" : ""}><summary><span class="d">${dateStr(m.date)}</span><span class="n">${m.entries.length} jugadores</span></summary>
        <div class="inner"><table class="tbl"><thead><tr><th>Jugador</th><th>Antes</th><th>Inicio</th><th>Banca</th><th>De jugadores</th><th>Final</th><th>Cambio</th><th>Saldo</th></tr></thead>
        <tbody>${rows}</tbody></table>${undo}</div></details>`;
    }).join("");
  }

  function render() {
    const ed = editing();
    document.querySelectorAll(".edit-only").forEach(el => (el.hidden = !ed));
    $("#lockBtn").textContent = ed ? "Cerrar banca" : "Editar";
    renderStandings();
    renderDebts();
    renderHistory();
    if (ed) { renderPlayers(); renderMatch(); }
  }

  /* ---------- copiar ---------- */

  async function copyTable() {
    const withDelta = $("#copyDelta").checked;
    const dl = lastDeltas();
    const ps = sortedPlayers();
    if (!ps.length) return;
    const lines = ps.map((p, i) => {
      let s = `${i + 1}. ${p.name}: ${fmt(p.balance)}`;
      if (withDelta && dl[p.id] !== undefined) s += ` (${signed(dl[p.id])})`;
      return s;
    });
    const debts = openDebts().map(d => `${d.debtorName} → ${d.creditorName}: ${fmt(pending(d))}`);
    const last = data.matches[data.matches.length - 1];
    const text = [`${last ? " · " + dayStr(last.date) : ""}`, "", ...lines, ...(debts.length ? ["", "Deudas:", ...debts] : [])].join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = Object.assign(document.createElement("textarea"), { value: text });
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    const b = $("#copyBtn"), t = b.textContent;
    b.textContent = "¡Copiado!";
    setTimeout(() => (b.textContent = t), 1500);
  }

  /* ---------- acciones ---------- */

  async function saveMatch() {
    const playing = new Set(data.players.filter(p => draftOf(p.id).play).map(p => p.id));
    const entries = [];
    for (const p of data.players) {
      if (!playing.has(p.id)) continue;
      const d = draftOf(p.id);
      if (d.final === "" || isNaN(+d.final) || +d.final < 0) { status(`Falta el recuento final de ${p.name}`, "err"); return; }
      if (p.balance - startOf(p) - sum(d.loans) < LIMIT) { status(`${p.name} supera el límite de −2.000 con la banca`, "err"); return; }
      for (const l of d.p2p) {
        if (!playing.has(l.from)) { status(`${player(l.from).name} prestó a ${p.name} pero no está jugando`, "err"); return; }
      }
      const start = startOf(p), fin = Math.round(+d.final);
      entries.push({
        pid: p.id, name: p.name, before: p.balance, start, loans: d.loans.slice(),
        p2p: d.p2p.map(l => ({ from: l.from, fromName: player(l.from).name, amount: l.amount })),
        final: fin, after: p.balance + fin - start - sum(d.loans)
      });
    }
    if (!entries.length) { status("Nadie juega esta partida", "err"); return; }

    const given = sum(entries.map(e => e.start + sum(e.loans))), back = sum(entries.map(e => e.final));
    if (given !== back && !confirm(`Las fichas no cuadran (repartidas ${fmt(given)}, contadas ${fmt(back)}). ¿Guardar igualmente?`)) return;

    const next = clone();
    const m = { id: uid("m"), date: new Date().toISOString(), entries };
    for (const e of entries) {
      next.players.find(p => p.id === e.pid).balance = e.after;
      for (const l of e.p2p) {
        next.debts.push({ id: uid("d"), debtor: e.pid, debtorName: e.name, creditor: l.from, creditorName: l.fromName, amount: l.amount, paid: 0, match: m.id, date: m.date });
      }
    }
    next.matches.push(m);
    if (await commit(next, "partida " + dayStr(m.date))) {
      draft = {}; saveDraft(); renderMatch();
    }
  }

  async function undoLast() {
    const m = data.matches[data.matches.length - 1];
    if (!m) return;
    if (data.debts.some(d => d.match === m.id && d.paid > 0)) {
      alert("Esta partida tiene deudas entre jugadores ya saldadas (total o parcialmente). No se puede deshacer automáticamente.");
      return;
    }
    if (!confirm(`¿Deshacer la partida del ${dateStr(m.date)}? Los saldos vuelven a como estaban y se borran sus deudas.`)) return;
    const next = clone();
    for (const e of m.entries) {
      const p = next.players.find(x => x.id === e.pid);
      if (p) p.balance -= e.after - e.before;
    }
    next.matches.pop();
    next.debts = next.debts.filter(d => d.match !== m.id);
    await commit(next, "deshacer partida " + dateStr(m.date));
  }

  async function payDebt(id) {
    const d = data.debts.find(x => x.id === id);
    if (!d) return;
    const left = pending(d);
    const raw = prompt(`¿Cuántas fichas devuelve ${d.debtorName} a ${d.creditorName}? (pendiente: ${fmt(left)})\nSe restan del saldo de ${d.debtorName} y se suman al de ${d.creditorName}.`, String(left));
    if (raw === null) return;
    const x = Math.round(+raw);
    if (!x || x < 0 || x > left) { status("Cantidad no válida", "err"); return; }
    const next = clone();
    const nd = next.debts.find(y => y.id === id);
    nd.paid = (nd.paid || 0) + x;
    const a = next.players.find(p => p.id === d.debtor), b = next.players.find(p => p.id === d.creditor);
    if (a) a.balance -= x;
    if (b) b.balance += x;
    await commit(next, `${d.debtorName} devuelve ${x} a ${d.creditorName}`);
  }

  async function addPlayer(ev) {
    ev.preventDefault();
    const name = $("#newName").value.trim(), chips = Math.round(+$("#newChips").value);
    if (!name || isNaN(chips) || chips < LIMIT) return;
    if (data.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { status("Ya existe un jugador con ese nombre", "err"); return; }
    const next = clone();
    next.players.push({ id: uid("p"), name, balance: chips });
    if (await commit(next, "añadir " + name)) $("#addForm").reset();
  }

  async function playerAction(pid, act) {
    const p = player(pid);
    if (!p) return;
    const next = clone();
    if (act === "rename") {
      const name = (prompt("Nuevo nombre:", p.name) || "").trim();
      if (!name || name === p.name) return;
      if (data.players.some(x => x.id !== pid && x.name.toLowerCase() === name.toLowerCase())) { status("Ya existe un jugador con ese nombre", "err"); return; }
      next.players.find(x => x.id === pid).name = name;
      for (const d of next.debts) {
        if (d.debtor === pid) d.debtorName = name;
        if (d.creditor === pid) d.creditorName = name;
      }
      await commit(next, `renombrar ${p.name} → ${name}`);
    } else if (act === "delete") {
      if (openDebts().some(d => d.debtor === pid || d.creditor === pid)) { status(`${p.name} tiene deudas pendientes con otros jugadores`, "err"); return; }
      if (!confirm(`¿Borrar a ${p.name} (${fmt(p.balance)} fichas)? Su historial se conserva.`)) return;
      next.players = next.players.filter(x => x.id !== pid);
      await commit(next, "borrar " + p.name);
    }
  }

  /* ---------- desbloqueo ---------- */

  async function unlock(ev) {
    ev.preventDefault();
    const t = $("#tokenInput").value.trim();
    const err = $("#lockErr");
    err.hidden = true;
    if (!t) return;
    $("#tokenOk").disabled = true;
    try {
      const r = await fetch(API_REPO, { headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + t }, cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 401 ? "Token no válido" : "GitHub " + r.status);
      const j = await r.json();
      if (j.permissions && !j.permissions.push) throw new Error("Este token no puede escribir en el repositorio");
      token = t;
      localStorage.setItem(LS_TOKEN, t);
      $("#lockDlg").close();
      $("#tokenInput").value = "";
      await load();
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
    } finally {
      $("#tokenOk").disabled = false;
    }
  }

  /* ---------- eventos ---------- */

  $("#lockBtn").addEventListener("click", () => {
    if (editing()) {
      if (!confirm("¿Cerrar la banca en este dispositivo? Tendrás que volver a pegar el token.")) return;
      token = ""; localStorage.removeItem(LS_TOKEN); render(); status("");
    } else {
      $("#lockErr").hidden = true;
      $("#lockDlg").showModal();
    }
  });
  $("#lockForm").addEventListener("submit", unlock);
  $("#tokenCancel").addEventListener("click", () => $("#lockDlg").close());
  $("#copyBtn").addEventListener("click", copyTable);
  $("#addForm").addEventListener("submit", addPlayer);
  $("#saveMatch").addEventListener("click", saveMatch);
  $("#clearDraft").addEventListener("click", () => {
    if (!confirm("¿Vaciar préstamos y recuentos de la partida en curso?")) return;
    draft = {}; saveDraft(); renderMatch();
  });

  $("#playerList").addEventListener("click", e => {
    const b = e.target.closest("button[data-act]");
    if (b) playerAction(b.closest("li").dataset.pid, b.dataset.act);
  });
  $("#debts").addEventListener("click", e => {
    const b = e.target.closest('[data-act="pay"]');
    if (b) payDebt(b.closest("li").dataset.id);
  });
  $("#history").addEventListener("click", e => {
    if (e.target.closest('[data-act="undo"]')) undoLast();
  });

  const rows = $("#matchRows");
  rows.addEventListener("click", e => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const row = b.closest(".seat"), p = player(row.dataset.pid), d = draftOf(p.id);
    const act = b.dataset.act;
    if (act === "addloan") {
      const inp = row.querySelector('[data-act="loanval"]'), v = Math.round(+inp.value), room = bankRoom(p, d);
      if (!v || v <= 0) { inp.focus(); return; }
      if (v > room) { status(`La banca solo puede prestar ${fmt(room)} más a ${p.name}`, "err"); inp.focus(); return; }
      d.loans.push(v);
    } else if (act === "rmloan") {
      d.loans.splice(+b.dataset.i, 1);
    } else if (act === "addp2p") {
      const inp = row.querySelector('[data-act="p2pval"]'), v = Math.round(+inp.value);
      const from = row.querySelector('[data-act="lender"]').value;
      if (!v || v <= 0) { inp.focus(); return; }
      if (!player(from)) return;
      if (!draftOf(from).play) { status(`${player(from).name} no está jugando esta partida`, "err"); return; }
      d.p2p.push({ from, amount: v });
    } else if (act === "rmp2p") {
      d.p2p.splice(+b.dataset.i, 1);
    } else return;
    status("");
    saveDraft(); renderMatch();
  });
  rows.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    const map = { loanval: "addloan", p2pval: "addp2p" };
    const target = map[e.target.dataset.act];
    if (!target) return;
    e.preventDefault();
    e.target.closest(".seat").querySelector(`[data-act="${target}"]`).click();
  });
  rows.addEventListener("input", e => {
    if (e.target.dataset.act !== "final") return;
    draftOf(e.target.closest(".seat").dataset.pid).final = e.target.value;
    saveDraft(); updateCalc();
  });
  rows.addEventListener("change", e => {
    if (e.target.dataset.act !== "play") return;
    const row = e.target.closest(".seat");
    draftOf(row.dataset.pid).play = e.target.checked;
    row.classList.toggle("out", !e.target.checked);
    saveDraft(); updateCalc();
  });

  load();
})();
