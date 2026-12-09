/* Offline A4 article export. Page images preserve the actual browser glyphs;
   the independent Unicode text layer allows searching and copying the article. */
(() => {
  "use strict";
  const DPI = 300;
  const scale = DPI / 72;
  const pageW = 210 * 72 / 25.4;
  const pageH = 297 * 72 / 25.4;
  const margin = 18 * 72 / 25.4;
  const size = 12;
  const leading = 20;
  const inset = 3;
  const maxWidth = pageW - margin * 2;
  const capacity = Math.floor((pageH - margin * 2) / leading);
  const f = n => String(Number(n.toFixed(4)));
  const latin = /[\p{Script=Latin}\p{Number}_]/u;
  const closing = /^[。，、；：？！）》】」』〉〕,.!?:;%）]/u;
  const opening = /[（(《【「『〈〔]$/u;
  const segmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("zh", { granularity: "grapheme" }) : null;

  function clusters(text) {
    if (segmenter) return Array.from(segmenter.segment(text), part => part.segment);
    return text.match(/(?:[\u{1F1E6}-\u{1F1FF}]{2}|[^\r\n])(?:[\p{M}\u{1F3FB}-\u{1F3FF}]|\u200D[^\r\n])*/gu) || [];
  }

  function utf16hex(value) {
    let hex = "";
    for (let i = 0; i < value.length; i++) hex += value.charCodeAt(i).toString(16).padStart(4, "0");
    return hex;
  }

  function visible(value) { return value.replace(/\t/g, "    "); }

  function wrap(ctx, value, display) {
    const lines = [];
    const textParagraphs = value.split(/\r\n|\n|\r/);
    const displayParagraphs = display === value ? textParagraphs : display.split(/\r\n|\n|\r/);
    if (textParagraphs.length !== displayParagraphs.length) throw new Error("转换文字与显示行无法对齐。");
    for (const [i, paragraph] of displayParagraphs.entries()) {
      const parts = clusters(paragraph);
      const text = display === value ? parts : clusters(textParagraphs[i]);
      if (parts.length !== text.length) throw new Error("转换文字与显示字形无法对齐。");
      if (!parts.length) { lines.push({text:[], glyphs:[]}); continue; }
      let start = 0;
      const width = end => ctx.measureText(visible(parts.slice(start, end).join(""))).width / scale;
      while (start < parts.length) {
        let low = start + 1;
        let high = Math.min(parts.length, start + 48);
        while (high < parts.length && width(high) <= maxWidth) {
          low = high;
          high = Math.min(parts.length, start + (high - start) * 2);
        }
        while (low < high) {
          const mid = Math.ceil((low + high) / 2);
          if (width(mid) <= maxWidth) low = mid;
          else high = mid - 1;
        }
        let end = low;
        if (end < parts.length) {
          if (latin.test(parts[end - 1]) && latin.test(parts[end])) {
            let word = end;
            while (word > start && latin.test(parts[word - 1])) word--;
            if (word > start) end = word;
          }
          while (end > start + 1 && (closing.test(parts[end]) || opening.test(parts[end - 1]))) end--;
        }
        lines.push({text:text.slice(start, end), glyphs:parts.slice(start, end)});
        start = end;
      }
    }
    return lines;
  }

  class Pdf {
    constructor() { this.objects = [null]; }
    reserve() { this.objects.push(null); return this.objects.length - 1; }
    set(id, value) { this.objects[id] = value instanceof Blob ? value : new Blob([value]); }
    object(value) { const id = this.reserve(); this.set(id, value); return id; }
    stream(dictionary, bytes) {
      const data = bytes instanceof Blob ? bytes : new Blob([bytes]);
      return this.object(new Blob(["<< " + dictionary + " /Length " + data.size + " >>\nstream\n",
        data, "\nendstream"]));
    }
    finish(root) {
      const header = new Blob(["%PDF-1.7\n%", new Uint8Array([226,227,207,211]), "\n"]);
      const parts = [header];
      let offset = header.size;
      let xref = "xref\n0 " + this.objects.length + "\n0000000000 65535 f \n";
      for (let id = 1; id < this.objects.length; id++) {
        const bytes = this.objects[id];
        if (!bytes) throw new Error("PDF 对象未完成");
        const block = new Blob([id + " 0 obj\n", bytes, "\nendobj\n"]);
        if (offset > 9999999999) throw new Error("文章超出了单份 PDF 的容量");
        xref += String(offset).padStart(10, "0") + " 00000 n \n";
        parts.push(block);
        offset += block.size;
      }
      parts.push(xref, "trailer\n<< /Size " + this.objects.length + " /Root " + root +
        " 0 R >>\nstartxref\n" + offset + "\n%%EOF\n");
      return new Blob(parts, { type: "application/pdf" });
    }
  }

  function textFonts(pdf, lines) {
    const characters = new Map();
    for (const line of lines) {
      for (const glyph of line.text) {
        if (!characters.has(glyph)) characters.set(glyph, characters.size);
      }
    }
    const items = Array.from(characters.keys());
    const refs = [];
    const blank = pdf.stream("", "1000 0 d0");
    // Type 3 blanks carry selection positions only. The visible ink is the canvas image.
    for (let first = 0; first < items.length; first += 255) {
      const batch = items.slice(first, first + 255);
      const code = n => n.toString(16).padStart(2, "0");
      const mappings = batch.map((s, i) => "<" + code(i + 1) + "> <" + utf16hex(s) + ">");
      const ranges = [];
      for (let i = 0; i < mappings.length; i += 100) {
        const group = mappings.slice(i, i + 100);
        ranges.push(group.length + " beginbfchar\n" + group.join("\n") + "\nendbfchar");
      }
      const cmap = pdf.stream("", "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n" +
        "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n" +
        "/CMapName /ArticleUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<01> <FF>\nendcodespacerange\n" +
        ranges.join("\n") + "\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend");
      const widths = batch.map(() => "1000");
      refs.push(pdf.object("<< /Type /Font /Subtype /Type3 /Name /ArticleText /FontBBox [0 -220 1000 1000] " +
        "/FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /g " + blank + " 0 R >> " +
        "/Encoding << /Type /Encoding /Differences [1 " + batch.map(() => "/g").join(" ") + "] >> " +
        "/FirstChar 1 /LastChar " + batch.length + " /Widths [" + widths.join(" ") + "] " +
        "/Resources << >> /ToUnicode " + cmap + " 0 R >>"));
    }
    return { characters, refs };
  }

  function textCommands(lines, fonts, ctx) {
    const ops = ["BT 3 Tr"];
    let active = -1;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const baseline = pageH - margin - size - i * leading;
      ops.push("1 0 0 1 " + f(margin) + " " + f(baseline) + " Tm");
      const lineWidth = ctx.measureText(visible(line.glyphs.join(""))).width / scale;
      const widths = line.glyphs.map(glyph => ctx.measureText(visible(glyph)).width / scale);
      const singleWidths = widths.reduce((total, width) => total + width, 0);
      const ratio = singleWidths ? Math.min(lineWidth, maxWidth) / singleWidths : 1;
      let run = [];
      for (const [j, token] of line.text.entries()) {
        const id = fonts.characters.get(token);
        const font = Math.floor(id / 255);
        if (font !== active) {
          if (run.length) ops.push("[" + run.join(" ") + "] TJ");
          run = [];
          active = font;
          ops.push("/U" + font + " " + size + " Tf");
        }
        run.push("<" + (id % 255 + 1).toString(16).padStart(2, "0") + ">");
        const correction = 1000 * (1 - widths[j] * ratio / size);
        if (Math.abs(correction) > 0.001) run.push(f(correction));
      }
      if (run.length) ops.push("[" + run.join(" ") + "] TJ");
    }
    ops.push("ET");
    return ops.join("\n");
  }

  async function pageImage(pdf, canvas, ctx) {
    const source = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let colored = false;
    for (let i = 0; i < source.length; i += 4) {
      if (source[i] !== source[i + 1] || source[i] !== source[i + 2]) { colored = true; break; }
    }
    const raw = new Uint8Array(canvas.width * canvas.height * (colored ? 3 : 1));
    for (let i = 0, j = 0; i < source.length; i += 4) {
      raw[j++] = source[i];
      if (colored) { raw[j++] = source[i + 1]; raw[j++] = source[i + 2]; }
    }
    let image = new Blob([raw]);
    let compression = "";
    if (typeof CompressionStream === "function") {
      image = await new Response(image.stream().pipeThrough(new CompressionStream("deflate"))).blob();
      compression = "/Filter /FlateDecode";
    }
    const space = colored ? "/DeviceRGB" : "/DeviceGray";
    return pdf.stream("/Type /XObject /Subtype /Image /Width " + canvas.width + " /Height " +
      canvas.height + " /ColorSpace " + space + " /BitsPerComponent 8 " + compression, image);
  }

  async function create({ text, display = text, element, onProgress, artwork = new Map() } = {}) {
    if (!element || typeof text !== "string" || !text.trim()) throw new Error("请先转换文章，再导出 PDF。");
    const style = getComputedStyle(element);
    const images = new Map();
    for (const [token, src] of artwork) {
      const image = new Image();
      image.src = src;
      await image.decode();
      images.set(token, image);
    }
    const emoji = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji"';
    const stack = style.fontFamily.replace(/,\s*(serif|sans-serif|system-ui)$/, "," + emoji + ",$1");
    const font = style.fontStyle + " " + style.fontWeight + " " + f(size * scale) + "px " + stack;
    if (document.fonts) {
      const samples = Array.from(new Set(Array.from(display))).join("");
      try { await document.fonts.load(font, samples); }
      catch { /* A local optional face can be absent while the next face supplies the glyph. */ }
      await document.fonts.ready;
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error("当前浏览器无法绘制 PDF 文章。");
    ctx.font = font;
    const lines = wrap(ctx, text, display);
    const pdf = new Pdf();
    const pages = pdf.reserve();
    const fonts = textFonts(pdf, lines);
    const fontDict = fonts.refs.map((id, n) => "/U" + n + " " + id + " 0 R").join(" ");
    const ids = [];
    const total = Math.ceil(lines.length / capacity);
    for (let start = 0; start < lines.length; start += capacity) {
      const page = lines.slice(start, start + capacity);
      canvas.width = Math.ceil((maxWidth + inset * 2) * scale);
      canvas.height = Math.ceil((page.length * leading + inset * 2) * scale);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = font;
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#000000";
      for (let i = 0; i < page.length; i++) {
        const glyphs = page[i].glyphs;
        const baseline = (inset + size + i * leading) * scale;
        if (!glyphs.some(glyph => images.has(glyph))) {
          ctx.fillText(visible(glyphs.join("")), inset * scale, baseline, maxWidth * scale);
          continue;
        }
        let x = inset * scale;
        let run = "";
        for (const token of glyphs) {
          if (!images.has(token)) { run += token; continue; }
          ctx.fillText(visible(run), x, baseline);
          x += ctx.measureText(visible(run)).width;
          run = "";
          const advance = ctx.measureText(token).width;
          ctx.drawImage(images.get(token), x, baseline - size * scale * .86, advance, size * scale);
          x += advance;
        }
        if (run) ctx.fillText(visible(run), x, baseline);
      }
      const picture = await pageImage(pdf, canvas, ctx);
      const w = canvas.width / scale, h = canvas.height / scale;
      const draw = "q " + f(w) + " 0 0 " + f(h) + " " + f(margin - inset) + " " +
        f(pageH - margin + inset - h) + " cm /PageArt Do Q\n";
      const content = pdf.stream("", draw + textCommands(page, fonts, ctx));
      ids.push(pdf.object("<< /Type /Page /Parent " + pages + " 0 R /MediaBox [0 0 " +
        f(pageW) + " " + f(pageH) + "] /Resources << /XObject << /PageArt " + picture +
        " 0 R >> /Font << " + fontDict + " >> >> /Contents " + content + " 0 R >>"));
      if (onProgress) onProgress(ids.length, total);
      if (ids.length < total) await new Promise(resolve => setTimeout(resolve, 0));
    }
    canvas.width = canvas.height = 1;
    pdf.set(pages, "<< /Type /Pages /Count " + ids.length + " /Kids [" +
      ids.map(id => id + " 0 R").join(" ") + "] >>");
    const root = pdf.object("<< /Type /Catalog /Pages " + pages + " 0 R >>");
    return { blob: pdf.finish(root), pages: ids.length };
  }

  async function download(options) {
    const result = await create(options);
    const url = URL.createObjectURL(result.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = options.filename || "二简文章.pdf";
    document.body.appendChild(link);
    try { link.click(); }
    finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    return result;
  }

  window.ErjianArticlePdf = Object.freeze({ create, download });
})();
