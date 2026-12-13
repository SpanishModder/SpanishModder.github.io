/* =========================================================
   ANUNCIOS
   ---------------------------------------------------------
   Huecos en el HTML:  <div class="ad" data-ad="leader|box|mobile|sky"></div>
   Cada uno se carga en su propio iframe (ad.html) con el tamaño
   exacto. Sólo se cargan los huecos VISIBLES: el CSS decide qué
   hueco aparece en cada tamaño de pantalla, así que en el móvil
   nunca se pide un banner de 728 px que no cabe.
   ========================================================= */

window.PulidocAds = (function () {
  "use strict";

  var UNITS = { leader: [728, 90], sky: [160, 600], box: [300, 250], mobile: [320, 50] };
  var REFRESH_MIN_MS = 30000;   // un hueco no se recarga más a menudo que esto
  var seq = 0;

  function visible(el) { return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden"; }

  function load(slot) {
    var u = UNITS[slot.dataset.ad];
    if (!u) return;
    var id = "ad" + (++seq);
    slot.dataset.id = id;
    slot.dataset.at = String(Date.now());
    slot.classList.remove("ad-failed");

    var box = slot.querySelector(".ad-frame");
    if (!box) { box = document.createElement("div"); box.className = "ad-frame"; slot.appendChild(box); }
    box.style.width = u[0] + "px";
    box.style.height = u[1] + "px";
    box.innerHTML = "";

    var f = document.createElement("iframe");
    f.width = u[0]; f.height = u[1];
    f.title = window.I18N ? I18N.t("ad") : "Advertisement";
    f.setAttribute("scrolling", "no");
    f.setAttribute("frameborder", "0");
    f.setAttribute("loading", "eager");
    f.src = "ad.html?u=" + slot.dataset.ad + "&id=" + id;
    box.appendChild(f);

    // si en 12 s no aparece nada (sin anuncio o bloqueador), se oculta el marco vacío
    setTimeout(function () {
      if (slot.dataset.id !== id) return;
      try {
        var d = f.contentDocument;
        if (d && !d.querySelector("iframe, img, a, ins, video, canvas")) slot.classList.add("ad-failed");
      } catch (e) { /* no accesible: se deja */ }
    }, 12000);
  }

  // carga los huecos visibles que aún no tienen anuncio
  function scan() {
    document.querySelectorAll(".ad[data-ad]").forEach(function (slot) {
      if (!slot.dataset.id && visible(slot)) load(slot);
    });
  }

  // vuelve a pedir anuncio en los huecos indicados (tras una acción del usuario)
  function refresh(selector) {
    document.querySelectorAll(selector).forEach(function (slot) {
      if (!visible(slot)) return;
      if (slot.dataset.id && Date.now() - (+slot.dataset.at || 0) < REFRESH_MIN_MS) return;
      load(slot);
    });
  }

  window.addEventListener("message", function (e) {
    if (e.origin !== location.origin || !e.data || !e.data.pdAdFail) return;
    var slot = document.querySelector('.ad[data-id="' + e.data.pdAdFail + '"]');
    if (slot) slot.classList.add("ad-failed");
  });

  var rt = 0;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(scan, 300); });

  return { scan: scan, refresh: refresh };
})();
