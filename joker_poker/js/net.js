/* =========================================================
   RED (PeerJS / WebRTC)
   ---------------------------------------------------------
   GitHub Pages sólo sirve archivos estáticos: el navegador
   del anfitrión hace de servidor y los demás se conectan
   a él P2P. PeerJS sólo se usa para encontrarse (señalización).
   ========================================================= */

const Net = (() => {
  const PREFIX = "jokerpoker-v1-";
  const AL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  // Los servidores STUN/TURN están en ../net/rtc.js (compartido con among_us)
  const SIGNAL_MS = 10000;   // máximo para llegar al servidor de señalización
  const CHANNEL_MS = 20000;  // máximo para abrir el canal con el anfitrión

  let peer = null;
  let conn = null;
  let onMsg = () => {};
  let onLost = () => {};
  let pingIv = 0;
  let isHost = false;
  let localSock = null;
  let stopSignal = () => {};
  let gen = 0;   // cada host()/join()/destroy() invalida los eventos de los anteriores

  const newCode = () => Array.from({ length: 4 }, () => AL[Math.random() * AL.length | 0]).join("");

  function kill() {
    const c = conn, p = peer;
    peer = conn = null;
    try { c && c.close(); } catch (e) { }
    try { p && p.destroy(); } catch (e) { }
  }

  function destroy() {
    gen++;
    clearInterval(pingIv);
    stopSignal();
    kill();
    isHost = false;
  }

  // el error lleva la clave de texto (key / vars) para traducirlo en la UI
  const netErr = (type, key, vars) => Object.assign(new Error(I18N.t(key, vars)), { type, key, vars });
  const signalErr = type => type === "browser-incompatible"
    ? netErr(type, "netBrowser")
    : netErr(type, "noBroker", { err: type });

  /* -------- Crear sala (este navegador es el servidor) -------- */
  async function host(handlers) {
    destroy();
    const my = gen;
    onMsg = handlers.msg; onLost = handlers.lost;

    for (let tries = 1; ; tries++) {
      const cfg = await RTC.config();
      if (my !== gen) throw netErr("cancelled", "netClosed");
      try { return await openRoom(newCode(), cfg, my); }
      catch (e) {
        if (my !== gen) throw e;
        kill();
        if (tries >= 4 || !(e.type === "unavailable-id" || RTC.transient(e.type))) throw e;
        await RTC.wait(1000);
        if (my !== gen) throw e;
      }
    }
  }

  function openRoom(code, cfg, my) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const p = peer = new Peer(PREFIX + code, cfg);
      const fail = type => {
        if (settled) return;
        settled = true; clearTimeout(to);
        reject(signalErr(type));
      };
      const to = setTimeout(() => fail("timeout"), SIGNAL_MS);

      p.on("open", () => {
        // "open" se repite tras cada reconexión a la señalización
        if (settled || my !== gen) return;
        settled = true; clearTimeout(to);
        isHost = true;
        stopSignal = RTC.keepSignal(p);
        Host.init(code);

        // socket local para el propio anfitrión
        localSock = {
          send: o => { const s = JSON.stringify(o); setTimeout(() => onMsg(JSON.parse(s)), 0); },
          close() { }
        };
        Host.connect(localSock, true);
        resolve(code);
      });

      p.on("connection", c => {
        const sock = {
          send: o => { if (c.open) c.send(JSON.stringify(o)); },
          close: () => c.close()
        };
        let opened = false;
        c.on("open", () => { opened = true; Host.connect(sock, false); });
        c.on("data", d => {
          let m; try { m = typeof d === "string" ? JSON.parse(d) : d; } catch (e) { return; }
          sock.onmsg && sock.onmsg(m);
        });
        c.on("close", () => opened && sock.onclose && sock.onclose());
        c.on("error", e => console.warn("[HOST] conn error", e));
      });

      // con la sala ya abierta, los errores de señalización no afectan a la partida
      p.on("error", e => { console.warn("[HOST] peer error", e.type, e); fail(e.type); });
    });
  }

  /* -------- Unirse a una sala -------- */
  async function join(code, handlers) {
    destroy();
    const my = gen;
    onMsg = handlers.msg; onLost = handlers.lost;
    code = String(code).trim().toUpperCase();

    for (let tries = 1; ; tries++) {
      const cfg = await RTC.config();
      if (my !== gen) throw netErr("cancelled", "netClosed");
      try { await openChannel(code, cfg, my); return code; }
      catch (e) {
        if (my !== gen) throw e;
        kill();
        // señalización: hasta 3 intentos. Sala no encontrada (el anfitrión puede
        // estar reconectando) o P2P fallido: un reintento.
        const max = RTC.transient(e.type) ? 3 : e.type === "peer-unavailable" || e.type === "p2p" ? 2 : 1;
        if (tries >= max) throw e;
        await RTC.wait(e.type === "peer-unavailable" ? 3500 : 1000);
        if (my !== gen) throw e;
      }
    }
  }

  function openChannel(code, cfg, my) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const p = peer = new Peer(cfg);
      const fail = err => {
        if (settled) return;
        settled = true; clearTimeout(to);
        reject(err);
      };
      let to = setTimeout(() => fail(signalErr("timeout")), SIGNAL_MS);

      p.on("open", () => {
        if (settled || my !== gen || conn) return;
        clearTimeout(to);
        to = setTimeout(() => fail(netErr("p2p", "netP2P")), CHANNEL_MS);

        const c = conn = p.connect(PREFIX + code, { reliable: true, serialization: "json" });
        c.on("open", () => {
          if (settled || my !== gen) return;
          settled = true; clearTimeout(to);
          clearInterval(pingIv);
          pingIv = setInterval(() => send({ t: "ping" }), 5000);
          resolve();
        });
        c.on("data", d => {
          if (my !== gen) return;
          let m; try { m = typeof d === "string" ? JSON.parse(d) : d; } catch (e) { return; }
          onMsg(m);
        });
        c.on("close", () => {
          if (my !== gen || conn !== c) return;
          if (!settled) return fail(netErr("closed", "netClosed"));
          clearInterval(pingIv);
          onLost();
        });
        c.on("error", e => { console.warn("[JOIN] conn error", e); fail(netErr("p2p", "netP2P")); });
      });

      p.on("error", e => {
        console.warn("[JOIN] peer error", e.type, e);
        fail(e.type === "peer-unavailable" ? netErr(e.type, "netNoRoom")
          : e.type === "webrtc" ? netErr("p2p", "netP2P")
          : signalErr(e.type));
      });
    });
  }

  function send(o) {
    if (isHost) { localSock && localSock.onmsg && localSock.onmsg(o); return; }
    if (conn && conn.open) conn.send(JSON.stringify(o));
  }

  return { host, join, send, destroy, get isHost() { return isHost; } };
})();
