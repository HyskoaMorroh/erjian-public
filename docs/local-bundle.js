(() => {
  "use strict";

  const fontFamily = "ErjianCompleteLocal";
  const fontRanges = "U+E000-F8FF,U+F0000-FFFFD,U+100000-10FFFD";
  const character = /^(?:\p{Script=Han}[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]?|[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}])$/u;
  const expectedBundle = "eb48748e2bf6a615f1e3a647326ec529b4d1eb61761cab704f36ac6a2bf2c15b";
  const expectedEngine = "20261201.1";

  async function sha256(bytes) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  const validPair = pair => Array.isArray(pair) && pair.length === 2 &&
    pair.every(value => typeof value === "string" && character.test(value));

  async function load(file, publicData) {
    if (!file || file.size > 8 * 1024 * 1024) throw new Error("请选择本版二简完整字库文件。");
    const bytes = await file.arrayBuffer();
    if (await sha256(bytes) !== expectedBundle) {
      throw new Error("字库文件与本版网页不匹配。请选择随本版提供的「二简完整字库.erjian」。");
    }
    const bundle = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
    if (bundle.format !== "erjian-browser-bundle/1" || bundle.engine !== expectedEngine ||
        !bundle.font || !Array.isArray(bundle.rows) || bundle.rows.length !== publicData.rows.length) {
      throw new Error("字库格式或版本不匹配。");
    }
    const defaults = new Map(Object.entries(bundle.defaults));
    if (defaults.size !== publicData.defaults) throw new Error("文章字表条目不完整。");
    for (const [index, row] of publicData.rows.entries()) {
      const full = bundle.rows[index];
      const realDefault = row.default ? defaults.get(row.original) : null;
      if (row.original !== full?.original || row.role !== full.role ||
          !Array.isArray(full.sources) || full.sources.length !== row.sources.length ||
          (row.default ? !validPair(realDefault) || !validPair(full.default) ||
            realDefault.some((token, part) => token !== full.default[part]) ||
            (row.default.state === "standard" && row.default.text !== realDefault[0]) : full.default !== null)) {
        throw new Error("完整字库的字表与网页不匹配。");
      }
      for (const [sourceIndex, source] of row.sources.entries()) {
        const item = full.sources[sourceIndex];
        if (source.key !== item?.key || source.page !== item.page || !validPair(item.glyph) ||
            (source.state === "standard" && source.text !== item.glyph[0])) {
          throw new Error("完整字库的分源记录与网页不匹配。");
        }
      }
    }
    const font = Uint8Array.from(atob(bundle.font.base64), value => value.charCodeAt(0));
    if (font.byteLength === 0 || await sha256(font) !== bundle.font.sha256) {
      throw new Error("完整字库中的字体校验失败。");
    }
    const face = new FontFace(fontFamily, font, {unicodeRange: fontRanges});
    await face.load();
    return {face, defaults, rows:bundle.rows};
  }

  window.ErjianLocalBundle = { load };
})();
