/* =========================================================
   DOCUMENTO DE EJEMPLO
   Genera en el navegador un .docx deliberadamente desordenado
   (fuentes mezcladas, espacios dobles, títulos falsos, líneas
   vacías, una tabla fea...) para que quien no tenga un archivo
   a mano vea lo que hace Pulidoc. Devuelve un Map<ruta, bytes>.
   ========================================================= */

window.PulidocSample = (function () {
  "use strict";

  var W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

  var TEXT = {
    en: {
      file: "messy-report",
      title: "Annual  Report   of the  Community Garden",
      intro: "INTRODUCTION",
      p1: "This year the garden grew from 12 to 31 active members ,and we harvested more vegetables than ever.The new irrigation system , installed in spring , cut our water use by almost a third.",
      p2: "Volunteers met every Saturday morning.Some weeks we were only three people ,but the \"open garden\" days brought many new neighbours.",
      h1: "1. Harvest results",
      p3: "The table below compares the main crops with last year .Tomatoes were again the star of the season.",
      table: [["Crop", "2025 (kg)", "2026 (kg)"], ["Tomatoes", "140", "212"], ["Lettuce", "65", "80"], ["Pumpkins", "30", "57"]],
      h2: "1.1 What went wrong",
      p4: "A late frost damaged the first strawberries ,and slugs ate most of the cabbages.Next year we will protect the beds earlier.",
      h3: "2. Plans for next year",
      p5: "We want to build a small greenhouse , start a composting workshop and open the garden to the local school.More details at https://example.com/garden-plan,or write to info@example.com.",
      p6: "Thank you to everyone who helped  !"
    },
    es: {
      file: "informe-desordenado",
      title: "Memoria  Anual   del  Huerto Comunitario",
      intro: "INTRODUCCIÓN",
      p1: "Este año el huerto pasó de 12 a 31 socios activos ,y cosechamos más verduras que nunca.El nuevo sistema de riego , instalado en primavera , redujo el consumo de agua casi un tercio.",
      p2: "Los voluntarios quedaban cada sábado por la mañana.Algunas semanas éramos solo tres personas ,pero las jornadas de \"huerto abierto\" atrajeron a muchos vecinos nuevos.",
      h1: "1. Resultados de la cosecha",
      p3: "La tabla compara los cultivos principales con el año pasado .Los tomates volvieron a ser los protagonistas.",
      table: [["Cultivo", "2025 (kg)", "2026 (kg)"], ["Tomates", "140", "212"], ["Lechugas", "65", "80"], ["Calabazas", "30", "57"]],
      h2: "1.1 Qué salió mal",
      p4: "Una helada tardía estropeó las primeras fresas ,y las babosas se comieron casi todas las coles.El año que viene protegeremos los bancales antes.",
      h3: "2. Planes para el año que viene",
      p5: "Queremos construir un pequeño invernadero , organizar un taller de compostaje y abrir el huerto al colegio del barrio.Más detalles en https://example.com/plan-huerto,o escribe a info@example.com.",
      p6: "¡ Gracias a todas las personas que han ayudado  !"
    }
  };

  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  function run(text, o) {
    o = o || {};
    var rPr = "";
    if (o.font) rPr += '<w:rFonts w:ascii="' + o.font + '" w:hAnsi="' + o.font + '" w:cs="' + o.font + '"/>';
    if (o.bold) rPr += "<w:b/>";
    if (o.italic) rPr += "<w:i/>";
    if (o.color) rPr += '<w:color w:val="' + o.color + '"/>';
    if (o.size) rPr += '<w:sz w:val="' + o.size * 2 + '"/><w:szCs w:val="' + o.size * 2 + '"/>';
    if (o.u) rPr += '<w:u w:val="single"/>';
    var br = o.brAfter ? new Array(o.brAfter + 1).join("<w:br/>") : "";
    return "<w:r>" + (rPr ? "<w:rPr>" + rPr + "</w:rPr>" : "") + '<w:t xml:space="preserve">' + esc(text) + "</w:t>" + br + "</w:r>";
  }

  function para(runs, o) {
    o = o || {};
    var pPr = "";
    if (o.spacing) pPr += '<w:spacing w:after="' + o.spacing + '"/>';
    if (o.ind) pPr += '<w:ind w:firstLine="' + o.ind + '"/>';
    if (o.jc) pPr += '<w:jc w:val="' + o.jc + '"/>';
    return "<w:p>" + (pPr ? "<w:pPr>" + pPr + "</w:pPr>" : "") + (runs || "") + "</w:p>";
  }
  var blank = function (n) { return new Array(n + 1).join(para("")); };

  function table(rows) {
    var border = '<w:tblBorders>' + ["top", "left", "bottom", "right", "insideH", "insideV"].map(function (k) {
      return '<w:' + k + ' w:val="double" w:sz="6" w:space="0" w:color="FF0000"/>';
    }).join("") + "</w:tblBorders>";
    return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>' + border + '</w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>' +
      rows.map(function (row, i) {
        return "<w:tr>" + row.map(function (cell, j) {
          var shade = i === 0 ? '<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="FFFF00"/></w:tcPr>' : "";
          return "<w:tc>" + shade + para(run(cell, { font: j ? "Courier New" : "Comic Sans MS", size: i ? 9 : 12, bold: i === 0 }), { jc: j ? "right" : null }) + "</w:tc>";
        }).join("") + "</w:tr>";
      }).join("") + "</w:tbl>";
  }

  function documentXml(T) {
    var body =
      para(run(T.title, { font: "Arial Black", size: 24, color: "2E75B6" }), { jc: "center" }) +
      blank(3) +
      para(run(T.intro, { font: "Times New Roman", size: 14, bold: true, u: true })) +
      para(run(T.p1, { font: "Times New Roman", size: 12 }), { ind: 720, spacing: 0 }) +
      blank(1) +
      para(run(T.p2.slice(0, 60), { font: "Arial", size: 10 }) + run(T.p2.slice(60), { font: "Georgia", size: 11, color: "404040" }), { jc: "both" }) +
      blank(2) +
      para(run(T.h1, { font: "Verdana", size: 15, bold: true, color: "C00000" })) +
      para(run(T.p3, { font: "Calibri", size: 11, brAfter: 3 })) +
      table(T.table) +
      para("") +
      para(run(T.h2, { font: "Calibri", size: 11, bold: true, italic: true })) +
      para(run(T.p4, { font: "Courier New", size: 10 }), { jc: "center" }) +
      blank(4) +
      para(run(T.h3, { font: "Georgia", size: 18, bold: true })) +
      para(run(T.p5, { font: "Arial", size: 11 })) +
      para(run(T.p6, { font: "Arial", size: 13, italic: true }), { jc: "right" }) +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="2000" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:document xmlns:w="' + W +
      '" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' + body + "</w:body></w:document>";
  }

  var STYLES =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:styles xmlns:w="' + W + '">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/>' +
    '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    "</w:styles>";

  var SETTINGS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:settings xmlns:w="' + W + '"><w:defaultTabStop w:val="708"/><w:compat/></w:settings>';

  var CT =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
    "</Types>";

  var RELS =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';

  var DOC_RELS =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>';

  function build(lang) {
    var T = TEXT[lang] || TEXT.en;
    var enc = new TextEncoder();
    var files = new Map();
    files.set("[Content_Types].xml", enc.encode(CT));
    files.set("_rels/.rels", enc.encode(RELS));
    files.set("word/document.xml", enc.encode(documentXml(T)));
    files.set("word/styles.xml", enc.encode(STYLES));
    files.set("word/settings.xml", enc.encode(SETTINGS));
    files.set("word/_rels/document.xml.rels", enc.encode(DOC_RELS));
    return { files: files, name: T.file };
  }

  return { build: build };
})();
