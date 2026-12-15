globalThis.ErjianStartApp = () => {
  "use strict";
  const data = ErjianPublicData;
  const chat = ErjianChatMapping;
  const fullText = ErjianPublicFullText;
  const display = ErjianDisplay;
  const qualifications = ErjianChatQualifications;
  const reference = ErjianReferenceGlyphs;
  const $ = id => document.getElementById(id);
  const input = $("source");
  const result = $("result");
  const query = $("query");
  const status = $("status");
  const mode = $("mode");
  const bundleStatus = $("bundle-status");
  status.textContent = $("found").textContent = "";
  const indexedOriginals = new Set(data.rows.filter(row => row.default).map(row => row.original));
  const firstTableGroups = ["不作简化偏旁的简化字", "可做简化偏旁用的简化字"];
  const secondTableGroups = ["同音代替字", "形声字", "特征字", "轮廓字", "草书楷化字", "会意字", "符号字"];
  const componentGroups = ["可作简化偏旁用的简化字", "不能单独成字的简化偏旁"];
  const lookupGroups = new Map([
    ...secondTableGroups
      .map((group, index) => [group, "第二表 › " + (index + 1) + "．" + group]),
    ...componentGroups
      .map((group, index) => ["简化偏旁·" + group, "第二表 › 8．简化偏旁 › （" + (index + 1) + "）" + group]),
  ]);
  let category = "";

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
  function resolvedPair(published, local, qualified) {
    if (qualified) return [qualified.text, qualified.text];
    if (published[1] || !local) return published;
    return [published[0], local[1]];
  }

  function defaultPair(original) {
    return resolvedPair(display.defaults[original] ?? fullText.defaults[original],
      bundle?.defaults.get(original), qualifications.defaults[original]);
  }

  function referenceGlyph(token, key) {
    const glyph = node("span", token, "reference-inline");
    const image = node("img");
    image.src = reference.images[key];
    image.alt = "";
    image.draggable = false;
    glyph.append(image);
    return glyph;
  }

  function encodingLabel(token) {
    const info = globalThis.ErjianLookupEncoding?.[token];
    if (!info) return null;
    const label = node("small", null, "quiet glyph-encoding");
    const scope = info.scope.join(" · ");
    label.append(node("span", info.customId ? scope + " · 自造编号 " + info.customId : scope));
    const bytesLine = node("span");
    for (const [index, [encoding, bytes]] of info.bytes.entries()) {
      if (index) bytesLine.append(" · ");
      bytesLine.append(node("span", encoding + " " + bytes, "encoding-group"));
    }
    label.append(bytesLine);
    return label;
  }

  function appendVersion(parent, pair, original, qualification, imageKey) {
    const [token, drawing] = pair;
    const title = token === original
      ? "保留原字"
      : ErjianArticleModes.hasPrivate(token) ? "项目简形" : "标准简形";
    parent.append(node("span", title));
    if (drawing || qualification) {
      const glyph = node("span", drawing, "glyph");
      if (qualification && drawing === token) glyph.classList.add("face-" + qualification.font);
      parent.append(" ", glyph);
    } else if (imageKey) {
      const glyph = referenceGlyph(token, imageKey);
      glyph.classList.add("glyph");
      parent.append(" ", glyph);
    }
    const copy = node("button", "复制字", "link-button");
    copy.type = "button";
    copy.setAttribute("aria-label", "复制 " + codepoints(token));
    copy.addEventListener("click", async () => {
      const ok = await copyText(token);
      copy.textContent = ok ? "已复制" : "请选中文字复制";
    });
    parent.append(" ", copy);
    parent.append(" ", node("code", codepoints(token)));
    if (qualification) parent.append(" ", node("span", "核准字面 · " + qualification.family, "quiet"));
    const encoding = encodingLabel(token);
    if (encoding) parent.append(encoding);
  }

  function renderLookup() {
    const needle = query.value.trim();
    if (needle && category) {
      category = "";
      selectCategory(null);
    }
    const lookup = $("matches");
    lookup.textContent = "";
    if (!needle && !category) {
      $("found").textContent = "";
      return;
    }
    const byCode = /^u\+[0-9a-f]{4,6}(?:\s+u\+[0-9a-f]{4,6})*$/i.test(needle);
    const code = byCode ? needle.toUpperCase().replace(/\s+/g, " ") : codepoints(needle);
    const match = pair => pair && codepoints(pair[0]) === code;
    let count = 0;
    for (const [index, row] of data.rows.entries()) {
      const base = fullText.rows[index];
      const current = bundle?.rows[index];
      const defPair = row.default ? defaultPair(row.original) : null;
      const sourcePairs = base.sources.map((src,i) => {
        const key = index + "/" + i;
        if (row.sources[i].adoptionPending) return null;
        return resolvedPair(display.sources[key] ?? src.glyph, current?.sources[i].glyph, qualifications.sources[key]);
      });
      if (category ? row.group !== category
        : code !== codepoints(row.original) && !match(defPair) && !sourcePairs.some(match)) continue;
      count++;
      const card = node("article", null, "record");
      const heading = node("h3");
      heading.append(node("span", row.original, "glyph"),
        node("span", row.role === "whole" ? "整字" : "偏旁"), node("code", codepoints(row.original)));
      card.append(heading);
      const originalEncoding = encodingLabel(row.original);
      if (originalEncoding) card.append(originalEncoding);
      card.append(node("p", lookupGroups.get(row.group) ?? row.group, "quiet classification"));
      if (row.original === "解") {
        card.append(node("p", "转换：右部从1981稿，左角从汇总表；原印保留完整的角。", "quiet"));
      } else if ("鞭鞝鞠靪豫锨宣".includes(row.original)) {
        const reason = row.original==="宣" ? "本条仅简整字，不能用作渲的偏旁。"
          : row.original==="锨" ? "单字特例。保留钅，右欣换先，采用铣。"
          : row.original==="豫" ? "豫读 yù，保留原字。"
          : "两表未核得左革换又的有效用旁条目，保留原字。";
        card.append(node("p", reason, "quiet"));
      }
      if (row.default) {
        const def = node("p", "文章转换 · ");
        appendVersion(def, defPair, row.original, qualifications.defaults[row.original], reference.defaults[row.original]);
        card.append(def);
      }
      const list = node("ol");
      for (const [i, source] of row.sources.entries()) {
        const key = { A:"汇总表", B:"1981 修订稿", B1981:"1981 修订稿", USER:"项目规则", ANALOGY:"原位类推" }[source.key] || "项目收录";
        const label = key + (source.page ? " 第 " + source.page + " 页" : "");
        const item = node("li", label + (source.adoptionPending ? " · 原印 · " : " · 采用形 · "));
        if (source.adoptionPending) {
          item.append(node("span", source.adoptionPending, "quiet"));
          const witness = node("img", null, "pending-original");
          witness.src = source.originalImage;
          witness.alt = row.original + "的" + label + "原印";
          item.append(witness);
        } else {
          appendVersion(item, sourcePairs[i], row.original, qualifications.sources[index + "/" + i], reference.sources[index + "/" + i]);
          if (source.originalImage) {
            const witness = node("img", null, "pending-original");
            witness.src = source.originalImage;
            witness.alt = row.original + "的" + label + "原印";
            item.append(node("span", "原印", "quiet"), witness);
          }
        }
        if (source.adoptionNote) item.append(node("p", source.adoptionNote, "quiet"));
        list.append(item);
      }
      if (list.childElementCount) card.append(list);
      if (row.analogy) {
        card.append(node("p", (row.analogy.sourceNote ?? ((row.analogy.sourceLabel ?? "汇总表") + " · " + row.analogy.mother + "旁。")) + row.analogy.rule, "quiet"));
        lookup.append(card);
        continue;
      }
      const image = node("img", null, "reference-card");
      image.alt = row.original + (row.role === "whole" ? "整字" : "偏旁") + "的构形说明、分源原印与采用形对照";
      image.src = "reference/" + String(index).padStart(3,"0") + ".png";
      if (row.sources.some(source => source.adoptionPending || source.originalImage)) {
        const history = node("details");
        history.append(node("summary", "历史构形图"), image);
        card.append(history);
      } else {
        card.append(image);
      }
      lookup.append(card);
    }
    let hasUnionReference = false;
    if (needle && !category) {
      const scalar = /^U[+][0-9A-F]{4,6}$/.test(code) ? parseInt(code.slice(2),16) : NaN;
      const original = scalar >= 0 && scalar <= 0x10FFFF ? String.fromCodePoint(scalar) : "";
      if (globalThis.ErjianLookupEncoding?.[original]?.inUnion && !data.rows.some(row => row.original === original)) {
        const card = node("article", null, "record");
        card.dataset.unionOriginal = original;
        const heading = node("h3");
        heading.append(node("span", original, "glyph"), node("span", "并集原字"), node("code", codepoints(original)));
        const copy = node("button", "复制原字", "secondary");
        copy.type = "button";
        copy.addEventListener("click", async () => {
          copy.textContent = await copyText(original) ? "已复制" : "请选中文字复制";
        });
        card.append(heading, encodingLabel(original), node("p", "当前转换表未收录该原字的独立简化关系，两种文章模式均保留原字。"), copy);
        lookup.prepend(card);
        hasUnionReference = true;
      }
    }
    $("found").textContent = count ? "找到 " + count + " 条" : needle==="渲" || code==="U+6E32"
      ? "渲保留原字。汇总表第 6 页旧条在红框内。第 3 页的宣只简整字，不能推作渲的偏旁。"
      : hasUnionReference ? "查到并集原字" : "字表中没有匹配项";
  }

  function showHeld(held, previewOnly = false) {
    $("held").hidden = held.size === 0;
    $("held-count").textContent = (previewOnly ? "预览保留原字 " : "保留原字 ") + [...held.values()].reduce((a,b) => a+b,0) + " 处";
    const list = $("held-chars");
    list.textContent = "";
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
    const artwork = new Map();
    const getPair = token => Object.prototype.hasOwnProperty.call(fullText.defaults, token) ? defaultPair(token) : undefined;
    function hold(token) { held.set(token, (held.get(token) || 0) + 1); }
    const converted = ErjianArticleModes.convert(source, token => {
      const complete = getPair(token);
      if (selected === "standard") {
        const output = chat[token];
        if (!output) {
          if (indexedOriginals.has(token)) hold(token);
          return null;
        }
        return [output, output];
      }
      if (!complete) return null;
      if (complete[1]) return complete;
      if (reference.defaults[token]) {
        artwork.set(complete[0], reference.defaults[token]);
        return [complete[0], complete[0]];
      }
      hold(token);
      return [complete[0], token];
    }, selected);
    const previewOnly = selected === "full" && held.size > 0;
    const pdfText = previewOnly
      ? ErjianArticleModes.convert(source, token => held.has(token) ? null : getPair(token), "full").result
      : converted.result;
    article = {...converted, mode:selected, previewOnly, pdfText, artwork};
    $("result-label").textContent = modeLabel(selected) + "结果" + (previewOnly ? "（字形预览）" : "");
    if (artwork.size) {
      const fragments = [];
      let run = "";
      for (const token of converted.preview) {
        const key = artwork.get(token);
        if (key) {
          if (run) fragments.push(run);
          run = "";
          fragments.push(referenceGlyph(token, key));
        } else run += token;
      }
      result.textContent = "";
      result.append(...fragments, run);
    } else result.textContent = converted.preview;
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
  function addCategory(list, label, group) {
    const item = node("li");
    const button = node("button", label);
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      category = group;
      query.value = "";
      selectCategory(button);
      renderLookup();
    });
    item.append(button);
    list.append(item);
  }

  function selectCategory(selected) {
    for (const button of $("lookup-catalog").querySelectorAll("button")) {
      button.setAttribute("aria-pressed", button === selected ? "true" : "false");
    }
  }

  const firstTable = $("lookup-first-table");
  const secondTable = $("lookup-second-table");
  firstTableGroups.forEach((group, i) => addCategory(firstTable, "（" + (i + 1) + "）" + group, "第一表·" + group));
  secondTableGroups.forEach((group, i) => addCategory(secondTable, (i + 1) + "、" + group, group));
  const componentItem = node("li");
  const componentList = node("ul");
  componentGroups.forEach((group, i) => addCategory(componentList, "（" + (i + 1) + "）" + group, "简化偏旁·" + group));
  componentItem.append(node("strong", "8、简化偏旁"), componentList);
  secondTable.append(componentItem);

  query.addEventListener("input", () => {
    category = "";
    selectCategory(null);
    renderLookup();
  });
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
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const box = node("textarea", null, "copy-fallback");
      box.value = text;
      document.body.append(box);
      box.select();
      try {
        return document.execCommand("copy");
      } finally {
        box.remove();
      }
    }
  }
  $("copy").addEventListener("click", async () => {
    if (article?.result) status.textContent = await copyText(article.result) ? "已复制。" : "可用下载 TXT 保存转换文字。";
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
        artwork:new Map(Array.from(snapshot.artwork, ([token,key])=>[token,reference.images[key]])),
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
  if (query.value) renderLookup();
  for (const control of document.querySelectorAll("[data-after-load]")) control.disabled = false;
};

// A cached index or an unavailable startup script can leave the app unmanaged.
if (!globalThis.ErjianStartupAttached) {
  const required = [...document.querySelectorAll("script[data-load-symbols]")];
  try {
    const missing = required.some(asset => asset.dataset.loadSymbols.split(" ").some(name => globalThis[name] == null));
    if (missing) throw new Error("字库资源未全部载入");
    globalThis.ErjianStartApp();
  } catch (error) {
    console.error(error);
    document.getElementById("status").textContent = document.getElementById("found").textContent =
      "字库加载失败。当前输入已保留，请重开网页。";
  }
}
