(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ErjianArticleModes = api;
})(globalThis, function () {
  "use strict";
  const privateChar = /[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u;
  const tokens = /[^\r\n\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}\uFE00-\uFE0F\u{E0100}-\u{E01EF}][\uFE00-\uFE0F\u{E0100}-\u{E01EF}]|[\s\S]/gu;

  function convert(text, lookup, mode) {
    if (mode !== "full" && mode !== "standard") throw Error("未知文章模式");
    const parts = [], previewParts = [], projected = [];
    let converted = 0, inputPrivate = 0, outputOffset = 0, displayOffset = 0;
    for (const [original] of text.matchAll(tokens)) {
      const local = privateChar.test(original);
      if (local) inputPrivate++;
      const match = local ? null : lookup(original);
      const [target, drawing] = Array.isArray(match) ? match : [match, match];
      const output = target && !(mode === "standard" && privateChar.test(target)) ? target : original;
      const view = output === original ? original : drawing;
      if (output !== original) converted++;
      if (output !== view) {
        projected.push({outputOffset, displayOffset, outputLength:output.length, displayLength:view.length});
      }
      parts.push(output);
      previewParts.push(view);
      outputOffset += output.length;
      displayOffset += view.length;
    }
    return {result:parts.join(""), preview:previewParts.join(""), projected, converted, inputPrivate};
  }

  function copySelection(article, start, end) {
    function logicalOffset(offset, finish) {
      let difference = 0;
      for (const project of article.projected) {
        const after = project.displayOffset + project.displayLength;
        if (offset <= project.displayOffset) break;
        if (offset < after) return project.outputOffset + (finish ? project.outputLength : 0);
        difference += project.outputLength - project.displayLength;
      }
      return offset + difference;
    }
    return article.result.slice(logicalOffset(start, false), logicalOffset(end, true));
  }
  return {convert, copySelection, hasPrivate: text => privateChar.test(text)};
});
