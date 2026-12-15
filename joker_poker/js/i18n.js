/* =========================================================
   IDIOMAS (español / inglés)
   ---------------------------------------------------------
   - Elección guardada en localStorage.jpLang (sólo si el
     jugador la cambia a mano).
   - Si no, se usa el primer idioma del navegador que sea
     español o inglés (navigator.languages); si ninguno lo
     es, inglés.
   - Cada jugador ve la partida en SU idioma: el anfitrión
     envía datos neutros (códigos) y aquí se traducen.

   En el HTML:
     data-i18n="clave"        -> textContent
     data-i18n-html="clave"   -> innerHTML (textos fijos de aquí)
     data-i18n-ph="clave"     -> placeholder
     data-i18n-aria="clave"   -> aria-label
     data-i18n-title="clave"  -> title
   ========================================================= */

const I18N = (() => {
  const LANGS = ["es", "en"];
  const NATIVE = { es: "ESPAÑOL", en: "ENGLISH" };
  const LOCALE = { es: "es-ES", en: "en-US" };

  const DICT = {
    es: {
      metaTitle: "Joker Poker: póker online gratis con amigos | Texas Hold'em",
      metaDesc: "Juega al póker Texas Hold'em online gratis con tus amigos, directo en el navegador. Sin registro ni descargas: crea una sala y comparte el código. De 2 a 8 jugadores.",
      loading: "CARGANDO...",
      ad: "PUBLICIDAD",

      // menú
      yourName: "Tu nombre",
      player: "Jugador",
      createRoom: "CREAR SALA",
      codePh: "CÓDIGO",
      join: "UNIRSE",
      settings: "AJUSTES",
      rules: "REGLAS",
      rulesHtml:
        "<li>Texas Hold'em <b>sin límite</b>, de 2 a 8 jugadores.</li>" +
        "<li>Todos empiezan con <b>1.000</b> fichas.</li>" +
        "<li>Sin ciegas: para recibir cartas cada mano se paga una <b>entrada de 25</b>. Si te quedan menos, vas all-in con lo que tengas.</li>" +
        "<li>2 cartas propias + 5 comunes. Gana la mejor mano de 5.</li>" +
        "<li>Con 0 fichas quedas eliminado. Gana el último en pie.</li>" +
        "<li>Tienes 30 segundos por turno: si se acaba, pasas o te retiras.</li>",
      credits: "Fuente m6x11 por Daniel Linssen · Estilo inspirado en Balatro",
      about: "¿QUÉ ES JOKER POKER?",
      aboutHtml:
        "<p><b>Joker Poker</b> es un juego de <b>póker Texas Hold'em online gratis</b> para jugar con amigos desde el navegador, en el ordenador o en el móvil.</p>" +
        "<p>No hace falta registrarse ni descargar nada: crea una sala, comparte el código o el enlace y empieza a jugar. Las partidas son privadas, de 2 a 8 jugadores, y se juegan con fichas virtuales, sin dinero real.</p>" +
        "<p>El navegador del anfitrión hace de servidor y los demás se conectan directamente a él (P2P).</p>" +
        "<p class=\"more\">Hecho por <a href=\"/\">bru.dev</a> · <a href=\"/among_us/\">Hull Breach</a>, otro juego online con amigos</p>",

      // ajustes
      language: "IDIOMA",
      volume: "VOLUMEN",
      back: "VOLVER",
      prev: "Anterior",
      next: "Siguiente",

      // sala
      roomCode: "CÓDIGO DE SALA",
      copyLink: "COPIAR ENLACE",
      players: "JUGADORES",
      addBot: "+ BOT",
      start: "EMPEZAR",
      leave: "SALIR",
      tagHost: "ANFITRIÓN",
      tagYou: "TÚ",
      tagBot: "BOT",
      freeSeat: "— libre —",
      watching: "Mirando: {list}",
      lobbyNeed: "Comparte el código o añade bots para empezar.",
      lobbyWait: "Esperando a que el anfitrión empiece la partida...",

      // HUD
      room: "SALA",
      street: "RONDA",
      totalPot: "BOTE TOTAL",
      hand: "MANO",
      ante: "ENTRADA",
      yourChips: "TUS FICHAS",
      alive: "EN JUEGO",
      stEnd: "FIN",
      stShowdown: "SHOWDOWN",

      // acciones
      qMin: "MÍN",
      qHalf: "½ BOTE",
      qPot: "BOTE",
      qMax: "ALL-IN",
      fold: "NO IR",
      check: "PASAR",
      call: "IGUALAR {n}",
      allinN: "ALL-IN {n}",
      bet: "APOSTAR {n}",
      raiseTo: "SUBIR A {n}",
      raise: "SUBIR",
      showQ: "¿MOSTRAR TUS CARTAS?",
      show: "MOSTRAR",
      muck: "TIRAR",

      // espera
      spectating: "Estás mirando. Entrarás en la próxima partida.",
      eliminated: "Eliminado ({place}). Mirando la partida...",
      turnOf: "Turno de {name}",

      // fin
      winner: "GANADOR",
      newGame: "NUEVA PARTIDA",
      overWait: "Esperando a que el anfitrión empiece otra partida...",

      // mesa (canvas)
      pot: "BOTE {n}",
      mainPot: "principal {n}",
      sidePot: "lateral {n}",
      out: "FUERA",
      offline: "DESCONECTADO",
      aFold: "NO VA", aCheck: "PASA", aCall: "IGUALA", aBet: "APUESTA",
      aRaise: "SUBE", aMuck: "TIRA", aAllin: "ALL-IN",
      takesPot: "se lleva el bote",
      splitPot: "Bote repartido: {list}",
      wins: "{name} gana",

      // manos
      hands: ["Carta alta", "Pareja", "Doble pareja", "Trío", "Escalera",
        "Color", "Full", "Póker", "Escalera de color"],
      royal: "Escalera real",

      // mensajes
      kicked: "El anfitrión te ha expulsado de la sala.",
      reconnecting: "Conexión perdida. Reconectando... ({n})",
      lostHost: "Se perdió la conexión con el anfitrión.",
      creating: "Creando sala...",
      noBroker: "No se pudo contactar con el servidor de emparejamiento ({err}).",
      code4: "El código tiene 4 letras.",
      connectingTo: "Conectando con la sala {code}...",
      busted: "¡Te has quedado sin fichas! Ahora miras la partida.",
      copied: "¡Enlace copiado!",
      copyThis: "Copia este enlace:",
      leaveHost: "Eres el anfitrión: si sales, la partida se cierra para todos. ¿Salir?",
      noPeer: "No se pudo cargar el módulo de red. Recarga la página.",
      netP2P: "La sala existe, pero tu red o la del anfitrión bloquea la conexión. Prueba con otra red (wifi o datos).",
      netBrowser: "Este navegador no permite conexiones WebRTC. Prueba con otro o revisa sus ajustes de privacidad.",
      netClosed: "El anfitrión cerró la conexión.",
      netNoRoom: "Sala no encontrada. ¿El anfitrión sigue conectado?",
      loadFail: "No se pudo cargar {src}"
    },

    en: {
      metaTitle: "Joker Poker: Free Online Poker with Friends | Texas Hold'em",
      metaDesc: "Play free Texas Hold'em poker online with your friends, right in your browser. No sign-up, no downloads: create a room and share the code. 2 to 8 players.",
      loading: "LOADING...",
      ad: "ADVERTISEMENT",

      yourName: "Your name",
      player: "Player",
      createRoom: "CREATE ROOM",
      codePh: "CODE",
      join: "JOIN",
      settings: "SETTINGS",
      rules: "RULES",
      rulesHtml:
        "<li><b>No-limit</b> Texas Hold'em, 2 to 8 players.</li>" +
        "<li>Everyone starts with <b>1,000</b> chips.</li>" +
        "<li>No blinds: to be dealt in, each hand costs an <b>ante of 25</b>. If you have less, you go all-in with what you've got.</li>" +
        "<li>2 hole cards + 5 community cards. Best 5-card hand wins.</li>" +
        "<li>At 0 chips you're out. Last one standing wins.</li>" +
        "<li>You have 30 seconds per turn: when it runs out, you check or fold.</li>",
      credits: "m6x11 font by Daniel Linssen · Style inspired by Balatro",
      about: "WHAT IS JOKER POKER?",
      aboutHtml:
        "<p><b>Joker Poker</b> is a <b>free online Texas Hold'em poker</b> game to play with friends in your browser, on desktop or mobile.</p>" +
        "<p>No sign-up and nothing to download: create a room, share the code or link and start playing. Games are private, for 2 to 8 players, and use virtual chips only, no real money.</p>" +
        "<p>The host's browser acts as the server and everyone else connects straight to it (P2P).</p>" +
        "<p class=\"more\">Made by <a href=\"/\">bru.dev</a> · <a href=\"/among_us/\">Hull Breach</a>, another online game to play with friends</p>",

      language: "LANGUAGE",
      volume: "VOLUME",
      back: "BACK",
      prev: "Previous",
      next: "Next",

      roomCode: "ROOM CODE",
      copyLink: "COPY LINK",
      players: "PLAYERS",
      addBot: "+ BOT",
      start: "START",
      leave: "LEAVE",
      tagHost: "HOST",
      tagYou: "YOU",
      tagBot: "BOT",
      freeSeat: "— open —",
      watching: "Watching: {list}",
      lobbyNeed: "Share the code or add bots to start.",
      lobbyWait: "Waiting for the host to start the game...",

      room: "ROOM",
      street: "ROUND",
      totalPot: "TOTAL POT",
      hand: "HAND",
      ante: "ANTE",
      yourChips: "YOUR CHIPS",
      alive: "PLAYING",
      stEnd: "END",
      stShowdown: "SHOWDOWN",

      qMin: "MIN",
      qHalf: "½ POT",
      qPot: "POT",
      qMax: "ALL-IN",
      fold: "FOLD",
      check: "CHECK",
      call: "CALL {n}",
      allinN: "ALL-IN {n}",
      bet: "BET {n}",
      raiseTo: "RAISE TO {n}",
      raise: "RAISE",
      showQ: "SHOW YOUR CARDS?",
      show: "SHOW",
      muck: "MUCK",

      spectating: "You're watching. You'll join the next game.",
      eliminated: "Eliminated ({place}). Watching the game...",
      turnOf: "{name}'s turn",

      winner: "WINNER",
      newGame: "NEW GAME",
      overWait: "Waiting for the host to start another game...",

      pot: "POT {n}",
      mainPot: "main {n}",
      sidePot: "side {n}",
      out: "OUT",
      offline: "OFFLINE",
      aFold: "FOLD", aCheck: "CHECK", aCall: "CALL", aBet: "BET",
      aRaise: "RAISE", aMuck: "MUCK", aAllin: "ALL-IN",
      takesPot: "takes the pot",
      splitPot: "Split pot: {list}",
      wins: "{name} wins",

      hands: ["High card", "Pair", "Two pair", "Three of a kind", "Straight",
        "Flush", "Full house", "Four of a kind", "Straight flush"],
      royal: "Royal flush",

      kicked: "The host kicked you from the room.",
      reconnecting: "Connection lost. Reconnecting... ({n})",
      lostHost: "Lost connection to the host.",
      creating: "Creating room...",
      noBroker: "Couldn't reach the matchmaking server ({err}).",
      code4: "The code has 4 characters.",
      connectingTo: "Connecting to room {code}...",
      busted: "You're out of chips! Now you're watching.",
      copied: "Link copied!",
      copyThis: "Copy this link:",
      leaveHost: "You're the host: if you leave, the game ends for everyone. Leave?",
      noPeer: "Couldn't load the network module. Reload the page.",
      netP2P: "The room exists, but your network or the host's is blocking the connection. Try another one (Wi-Fi or mobile data).",
      netBrowser: "This browser doesn't allow WebRTC connections. Try another one or check its privacy settings.",
      netClosed: "The host closed the connection.",
      netNoRoom: "Room not found. Is the host still online?",
      loadFail: "Couldn't load {src}"
    }
  };

  /* ---------- detección ---------- */
  // ?lang=es / ?lang=en tiene prioridad: cada idioma tiene su propia URL
  // para que Google indexe las dos versiones (ver hreflang en index.html).
  const urlLang = new URLSearchParams(location.search).get("lang");

  function detect() {
    if (LANGS.includes(urlLang)) {
      localStorage.jpLang = urlLang;
      return urlLang;
    }
    const saved = localStorage.jpLang;
    if (LANGS.includes(saved)) return saved;
    const prefs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
    for (const p of prefs) {
      const base = String(p).toLowerCase().split(/[-_]/)[0];
      if (LANGS.includes(base)) return base;
    }
    return "en";
  }

  let lang = detect();
  const subs = [];

  function t(key, vars) {
    let s = DICT[lang][key];
    if (s == null) s = DICT.es[key];
    if (s == null) return key;
    if (vars && typeof s === "string") s = s.replace(/\{(\w+)\}/g, (m, k) => vars[k] != null ? vars[k] : m);
    return s;
  }

  // 1º / 1st
  function ord(n) {
    if (lang === "es") return n + "º";
    const v = n % 100;
    const suf = v >= 11 && v <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    return n + suf;
  }

  const fmt = n => Number(n || 0).toLocaleString(LOCALE[lang]);

  // nombre de mano a partir de la categoría (0..8) y las cartas
  function handName(cat, best) {
    if (cat == null) return "";
    if (cat === 8 && best && best.length && Cards.R(best[0]) === 14) return t("royal");
    return t("hands")[cat] || "";
  }

  function apply(root = document) {
    document.documentElement.lang = lang;
    setMeta();
    root.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll("[data-i18n-html]").forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
    root.querySelectorAll("[data-i18n-ph]").forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    root.querySelectorAll("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
    root.querySelectorAll("[data-i18n-title]").forEach(el => { el.title = t(el.dataset.i18nTitle); });
  }

  /* ---------- SEO: título, descripción y URL canónica según idioma ---------- */
  const BASE = "https://spanishmodder.github.io/joker_poker/";
  const urlFor = l => l === "es" ? BASE : BASE + "?lang=" + l;

  function setMeta() {
    document.title = t("metaTitle");
    const put = (sel, attr, val) => { const el = document.querySelector(sel); if (el) el.setAttribute(attr, val); };
    put('meta[name="description"]', "content", t("metaDesc"));
    put('meta[property="og:title"]', "content", t("metaTitle"));
    put('meta[property="og:description"]', "content", t("metaDesc"));
    put('meta[property="og:url"]', "content", urlFor(lang));
    put('meta[property="og:locale"]', "content", LOCALE[lang].replace("-", "_"));
    put('link[rel="canonical"]', "href", urlFor(lang));
  }

  function set(l) {
    if (!LANGS.includes(l) || l === lang) return;
    lang = l;
    localStorage.jpLang = l;
    apply();
    subs.forEach(fn => { try { fn(lang); } catch (e) { console.error(e); } });
  }

  apply();

  return {
    t, ord, fmt, handName, apply, set,
    onChange: fn => subs.push(fn),
    get lang() { return lang; },
    LANGS, NATIVE
  };
})();
