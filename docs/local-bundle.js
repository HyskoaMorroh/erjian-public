(() => {
  "use strict";

  const fontFamily = "ErjianCompleteLocal";
  const fontRanges = "U+E000-F8FF,U+F0000-FFFFD,U+100000-10FFFD";
  const privateDrawing = /^[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]$/u;
  const expectedBundle = "eb48748e2bf6a615f1e3a647326ec529b4d1eb61761cab704f36ac6a2bf2c15b";
  const previousBundle = "2fe411099c1972a5fb94cdfd450b855afe548f1fb3f7e53c8460eaa812f90f78";
  const currentBundle = "fb125c37806a75c68cfcf5221c48fc9b20603694dc3df96d0750223bcadeab6c";
  const beforeRetention = Object.freeze({"豫":"\uE62B","鞭":"\uE62E","鞝":"\uE62F","鞠":"\uE630","靪":"\uE805"});
  const expectedEngine = "20261201.1";

  async function sha256(bytes) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  const validPair = (pair, canonical) => Array.isArray(pair) && pair.length === 2 &&
    typeof canonical === "string" && pair[0] === canonical &&
    typeof pair[1] === "string" && (pair[1] === canonical || privateDrawing.test(pair[1]));

  async function load(bytes, publicData, fullText) {
    if (Object.prototype.toString.call(bytes) !== "[object ArrayBuffer]" ||
        bytes.byteLength > 8 * 1024 * 1024) throw new Error("自动载入的完整字库格式不正确，请从本机正式目录重新打开。");
    const inputHash = await sha256(bytes);
    const previous = inputHash === previousBundle;
    const current = inputHash === currentBundle || previous || inputHash === "f0ad2673ccba82da2600b38ac7e7410f26275d75a160b6ffcaf20bcfec18de98" || inputHash === "99602f547eb1dd17baff5313b74b4a5544e2b5d2b1737f8949f23ac620b4249e";
    if (!current && inputHash !== expectedBundle) {
      throw new Error("字库文件与本版网页不匹配，请从本机正式目录重新打开。");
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
      const published = fullText.rows[index];
      const heldBefore = previous && beforeRetention[row.original];
      const expected = heldBefore ? [heldBefore,heldBefore] : current && row.default ? (ErjianDisplay.defaults[row.original] ?? published.default) : published.default;
      if (row.original !== full?.original || row.role !== full.role ||
          !Array.isArray(full.sources) || full.sources.length !== row.sources.length ||
          (row.default ? !validPair(realDefault,expected?.[0]) ||
            !validPair(full.default, expected?.[0]) ||
            realDefault.some((token, part) => token !== full.default[part]) ||
            (current ? realDefault[1] !== expected[1] : row.default.state === "standard" && row.default.text !== realDefault[0]) : full.default !== null)) {
        throw new Error("完整字库的字表与网页不匹配。");
      }
      for (const [sourceIndex, source] of row.sources.entries()) {
        const item = full.sources[sourceIndex];
        const publishedPair = published.sources[sourceIndex].glyph;
        const expectedPair = heldBefore ? [heldBefore,heldBefore] : current ? (ErjianDisplay.sources[index + "/" + sourceIndex] ?? publishedPair) : publishedPair;
        if (source.key !== item?.key || source.page !== item.page || !validPair(item.glyph, expectedPair[0]) ||
            (current ? item.glyph[1] !== expectedPair[1] : source.state === "standard" && source.text !== item.glyph[0])) {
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

  function cache(action, value) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("erjian-public-complete-font", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("bundle");
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("浏览器字库缓存暂不可用。"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("bundle", action === "get" ? "readonly" : "readwrite");
        const store = tx.objectStore("bundle");
        const result = action === "put" ? store.put(value, "complete") : store[action]("complete");
        tx.oncomplete = () => {
          db.close();
          resolve(result.result);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error || new Error("无法访问浏览器字库缓存。"));
        };
      };
    });
  }

  function receiveFromLauncher() {
    const nonce = new URLSearchParams(location.hash.slice(1)).get("local-bundle");
    const launcher = window.opener;
    if (!launcher || !nonce || !/^[a-f0-9]{32}$/.test(nonce)) return Promise.resolve(null);

    return new Promise(resolve => {
      function finish(bytes) {
        window.removeEventListener("message", receive);
        clearTimeout(timer);
        history.replaceState(null, "", location.pathname + location.search);
        window.opener = null;
        resolve(bytes);
      }
      function receive(event) {
        const message = event.data;
        if (event.source !== launcher || event.origin !== "null" ||
            message?.type !== "erjian-local-bundle" || message.nonce !== nonce) return;
        finish(message.bytes);
      }
      const timer = setTimeout(() => finish(null), 15_000);
      window.addEventListener("message", receive);
      try { launcher.postMessage({type:"erjian-local-ready", nonce}, "*"); }
      catch { finish(null); }
    });
  }

  window.ErjianLocalBundle = {load, cache, receiveFromLauncher};
})();
