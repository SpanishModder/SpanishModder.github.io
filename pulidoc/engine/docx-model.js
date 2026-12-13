/*!
 * PulidocEngine — parses word/document.xml + word/styles.xml, cleans up
 * common formatting mess, applies a chosen visual preset, and renders both
 * a live HTML preview and the final, re-serialized XML parts.
 *
 * Principles:
 *  - Only document.xml and styles.xml are rewritten. The optional extras
 *    (page numbers, table of contents) add a footer part / settings flag,
 *    and everything else in the .docx passes through untouched.
 *  - Styles are found by their internal *name* ("heading 1", "title"...),
 *    never only by id: a Spanish Word saves "Heading 1" as id "Ttulo1".
 *  - Every element is inserted in the order the OOXML schema requires,
 *    so Word never reports the file as damaged.
 */
(function (global) {
  "use strict";

  var W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  var R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  var XML_NS = "http://www.w3.org/XML/1998/namespace";
  var XML_PROLOG = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';

  // ---------------------------------------------------------------------
  // Schema order of child elements (CT_PPr, CT_RPr, CT_Style, CT_TblPr...)
  // ---------------------------------------------------------------------
  var PPR_ORDER = ["pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl", "numPr",
    "suppressLineNumbers", "pBdr", "shd", "tabs", "suppressAutoHyphens", "kinsoku", "wordWrap", "overflowPunct",
    "topLinePunct", "autoSpaceDE", "autoSpaceDN", "bidi", "adjustRightInd", "snapToGrid", "spacing", "ind",
    "contextualSpacing", "mirrorIndents", "suppressOverlap", "jc", "textDirection", "textAlignment",
    "textboxTightWrap", "outlineLvl", "divId", "cnfStyle", "rPr", "sectPr", "pPrChange"];
  var RPR_ORDER = ["rStyle", "rFonts", "b", "bCs", "i", "iCs", "caps", "smallCaps", "strike", "dstrike", "outline",
    "shadow", "emboss", "imprint", "noProof", "snapToGrid", "vanish", "webHidden", "color", "spacing", "w", "kern",
    "position", "sz", "szCs", "highlight", "u", "effect", "bdr", "shd", "fitText", "vertAlign", "rtl", "cs", "em",
    "lang", "eastAsianLayout", "specVanish", "oMath"];
  var STYLE_ORDER = ["name", "aliases", "basedOn", "next", "link", "autoRedefine", "hidden", "uiPriority",
    "semiHidden", "unhideWhenUsed", "qFormat", "locked", "personal", "personalCompose", "personalReply", "rsid",
    "pPr", "rPr", "tblPr", "trPr", "tcPr", "tblStylePr"];
  var TBLPR_ORDER = ["tblStyle", "tblpPr", "tblOverlap", "bidiVisual", "tblStyleRowBandSize", "tblStyleColBandSize",
    "tblW", "jc", "tblCellSpacing", "tblInd", "tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook",
    "tblCaption", "tblDescription", "tblPrChange"];
  var TRPR_ORDER = ["cnfStyle", "divId", "gridBefore", "gridAfter", "wBefore", "wAfter", "cantSplit", "trHeight",
    "tblHeader", "tblCellSpacing", "jc", "hidden", "ins", "del", "trPrChange"];
  var SECTPR_ORDER = ["headerReference", "footerReference", "footnotePr", "endnotePr", "type", "pgSz", "pgMar",
    "paperSrc", "pgBorders", "lnNumType", "pgNumType", "cols", "formProt", "vAlign", "noEndnote", "titlePg",
    "textDirection", "bidi", "rtlGutter", "docGrid", "printerSettings", "sectPrChange"];
  // CT_Settings: <w:updateFields> must come before any of these
  var SETTINGS_AFTER_UPDATEFIELDS = ["hdrShapeDefaults", "footnotePr", "endnotePr", "compat", "docVars", "rsids",
    "mathPr", "attachedSchema", "themeFontLang", "clrSchemeMapping", "doNotIncludeSubdocsInStats",
    "doNotAutoCompressPictures", "forceUpgrade", "captions", "readModeInkLockDown", "smartTagType",
    "schemaLibrary", "shapeDefaults", "doNotEmbedSmartTags", "decimalSymbol", "listSeparator"];

  // ---------------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------------
  function els(root, name) { return Array.prototype.slice.call(root.getElementsByTagNameNS(W, name)); }
  function first(root, name) { var l = root.getElementsByTagNameNS(W, name); return l.length ? l[0] : null; }
  function isW(n, name) { return n && n.nodeType === 1 && n.namespaceURI === W && (!name || n.localName === name); }
  function kids(node, name) { return Array.prototype.filter.call(node.childNodes, function (n) { return isW(n, name); }); }
  function kid(node, name) { for (var c = node.firstChild; c; c = c.nextSibling) if (isW(c, name)) return c; return null; }
  function attr(el, name) { if (!el) return null; var v = el.getAttributeNS(W, name); return v === "" || v == null ? el.getAttribute("w:" + name) : v; }
  function setAttr(el, name, val) { el.setAttributeNS(W, "w:" + name, String(val)); }
  function ce(doc, name) { return doc.createElementNS(W, "w:" + name); }
  function removeKid(parent, name) { var k = parent && kid(parent, name); if (k) parent.removeChild(k); return !!k; }
  function onOff(el) { if (!el) return false; var v = attr(el, "val"); return !(v === "0" || v === "false" || v === "off"); }

  // Returns the direct child `name` of `parent`, creating it in schema order.
  function setChild(doc, parent, name, order) {
    var existing = kid(parent, name);
    if (existing) return existing;
    var el = ce(doc, name);
    var idx = order.indexOf(name);
    var before = null;
    for (var c = parent.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      var ci = c.namespaceURI === W ? order.indexOf(c.localName) : order.length;
      if (ci > idx || ci === -1 && c.namespaceURI !== W) { before = c; break; }
    }
    parent.insertBefore(el, before);
    return el;
  }

  function parseXml(str) {
    var doc = new DOMParser().parseFromString(str, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("invalid-xml");
    return doc;
  }
  function serializeXml(doc) { return XML_PROLOG + new XMLSerializer().serializeToString(doc.documentElement); }

  // Is `node` inside an element with one of these local names (stopping at `stop`)?
  function insideAny(node, names, stop) {
    for (var n = node.parentNode; n && n !== stop; n = n.parentNode) {
      if (n.nodeType === 1 && names.indexOf(n.localName) !== -1) return true;
    }
    return false;
  }
  // The paragraph's own text nodes / runs, skipping text boxes and duplicate fallbacks
  var NESTED = ["txbxContent", "Fallback"];
  function ownTexts(p) { return els(p, "t").filter(function (t) { return !insideAny(t, NESTED, p); }); }
  function ownRuns(p) { return els(p, "r").filter(function (r) { return !insideAny(r, NESTED, p); }); }
  function ownText(p) { return ownTexts(p).map(function (t) { return t.textContent; }).join(""); }
  function ensurePreserve(t) {
    if (/^\s|\s$/.test(t.textContent)) t.setAttributeNS(XML_NS, "xml:space", "preserve");
  }
  function hasDrawing(p) { return !!(first(p, "drawing") || first(p, "pict") || first(p, "object")); }

  function bodyOf(doc) { return first(doc, "body"); }
  function topParas(doc) { var b = bodyOf(doc); return b ? kids(b, "p") : []; }

  function getPStyle(p) { var pPr = kid(p, "pPr"); var s = pPr && kid(pPr, "pStyle"); return s ? attr(s, "val") : null; }
  function setPStyle(doc, p, id) {
    var pPr = kid(p, "pPr");
    if (!pPr) { pPr = ce(doc, "pPr"); p.insertBefore(pPr, p.firstChild); }
    if (!id) { removeKid(pPr, "pStyle"); return; }
    setAttr(setChild(doc, pPr, "pStyle", PPR_ORDER), "val", id);
  }

  // ---------------------------------------------------------------------
  // Styles: find them by name, whatever language Word used for the ids
  // ---------------------------------------------------------------------
  function readStyles(stylesDoc) {
    var info = { byId: {}, heading: {}, titleId: null, subtitleId: null, normalId: null, listId: null, toc: {}, tocHeadingId: null, footerId: null };
    els(stylesDoc, "style").forEach(function (s) {
      var id = attr(s, "styleId"), type = attr(s, "type") || "paragraph";
      var nm = kid(s, "name"), name = nm ? String(attr(nm, "val") || "").toLowerCase() : "";
      var based = kid(s, "basedOn");
      info.byId[id] = { type: type, name: name, el: s, basedOn: based ? attr(based, "val") : null };
      if (type !== "paragraph") return;
      var m;
      if ((m = /^heading ([1-9])$/.exec(name))) { if (!info.heading[+m[1]]) info.heading[+m[1]] = id; }
      else if (name === "title") info.titleId = info.titleId || id;
      else if (name === "subtitle") info.subtitleId = info.subtitleId || id;
      else if (name === "normal") info.normalId = info.normalId || id;
      else if (name === "list paragraph") info.listId = info.listId || id;
      else if (name === "toc heading") info.tocHeadingId = info.tocHeadingId || id;
      else if (name === "footer") info.footerId = info.footerId || id;
      else if ((m = /^toc ([1-9])$/.exec(name))) info.toc[+m[1]] = info.toc[+m[1]] || id;
      if (attr(s, "default") === "1" && !info.normalId) info.normalId = id;
    });
    return info;
  }

  // 0 = title, 1..9 = heading level, null = not a heading
  function headingLevelOfStyle(info, id) {
    if (!id) return null;
    var s = info.byId[id];
    if (s && s.type === "paragraph") {
      var m = /^heading ([1-9])$/.exec(s.name);
      if (m) return +m[1];
      if (s.name === "title") return 0;
      return null;
    }
    // style id used but not defined: guess from common localized ids
    if (/^title$/i.test(id)) return 0;
    var g = /^(?:heading|ttulo|t[ií]tulo|berschrift|titre|titolo|kop)\s*([1-9])$/i.exec(id);
    return g ? +g[1] : null;
  }

  function styleName(info, id) { var s = id && info.byId[id]; return s ? s.name : ""; }

  // ---------------------------------------------------------------------
  // Loading
  // ---------------------------------------------------------------------
  var MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp" };

  function load(filesMap) {
    var dec = new TextDecoder("utf-8");
    var documentXml = dec.decode(filesMap.get("word/document.xml"));
    var stylesBytes = filesMap.get("word/styles.xml");
    var stylesXml = stylesBytes ? dec.decode(stylesBytes) : XML_PROLOG + '<w:styles xmlns:w="' + W + '"></w:styles>';

    var mediaUrls = {};
    filesMap.forEach(function (bytes, name) {
      if (!/^word\/media\//.test(name)) return;
      var mime = MIME[name.split(".").pop().toLowerCase()];
      if (mime) mediaUrls[name] = URL.createObjectURL(new Blob([bytes], { type: mime }));
    });
    var relIdToMedia = {};
    var relsBytes = filesMap.get("word/_rels/document.xml.rels");
    if (relsBytes) {
      var relsDoc = parseXml(dec.decode(relsBytes));
      Array.prototype.forEach.call(relsDoc.getElementsByTagName("Relationship"), function (r) {
        var target = r.getAttribute("Target") || "";
        if (/^(\/word\/)?media\//.test(target)) relIdToMedia[r.getAttribute("Id")] = "word/" + target.replace(/^\/word\//, "");
      });
    }

    var docXmlDoc = parseXml(documentXml);
    var stylesDoc = parseXml(stylesXml);
    var text = topParas(docXmlDoc).slice(0, 400).map(ownText).join(" ");

    var state = {
      originalDocumentXml: documentXml,
      originalStylesXml: stylesXml,
      hasStylesPart: !!stylesBytes,
      hasSettingsPart: filesMap.has("word/settings.xml"),
      mediaUrls: mediaUrls,
      relIdToMedia: relIdToMedia,
      docLang: detectLang(text),
      wordCount: (text.match(/\S+/g) || []).length
    };
    state.originalLook = readOriginalLook(docXmlDoc, stylesDoc, filesMap, dec);
    return state;
  }

  function detectLang(text) {
    var t = " " + text.toLowerCase() + " ";
    var es = (t.match(/ (de|la|que|el|los|las|del|para|con|una|por) /g) || []).length;
    var en = (t.match(/ (the|and|of|to|is|that|for|with|this|are) /g) || []).length;
    return es > en ? "es" : "en";
  }

  // What the document looked like before (for the before/after view)
  function readOriginalLook(docXmlDoc, stylesDoc, filesMap, dec) {
    var themeMinor = "Calibri", themeMajor = "Calibri Light";
    var theme = filesMap.get("word/theme/theme1.xml");
    if (theme) {
      try {
        var tdoc = parseXml(dec.decode(theme));
        var A = "http://schemas.openxmlformats.org/drawingml/2006/main";
        var minor = tdoc.getElementsByTagNameNS(A, "minorFont")[0], major = tdoc.getElementsByTagNameNS(A, "majorFont")[0];
        var lat = function (f) { var l = f && f.getElementsByTagNameNS(A, "latin")[0]; return l && l.getAttribute("typeface"); };
        themeMinor = lat(minor) || themeMinor; themeMajor = lat(major) || themeMajor;
      } catch (e) { /* optional */ }
    }
    var fontOf = function (rPr, fallback) {
      var f = rPr && kid(rPr, "rFonts");
      if (!f) return fallback;
      if (attr(f, "asciiTheme")) return /major/i.test(attr(f, "asciiTheme")) ? themeMajor : themeMinor;
      return attr(f, "ascii") || fallback;
    };
    var defaults = first(stylesDoc, "docDefaults");
    var dRPr = defaults && first(defaults, "rPr"), dPPr = defaults && first(defaults, "pPr");
    var info = readStyles(stylesDoc);
    var normal = info.normalId && info.byId[info.normalId].el;
    var nRPr = normal && kid(normal, "rPr"), nPPr = normal && kid(normal, "pPr");
    var szEl = (nRPr && kid(nRPr, "sz")) || (dRPr && kid(dRPr, "sz"));
    var sp = (nPPr && kid(nPPr, "spacing")) || (dPPr && kid(dPPr, "spacing"));
    var h1 = info.heading[1] && info.byId[info.heading[1]].el;
    var h1RPr = h1 && kid(h1, "rPr");
    var h1Color = h1RPr && kid(h1RPr, "color");
    var sects = els(docXmlDoc, "sectPr"), pgMar = sects.length ? kid(sects[sects.length - 1], "pgMar") : null;
    var mar = function (k, d) { var v = pgMar && parseInt(attr(pgMar, k), 10); return isNaN(v) || v == null ? d : v; };
    var jc = nPPr && kid(nPPr, "jc");
    return {
      bodyFont: fontOf(nRPr, fontOf(dRPr, themeMinor)),
      headingFont: fontOf(h1RPr, themeMajor),
      headingColor: h1Color && /^[0-9A-F]{6}$/i.test(attr(h1Color, "val")) ? attr(h1Color, "val") : "2F5496",
      bodySizePt: szEl ? parseInt(attr(szEl, "val"), 10) / 2 : 11,
      lineHeight: sp && attr(sp, "line") && (attr(sp, "lineRule") || "auto") === "auto" ? parseInt(attr(sp, "line"), 10) / 240 : 1.08,
      paraAfterPt: sp && attr(sp, "after") ? parseInt(attr(sp, "after"), 10) / 20 : 0,
      justify: !!(jc && attr(jc, "val") === "both"),
      margins: { top: mar("top", 1440), right: mar("right", 1440), bottom: mar("bottom", 1440), left: mar("left", 1440) }
    };
  }

  // ---------------------------------------------------------------------
  // 1. Text cleanup: spacing, punctuation and quotes (works across runs)
  // ---------------------------------------------------------------------
  var URL_RE = /(https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.-]+|[A-Za-z]:\\\S*)/gi;

  function fixSpacing(s, stats) {
    return s.split(URL_RE).map(function (part, i) {
      if (i % 2 === 1) return part; // URL / e-mail / path: never touched
      return part
        .replace(/ {2,}/g, function () { stats.doubleSpaces++; return " "; })
        .replace(/[ \t]+([,.;:!?…)\]»”])/g, function (m, c) { stats.spaceBefore++; return c; })
        .replace(/([¿¡(\[«“])[ \t]+/g, function (m, c) { stats.spaceBefore++; return c; })
        .replace(/([,;])(?=[A-Za-zÀ-ÿ¿¡(])/g, function (m, c) { stats.missingSpace++; return c + " "; })
        .replace(/([A-Za-zÀ-ÿ]{2,}:)(?=[A-Za-zÀ-ÿ])/g, function (m, c) { stats.missingSpace++; return c + " "; })
        .replace(/([!?])(?=[A-Za-zÀ-ÿ¿¡])/g, function (m, c) { stats.missingSpace++; return c + " "; })
        .replace(/([a-záéíóúñü]{2,}[)\]”»"']?\.)(?=[A-ZÁÉÍÓÚÑÜ][a-záéíóúñü])/g, function (m, c) { stats.missingSpace++; return c + " "; });
    }).join("");
  }

  function fixQuotes(s, mode, ctx, stats) {
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s[i], prev = ctx.prev;
      if (ch === '"') {
        var openD = !prev || /[\s(\[{—–¿¡\-\/]/.test(prev);
        out += mode === "angular" ? (openD ? "«" : "»") : (openD ? "“" : "”");
        stats.quotes++;
      } else if (ch === "'") {
        var openS = !prev || /[\s(\[{—–"“«\-]/.test(prev);
        out += openS ? "‘" : "’";
        stats.quotes++;
      } else out += ch;
      ctx.prev = ch;
    }
    return out;
  }

  function cleanupText(doc, settings, stats) {
    var body = bodyOf(doc);
    if (!body) return;
    els(body, "p").forEach(function (p) {
      var ts = ownTexts(p);
      var prevT = null, ctx = { prev: "" }, started = false;
      ts.forEach(function (t, i) {
        var s = t.textContent, orig = s;
        if (!s) return;
        if (settings.fixPunctuation) {
          if (!started) s = s.replace(/^[ ]+/, "");                         // fake indentation with spaces
          else if (prevT && / $/.test(prevT.textContent) && /^ /.test(s)) { // double space split between runs
            s = s.replace(/^ +/, ""); stats.doubleSpaces++;
          }
          if (prevT && /^[,.;:!?…)]/.test(s) && /[ \t]+$/.test(prevT.textContent)) {
            prevT.textContent = prevT.textContent.replace(/[ \t]+$/, ""); stats.spaceBefore++; ensurePreserve(prevT);
          }
          s = fixSpacing(s, stats);
          if (i === ts.length - 1) s = s.replace(/ +$/, "");                // trailing spaces
        }
        if (settings.quotes && settings.quotes !== "keep") s = fixQuotes(s, settings.quotes, ctx, stats);
        else if (s) ctx.prev = s[s.length - 1];
        if (s !== orig) { t.textContent = s; ensurePreserve(t); }
        if (s) { started = true; prevT = t; }
      });
    });
  }

  // ---------------------------------------------------------------------
  // 2. Heading detection
  // ---------------------------------------------------------------------
  function runSize(r) { var rPr = kid(r, "rPr"); var sz = rPr && kid(rPr, "sz"); return sz ? parseInt(attr(sz, "val"), 10) : null; }
  function runBold(r, info) {
    var rPr = kid(r, "rPr");
    if (rPr && kid(rPr, "b")) return onOff(kid(rPr, "b"));
    var rs = rPr && kid(rPr, "rStyle");
    return !!(rs && /strong|bold|negrita/i.test(attr(rs, "val") + styleName(info, attr(rs, "val"))));
  }
  var SKIP_STYLE = /toc|caption|quote|header|footer|footnote|list|bibliograph|index|subtitle/;

  function detectHeadings(doc, info, settings, pIndex, overrides) {
    var paras = topParas(doc);
    var results = [], toBody = [];

    // Body baseline size: the most common explicit run size, weighted by text length
    var counts = {};
    paras.forEach(function (p) {
      if (headingLevelOfStyle(info, getPStyle(p)) != null) return;
      ownRuns(p).forEach(function (r) {
        var s = runSize(r), len = els(r, "t").reduce(function (a, t) { return a + t.textContent.length; }, 0);
        if (s && len) counts[s] = (counts[s] || 0) + len;
      });
    });
    var baseline = 22, best = -1;
    Object.keys(counts).forEach(function (k) { if (counts[k] > best) { best = counts[k]; baseline = +k; } });

    var existing = paras.filter(function (p) { return headingLevelOfStyle(info, getPStyle(p)) != null; }).length;
    var auto = settings.autoHeadings && existing < 3; // already structured documents are left as they are

    var cands = [];
    paras.forEach(function (p, order) {
      var idx = pIndex.get(p);
      if (overrides && Object.prototype.hasOwnProperty.call(overrides, idx)) {
        var o = overrides[idx];
        if (o === "body") toBody.push(p);
        else results.push({ p: p, level: o === "title" ? 0 : +o, already: false, manual: true });
        return;
      }
      var lvl = headingLevelOfStyle(info, getPStyle(p));
      if (lvl != null) { results.push({ p: p, level: lvl, already: true }); return; }
      if (!auto) return;

      var pPr = kid(p, "pPr");
      if (pPr && kid(pPr, "numPr")) return;                 // list items are never headings
      if (hasDrawing(p)) return;
      if (SKIP_STYLE.test(styleName(info, getPStyle(p)))) return;
      var text = ownText(p).trim();
      if (text.length < 2 || text.length > 90) return;
      if (/[.,;:]$/.test(text) && !/\.\.\.$/.test(text)) return;
      if (/!$/.test(text)) return;                          // an exclamation is a closing line, not a title
      if (!/[A-Za-zÀ-ÿ]/.test(text)) return;

      var runs = ownRuns(p).filter(function (r) { return els(r, "t").some(function (t) { return t.textContent.trim(); }); });
      if (!runs.length) return;
      var allBold = runs.every(function (r) { return runBold(r, info); });
      var maxSize = Math.max.apply(null, runs.map(runSize).filter(Boolean).concat([0]));
      var weight = maxSize || baseline;
      var caps = text === text.toUpperCase() && /[A-ZÁÉÍÓÚÑÜ]{3,}/.test(text) && text.length <= 60;
      var isBig = weight >= baseline + 4;
      var words = text.split(/\s+/).length;
      if (!(allBold || isBig || caps)) return;
      if (!isBig && words > 12) return;                     // a bold sentence is emphasis, not a heading

      var num = /^(\d+(?:\.\d+)*)[.)]?\s+\S/.exec(text);
      cands.push({
        p: p, order: order,
        weight: weight + (allBold ? 1 : 0) + (caps ? 0.5 : 0),
        depth: num ? num[1].split(".").filter(Boolean).length : 0,
        big: weight >= baseline + 8
      });
    });

    if (cands.length) {
      // Title: the first content paragraph, clearly the biggest and unique
      var firstContent = paras.findIndex(function (p) { return ownText(p).trim(); });
      var maxW = Math.max.apply(null, cands.map(function (c) { return c.weight; }));
      var top = cands[0];
      var hasTitle = results.some(function (r) { return r.level === 0; });
      if (!hasTitle && cands.length >= 2 && top.order === firstContent && top.weight === maxW && top.big &&
        cands.filter(function (c) { return c.weight === maxW; }).length === 1) {
        top.level = 0;
      }
      var rest = cands.filter(function (c) { return c.level !== 0; });
      var numbered = rest.filter(function (c) { return c.depth; });
      numbered.forEach(function (c) { c.level = Math.min(3, c.depth); });
      // Unnumbered ones: group similar sizes (within 2 pt) into the same level...
      var weights = rest.filter(function (c) { return !c.depth; }).map(function (c) { return c.weight; })
        .sort(function (a, b) { return b - a; });
      var clusterOf = {}, level = 0, prevW = null;
      weights.forEach(function (w) {
        if (prevW === null || prevW - w > 4) level++;
        clusterOf[w] = Math.min(3, level); prevW = w;
      });
      rest.forEach(function (c) {
        if (c.depth) return;
        if (numbered.length) {
          // ...or, next to numbered headings, take the level of the closest-looking one
          var near = numbered.reduce(function (a, b) { return Math.abs(b.weight - c.weight) < Math.abs(a.weight - c.weight) ? b : a; });
          c.level = near.level;
        } else c.level = clusterOf[c.weight];
      });
      cands.forEach(function (c) { results.push({ p: c.p, level: c.level, already: false }); });
    }
    return { list: results, toBody: toBody };
  }

  function headingId(info, level) {
    if (level === 0) return info.titleId || "Title";
    return info.heading[level] || ("Heading" + level);
  }

  function stripRunProps(p, names, keepInLinks) {
    var changed = 0;
    ownRuns(p).forEach(function (r) {
      var rPr = kid(r, "rPr");
      if (!rPr) return;
      var inLink = insideAny(r, ["hyperlink"], p);
      names.forEach(function (n) {
        if (inLink && keepInLinks.indexOf(n) !== -1) return;
        if (removeKid(rPr, n)) changed = 1;
      });
    });
    return changed;
  }

  function applyHeadings(doc, info, det, settings, stats) {
    det.list.forEach(function (d) {
      var id = headingId(info, d.level);
      if (!d.already || getPStyle(d.p) !== id) setPStyle(doc, d.p, id);
      if (!d.already) stats.headingsDetected++;
      if (settings.uniformStyle) {
        stripRunProps(d.p, ["rFonts", "b", "bCs", "i", "iCs", "u", "sz", "szCs", "color", "caps", "highlight"], ["color", "u"]);
        var pPr = kid(d.p, "pPr");
        if (pPr) ["spacing", "ind", "jc"].forEach(function (n) { removeKid(pPr, n); });
      }
    });
    det.toBody.forEach(function (p) {
      setPStyle(doc, p, null);
      if (settings.uniformStyle) stripRunProps(p, ["rFonts", "b", "bCs", "sz", "szCs", "color"], ["color"]);
    });
  }

  // ---------------------------------------------------------------------
  // 3. Blank lines & manual breaks
  // ---------------------------------------------------------------------
  function ownBreakables(p) {
    var out = [];
    (function walk(node) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        var ln = c.localName;
        if (NESTED.indexOf(ln) !== -1) continue;
        if (["br", "t", "tab", "drawing", "pict", "object", "sym", "fldChar"].indexOf(ln) !== -1) out.push(c);
        else walk(c);
      }
    })(p);
    return out;
  }
  function isPlainBreak(br) { var t = attr(br, "type"); return br.localName === "br" && (!t || t === "textWrapping"); }

  function isEmptyPara(p) {
    if (ownText(p).trim()) return false;
    var all = p.getElementsByTagName("*");
    for (var i = 0; i < all.length; i++) {
      var ln = all[i].localName;
      if (["drawing", "pict", "object", "sectPr", "fldChar", "fldSimple", "instrText", "sym", "tab", "oMath", "oMathPara"].indexOf(ln) !== -1) return false;
      if (ln === "br" && !isPlainBreak(all[i])) return false;   // page / column break
      if (ln === "bookmarkStart" && attr(all[i], "name") !== "_GoBack") return false;
    }
    return true;
  }

  function cleanupBreaks(doc, headingSet, stats) {
    var body = bodyOf(doc);
    if (!body) return;

    // (a) repeated manual line breaks inside a paragraph (page breaks are kept)
    els(body, "p").forEach(function (p) {
      var items = ownBreakables(p), lastBr = null, seenContent = false;
      var remove = [];
      items.forEach(function (n) {
        if (isPlainBreak(n)) {
          if (!seenContent || lastBr) remove.push(n); else lastBr = n;
        } else if (n.localName !== "t" || n.textContent.trim()) {
          seenContent = true; lastBr = null;
        }
      });
      if (lastBr) remove.push(lastBr);                    // break at the very end of the paragraph
      remove.forEach(function (n) { n.parentNode.removeChild(n); stats.extraBreaks++; });
    });

    // (b) empty paragraphs, container by container (never across table cells)
    var containers = [body].concat(els(body, "tc"));
    containers.forEach(function (box) {
      var isBody = box === body;
      var children = Array.prototype.filter.call(box.childNodes, function (n) { return n.nodeType === 1; });
      var i = 0;
      while (i < children.length) {
        if (!isW(children[i], "p") || !isEmptyPara(children[i])) { i++; continue; }
        var run = [];
        while (i < children.length && isW(children[i], "p") && isEmptyPara(children[i])) run.push(children[i++]);
        var prev = children[i - run.length - 1], next = children[i];
        var afterTable = isW(prev, "tbl"), beforeTable = isW(next, "tbl");
        var keep = 1;
        if (isBody) {
          var atEdge = !prev || !next || isW(next, "sectPr");
          var nearHeading = (prev && headingSet.has(prev)) || (next && headingSet.has(next));
          if ((atEdge || nearHeading) && !afterTable && !(beforeTable && prev)) keep = 0;
        }
        if (!isBody && run.length === children.length) keep = 1;  // a cell always keeps a paragraph
        run.slice(keep).forEach(function (p) { p.parentNode.removeChild(p); stats.emptyParas++; });
      }
    });
  }

  // ---------------------------------------------------------------------
  // 4. Remove inconsistent manual formatting from body text
  // ---------------------------------------------------------------------
  function stripDirectFormatting(doc, info, headingSet, settings, stats) {
    var body = bodyOf(doc);
    if (!body) return;
    els(body, "p").forEach(function (p) {
      if (headingSet.has(p)) return;
      if (insideAny(p, NESTED, body)) return;                 // text boxes keep their own look
      var sname = styleName(info, getPStyle(p));
      if (/^toc/.test(sname)) return;
      var inTable = insideAny(p, ["tbl"], body);
      var pPr = kid(p, "pPr");
      var isList = !!(pPr && kid(pPr, "numPr"));

      if (inTable) {
        if (settings.styleTables && stripRunProps(p, ["rFonts", "sz", "szCs", "color"], ["color"])) stats.manualFormats++;
        return;
      }
      if (pPr) {
        removeKid(pPr, "spacing");
        if (!isList) {
          removeKid(pPr, "ind");
          var jc = kid(pPr, "jc"), v = jc && attr(jc, "val");
          if (jc) {
            var short = ownText(p).trim().length < 60;
            var keep = /^(center|right|end)$/.test(v) && (hasDrawing(p) || short);
            if (!keep) { pPr.removeChild(jc); if (!/^(left|start|both)$/.test(v)) stats.alignments++; }
          }
        }
        var markRPr = kid(pPr, "rPr");
        if (markRPr) ["rFonts", "sz", "szCs", "color"].forEach(function (n) { removeKid(markRPr, n); });
      }
      if (stripRunProps(p, ["rFonts", "sz", "szCs", "color"], ["color"])) stats.manualFormats++;
    });
  }

  // ---------------------------------------------------------------------
  // 5. Styles (styles.xml)
  // ---------------------------------------------------------------------
  function ensureStyle(sdoc, info, id, name, basedOn, type) {
    var existing = info.byId[id];
    if (existing && existing.type === (type || "paragraph")) return existing.el;
    var root = first(sdoc, "styles") || sdoc.documentElement;
    var style = ce(sdoc, "style");
    setAttr(style, "type", type || "paragraph");
    setAttr(style, "styleId", id);
    var n = ce(sdoc, "name"); setAttr(n, "val", name); style.appendChild(n);
    if (basedOn) { var b = ce(sdoc, "basedOn"); setAttr(b, "val", basedOn); style.appendChild(b); }
    if ((type || "paragraph") === "paragraph") { var nx = ce(sdoc, "next"); setAttr(nx, "val", info.normalId || "Normal"); style.appendChild(nx); }
    style.appendChild(ce(sdoc, "qFormat"));
    root.appendChild(style);
    info.byId[id] = { type: type || "paragraph", name: name.toLowerCase(), el: style, basedOn: basedOn };
    return style;
  }

  function styleRPr(sdoc, style, o) {
    var rPr = setChild(sdoc, style, "rPr", STYLE_ORDER);
    if (o.font) {
      var f = setChild(sdoc, rPr, "rFonts", RPR_ORDER);
      ["asciiTheme", "hAnsiTheme", "cstheme"].forEach(function (a) { f.removeAttributeNS(W, a); f.removeAttribute("w:" + a); });
      setAttr(f, "ascii", o.font); setAttr(f, "hAnsi", o.font); setAttr(f, "cs", o.font);
    }
    if (o.bold === true) { var b = setChild(sdoc, rPr, "b", RPR_ORDER); b.removeAttributeNS(W, "val"); }
    if (o.bold === false) removeKid(rPr, "b");
    if (o.color) {
      var c = setChild(sdoc, rPr, "color", RPR_ORDER);
      ["themeColor", "themeShade", "themeTint"].forEach(function (a) { c.removeAttributeNS(W, a); c.removeAttribute("w:" + a); });
      setAttr(c, "val", o.color);
    }
    if (o.size) {
      setAttr(setChild(sdoc, rPr, "sz", RPR_ORDER), "val", o.size * 2);
      setAttr(setChild(sdoc, rPr, "szCs", RPR_ORDER), "val", o.size * 2);
    }
    if (o.caps === false) removeKid(rPr, "caps");
  }

  function stylePPr(sdoc, style, o) {
    var pPr = setChild(sdoc, style, "pPr", STYLE_ORDER);
    if (o.keepNext) setChild(sdoc, pPr, "keepNext", PPR_ORDER);
    if (o.keepLines) setChild(sdoc, pPr, "keepLines", PPR_ORDER);
    var sp = setChild(sdoc, pPr, "spacing", PPR_ORDER);
    Array.prototype.slice.call(sp.attributes).forEach(function (a) { sp.removeAttributeNode(a); });
    setAttr(sp, "before", o.before || 0);
    setAttr(sp, "after", o.after || 0);
    setAttr(sp, "line", o.line || 240);
    setAttr(sp, "lineRule", "auto");
    if (o.indLeft != null) { var ind = setChild(sdoc, pPr, "ind", PPR_ORDER); setAttr(ind, "left", o.indLeft); }
    if (o.contextual) setChild(sdoc, pPr, "contextualSpacing", PPR_ORDER);
    if (o.jc) setAttr(setChild(sdoc, pPr, "jc", PPR_ORDER), "val", o.jc);
    if (o.outline != null) setAttr(setChild(sdoc, pPr, "outlineLvl", PPR_ORDER), "val", o.outline);
    if (o.borderBottom) {
      var bdr = setChild(sdoc, pPr, "pBdr", PPR_ORDER);
      while (bdr.firstChild) bdr.removeChild(bdr.firstChild);
      var bt = ce(sdoc, "bottom");
      setAttr(bt, "val", "single"); setAttr(bt, "sz", 8); setAttr(bt, "space", 4); setAttr(bt, "color", o.borderBottom);
      bdr.appendChild(bt);
    }
  }

  function applyPreset(sdoc, info, s, used) {
    var normalId = info.normalId || "Normal";
    var normal = ensureStyle(sdoc, info, normalId, "Normal", null);
    if (!info.normalId) { setAttr(normal, "default", 1); info.normalId = normalId; }
    styleRPr(sdoc, normal, { font: s.bodyFont, size: s.bodySizePt, color: "000000" });
    stylePPr(sdoc, normal, { after: s.paraSpacingAfter, line: s.lineValue, jc: s.justify ? "both" : "left" });

    var lv = {
      0: { size: s.titleSizePt, before: 0, after: 240, line: 240 },
      1: { size: s.h1SizePt, before: 360, after: 120, line: 240 },
      2: { size: s.h2SizePt, before: 280, after: 100, line: 240 },
      3: { size: s.h3SizePt, before: 220, after: 80, line: 240 }
    };
    [0, 1, 2, 3].forEach(function (L) {
      var id = headingId(info, L);
      if (L === 0 && !used[0] && !info.byId[id]) return;
      var st = ensureStyle(sdoc, info, id, L === 0 ? "Title" : "heading " + L, normalId);
      if (L) info.heading[L] = id; else info.titleId = id;
      styleRPr(sdoc, st, { font: s.headingFont, bold: true, color: s.accentColor, size: lv[L].size, caps: false });
      stylePPr(sdoc, st, {
        before: lv[L].before, after: lv[L].after, line: lv[L].line, jc: "left",
        keepNext: true, keepLines: true, outline: L ? L - 1 : null,
        borderBottom: L === 0 && s.titleRule ? s.accentColor : null
      });
    });
    for (var L = 4; L <= 9; L++) {
      if (!info.heading[L]) continue;
      var st4 = info.byId[info.heading[L]].el;
      styleRPr(sdoc, st4, { font: s.headingFont, bold: true, color: s.accentColor, size: s.bodySizePt, caps: false });
      stylePPr(sdoc, st4, { before: 200, after: 60, jc: "left", keepNext: true, keepLines: true, outline: L - 1 });
    }
    if (info.subtitleId) styleRPr(sdoc, info.byId[info.subtitleId].el, { font: s.headingFont, color: "595959", size: s.h3SizePt });
    if (info.listId) stylePPr(sdoc, info.byId[info.listId].el, { after: Math.round(s.paraSpacingAfter / 2), line: s.lineValue, contextual: true, indLeft: 720 });
  }

  // ---------------------------------------------------------------------
  // 6. Tables
  // ---------------------------------------------------------------------
  function mix(hex, amount) { // blend a colour with white
    var n = parseInt(hex, 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    var f = function (c) { return Math.round(c + (255 - c) * amount).toString(16).padStart(2, "0"); };
    return (f(r) + f(g) + f(b)).toUpperCase();
  }

  function addTableStyle(sdoc, info, s) {
    var old = info.byId.PulidocTable;
    if (old) old.el.parentNode.removeChild(old.el);
    delete info.byId.PulidocTable;
    var st = ensureStyle(sdoc, info, "PulidocTable", "Pulidoc Table", null, "table");
    var border = mix(s.accentColor, 0.65), band = mix(s.accentColor, 0.92);
    var xml =
      '<w:x xmlns:w="' + W + '"><w:uiPriority w:val="59"/>' +
      '<w:pPr><w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr>' +
      '<w:tblPr><w:tblBorders>' +
      ["top", "left", "bottom", "right", "insideH", "insideV"].map(function (k) {
        return '<w:' + k + ' w:val="single" w:sz="4" w:space="0" w:color="' + border + '"/>';
      }).join("") +
      '</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="108" w:type="dxa"/>' +
      '<w:bottom w:w="60" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
      '<w:tblStylePr w:type="firstRow"><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr>' +
      '<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="' + s.accentColor + '"/></w:tcPr></w:tblStylePr>' +
      '<w:tblStylePr w:type="band1Horz"><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="' + band + '"/></w:tcPr></w:tblStylePr>' +
      "</w:x>";
    var frag = parseXml(xml).documentElement;
    // remove the qFormat added by ensureStyle so uiPriority keeps schema order
    removeKid(st, "qFormat");
    Array.prototype.slice.call(frag.childNodes).forEach(function (n) { st.appendChild(sdoc.importNode(n, true)); });
  }

  function styleTables(doc, sdoc, info, s, stats) {
    var tables = els(doc, "tbl").filter(function (t) {
      var rows = kids(t, "tr");
      return rows.length >= 2 && rows.some(function (r) { return kids(r, "tc").length >= 2; });
    });
    if (!tables.length) return;
    addTableStyle(sdoc, info, s);
    tables.forEach(function (t) {
      var tblPr = kid(t, "tblPr");
      if (!tblPr) { tblPr = ce(doc, "tblPr"); t.insertBefore(tblPr, t.firstChild); }
      setAttr(setChild(doc, tblPr, "tblStyle", TBLPR_ORDER), "val", "PulidocTable");
      removeKid(tblPr, "tblBorders"); removeKid(tblPr, "shd");
      var w = setChild(doc, tblPr, "tblW", TBLPR_ORDER); setAttr(w, "w", 5000); setAttr(w, "type", "pct");
      var look = setChild(doc, tblPr, "tblLook", TBLPR_ORDER);
      setAttr(look, "val", "04A0"); setAttr(look, "firstRow", 1); setAttr(look, "lastRow", 0);
      setAttr(look, "firstColumn", 0); setAttr(look, "lastColumn", 0); setAttr(look, "noHBand", 0); setAttr(look, "noVBand", 1);

      kids(t, "tr").forEach(function (tr, ri) {
        kids(tr, "tc").forEach(function (tc) {
          var tcPr = kid(tc, "tcPr");
          if (tcPr) { removeKid(tcPr, "shd"); removeKid(tcPr, "tcBorders"); }
          kids(tc, "p").forEach(function (p) {
            var pPr = kid(p, "pPr");
            if (!pPr) { pPr = ce(doc, "pPr"); p.insertBefore(pPr, p.firstChild); }
            var sp = setChild(doc, pPr, "spacing", PPR_ORDER);
            setAttr(sp, "before", 0); setAttr(sp, "after", 0); setAttr(sp, "line", 240); setAttr(sp, "lineRule", "auto");
            if (!kid(pPr, "jc")) setAttr(setChild(doc, pPr, "jc", PPR_ORDER), "val", "left");
          });
        });
        if (ri === 0) {
          var trPr = kid(tr, "trPr");
          if (!trPr) {
            trPr = ce(doc, "trPr");
            var after = kid(tr, "tblPrEx");
            tr.insertBefore(trPr, after ? after.nextSibling : tr.firstChild);
          }
          setChild(doc, trPr, "tblHeader", TRPR_ORDER);
        }
      });
      stats.tables++;
    });
  }

  // ---------------------------------------------------------------------
  // 7. Page numbers & table of contents
  // ---------------------------------------------------------------------
  var FOOTER_RID = "rIdPulidocPageNum";

  function addPageNumberRefs(doc, stats) {
    var added = false;
    els(doc, "sectPr").forEach(function (sect) {
      var hasDefault = kids(sect, "footerReference").some(function (f) { return (attr(f, "type") || "default") === "default"; });
      if (hasDefault) { stats.footerExisting = true; return; }
      var ref = ce(doc, "footerReference");
      setAttr(ref, "type", "default");
      ref.setAttributeNS(R, "r:id", FOOTER_RID);
      var firstNonRef = null;
      for (var c = sect.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 1 && !(isW(c, "headerReference") || isW(c, "footerReference"))) { firstNonRef = c; break; }
      }
      sect.insertBefore(ref, firstNonRef);
      added = true;
    });
    if (added) stats.pageNumbers = true;
    return added;
  }

  var TOC_TITLE = { es: "Índice", en: "Contents" };

  function addToc(doc, sdoc, info, det, s, lang, stats) {
    var heads = det.list.filter(function (d) { return d.level >= 1 && d.level <= 3; })
      .sort(function (a, b) { return a.p.compareDocumentPosition(b.p) & 4 ? -1 : 1; });
    if (!heads.length) { stats.tocSkipped = true; return null; }
    var body = bodyOf(doc);

    var normalId = info.normalId || "Normal";
    var th = ensureStyle(sdoc, info, info.tocHeadingId || "TOCHeading", "TOC Heading", headingId(info, 1));
    info.tocHeadingId = attr(th, "styleId");
    stylePPr(sdoc, th, { before: 0, after: 200, jc: "left", outline: 9 });
    var tocIds = {};
    [1, 2, 3].forEach(function (L) {
      var st = ensureStyle(sdoc, info, info.toc[L] || ("TOC" + L), "toc " + L, normalId);
      tocIds[L] = attr(st, "styleId");
      stylePPr(sdoc, st, { before: 0, after: 80, line: 240, indLeft: (L - 1) * 360, jc: "left" });
    });

    var mk = function (styleId) { var p = ce(doc, "p"); setPStyle(doc, p, styleId); return p; };
    var run = function (p, fn) { var r = ce(doc, "r"); fn(r); p.appendChild(r); return r; };
    var text = function (r, str) { var t = ce(doc, "t"); t.textContent = str; ensurePreserve(t); r.appendChild(t); };
    var fld = function (r, type) { var f = ce(doc, "fldChar"); setAttr(f, "fldCharType", type); r.appendChild(f); };

    var nodes = [];
    var title = mk(info.tocHeadingId);
    run(title, function (r) { text(r, TOC_TITLE[lang] || TOC_TITLE.en); });
    nodes.push(title);
    heads.forEach(function (h, i) {
      var p = mk(tocIds[h.level]);
      if (i === 0) {
        run(p, function (r) { fld(r, "begin"); });
        run(p, function (r) { var it = ce(doc, "instrText"); it.setAttributeNS(XML_NS, "xml:space", "preserve"); it.textContent = ' TOC \\o "1-3" \\h \\z \\u '; r.appendChild(it); });
        run(p, function (r) { fld(r, "separate"); });
      }
      run(p, function (r) { text(r, ownText(h.p).trim()); });
      if (i === heads.length - 1) run(p, function (r) { fld(r, "end"); });
      nodes.push(p);
    });
    var pb = ce(doc, "p");
    run(pb, function (r) { var br = ce(doc, "br"); setAttr(br, "type", "page"); r.appendChild(br); });
    nodes.push(pb);

    // after the title (if the document starts with one), otherwise at the very top
    var titleDet = det.list.filter(function (d) { return d.level === 0; })[0];
    var firstContent = kids(body, "p").filter(function (p) { return ownText(p).trim(); })[0];
    var anchor = titleDet && titleDet.p === firstContent ? titleDet.p.nextSibling : body.firstChild;
    nodes.forEach(function (n) { body.insertBefore(n, anchor); });
    stats.toc = true;
    stats.tocEntries = heads.length;
    return nodes;
  }

  // ---------------------------------------------------------------------
  // Full pipeline
  // ---------------------------------------------------------------------
  function newStats() {
    return {
      doubleSpaces: 0, spaceBefore: 0, missingSpace: 0, quotes: 0, extraBreaks: 0, emptyParas: 0,
      headingsDetected: 0, headings: 0, manualFormats: 0, alignments: 0, tables: 0,
      pageNumbers: false, footerExisting: false, toc: false, tocEntries: 0, tocSkipped: false
    };
  }

  function indexParas(doc) {
    var m = new Map();
    topParas(doc).forEach(function (p, i) { m.set(p, i); });
    return m;
  }

  function process(state, settings, overrides) {
    var doc = parseXml(state.originalDocumentXml);
    var sdoc = parseXml(state.originalStylesXml);
    var info = readStyles(sdoc);
    var pIndex = indexParas(doc);
    var stats = newStats();

    if (settings.fixPunctuation || (settings.quotes && settings.quotes !== "keep")) cleanupText(doc, settings, stats);

    var det = detectHeadings(doc, info, settings, pIndex, overrides || {});
    var used = {};
    det.list.forEach(function (d) { used[d.level] = true; });
    applyHeadings(doc, info, det, settings, stats);
    stats.headings = det.list.length;
    var headingSet = new Set(det.list.map(function (d) { return d.p; }));

    if (settings.fixBreaks) cleanupBreaks(doc, headingSet, stats);
    if (settings.uniformStyle) stripDirectFormatting(doc, info, headingSet, settings, stats);

    applyPreset(sdoc, info, settings, used);
    if (settings.styleTables) styleTables(doc, sdoc, info, settings, stats);
    applyMargins(doc, settings.margins);

    var tocNodes = settings.addToc ? addToc(doc, sdoc, info, det, settings, state.docLang, stats) : null;
    var needsFooter = settings.pageNumbers ? addPageNumberRefs(doc, stats) : false;

    return {
      docXmlDoc: doc, stylesXmlDoc: sdoc, info: info, detections: det.list, pIndex: pIndex, stats: stats,
      needsFooter: needsFooter, needsUpdateFields: !!(tocNodes && state.hasSettingsPart), tocNodes: tocNodes,
      tablesStyled: settings.styleTables, mode: "formatted"
    };
  }

  // The untouched document, for the before/after view
  function original(state) {
    var doc = parseXml(state.originalDocumentXml);
    var info = readStyles(parseXml(state.originalStylesXml));
    var list = [];
    topParas(doc).forEach(function (p) {
      var lvl = headingLevelOfStyle(info, getPStyle(p));
      if (lvl != null) list.push({ p: p, level: lvl, already: true });
    });
    return { docXmlDoc: doc, info: info, detections: list, pIndex: indexParas(doc), stats: newStats(), mode: "original" };
  }

  function applyMargins(doc, margins) {
    els(doc, "sectPr").forEach(function (sect) {
      var isNew = !kid(sect, "pgMar");
      var pgMar = setChild(doc, sect, "pgMar", SECTPR_ORDER);
      if (isNew) { setAttr(pgMar, "header", 708); setAttr(pgMar, "footer", 708); setAttr(pgMar, "gutter", 0); }
      ["top", "right", "bottom", "left"].forEach(function (k) { setAttr(pgMar, k, margins[k]); });
    });
  }

  // ---------------------------------------------------------------------
  // Output
  // ---------------------------------------------------------------------
  function footerXml(info) {
    var style = info.footerId ? '<w:pStyle w:val="' + info.footerId + '"/>' : "";
    return XML_PROLOG +
      '<w:ftr xmlns:w="' + W + '" xmlns:r="' + R + '"><w:p><w:pPr>' + style +
      '<w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>' +
      '<w:r><w:rPr><w:color w:val="7F7F7F"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>' +
      '<w:r><w:rPr><w:color w:val="7F7F7F"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
      '<w:r><w:rPr><w:color w:val="7F7F7F"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>' +
      '<w:r><w:rPr><w:color w:val="7F7F7F"/></w:rPr><w:t>1</w:t></w:r>' +
      '<w:r><w:rPr><w:color w:val="7F7F7F"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>' +
      "</w:p></w:ftr>";
  }

  function toFilesMap(originalFilesMap, processed) {
    var enc = new TextEncoder(), dec = new TextDecoder("utf-8");
    var out = new Map(originalFilesMap);
    out.set("word/document.xml", enc.encode(serializeXml(processed.docXmlDoc)));
    out.set("word/styles.xml", enc.encode(serializeXml(processed.stylesXmlDoc)));

    if (processed.needsFooter) {
      out.set("word/pulidocFooter.xml", enc.encode(footerXml(processed.info)));
      var PR = "http://schemas.openxmlformats.org/package/2006/relationships";
      var relsPath = "word/_rels/document.xml.rels";
      var rels = out.has(relsPath) ? parseXml(dec.decode(out.get(relsPath)))
        : parseXml('<Relationships xmlns="' + PR + '"/>');
      var exists = Array.prototype.some.call(rels.getElementsByTagName("Relationship"), function (r) { return r.getAttribute("Id") === FOOTER_RID; });
      if (!exists) {
        var rel = rels.createElementNS(PR, "Relationship");
        rel.setAttribute("Id", FOOTER_RID);
        rel.setAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer");
        rel.setAttribute("Target", "pulidocFooter.xml");
        rels.documentElement.appendChild(rel);
      }
      out.set(relsPath, enc.encode(serializeXml(rels)));

      var ct = parseXml(dec.decode(out.get("[Content_Types].xml")));
      var CT = ct.documentElement.namespaceURI;
      var has = Array.prototype.some.call(ct.getElementsByTagName("Override"), function (o) { return o.getAttribute("PartName") === "/word/pulidocFooter.xml"; });
      if (!has) {
        var ov = ct.createElementNS(CT, "Override");
        ov.setAttribute("PartName", "/word/pulidocFooter.xml");
        ov.setAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml");
        ct.documentElement.appendChild(ov);
      }
      out.set("[Content_Types].xml", enc.encode(serializeXml(ct)));
    }

    if (processed.needsUpdateFields && out.has("word/settings.xml")) {
      var sdoc = parseXml(dec.decode(out.get("word/settings.xml")));
      var root = sdoc.documentElement;
      var uf = kid(root, "updateFields");
      if (!uf) {
        uf = ce(sdoc, "updateFields");
        var before = null;
        for (var c = root.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 1 && (c.namespaceURI !== W || SETTINGS_AFTER_UPDATEFIELDS.indexOf(c.localName) !== -1)) { before = c; break; }
        }
        root.insertBefore(uf, before);
      }
      setAttr(uf, "val", "true");
      out.set("word/settings.xml", enc.encode(serializeXml(sdoc)));
    }
    return out;
  }

  // ---------------------------------------------------------------------
  // HTML preview (best-effort visual approximation)
  // ---------------------------------------------------------------------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var HIGHLIGHT = { yellow: "#ff0", green: "#0f0", cyan: "#0ff", magenta: "#f0f", blue: "#00f", red: "#f00", darkBlue: "#008", darkCyan: "#088", darkGreen: "#080", darkMagenta: "#808", darkRed: "#800", darkYellow: "#880", darkGray: "#888", lightGray: "#ccc", black: "#000" };

  function renderPreviewHtml(processed, state) {
    var body = bodyOf(processed.docXmlDoc);
    if (!body) return "";
    var levelOf = new Map(processed.detections.map(function (d) { return [d.p, d.level]; }));
    var tocSet = new Set(processed.tocNodes || []);
    var html = [];

    function block(node) {
      if (!isW(node)) return;
      if (node.localName === "tbl") { html.push(renderTable(node, processed, state)); return; }
      if (node.localName === "sdt") {
        var content = kid(node, "sdtContent");
        if (content) Array.prototype.forEach.call(content.childNodes, block);
        return;
      }
      if (node.localName !== "p") return;
      var idx = processed.pIndex.get(node);
      var pi = idx != null ? ' data-pi="' + idx + '"' : "";
      var runs = renderRuns(node, state);
      var pPr = kid(node, "pPr");
      var jc = pPr && kid(pPr, "jc"), align = jc ? attr(jc, "val") : null;
      var alignCss = align === "center" ? "center" : (align === "right" || align === "end") ? "right" : align === "both" ? "justify" : null;
      var style = alignCss ? ' style="text-align:' + alignCss + '"' : "";

      if (tocSet.has(node)) {
        var sname = styleName(processed.info, getPStyle(node));
        var lvl = /toc (\d)/.exec(sname);
        if (/pv-pagebreak/.test(runs)) html.push('<div class="pv-pagebreak"></div>');
        else html.push(lvl ? '<p class="pv-toc pv-toc-' + lvl[1] + '">' + runs + "</p>" : '<p class="pv-toc-title">' + runs + "</p>");
        return;
      }
      if (!runs.replace(/<[^>]+>/g, "").trim() && !/<img|pv-pagebreak/.test(runs)) { html.push('<p class="pv-empty"' + pi + ">&nbsp;</p>"); return; }

      if (levelOf.has(node)) {
        var L = levelOf.get(node);
        var tag = L === 0 ? "h1" : "h" + Math.min(4, L + 1);
        html.push("<" + tag + ' class="pv-heading' + (L === 0 ? " pv-title" : "") + '"' + pi + ">" + runs + "</" + tag + ">");
        return;
      }
      var numPr = pPr && kid(pPr, "numPr");
      if (numPr) {
        var ilvl = kid(numPr, "ilvl"), depth = ilvl ? +attr(ilvl, "val") || 0 : 0;
        html.push('<p class="pv-list-item" style="margin-left:' + (depth * 1.5) + 'em"' + pi + ">" + runs + "</p>");
        return;
      }
      html.push('<p class="pv-body"' + style + pi + ">" + runs + "</p>");
    }
    Array.prototype.forEach.call(body.childNodes, block);
    return html.join("\n");
  }

  function renderRuns(p, state) {
    var out = [];
    (function walk(node, inLink) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (!isW(c)) {
          // mc:AlternateContent → only use the modern "Choice" branch
          if (c.nodeType === 1 && c.localName === "AlternateContent") {
            var choice = Array.prototype.filter.call(c.childNodes, function (n) { return n.localName === "Choice"; })[0];
            if (choice) walk(choice, inLink);
          }
          continue;
        }
        if (c.localName === "r") out.push(renderRun(c, state, inLink));
        else if (c.localName === "hyperlink") { out.push('<span class="pv-link">'); walk(c, true); out.push("</span>"); }
        else if (["ins", "smartTag", "fldSimple", "customXml", "sdt", "sdtContent"].indexOf(c.localName) !== -1) walk(c, inLink);
      }
    })(p, false);
    return out.join("");
  }

  function renderRun(r, state, inLink) {
    var rPr = kid(r, "rPr");
    var frag = "";
    for (var c = r.firstChild; c; c = c.nextSibling) {
      if (!isW(c)) continue;
      if (c.localName === "t") frag += esc(c.textContent);
      else if (c.localName === "tab") frag += "&emsp;";
      else if (c.localName === "br") frag += isPlainBreak(c) ? "<br>" : '<span class="pv-pagebreak"></span>';
      else if (c.localName === "drawing") frag += renderImage(c, state);
    }
    if (!frag) return "";
    var styleParts = [];
    if (rPr) {
      if (onOff(kid(rPr, "b"))) frag = "<strong>" + frag + "</strong>";
      if (onOff(kid(rPr, "i"))) frag = "<em>" + frag + "</em>";
      var u = kid(rPr, "u");
      if (u && attr(u, "val") !== "none") frag = "<u>" + frag + "</u>";
      if (onOff(kid(rPr, "strike"))) frag = "<s>" + frag + "</s>";
      var va = kid(rPr, "vertAlign");
      if (va && attr(va, "val") === "superscript") frag = "<sup>" + frag + "</sup>";
      if (va && attr(va, "val") === "subscript") frag = "<sub>" + frag + "</sub>";
      if (onOff(kid(rPr, "caps"))) styleParts.push("text-transform:uppercase");
      // Manual formatting still on the run is shown as-is, so the preview
      // stays honest about what the exported file contains.
      var f = kid(rPr, "rFonts"), font = f && attr(f, "ascii");
      if (font) styleParts.push("font-family:'" + font.replace(/'/g, "") + "',sans-serif");
      var sz = kid(rPr, "sz"), half = sz && parseInt(attr(sz, "val"), 10);
      if (half) styleParts.push("font-size:" + (half / 2) + "pt");
      var col = kid(rPr, "color"), cv = col && attr(col, "val");
      if (cv && cv !== "auto" && /^[0-9A-F]{6}$/i.test(cv)) styleParts.push("color:#" + cv);
      var hl = kid(rPr, "highlight"), hv = hl && HIGHLIGHT[attr(hl, "val")];
      if (hv) styleParts.push("background:" + hv);
    }
    return '<span class="pv-run"' + (styleParts.length ? ' style="' + styleParts.join(";") + '"' : "") + ">" + frag + "</span>";
  }

  function renderImage(drawing, state) {
    var blip = drawing.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/main", "blip")[0];
    if (!blip) return "";
    var rId = blip.getAttributeNS(R, "embed") || blip.getAttribute("r:embed");
    var media = rId && state.relIdToMedia[rId];
    var url = media && state.mediaUrls[media];
    var ext = drawing.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", "extent")[0];
    var wpx = ext ? Math.round(parseInt(ext.getAttribute("cx"), 10) / 9525) : null;
    return url ? '<img class="pv-img" src="' + url + '" alt=""' + (wpx ? ' style="width:' + wpx + 'px"' : "") + ">" : "";
  }

  function renderTable(tbl, processed, state) {
    var tblPr = kid(tbl, "tblPr"), ts = tblPr && kid(tblPr, "tblStyle");
    var styled = ts && attr(ts, "val") === "PulidocTable";
    var rows = kids(tbl, "tr").map(function (tr, ri) {
      var cells = kids(tr, "tc").map(function (tc) {
        var tcPr = kid(tc, "tcPr"), span = tcPr && kid(tcPr, "gridSpan");
        var shd = !styled && tcPr && kid(tcPr, "shd"), fill = shd && attr(shd, "fill");
        var inner = kids(tc, "p").map(function (p) { return renderRuns(p, state); }).join("<br>");
        var tag = styled && ri === 0 ? "th" : "td";
        return "<" + tag + (span ? ' colspan="' + attr(span, "val") + '"' : "") +
          (fill && /^[0-9A-F]{6}$/i.test(fill) ? ' style="background:#' + fill + '"' : "") + ">" + inner + "</" + tag + ">";
      }).join("");
      return "<tr>" + cells + "</tr>";
    }).join("");
    return '<table class="pv-table' + (styled ? " pv-table--styled" : "") + '"><tbody>' + rows + "</tbody></table>";
  }

  global.PulidocEngine = {
    load: load,
    process: process,
    original: original,
    toFilesMap: toFilesMap,
    renderPreviewHtml: renderPreviewHtml,
    _test: { fixSpacing: fixSpacing, newStats: newStats, readStyles: readStyles, headingLevelOfStyle: headingLevelOfStyle }
  };
})(typeof window !== "undefined" ? window : globalThis);
