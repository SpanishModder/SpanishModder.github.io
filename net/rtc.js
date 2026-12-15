/* =========================================================
   RED COMPARTIDA: joker_poker/ y among_us/
   ---------------------------------------------------------
   - STUN: descubre la IP pública para conectar directo.
   - TURN: reenvía el tráfico cuando la conexión directa es
     imposible (datos móviles, NAT simétrico, institutos...).
   OJO: los TURN gratuitos de PeerJS (eu-0/us-0.turn.peerjs.com)
   ya no existen (sin DNS, comprobado el 2026-12-15). No los uses.

   Cuenta de Metered Open Relay (https://www.metered.ca/tools/openrelay/).
   La clave es pública: está pensada para usarse en el navegador.
     app: el subdominio, p. ej. "miapp" de miapp.metered.live
     key: la API key del panel
   Si están vacías se juega sin TURN (algunas redes no conectarán).
   ========================================================= */

const RTC = (() => {
  const METERED = { app: "spannishmodder", key: "0d4799867746183b5c0fb4cff0e7c8459249" };

  const STUN = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
  const TTL = 10 * 60 * 1000;

  let cached = null, cachedAt = 0;

  async function turnServers() {
    if (!METERED.app || !METERED.key) return [];
    if (cached && Date.now() - cachedAt < TTL) return cached;
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(`https://${METERED.app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(METERED.key)}`, { signal: ctl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const list = await r.json();
      // sólo los TURN: el STUN ya lo ponemos nosotros
      cached = list.filter(s => String(s.urls).startsWith("turn"));
      cachedAt = Date.now();
      return cached;
    } catch (e) {
      console.warn("[RTC] sin TURN, se intenta la conexión directa:", e);
      return cached || [];
    } finally { clearTimeout(to); }
  }

  /* Opciones para new Peer(). Nunca falla: sin TURN, devuelve sólo STUN. */
  async function config() {
    return { debug: 1, config: { iceServers: [...STUN, ...await turnServers()], sdpSemantics: "unified-plan" } };
  }

  /* Errores pasajeros del servidor de señalización: merece la pena reintentar */
  const transient = type => ["network", "server-error", "socket-error", "socket-closed", "timeout"].includes(type);

  /*
   * Mantiene al anfitrión localizable. Si cae la señalización (corte de red,
   * móvil en segundo plano al compartir el código...) la partida sigue, pero
   * nadie podría unirse: reconecta cada 3 s y al volver a la pestaña.
   * Devuelve una función para parar.
   */
  function keepSignal(peer) {
    const check = () => {
      if (peer.destroyed) return stop();
      if (peer.disconnected) { try { peer.reconnect(); } catch (e) { } }
    };
    const iv = setInterval(check, 3000);
    const stop = () => {
      clearInterval(iv);
      removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
    addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return stop;
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));

  return { config, transient, keepSignal, wait };
})();
