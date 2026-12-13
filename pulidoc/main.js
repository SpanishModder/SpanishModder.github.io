(function () {
  "use strict";

  var $ = function (sel, scope) { return (scope || document).querySelector(sel); };
  var $$ = function (sel, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(sel)); };
  var T = function (k, v) { return I18N.t(k, v); };
  function safe(fn, name) { try { fn(); } catch (e) { console.warn("[" + name + "]", e); } }

  // Fonts that ship with Word / Office (and mostly Google Docs), with a
  // similar web-safe fallback so the preview looks right on any computer.
  var FONTS = {
    "Calibri": "Carlito, 'Segoe UI', Arial, sans-serif",
    "Aptos": "Calibri, 'Segoe UI', Arial, sans-serif",
    "Arial": "Arial, Helvetica, sans-serif",
    "Segoe UI": "'Segoe UI', system-ui, Arial, sans-serif",
    "Verdana": "Verdana, Geneva, sans-serif",
    "Trebuchet MS": "'Trebuchet MS', Arial, sans-serif",
    "Century Gothic": "'Century Gothic', 'Futura', Arial, sans-serif",
    "Tahoma": "Tahoma, Verdana, sans-serif",
    "Cambria": "Cambria, Caladea, Georgia, serif",
    "Georgia": "Georgia, serif",
    "Times New Roman": "'Times New Roman', Times, serif",
    "Garamond": "Garamond, 'EB Garamond', Georgia, serif",
    "Book Antiqua": "'Book Antiqua', Palatino, 'Palatino Linotype', serif",
    "Palatino Linotype": "'Palatino Linotype', Palatino, 'Book Antiqua', serif"
  };

  var MARGIN_PRESETS = {
    narrow: { top: 720, right: 720, bottom: 720, left: 720 },
    normal: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
    wide: { top: 1440, right: 2160, bottom: 1440, left: 2160 }
  };

  var PRESETS = {
    profesional: { bodyFont: "Calibri", headingFont: "Cambria", accentColor: "#1f4e5f", bodySizePt: 11, lineSpacing: 276, paraSpacing: 160, margins: "normal", justify: true, titleRule: false },
    academico: { bodyFont: "Times New Roman", headingFont: "Times New Roman", accentColor: "#000000", bodySizePt: 12, lineSpacing: 480, paraSpacing: 80, margins: "normal", justify: true, titleRule: false },
    moderno: { bodyFont: "Segoe UI", headingFont: "Georgia", accentColor: "#c1440e", bodySizePt: 11, lineSpacing: 360, paraSpacing: 240, margins: "narrow", justify: false, titleRule: false },
    minimalista: { bodyFont: "Arial", headingFont: "Arial", accentColor: "#111111", bodySizePt: 11, lineSpacing: 276, paraSpacing: 160, margins: "wide", justify: false, titleRule: false },
    elegante: { bodyFont: "Garamond", headingFont: "Garamond", accentColor: "#5b3a29", bodySizePt: 12, lineSpacing: 276, paraSpacing: 160, margins: "normal", justify: true, titleRule: true },
    legal: { bodyFont: "Times New Roman", headingFont: "Times New Roman", accentColor: "#000000", bodySizePt: 12, lineSpacing: 360, paraSpacing: 80, margins: "wide", justify: true, titleRule: false }
  };

  var STORE = "pdSettings";
  var DL_SECONDS = 3;

  var state = {
    filesMap: null, engineState: null, docName: "document", preset: "profesional",
    overrides: {}, view: "formatted", lastProcessed: null
  };

  // ---------------------------------------------------------------------
  // Controls
  // ---------------------------------------------------------------------
  function mountFontSelects() {
    $$('select[data-opt="bodyFont"], select[data-opt="headingFont"]').forEach(function (sel) {
      sel.innerHTML = Object.keys(FONTS).map(function (f) {
        return '<option value="' + f + '" style="font-family:' + FONTS[f].replace(/"/g, "'") + '">' + f + "</option>";
      }).join("");
    });
  }

  function mountFaq() {
    var list = $("[data-faq-list]");
    if (!list) return;
    list.innerHTML = T("faqs").map(function (f) {
      var esc = function (s) { return String(s).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); };
      return "<details><summary>" + esc(f[0]) + "</summary><p>" + esc(f[1]) + "</p></details>";
    }).join("");
  }

  function opt(name) { return $('[data-opt="' + name + '"]'); }

  function setControls(p) {
    if (p.bodyFont && FONTS[p.bodyFont]) opt("bodyFont").value = p.bodyFont;
    if (p.headingFont && FONTS[p.headingFont]) opt("headingFont").value = p.headingFont;
    if (p.accentColor) opt("accentColor").value = p.accentColor;
    if (p.bodySizePt) opt("bodySizePt").value = String(p.bodySizePt);
    if (p.lineSpacing) opt("lineSpacing").value = String(p.lineSpacing);
    if (p.paraSpacing) opt("paraSpacing").value = String(p.paraSpacing);
    if (p.margins) opt("margins").value = p.margins;
    ["justify", "titleRule", "fixPunctuation", "fixBreaks", "autoHeadings", "uniformStyle", "styleTables", "pageNumbers", "addToc"].forEach(function (k) {
      if (typeof p[k] === "boolean") opt(k).checked = p[k];
    });
    if (p.quotes) opt("quotes").value = p.quotes;
  }

  function applyPreset(name) {
    var p = PRESETS[name];
    if (!p) return;
    $$(".preset-btn").forEach(function (b) { b.classList.toggle("is-active", b.dataset.preset === name); });
    setControls(p);
    state.preset = name;
  }

  function readControls() {
    return {
      bodyFont: opt("bodyFont").value, headingFont: opt("headingFont").value, accentColor: opt("accentColor").value,
      bodySizePt: +opt("bodySizePt").value, lineSpacing: +opt("lineSpacing").value, paraSpacing: +opt("paraSpacing").value,
      margins: opt("margins").value, justify: opt("justify").checked, titleRule: opt("titleRule").checked,
      fixPunctuation: opt("fixPunctuation").checked, fixBreaks: opt("fixBreaks").checked,
      autoHeadings: opt("autoHeadings").checked, uniformStyle: opt("uniformStyle").checked,
      quotes: opt("quotes").value, styleTables: opt("styleTables").checked,
      pageNumbers: opt("pageNumbers").checked, addToc: opt("addToc").checked
    };
  }

  function engineSettings(c) {
    return {
      bodyFont: c.bodyFont, headingFont: c.headingFont,
      accentColor: c.accentColor.replace("#", "").toUpperCase(),
      bodySizePt: c.bodySizePt, titleSizePt: c.bodySizePt + 15, h1SizePt: c.bodySizePt + 7,
      h2SizePt: c.bodySizePt + 3, h3SizePt: c.bodySizePt + 1,
      lineValue: c.lineSpacing, paraSpacingAfter: c.paraSpacing, justify: c.justify, titleRule: c.titleRule,
      margins: MARGIN_PRESETS[c.margins] || MARGIN_PRESETS.normal,
      fixPunctuation: c.fixPunctuation, fixBreaks: c.fixBreaks, autoHeadings: c.autoHeadings,
      uniformStyle: c.uniformStyle, quotes: c.quotes, styleTables: c.styleTables,
      pageNumbers: c.pageNumbers, addToc: c.addToc
    };
  }

  function saveSettings() {
    try { localStorage.setItem(STORE, JSON.stringify({ preset: state.preset, c: readControls() })); } catch (e) {}
  }
  function loadSettings() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE) || "null");
      if (!s) return false;
      applyPreset(PRESETS[s.preset] ? s.preset : "profesional");
      setControls(s.c || {});
      return true;
    } catch (e) { return false; }
  }

  // ---------------------------------------------------------------------
  // Preview
  // ---------------------------------------------------------------------
  function fontStack(name) { return '"' + name + '", ' + (FONTS[name] || "sans-serif"); }

  function setPreviewVars(v) {
    var page = $("[data-preview-page]");
    var set = function (k, val) { page.style.setProperty(k, val); };
    set("--pv-body-font", fontStack(v.bodyFont));
    set("--pv-heading-font", fontStack(v.headingFont));
    set("--pv-accent", "#" + v.accent);
    set("--pv-body-size", v.size + "pt");
    set("--pv-title-size", v.titleSize + "pt");
    set("--pv-h1-size", v.h1 + "pt");
    set("--pv-h2-size", v.h2 + "pt");
    set("--pv-h3-size", v.h3 + "pt");
    set("--pv-line-height", String(v.line));
    set("--pv-para-space", v.paraPt + "pt");
    set("--pv-align", v.justify ? "justify" : "left");
    set("--pv-title-rule", v.titleRule ? "2px solid #" + v.accent : "0");
    // the page is drawn at ~780 px for an A4/Letter width of 8.27 in
    var px = function (tw) { return Math.round(tw / 1440 * 94) + "px"; };
    set("--pv-pad-top", px(v.margins.top));
    set("--pv-pad-right", px(v.margins.right));
    set("--pv-pad-bottom", px(v.margins.bottom));
    set("--pv-pad-left", px(v.margins.left));
  }

  var LH = { 240: 1.0, 276: 1.15, 360: 1.5, 480: 2.0 };

  function render() {
    if (!state.engineState) return;
    var c = readControls();
    var s = engineSettings(c);
    var processed;
    try {
      processed = PulidocEngine.process(state.engineState, s, state.overrides);
    } catch (e) {
      console.warn("[process]", e);
      showError(T("errRead"));
      return;
    }
    state.lastProcessed = processed;
    renderReport(processed.stats);
    $("[data-toc-hint]").hidden = !c.addToc;

    var shown = processed, vars;
    if (state.view === "original") {
      shown = PulidocEngine.original(state.engineState);
      var o = state.engineState.originalLook;
      vars = {
        bodyFont: o.bodyFont, headingFont: o.headingFont, accent: o.headingColor, size: o.bodySizePt,
        titleSize: o.bodySizePt + 15, h1: o.bodySizePt + 5, h2: o.bodySizePt + 2, h3: o.bodySizePt + 1,
        line: o.lineHeight, paraPt: o.paraAfterPt, justify: o.justify, titleRule: false, margins: o.margins
      };
    } else {
      vars = {
        bodyFont: s.bodyFont, headingFont: s.headingFont, accent: s.accentColor, size: s.bodySizePt,
        titleSize: s.titleSizePt, h1: s.h1SizePt, h2: s.h2SizePt, h3: s.h3SizePt,
        line: LH[s.lineValue] || 1.15, paraPt: s.paraSpacingAfter / 20, justify: s.justify,
        titleRule: s.titleRule, margins: s.margins
      };
    }
    var html = PulidocEngine.renderPreviewHtml(shown, state.engineState);
    var content = $("[data-preview-content]");
    content.innerHTML = html || '<p class="pv-empty-doc">' + T("empty") + "</p>";
    content.classList.toggle("is-original", state.view === "original");
    if (state.view === "formatted" && processed.needsFooter) {
      content.insertAdjacentHTML("beforeend", '<div class="pv-footer">1</div>');
    }
    setPreviewVars(vars);
  }

  var renderTimer = 0;
  function scheduleRender() {
    clearTimeout(renderTimer);
    var big = state.engineState && state.engineState.wordCount > 15000;
    renderTimer = setTimeout(render, big ? 220 : 40);
  }

  // ---------------------------------------------------------------------
  // "What Pulidoc fixed"
  // ---------------------------------------------------------------------
  function renderReport(st) {
    var items = [];
    var add = function (n, key) { if (n > 0) items.push(n === 1 ? T(key + "_1") : T(key, { n: n })); };
    add(st.doubleSpaces, "rDouble");
    add(st.spaceBefore, "rSpaceBefore");
    add(st.missingSpace, "rMissing");
    add(st.quotes, "rQuotes");
    add(st.extraBreaks, "rBreaks");
    add(st.emptyParas, "rEmpty");
    add(st.headingsDetected, "rHeadings");
    add(st.manualFormats, "rFormats");
    add(st.alignments, "rAlign");
    add(st.tables, "rTables");
    if (st.pageNumbers) items.push(T("rPages"));
    if (st.footerExisting && !st.pageNumbers) items.push(T("rFooter"));
    if (st.toc) items.push(T("rToc", { n: st.tocEntries }));
    if (st.tocSkipped) items.push(T("rTocNone"));
    var list = $("[data-report-list]");
    list.innerHTML = items.length
      ? items.map(function (s) { return "<li>" + s + "</li>"; }).join("")
      : '<li class="report-none">' + T("rNothing") + "</li>";
    var fixes = st.doubleSpaces + st.spaceBefore + st.missingSpace + st.quotes + st.extraBreaks + st.emptyParas + st.headingsDetected + st.manualFormats + st.alignments + st.tables;
    $("[data-report-count]").textContent = fixes ? "(" + fixes + ")" : "";
  }

  // ---------------------------------------------------------------------
  // Click a paragraph to change its type
  // ---------------------------------------------------------------------
  var popFor = null;
  function openPop(target) {
    var pop = $("[data-pop]");
    var wrap = $(".preview-wrap");
    popFor = target.dataset.pi;
    $$(".pv-selected").forEach(function (el) { el.classList.remove("pv-selected"); });
    target.classList.add("pv-selected");
    var current = state.overrides[popFor];
    $$("[data-set]", pop).forEach(function (b) {
      b.classList.toggle("is-active", current != null && String(current) === b.dataset.set);
    });
    pop.querySelector(".pop-auto").hidden = current == null;
    pop.hidden = false;
    var r = target.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    var top = r.bottom - w.top + 6;
    if (top + pop.offsetHeight > w.height - 8) top = Math.max(8, r.top - w.top - pop.offsetHeight - 6);
    pop.style.top = top + "px";
    pop.style.left = Math.min(Math.max(8, r.left - w.left), w.width - pop.offsetWidth - 8) + "px";
    var firstBtn = pop.querySelector("button:not([hidden])");
    if (firstBtn) firstBtn.focus({ preventScroll: true });
  }
  function closePop() {
    $("[data-pop]").hidden = true;
    $$(".pv-selected").forEach(function (el) { el.classList.remove("pv-selected"); });
    popFor = null;
  }

  function initPopover() {
    $("[data-preview-content]").addEventListener("click", function (e) {
      if (state.view !== "formatted") return;
      var p = e.target.closest("[data-pi]");
      if (!p || p.classList.contains("pv-empty")) { closePop(); return; }
      openPop(p);
    });
    $("[data-pop]").addEventListener("click", function (e) {
      var b = e.target.closest("[data-set]");
      if (!b || popFor == null) return;
      if (b.dataset.set === "auto") delete state.overrides[popFor];
      else state.overrides[popFor] = b.dataset.set;
      closePop();
      render();
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest("[data-pop]") && !e.target.closest("[data-pi]")) closePop();
    });
    $(".preview-scroll").addEventListener("scroll", closePop, { passive: true });
  }

  // ---------------------------------------------------------------------
  // Loading documents
  // ---------------------------------------------------------------------
  function setCardState(s) {
    $(".tool-card").setAttribute("data-state", s);
    if (window.PulidocAds) PulidocAds.scan();
  }
  function showError(msg) { $("[data-error-msg]").textContent = msg; setCardState("error"); }

  function openDocument(filesMap, name) {
    state.filesMap = filesMap;
    state.engineState = PulidocEngine.load(filesMap);
    state.docName = name;
    state.overrides = {};
    setView("formatted", true);
    $("[data-filename]").value = name + (I18N.lang === "es" ? "-formateado" : "-formatted");
    setCardState("working");
    render();
    if (window.PulidocAds) PulidocAds.refresh(".ad--sidebar");
    var tool = $(".tool-card");
    if (tool.getBoundingClientRect().top < 0 || tool.getBoundingClientRect().top > innerHeight * 0.5) {
      tool.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function handleFile(file) {
    if (!file) return;
    if (!/\.docx$/i.test(file.name)) { showError(T("errNotDocx")); return; }
    if (!PulidocZip.supported()) { showError(T("errBrowser")); return; }
    try {
      var filesMap = await PulidocZip.read(await file.arrayBuffer());
      if (!filesMap.has("word/document.xml")) throw new Error("no document.xml");
      openDocument(filesMap, file.name.replace(/\.docx$/i, ""));
    } catch (e) {
      console.warn("[handleFile]", e);
      showError(T("errRead"));
    }
  }

  function openSample() {
    var s = PulidocSample.build(I18N.lang);
    openDocument(s.files, s.name);
  }

  function setView(v, silent) {
    state.view = v;
    $$(".view-tab").forEach(function (b) {
      var on = b.dataset.view === v;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("[data-preview-hint]").textContent = T(v === "original" ? "originalHint" : "clickHint");
    closePop();
    if (!silent) render();
  }

  // ---------------------------------------------------------------------
  // Download (short, skippable "preparing" screen with an ad)
  // ---------------------------------------------------------------------
  var dl = { timer: 0, done: false };

  function buildBlob() {
    var newFiles = PulidocEngine.toFilesMap(state.filesMap, state.lastProcessed);
    return PulidocZip.write(newFiles);
  }
  function fileName() {
    var n = ($("[data-filename]").value || "").trim().replace(/\.docx$/i, "").replace(/[\\/:*?"<>|]+/g, "-");
    return (n || "formatted-document") + ".docx";
  }
  function saveBlob(blob, name) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }

  function startDownload() {
    if (!state.lastProcessed) return;
    var blob;
    try { blob = buildBlob(); } catch (e) { console.warn("[download]", e); showError(T("errRead")); return; }
    var modal = $("[data-dl-modal]");
    dl.blob = blob; dl.done = false;
    $("[data-dl-title]").textContent = T("dlPreparing");
    $("[data-dl-now]").textContent = T("dlNow");
    $("[data-dl-another]").hidden = true;
    $("[data-dl-progress]").hidden = false;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    if (window.PulidocAds) { PulidocAds.scan(); PulidocAds.refresh(".ad--modal"); }

    var left = DL_SECONDS;
    var bar = $("[data-dl-progress] i");
    bar.style.transition = "none"; bar.style.width = "0%";
    requestAnimationFrame(function () {
      bar.style.transition = "width " + DL_SECONDS + "s linear"; bar.style.width = "100%";
    });
    var tick = function () {
      $("[data-dl-text]").textContent = T("dlStarts", { n: left });
      if (left <= 0) { finishDownload(); return; }
      left--;
      dl.timer = setTimeout(tick, 1000);
    };
    tick();
    $("[data-dl-now]").focus({ preventScroll: true });
  }

  function finishDownload() {
    clearTimeout(dl.timer);
    if (!dl.blob) return;
    saveBlob(dl.blob, fileName());
    dl.done = true;
    $("[data-dl-progress]").hidden = true;
    $("[data-dl-title]").textContent = T("dlReady");
    var c = readControls();
    $("[data-dl-text]").textContent = T("dlReadyText") + (c.addToc && state.lastProcessed.stats.toc ? " " + T("dlTocNote") : "");
    $("[data-dl-now]").textContent = T("dlAgain");
    $("[data-dl-another]").hidden = false;
  }

  function closeModal() {
    clearTimeout(dl.timer);
    if (!dl.done && dl.blob) { finishDownload(); }   // closing early never cancels the download
    $("[data-dl-modal]").hidden = true;
    document.body.classList.remove("modal-open");
    dl.blob = null;
  }

  function resetToIdle() {
    state.engineState = null; state.filesMap = null; state.lastProcessed = null;
    $("#file-input").value = "";
    setCardState("idle");
  }

  // ---------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------
  function initDropzone() {
    var dz = $("#dropzone"), input = $("#file-input");
    input.addEventListener("change", function () { handleFile(input.files[0]); });
    ["dragover", "dragenter"].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("is-dragover"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("is-dragover"); });
    });
    dz.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f);
    });
    // dropping a file anywhere on the page while idle also works
    window.addEventListener("dragover", function (e) { e.preventDefault(); });
    window.addEventListener("drop", function (e) {
      e.preventDefault();
      if ($(".tool-card").getAttribute("data-state") === "working") return;
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f);
    });
    document.addEventListener("paste", function (e) {
      if ($(".tool-card").getAttribute("data-state") === "working") return;
      var files = (e.clipboardData && e.clipboardData.files) || [];
      if (files.length) handleFile(files[0]);
    });
    $("[data-sample]").addEventListener("click", openSample);
  }

  function initControls() {
    $$(".preset-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { applyPreset(btn.dataset.preset); saveSettings(); render(); });
    });
    $$("[data-opt]").forEach(function (el) {
      el.addEventListener("input", function () {
        // changing a design value means the active preset is now "custom"
        if (["fixPunctuation", "fixBreaks", "autoHeadings", "uniformStyle", "quotes", "styleTables", "pageNumbers", "addToc"].indexOf(el.dataset.opt) === -1) {
          $$(".preset-btn").forEach(function (b) { b.classList.remove("is-active"); });
        }
        saveSettings();
        scheduleRender();
      });
    });
    $$(".view-tab").forEach(function (b) { b.addEventListener("click", function () { setView(b.dataset.view); }); });
    $("[data-download]").addEventListener("click", startDownload);
    $$("[data-retry]").forEach(function (b) { b.addEventListener("click", resetToIdle); });

    $("[data-dl-now]").addEventListener("click", function () {
      if (dl.done) saveBlob(dl.blob || buildBlob(), fileName()); else finishDownload();
    });
    $("[data-dl-close]").addEventListener("click", closeModal);
    $("[data-dl-another]").addEventListener("click", function () { closeModal(); resetToIdle(); $(".tool-card").scrollIntoView({ behavior: "smooth" }); });
    $("[data-dl-modal]").addEventListener("click", function (e) { if (e.target === e.currentTarget) closeModal(); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("[data-dl-modal]").hidden) closeModal(); else closePop();
    });
  }

  function boot() {
    safe(function () { I18N.apply(); }, "i18n");
    safe(mountFontSelects, "fonts");
    safe(mountFaq, "faq");
    safe(function () { if (!loadSettings()) applyPreset("profesional"); }, "settings");
    safe(initDropzone, "dropzone");
    safe(initControls, "controls");
    safe(initPopover, "popover");
    safe(function () { PulidocAds.scan(); }, "ads");
    // pulidoc/#sample opens the example straight away (handy for sharing a demo)
    if (location.hash === "#sample") safe(openSample, "sample");
    document.documentElement.classList.add("is-ready");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
