(() => {
  "use strict";
  const data = ErjianPublicData;
  const chat = ErjianChatMapping;
  const fullText = ErjianPublicFullText;
  const $ = id => document.getElementById(id);
  const input = $("source");
  const result = $("result");
  const query = $("query");
  const status = $("status");
  const mode = $("mode");
  const bundleStatus = $("bundle-status");
  const indexedOriginals = new Set(data.rows.filter(row => row.default).map(row => row.original));
  let revision = 0;
  let article = null;
  let bundle = null;
  let loadingBundle = false;
  let checkCache = true;
  let bundleCached = false;
  let fileText = null;
  let basename = "二简文章";
  let exporting = false;

  $("coverage").textContent = data.roles + " 个字形角色 · " +
    Object.keys(chat).length + " 条标准码映射 · " + data.defaults + " 条完整正文映射";

  function updateControls() {
    $("copy").disabled = $("txt").disabled = !article?.result;
    $("pdf").disabled = !article?.result.trim() || exporting;
    $("pdf").textContent = article?.previewOnly ? "下载预览 PDF" : "下载高清 PDF";
    $("clear-bundle").hidden = !bundle;
    $("clear-bundle").disabled = loadingBundle || exporting;
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }

  const codepoints = text => Array.from(text, char =>
    "U+" + char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")
  ).join(" ");
  function appendVersion(parent, pair, original) {
    const [token, drawing] = pair;
    const title = token === original
      ? "保留原字"
      : ErjianArticleModes.hasPrivate(token) ? "项目简形" : "标准简形";
    parent.append(node("span", title));
    if (token !== original && drawing) parent.append(" ", node("span", drawing, "glyph"));
    parent.append(" ", node("code", codepoints(token)));
    if (!drawing) parent.append(" ", node("span", "字形尚未随网页发布", "quiet"));
  }

  function renderLookup() {
    const needle = query.value.trim();
    const lookup = $("matches");
    lookup.replaceChildren();
    if (!needle) {
      $("found").textContent = "";
      return;
    }
    const byCode = /^u\+[0-9a-f]{4,6}(?:\s+u\+[0-9a-f]{4,6})*$/i.test(needle);
    const code = byCode ? needle.toUpperCase().replace(/\s+/g, " ") : codepoints(needle);
    const match = (version, pair) => version?.code === code || version?.text === needle || (pair && codepoints(pair[0]) === code);
    let count = 0;
    for (const [index, row] of data.rows.entries()) {
      const full = bundle?.rows[index] ?? fullText.rows[index];
      if (code !== codepoints(row.original) && !match(row.default, full.default) &&
          !row.sources.some((source, i) => match(source, full.sources[i].glyph))) continue;
      count++;
      const card = node("article", null, "record");
      const heading = node("h3");
      heading.append(node("span", row.original, "glyph"),
        node("span", row.role === "whole" ? "整字" : "偏旁"), node("code", codepoints(row.original)));
      card.append(heading, node("p", row.group, "quiet"));
      if (row.default) {
        const def = node("p", "文章转换 · ");
        appendVersion(def, full.default, row.original);
        card.append(def);
      }
      const list = node("ol");
      for (const [i, source] of row.sources.entries()) {
        const key = { A:"汇总表", B:"1981 修订稿", B1981:"1981 修订稿", USER:"项目规则", ANALOGY:"原位类推" }[source.key] || "项目收录";
        const label = key + (source.page ? " 第 " + source.page + " 页" : "");
        const item = node("li", label + " · ");
        appendVersion(item, full.sources[i].glyph, row.original);
        list.append(item);
      }
      if (list.childElementCount) card.append(list);
      lookup.append(card);
    }
    $("found").textContent = count ? "找到 " + count + " 条" : "字表中没有匹配项";
  }

  function showHeld(held, previewOnly = false) {
    $("held").hidden = held.size === 0;
    $("held-count").textContent = (previewOnly ? "预览保留原字 " : "保留原字 ") + [...held.values()].reduce((a,b) => a+b,0) + " 处";
    const list = $("held-chars");
    list.replaceChildren();
    for (const [char, count] of held) {
      const button = node("button", char + " × " + count);
      button.type = "button";
      button.addEventListener("click", () => {
        query.value = char;
        renderLookup();
        query.focus();
      });
      list.append(button);
    }
  }

  function clearArticle() {
    article = null;
    $("result-label").textContent = modeLabel(mode.value) + "结果";
    result.textContent = "";
    showHeld(new Map());
    updateControls();
  }

  function modeLabel(value) { return value === "full" ? "完整简化" : "仅标准字"; }

  function run() {
    const source = fileText?.display === input.value ? fileText.raw : input.value;
    ++revision;
    const selected = mode.value;
    clearArticle();
    if (!source) {
      $("run").disabled = false;
      status.textContent = "请输入要转换的文章。";
      return;
    }

    const held = new Map();
    const getPair = token => bundle?.defaults.get(token) ?? fullText.defaults[token];
    function hold(token) { held.set(token, (held.get(token) || 0) + 1); }
    const converted = ErjianArticleModes.convert(source, token => {
      const complete = getPair(token);
      if (selected === "standard") {
        const output = chat[token];
        if (!output) {
          if (indexedOriginals.has(token)) hold(token);
          return null;
        }
        return [output, complete?.[1] ?? output];
      }
      if (!complete) return null;
      if (complete[1]) return complete;
      hold(token);
      return [complete[0], token];
    }, selected);
    const previewOnly = selected === "full" && held.size > 0;
    const pdfText = previewOnly
      ? ErjianArticleModes.convert(source, token => held.has(token) ? null : getPair(token), "full").result
      : converted.result;
    article = {...converted, mode:selected, previewOnly, pdfText};
    $("result-label").textContent = modeLabel(selected) + "结果" + (previewOnly ? "（字形预览）" : "");
    result.textContent = converted.preview;
    showHeld(held, previewOnly);
    status.textContent = "已转换 " + converted.converted + " 处。" +
      (previewOnly ? " 尚未随网页发布的字形在预览中保留原字，复制和 TXT 仍包含完整码位。" : "") +
      (converted.inputPrivate ? " 原文已有 " + converted.inputPrivate + " 个私用字符，已保留。" : "");
    $("run").disabled = false;
    updateControls();
  }

  function cancelResult() {
    revision++;
    $("run").disabled = false;
    clearArticle();
    status.textContent = "";
  }

  mode.addEventListener("change", () => {
    $("result-label").textContent = modeLabel(mode.value) + "结果";
    if (input.value || mode.value === "full") run();
    else cancelResult();
  });
  async function installBundle(readBytes, source) {
    if (loadingBundle || exporting) return;
    loadingBundle = true;
    bundleStatus.textContent = "正在核对字表和配套字体…";
    updateControls();
    try {
      const bytes = await readBytes();
      const installed = await ErjianLocalBundle.load(bytes, data, fullText);
      document.fonts.add(installed.face);
      if (bundle) document.fonts.delete(bundle.face);
      bundle = installed;
      if (source === "cache") bundleCached = true;

      const ready = source === "cache" ? "完整字库已自动载入。" : "完整字库已载入。";
      bundleStatus.textContent = ready;
      if (source !== "cache") {
        try {
          await ErjianLocalBundle.cache("put", bytes);
          bundleCached = true;
          bundleStatus.textContent = ready + "此浏览器下次打开会自动使用。";
        } catch {
          bundleStatus.textContent = ready + "此浏览器无法保存，下次可从本机正式目录打开。";
        }
      }
      renderLookup();
      if (input.value) await run();
      else cancelResult();
    } catch (error) {
      bundleStatus.textContent = error.message || "字库加载失败。";
    } finally {
      loadingBundle = false;
      updateControls();
    }
  }
  $("clear-bundle").addEventListener("click", async () => {
    if (!bundle || loadingBundle || exporting) return;
    checkCache = false;
    loadingBundle = true;
    updateControls();
    try {
      if (bundleCached) await ErjianLocalBundle.cache("delete");
      bundleCached = false;
      document.fonts.delete(bundle.face);
      bundle = null;
      bundleStatus.textContent = "完整字库已从此浏览器移除，网页仍可使用公开字形。";
      renderLookup();
      if (input.value) run();
      else cancelResult();
    } catch {
      bundleStatus.textContent = "浏览器字库缓存未能移除，请重试。";
    } finally {
      loadingBundle = false;
      updateControls();
    }
  });

  async function restoreBundle() {
    const supplied = await ErjianLocalBundle.receiveFromLauncher();
    if (!checkCache) return;
    if (supplied) {
      await installBundle(() => supplied, "launcher");
      return;
    }
    const previous = await ErjianLocalBundle.cache("get").catch(() => null);
    if (checkCache && previous) await installBundle(() => previous, "cache");
  }
  restoreBundle();

  input.addEventListener("input", () => {
    fileText = null;
    cancelResult();
  });
  for (const example of document.querySelectorAll("[data-query]")) {
    example.addEventListener("click", () => {
      query.value = example.dataset.query;
      renderLookup();
      query.focus({preventScroll:true});
    });
  }
  query.addEventListener("input", renderLookup);
  $("lookup-form").addEventListener("submit", event => {
    event.preventDefault();
    renderLookup();
  });
  function convertFromAction() {
    run();
    if (article && window.matchMedia("(max-width: 560px)").matches) {
      $("result-label").scrollIntoView({block:"nearest"});
    }
  }

  $("run").addEventListener("click", convertFromAction);
  $("example").addEventListener("click", () => {
    input.value = "高、姨、展。静坐读书。";
    fileText = null;
    basename = "二简文章";
    convertFromAction();
  });
  $("text-file").addEventListener("change", async event => {
    const file = event.currentTarget.files[0];
    if (!file) return;
    const request = ++revision;
    try {
      const text = ErjianDocumentText.decode(await file.arrayBuffer());
      if (request !== revision) return;
      input.value = text;
      fileText = {raw:text, display:input.value};
      basename = file.name.replace(/\.[^.]+$/, "");
      await run();
    } catch {
      if (request === revision) {
        $("run").disabled = false;
        status.textContent = "无法读取该 TXT 文件。";
      }
    }
  });
  result.addEventListener("copy", event => {
    const selection = window.getSelection();
    if (!article?.projected.length || !selection?.rangeCount || selection.isCollapsed || !event.clipboardData) return;
    const range = selection.getRangeAt(0);
    if (!result.contains(range.commonAncestorContainer)) return;
    const prefix = range.cloneRange();
    prefix.selectNodeContents(result);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length;
    const text = ErjianArticleModes.copySelection(article, start, start + range.toString().length);
    event.clipboardData.setData("text/plain", text);
    event.preventDefault();
  });
  $("copy").addEventListener("click", async () => {
    const text = article?.result;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "已复制。";
    } catch {
      const box = node("textarea", null, "copy-fallback");
      box.value = text;
      document.body.append(box);
      box.select();
      try {
        status.textContent = document.execCommand("copy") ? "已复制。" : "可用下载 TXT 保存转换文字。";
      } finally {
        box.remove();
      }
    }
  });
  $("txt").addEventListener("click", () => {
    if (!article?.result) return;
    const link = node("a");
    link.href = URL.createObjectURL(new Blob([article.result], {type:"text/plain;charset=utf-8"}));
    link.download = basename + "（" + modeLabel(article.mode) + "）.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
    status.textContent = "已下载 TXT。";
  });
  $("pdf").addEventListener("click", async () => {
    if (exporting || !article?.result.trim()) return;
    const current = revision;
    const snapshot = article;
    exporting = true;
    updateControls();
    try {
      const download = await ErjianArticlePdf.download({
        text:snapshot.pdfText, display:snapshot.preview, element:result,
        filename:basename + "（" + (snapshot.previewOnly ? "字形预览" : modeLabel(snapshot.mode)) + "）.pdf",
        onProgress(page, total) {
          if (current === revision) status.textContent = "正在排版 " + page + " / " + total + " 页";
        }
      });
      if (current === revision) status.textContent = "已下载高清 PDF，共 " + download.pages + " 页。";
    } catch (error) {
      if (current === revision) status.textContent = error.message;
    } finally {
      exporting = false;
      updateControls();
    }
  });
})();
