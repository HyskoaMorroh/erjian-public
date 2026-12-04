(() => {
  "use strict";
  const data = ErjianPublicData;
  const $ = id => document.getElementById(id);
  const input = $("source");
  const result = $("result");
  const query = $("query");
  const status = $("status");
  const indexedOriginals = new Set(data.rows.filter(row => row.default).map(row => row.original));
  const example = "静坐读书，记录原印的字形。展、碾、辗、需保留原字。楝树迎风，鹰飞过山。";
  let revision = 0;
  let article = "";
  let fileText = null;
  let basename = "二简文章";
  let exporting = false;

  $("coverage").textContent = data.roles + " 个字形角色 · " +
    data.states.standard + " 个标准简形可用于本文转换";

  function updateDownloads() {
    $("copy").disabled = $("txt").disabled = !article;
    $("pdf").disabled = !article.trim() || exporting;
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
  const publishedStatus = {
    standard: "标准简形",
    project: "项目字形 · 此页保留原字",
    held: "现有标准码记录 · 此页保留原字",
    original: "保留原字"
  };

  function appendVersion(parent, version) {
    parent.append(node("span", publishedStatus[version.state]));
    if (version.text) {
      parent.append(" ", node("span", version.text, "glyph"), " ", node("code", version.code));
    } else if (version.code) {
      parent.append(" ", node("code", version.code));
    }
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
    const match = version => version?.code === code || version?.text === needle;
    const rows = data.rows.filter(row => (byCode ? codepoints(row.original) === needle.toUpperCase() : row.original === needle) ||
      match(row.default) || row.sources.some(match));
    $("found").textContent = rows.length ? "找到 " + rows.length + " 条" : "字表中没有匹配项";
    for (const row of rows) {
      const card = node("article", null, "record");
      const heading = node("h3");
      heading.append(node("span", row.original, "glyph"),
        node("span", row.role === "whole" ? "整字" : "偏旁"), node("code", codepoints(row.original)));
      card.append(heading, node("p", row.group, "quiet"));
      if (row.default) {
        const def = node("p", "文章转换 · ");
        appendVersion(def, row.default);
        card.append(def);
      }
      const list = node("ol");
      for (const source of row.sources) {
        const key = { A:"汇总表", B:"1981 修订稿", B1981:"1981 修订稿", USER:"项目规则", ANALOGY:"原位类推" }[source.key] || "项目收录";
        const label = key + (source.page ? " 第 " + source.page + " 页" : "");
        const item = node("li", label + " · ");
        appendVersion(item, source);
        list.append(item);
      }
      if (list.childElementCount) card.append(list);
      lookup.append(card);
    }
  }

  function showHeld(held) {
    $("held").hidden = held.size === 0;
    $("held-count").textContent = "保留原字 " + [...held.values()].reduce((a,b) => a+b,0) + " 处";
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

  async function run() {
    const source = fileText?.display === input.value ? fileText.raw : input.value;
    const thisRun = ++revision;
    $("run").disabled = true;
    try {
      const held = new Map();
      const converted = ErjianArticleModes.convert(source, token => {
        const target = data.mapping[token];
        if (!target && indexedOriginals.has(token)) held.set(token, (held.get(token) || 0) + 1);
        return target;
      }, "standard");
      const font = getComputedStyle(result).fontFamily;
      // Verify that all of the site faces needed by this run actually loaded.
      const used = new Set(Object.values(data.mapping).filter(token => converted.result.includes(token)));
      await Promise.all([...used].map(token => document.fonts.load("16px " + font, token)));
      if (thisRun !== revision) return;
      article = converted.result;
      result.textContent = article;
      showHeld(held);
      status.textContent = source ? "已简化 " + converted.converted + " 处。" +
        (converted.inputPrivate ? "原文已有 " + converted.inputPrivate + " 个私用字符，已保留。" : "") :
        "请输入要转换的文章。";
    } catch (error) {
      if (thisRun !== revision) return;
      article = result.textContent = "";
      showHeld(new Map());
      status.textContent = "未能加载所需字库，请刷新后重试。";
    } finally {
      if (thisRun === revision) $("run").disabled = false;
      updateDownloads();
    }
  }

  function cancelResult() {
    revision++;
    $("run").disabled = false;
    article = result.textContent = "";
    showHeld(new Map());
    updateDownloads();
  }

  input.addEventListener("input", () => {
    fileText = null;
    cancelResult();
    status.textContent = "";
  });
  query.addEventListener("input", renderLookup);
  $("run").addEventListener("click", run);
  $("example").addEventListener("click", () => {
    input.value = example;
    fileText = null;
    basename = "二简文章";
    run();
  });
  $("text-file").addEventListener("change", async event => {
    const file = event.currentTarget.files[0];
    if (!file) return;
    const request = ++revision;
    try {
      const text = ErjianDocumentText.decode(await file.arrayBuffer());
      if (request !== revision) return;
      input.value = text;
      fileText = { raw:text, display:input.value };
      basename = file.name.replace(/\.[^.]+$/, "");
      await run();
    } catch (error) {
      if (request === revision) {
        $("run").disabled = false;
        status.textContent = "无法读取该 TXT 文件。";
      }
    }
  });
  $("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(article);
      status.textContent = "已复制。";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(result);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = "已选中结果，可以使用系统复制。";
    }
  });
  $("txt").addEventListener("click", () => {
    const link = node("a");
    link.href = URL.createObjectURL(new Blob([article], {type:"text/plain;charset=utf-8"}));
    link.download = basename + "（仅标准字）.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
    status.textContent = "已下载 TXT。";
  });
  $("pdf").addEventListener("click", async () => {
    if (exporting || !article.trim()) return;
    const current = revision;
    exporting = true;
    updateDownloads();
    try {
      const download = await ErjianArticlePdf.download({
        text:article, element:result, filename:basename + "（仅标准字）.pdf",
        onProgress(page, total) {
          if (current === revision) status.textContent = "正在排版 " + page + " / " + total + " 页";
        }
      });
      if (current === revision) status.textContent = "已下载高清 PDF，共 " + download.pages + " 页。";
    } catch (error) {
      if (current === revision) status.textContent = error.message;
    } finally {
      exporting = false;
      updateDownloads();
    }
  });
})();
