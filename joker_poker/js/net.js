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

  // IMPORTANTE: STUN + TURN. Sin TURN muchas redes (4G, NAT simétrico) no conectan.
  const PEER_CFG = {
    debug: 1,
    config: {
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478"], username: "peerjs", credential: "peerjsp" }
      ],
      sdpSemantics: "unified-plan"
    }
  };

  let peer = null;
  let conn = null;
  let onMsg = () => {};
  let onLost = () => {};
  let pingIv = 0;
  let isHost = false;
  let localSock = null;

  const newCode = () => Array.from({ length: 4 }, () => AL[Math.random() * AL.length | 0]).join("");

  function destroy() {
    clearInterval(pingIv);
    try { conn && conn.close(); } catch (e) { }
    try { peer && peer.destroy(); } catch (e) { }
    peer = conn = null;
    isHost = false;
  }

  /* -------- Crear sala (este navegador es el servidor) -------- */
  function host(handlers) {
    destroy();
    onMsg = handlers.msg; onLost = handlers.lost;
    return new Promise((resolve, reject) => {
      let tries = 0;
      const attempt = () => {
        const code = newCode();
        peer = new Peer(PREFIX + code, PEER_CFG);
        const to = setTimeout(() => reject(new Error("timeout")), 15000);

        peer.on("open", () => {
          clearTimeout(to);
          isHost = true;
          Host.init(code);

          // socket local para el propio anfitrión
          localSock = {
            send: o => { const s = JSON.stringify(o); setTimeout(() => onMsg(JSON.parse(s)), 0); },
            close() { }
          };
          Host.connect(localSock, true);
          resolve(code);
        });

        peer.on("connection", c => {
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

        peer.on("disconnected", () => {
          // perdió el servidor de señalización: reintenta para que puedan unirse más
          setTimeout(() => { try { peer && !peer.destroyed && peer.reconnect(); } catch (e) { } }, 1000);
        });

        peer.on("error", e => {
          clearTimeout(to);
          console.warn("[HOST] peer error", e.type, e);
          if (e.type === "unavailable-id" && tries++ < 5) { try { peer.destroy(); } catch (x) { } attempt(); }
          else if (!isHost) reject(e);
        });
      };
      attempt();
    });
  }

  /* -------- Unirse a una sala -------- */
  function join(code, handlers) {
    destroy();
    onMsg = handlers.msg; onLost = handlers.lost;
    code = String(code).trim().toUpperCase();

    return new Promise((resolve, reject) => {
      let done = false;
      // el error lleva la clave de texto (e.key / e.vars) para traducirlo en la UI
      const fail = (key, vars) => {
        if (done) return; done = true; clearTimeout(to); destroy();
        reject(Object.assign(new Error(I18N.t(key, vars)), { key, vars }));
      };
      const to = setTimeout(() => fail("netTimeout"), 20000);

      peer = new Peer(PEER_CFG);
      peer.on("open", () => {
        conn = peer.connect(PREFIX + code, { reliable: true, serialization: "json" });
        conn.on("open", () => {
          if (done) return;
          done = true; clearTimeout(to);
          clearInterval(pingIv);
          pingIv = setInterval(() => send({ t: "ping" }), 5000);
          resolve(code);
        });
        conn.on("data", d => {
          let m; try { m = typeof d === "string" ? JSON.parse(d) : d; } catch (e) { return; }
          onMsg(m);
        });
        conn.on("close", () => { if (done) { clearInterval(pingIv); onLost(); } else fail("netClosed"); });
        conn.on("error", e => { console.warn("[JOIN] conn error", e); });
      });
      peer.on("error", e => {
        console.warn("[JOIN] peer error", e.type, e);
        if (e.type === "peer-unavailable") fail("netNoRoom");
        else if (!done) fail("netError", { err: e.type });
      });
    });
  }

  function send(o) {
    if (isHost) { localSock && localSock.onmsg && localSock.onmsg(o); return; }
    if (conn && conn.open) conn.send(JSON.stringify(o));
  }

  return { host, join, send, destroy, get isHost() { return isHost; } };
})();
