/* =========================================================
   IDIOMAS (inglés / español)
   ---------------------------------------------------------
   - ?lang=es / ?lang=en en la URL tiene prioridad (cada idioma
     tiene su propia URL para Google, ver hreflang en index.html).
   - Si no, la elección guardada (localStorage.pdLang) o el
     idioma del navegador. Por defecto, inglés.

   En el HTML:
     data-i18n="clave"        -> textContent
     data-i18n-html="clave"   -> innerHTML (textos fijos de aquí)
     data-i18n-ph="clave"     -> placeholder
     data-i18n-aria="clave"   -> aria-label
   ========================================================= */

window.I18N = (function () {
  "use strict";

  var LANGS = ["en", "es"];
  var BASE = "https://spanishmodder.github.io/pulidoc/";

  var DICT = {
    en: {
      metaTitle: "Format Word Documents Online for Free | Pulidoc",
      metaDesc: "Fix badly formatted Word documents in seconds: consistent fonts, headings, spacing and tables. Free, no sign-up, and your .docx never leaves your browser.",
      ogTitle: "Pulidoc — fix and format your Word document online, free",
      ogDesc: "Turn a messy Word document into a clean, professional one in seconds, with a live preview. Everything happens in your browser.",
      skip: "Skip to content",
      navHow: "How it works",
      navFaq: "FAQ",

      heroTitle: "Fix your messy Word document in seconds",
      heroSub: "Upload a .docx, pick a style and download it clean and consistent: fonts, headings, spacing, tables. Free and private.",

      dzTitle: "Drag your .docx document here",
      dzSub: "or click to choose it — Word 2007 and later",
      sample: "No document at hand? Try a messy example",
      privacy: "🔒 100% private — your file is processed on your device and never uploaded.",
      limits: "Works best up to ~20 MB. .docx only (not the old .doc format).",
      retry: "Try another file",

      errNotDocx: "This doesn't look like a .docx file. If it's an old .doc file, open it in Word and use \"Save As\" → .docx.",
      errBrowser: "Your browser doesn't support this. Please update it or use a recent Chrome, Edge, Firefox or Safari.",
      errRead: "The document couldn't be read. Make sure it's a valid .docx file and isn't password-protected.",

      s1: "1. Choose a style",
      presetProfesional: "Professional",
      presetAcademico: "Academic",
      presetModerno: "Modern",
      presetMinimalista: "Minimalist",
      presetLegal: "Legal",
      presetElegante: "Elegant",
      s2: "2. Customize",
      bodyFont: "Body font",
      headingFont: "Heading font",
      accent: "Accent color",
      textSize: "Text size",
      lineSpacing: "Line spacing",
      lsSingle: "Single",
      lsDouble: "Double",
      paraSpacing: "Paragraph spacing",
      compact: "Compact",
      normal: "Normal",
      wide: "Wide",
      narrow: "Narrow",
      margins: "Margins",
      justify: "Justified text",
      titleRule: "Line under the title",

      s3: "3. Automatic cleanup",
      fixPunct: "Fix spacing and punctuation",
      fixBreaks: "Remove extra blank lines",
      autoHeadings: "Detect headings automatically",
      uniform: "Consistent style (remove manual formatting)",
      quotes: "Quotation marks",
      qKeep: "Keep as they are",
      qCurly: "Curly “ ”",
      qAngular: "Angular « »",

      s4: "4. Extras",
      styleTables: "Restyle tables",
      pageNumbers: "Add page numbers",
      addToc: "Add a table of contents",
      tocHint: "When Word asks to update fields on opening, click Yes to add the page numbers.",

      s5: "5. Download",
      fileName: "File name",
      download: "⬇ Download formatted .docx",
      another: "format another document",

      tabFormatted: "Formatted",
      tabOriginal: "Original",
      clickHint: "Tip: click any paragraph to change it to a heading or normal text.",
      originalHint: "This is your original document. Switch to \"Formatted\" to see the changes.",
      empty: "(the document seems to be empty)",

      reportTitle: "What Pulidoc fixed",
      rDouble: "{n} double spaces",
      rSpaceBefore: "{n} misplaced spaces around punctuation",
      rMissing: "{n} missing spaces after punctuation",
      rQuotes: "{n} quotation marks made typographic",
      rBreaks: "{n} extra line breaks",
      rEmpty: "{n} empty lines removed",
      rHeadings: "{n} headings detected",
      rFormats: "{n} paragraphs with mixed fonts or sizes unified",
      rAlign: "{n} odd alignments fixed",
      rTables: "{n} tables restyled",
      rDouble_1: "1 double space",
      rSpaceBefore_1: "1 misplaced space around punctuation",
      rMissing_1: "1 missing space after punctuation",
      rQuotes_1: "1 quotation mark made typographic",
      rBreaks_1: "1 extra line break",
      rEmpty_1: "1 empty line removed",
      rHeadings_1: "1 heading detected",
      rFormats_1: "1 paragraph with mixed fonts or sizes unified",
      rAlign_1: "1 odd alignment fixed",
      rTables_1: "1 table restyled",
      rPages: "page numbers added",
      rFooter: "the document already had a footer, so page numbers weren't added",
      rToc: "table of contents with {n} entries",
      rTocNone: "no headings found for the table of contents",
      rNothing: "Your document was already quite clean — the new style is applied.",

      popTitle: "Change paragraph to:",
      popTitleOpt: "Title",
      popH1: "Heading 1",
      popH2: "Heading 2",
      popH3: "Heading 3",
      popBody: "Normal text",
      popAuto: "Automatic",

      dlPreparing: "Preparing your document…",
      dlStarts: "Your download starts in {n} s",
      dlNow: "Download now",
      dlReady: "Your document is ready!",
      dlReadyText: "Check your downloads folder. It opens in Word, Google Docs or LibreOffice.",
      dlTocNote: "It has a table of contents: when Word asks to update fields, click Yes.",
      dlAgain: "Download again",
      dlAnother: "Format another document",
      close: "Close",
      ad: "Advertisement",

      howTitle: "How it works",
      how1t: "Upload your document",
      how1p: "Drag your .docx file or select it. It stays in your browser and never reaches a server.",
      how2t: "Choose and adjust the style",
      how2p: "Try the presets, change fonts, colors, margins or spacing, and fix any heading with a click.",
      how3t: "Download the result",
      how3p: "A normal .docx file you can keep editing in Word, Google Docs or LibreOffice.",

      seoTitle: "Why a Word document \"looks bad\" and how to fix it",
      seoHtml:
        "<p>Most unprofessional Word documents don't have a content problem but a consistency problem: every heading uses a different font and size because they were changed by hand, there are double spaces and stray spaces before commas, and paragraphs are separated by pressing Enter several times instead of using real paragraph spacing.</p>" +
        "<p>Pulidoc analyzes your document, finds that manual formatting and replaces it with a consistent design: one font and size for the body, another for headings, even spacing, uniform margins and clean tables. It also fixes the most common punctuation slips, so the text reads as smoothly as a professionally edited document.</p>" +
        "<p>Headings become real Word headings, so the navigation pane and automatic tables of contents work. The result is still a normal .docx: it opens in Word, Google Docs or LibreOffice and stays fully editable. Nothing is uploaded at any point.</p>",

      faqTitle: "Frequently asked questions",
      faqs: [
        ["Is my document uploaded to a server?", "No. Reading, cleaning, previewing and downloading all happen in your own browser. Your file never leaves your device."],
        ["What does it fix automatically?", "Double spaces, spaces before commas or periods, missing spaces after punctuation, repeated line breaks, piles of empty lines, mixed fonts and sizes, odd alignments and straight quotes. Links and e-mail addresses are never touched."],
        ["Does it detect headings even if I never used Word's styles?", "Yes. Short paragraphs in bold, in a bigger size or in capitals are recognized as headings and given real heading styles. If it gets one wrong, click the paragraph in the preview and choose the right type."],
        ["Can I choose the fonts, colors and margins?", "Yes. Each preset is a starting point: you can change the body and heading fonts, accent color, text size, line and paragraph spacing, margins and justification."],
        ["Can it add page numbers or a table of contents?", "Yes, from the Extras section. For the table of contents, Word asks to update fields when you open the file: click Yes and it fills in the page numbers."],
        ["Can I still edit the downloaded file?", "Yes. It's a standard .docx file. Pulidoc rewrites the document's styles; it doesn't create an image or a PDF."],
        ["What happens to my images and tables?", "Images stay exactly as they were. Tables keep their content and, if you enable \"Restyle tables\", get a clean, consistent design with a colored header row."],
        ["Does it work with old .doc files or Google Docs?", "It works with .docx. For an old .doc file, use \"Save As\" → .docx in Word. In Google Docs, use File → Download → Microsoft Word (.docx)."]
      ],

      footerPrivacy: "Privacy",
      footerLegal: "Legal notice",
      footerMore: "More free tools by bru.dev"
    },

    es: {
      metaTitle: "Formatear Word online gratis | Pulidoc",
      metaDesc: "Arregla documentos de Word mal formateados en segundos: fuentes, títulos, espaciado y tablas uniformes. Gratis, sin registro y tu .docx nunca sale del navegador.",
      ogTitle: "Pulidoc — arregla y da formato a tu Word online, gratis",
      ogDesc: "Convierte un Word desordenado en un documento limpio y profesional en segundos, con vista previa en directo. Todo ocurre en tu navegador.",
      skip: "Ir al contenido",
      navHow: "Cómo funciona",
      navFaq: "Preguntas",

      heroTitle: "Arregla tu documento de Word en segundos",
      heroSub: "Sube un .docx, elige un estilo y descárgalo limpio y uniforme: fuentes, títulos, espaciado y tablas. Gratis y privado.",

      dzTitle: "Arrastra aquí tu documento .docx",
      dzSub: "o haz clic para elegirlo — Word 2007 o posterior",
      sample: "¿No tienes un documento a mano? Prueba con un ejemplo desordenado",
      privacy: "🔒 100% privado — tu archivo se procesa en tu dispositivo y nunca se sube.",
      limits: "Funciona mejor hasta ~20 MB. Sólo .docx (no el antiguo formato .doc).",
      retry: "Probar con otro archivo",

      errNotDocx: "No parece un archivo .docx. Si es un .doc antiguo, ábrelo en Word y usa \"Guardar como\" → .docx.",
      errBrowser: "Tu navegador no es compatible. Actualízalo o usa una versión reciente de Chrome, Edge, Firefox o Safari.",
      errRead: "No se pudo leer el documento. Comprueba que es un .docx válido y que no tiene contraseña.",

      s1: "1. Elige un estilo",
      presetProfesional: "Profesional",
      presetAcademico: "Académico",
      presetModerno: "Moderno",
      presetMinimalista: "Minimalista",
      presetLegal: "Legal",
      presetElegante: "Elegante",
      s2: "2. Personaliza",
      bodyFont: "Fuente del texto",
      headingFont: "Fuente de los títulos",
      accent: "Color de acento",
      textSize: "Tamaño del texto",
      lineSpacing: "Interlineado",
      lsSingle: "Sencillo",
      lsDouble: "Doble",
      paraSpacing: "Espacio entre párrafos",
      compact: "Compacto",
      normal: "Normal",
      wide: "Amplio",
      narrow: "Estrechos",
      margins: "Márgenes",
      justify: "Texto justificado",
      titleRule: "Línea bajo el título",

      s3: "3. Limpieza automática",
      fixPunct: "Corregir espacios y puntuación",
      fixBreaks: "Quitar líneas en blanco sobrantes",
      autoHeadings: "Detectar títulos automáticamente",
      uniform: "Estilo uniforme (quitar formato manual)",
      quotes: "Comillas",
      qKeep: "Dejarlas como están",
      qCurly: "Inglesas “ ”",
      qAngular: "Latinas « »",

      s4: "4. Extras",
      styleTables: "Rediseñar las tablas",
      pageNumbers: "Añadir números de página",
      addToc: "Añadir un índice",
      tocHint: "Cuando Word pregunte si actualizar los campos al abrirlo, pulsa Sí para añadir los números de página.",

      s5: "5. Descargar",
      fileName: "Nombre del archivo",
      download: "⬇ Descargar .docx formateado",
      another: "formatear otro documento",

      tabFormatted: "Formateado",
      tabOriginal: "Original",
      clickHint: "Consejo: haz clic en un párrafo para convertirlo en título o en texto normal.",
      originalHint: "Este es tu documento original. Cambia a \"Formateado\" para ver los cambios.",
      empty: "(el documento parece estar vacío)",

      reportTitle: "Lo que ha arreglado Pulidoc",
      rDouble: "{n} espacios dobles",
      rSpaceBefore: "{n} espacios mal puestos junto a signos de puntuación",
      rMissing: "{n} espacios que faltaban tras un signo",
      rQuotes: "{n} comillas tipográficas",
      rBreaks: "{n} saltos de línea sobrantes",
      rEmpty: "{n} líneas vacías eliminadas",
      rHeadings: "{n} títulos detectados",
      rFormats: "{n} párrafos con fuentes o tamaños mezclados unificados",
      rAlign: "{n} alineaciones raras corregidas",
      rTables: "{n} tablas rediseñadas",
      rDouble_1: "1 espacio doble",
      rSpaceBefore_1: "1 espacio mal puesto junto a un signo de puntuación",
      rMissing_1: "1 espacio que faltaba tras un signo",
      rQuotes_1: "1 comilla tipográfica",
      rBreaks_1: "1 salto de línea sobrante",
      rEmpty_1: "1 línea vacía eliminada",
      rHeadings_1: "1 título detectado",
      rFormats_1: "1 párrafo con fuentes o tamaños mezclados unificado",
      rAlign_1: "1 alineación rara corregida",
      rTables_1: "1 tabla rediseñada",
      rPages: "números de página añadidos",
      rFooter: "el documento ya tenía pie de página, así que no se añadieron números",
      rToc: "índice con {n} entradas",
      rTocNone: "no hay títulos para crear el índice",
      rNothing: "Tu documento ya estaba bastante limpio: se ha aplicado el nuevo estilo.",

      popTitle: "Convertir el párrafo en:",
      popTitleOpt: "Título del documento",
      popH1: "Título 1",
      popH2: "Título 2",
      popH3: "Título 3",
      popBody: "Texto normal",
      popAuto: "Automático",

      dlPreparing: "Preparando tu documento…",
      dlStarts: "La descarga empieza en {n} s",
      dlNow: "Descargar ya",
      dlReady: "¡Tu documento está listo!",
      dlReadyText: "Míralo en tu carpeta de descargas. Se abre en Word, Google Docs o LibreOffice.",
      dlTocNote: "Tiene índice: cuando Word pregunte si actualizar los campos, pulsa Sí.",
      dlAgain: "Descargar otra vez",
      dlAnother: "Formatear otro documento",
      close: "Cerrar",
      ad: "Publicidad",

      howTitle: "Cómo funciona",
      how1t: "Sube tu documento",
      how1p: "Arrastra tu archivo .docx o selecciónalo. Se queda en tu navegador y nunca llega a un servidor.",
      how2t: "Elige y ajusta el estilo",
      how2p: "Prueba los estilos, cambia fuentes, colores, márgenes o espaciado, y corrige cualquier título con un clic.",
      how3t: "Descarga el resultado",
      how3p: "Un .docx normal que puedes seguir editando en Word, Google Docs o LibreOffice.",

      seoTitle: "Por qué un Word \"se ve mal\" y cómo arreglarlo",
      seoHtml:
        "<p>La mayoría de documentos de Word poco profesionales no tienen un problema de contenido sino de coherencia: cada título usa una fuente y un tamaño distintos porque se cambiaron a mano, hay espacios dobles y espacios antes de las comas, y los párrafos se separan pulsando Intro varias veces en lugar de usar el espaciado del párrafo.</p>" +
        "<p>Pulidoc analiza tu documento, detecta ese formato manual y lo sustituye por un diseño coherente: una fuente y un tamaño para el texto, otros para los títulos, espaciado uniforme, márgenes iguales y tablas limpias. También corrige los fallos de puntuación más habituales, para que el texto se lea como un documento editado profesionalmente.</p>" +
        "<p>Los títulos se convierten en títulos reales de Word, así que funcionan el panel de navegación y los índices automáticos. El resultado sigue siendo un .docx normal: se abre en Word, Google Docs o LibreOffice y se puede seguir editando. No se sube nada en ningún momento.</p>",

      faqTitle: "Preguntas frecuentes",
      faqs: [
        ["¿Se sube mi documento a algún servidor?", "No. La lectura, la limpieza, la vista previa y la descarga ocurren en tu propio navegador. Tu archivo nunca sale de tu dispositivo."],
        ["¿Qué arregla automáticamente?", "Espacios dobles, espacios antes de comas o puntos, espacios que faltan tras un signo, saltos de línea repetidos, montones de líneas vacías, fuentes y tamaños mezclados, alineaciones raras y comillas rectas. Los enlaces y los correos nunca se tocan."],
        ["¿Detecta los títulos aunque no haya usado los estilos de Word?", "Sí. Los párrafos cortos en negrita, con letra más grande o en mayúsculas se reconocen como títulos y reciben estilos de título reales. Si se equivoca con alguno, haz clic en el párrafo en la vista previa y elige el tipo correcto."],
        ["¿Puedo elegir las fuentes, los colores y los márgenes?", "Sí. Cada estilo es un punto de partida: puedes cambiar la fuente del texto y de los títulos, el color de acento, el tamaño, el interlineado, el espacio entre párrafos, los márgenes y el justificado."],
        ["¿Puede añadir números de página o un índice?", "Sí, desde la sección Extras. Con el índice, Word pregunta si actualizar los campos al abrir el archivo: pulsa Sí y rellenará los números de página."],
        ["¿Puedo seguir editando el archivo descargado?", "Sí. Es un .docx normal. Pulidoc reescribe los estilos del documento; no genera una imagen ni un PDF."],
        ["¿Qué pasa con mis imágenes y tablas?", "Las imágenes se quedan exactamente igual. Las tablas conservan su contenido y, si activas \"Rediseñar las tablas\", reciben un diseño limpio y uniforme con la fila de cabecera en color."],
        ["¿Funciona con archivos .doc antiguos o con Google Docs?", "Funciona con .docx. Para un .doc antiguo, usa \"Guardar como\" → .docx en Word. En Google Docs, usa Archivo → Descargar → Microsoft Word (.docx)."]
      ],

      footerPrivacy: "Privacidad",
      footerLegal: "Aviso legal",
      footerMore: "Más herramientas gratis de bru.dev"
    }
  };

  var urlLang = new URLSearchParams(location.search).get("lang");

  function detect() {
    if (LANGS.indexOf(urlLang) !== -1) { try { localStorage.pdLang = urlLang; } catch (e) {} return urlLang; }
    var saved = null;
    try { saved = localStorage.pdLang; } catch (e) {}
    if (LANGS.indexOf(saved) !== -1) return saved;
    var prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""];
    for (var i = 0; i < prefs.length; i++) {
      var base = String(prefs[i]).toLowerCase().split(/[-_]/)[0];
      if (LANGS.indexOf(base) !== -1) return base;
    }
    return "en";
  }

  var lang = detect();

  function t(key, vars) {
    var s = DICT[lang][key];
    if (s == null) s = DICT.en[key];
    if (s == null) return key;
    if (vars && typeof s === "string") s = s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
    return s;
  }

  var urlFor = function (l) { return l === "en" ? BASE : BASE + "?lang=" + l; };

  function setMeta() {
    document.documentElement.lang = lang;
    document.title = t("metaTitle");
    var put = function (sel, a, v) { var el = document.querySelector(sel); if (el) el.setAttribute(a, v); };
    put('meta[name="description"]', "content", t("metaDesc"));
    put('meta[property="og:title"]', "content", t("ogTitle"));
    put('meta[property="og:description"]', "content", t("ogDesc"));
    put('meta[property="og:url"]', "content", urlFor(lang));
    put('meta[property="og:locale"]', "content", lang === "es" ? "es_ES" : "en_US");
    put('link[rel="canonical"]', "href", urlFor(lang));

    // datos estructurados del FAQ en el idioma visible
    var ld = document.getElementById("faq-ld");
    if (ld) {
      ld.textContent = JSON.stringify({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "inLanguage": lang,
        "mainEntity": t("faqs").map(function (f) {
          return { "@type": "Question", "name": f[0], "acceptedAnswer": { "@type": "Answer", "text": f[1] } };
        })
      });
    }
  }

  function apply(root) {
    root = root || document;
    setMeta();
    root.querySelectorAll("[data-i18n]").forEach(function (el) { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll("[data-i18n-html]").forEach(function (el) { el.innerHTML = t(el.dataset.i18nHtml); });
    root.querySelectorAll("[data-i18n-ph]").forEach(function (el) { el.placeholder = t(el.dataset.i18nPh); });
    root.querySelectorAll("[data-i18n-aria]").forEach(function (el) { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
    root.querySelectorAll("[data-lang-link]").forEach(function (a) { a.classList.toggle("is-active", a.dataset.langLink === lang); });
  }

  return {
    t: t,
    apply: apply,
    LANGS: LANGS,
    get lang() { return lang; }
  };
})();
