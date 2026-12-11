/* =========================================================
   ANUNCIOS
   ---------------------------------------------------------
   Cada código usa la variable global `atOptions`, así que si
   se ponen varios en la misma página se pisan entre sí. Por
   eso cada anuncio se carga en su propio iframe (ad.html,
   servido desde tu dominio), con el tamaño exacto del formato.
   Las claves de los anuncios están en ad.html.

   Los huecos se declaran en el HTML con:
     <div class="ad" data-ad="sky|box|banner"></div>
   y sólo se cargan cuando son visibles (el CSS decide en qué
   pantallas y tamaños aparecen), una vez por visita.
   ========================================================= */

const Ads = (() => {
  const UNITS = {
    sky:    { w: 160, h: 600 },
    box:    { w: 160, h: 300 },
    banner: { w: 728, h: 90 }
  };

  // Impide que un anuncio redirija la pestaña del juego (las ventanas
  // nuevas sí se permiten). Si notas que dejan de mostrarse anuncios,
  // prueba a ponerlo en false.
  const SANDBOX = true;

  // Recarga del anuncio de la pantalla final como mucho cada X ms
  const REFRESH_MIN_MS = 60000;

  let started = false;
  let seq = 0;

  function load(slot) {
    const u = UNITS[slot.dataset.ad];
    if (!u) return;
    const id = "ad" + (++seq);
    slot.dataset.id = id;
    slot.dataset.at = Date.now();
    slot.classList.remove("ad-failed");

    const box = slot.querySelector(".ad-frame") || slot.appendChild(Object.assign(document.createElement("div"), { className: "ad-frame" }));
    box.style.width = u.w + "px";
    box.style.height = u.h + "px";
    box.innerHTML = "";

    const f = document.createElement("iframe");
    f.width = u.w; f.height = u.h;
    f.title = "Publicidad";
    f.setAttribute("scrolling", "no");
    f.setAttribute("frameborder", "0");
    if (SANDBOX) f.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms");
    f.src = "ad.html?u=" + slot.dataset.ad + "&id=" + id;
    box.appendChild(f);

    // si en 12 s no ha aparecido nada (sin anuncio / bloqueador), se oculta el marco vacío
    setTimeout(() => {
      if (slot.dataset.id !== id) return;
      try {
        const d = f.contentDocument;
        if (d && !d.querySelector("iframe, img, a, ins, video, canvas")) slot.classList.add("ad-failed");
      } catch (e) { /* no accesible: se deja como está */ }
    }, 12000);
  }

  const visible = el => el.getClientRects().length > 0;

  // carga los huecos visibles que aún no tienen anuncio
  function scan() {
    if (!started) return;
    document.querySelectorAll(".ad[data-ad]").forEach(slot => {
      if (!visible(slot)) return;
      if (!slot.dataset.id) load(slot);
    });
  }

  // vuelve a pedir anuncio en los huecos marcados (p. ej. al terminar una partida)
  function refresh(selector) {
    if (!started) return;
    document.querySelectorAll(selector).forEach(slot => {
      if (!visible(slot)) return;
      if (!slot.dataset.id || Date.now() - (+slot.dataset.at || 0) > REFRESH_MIN_MS) load(slot);
    });
  }

  // si un bloqueador impide cargar el anuncio, se oculta el marco
  addEventListener("message", e => {
    const id = e.data && e.data.jpAdFail;
    if (!id) return;
    const slot = document.querySelector(`.ad[data-id="${id}"]`);
    if (slot) slot.classList.add("ad-failed");
  });

  let rt = 0;
  addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(scan, 400); });

  return {
    // se llama cuando el juego ya ha cargado, para no retrasarlo
    start() {
      if (started) return;
      started = true;
      const go = () => scan();
      if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 1500 });
      else setTimeout(go, 300);
    },
    scan,
    refresh
  };
})();
