(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ErjianArticleModes = api;
})(globalThis, function () {
  'use strict';
  const privateChar = /[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u;
  const tokens = /[^\r\n\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}\uFE00-\uFE0F\u{E0100}-\u{E01EF}][\uFE00-\uFE0F\u{E0100}-\u{E01EF}]|[\s\S]/gu;
  function convert(text, lookup, mode) {
    if (!['full', 'standard'].includes(mode)) throw Error('未知文章模式');
    const differences = new Map();
    let retained = 0, converted = 0, inputPrivate = 0;
    const result = text.replace(tokens, original => {
      if (privateChar.test(original)) {
        inputPrivate++;
        return original;
      }
      const target = lookup(original) || original;
      if (target === original) return original;
      if (privateChar.test(target)) {
        retained++;
        differences.set(original, (differences.get(original) || 0) + 1);
        if (mode === 'standard') return original;
      }
      converted++;
      return target;
    });
    return {result, converted, retained, differences, inputPrivate};
  }
  return {convert, hasPrivate: text => privateChar.test(text)};
});
