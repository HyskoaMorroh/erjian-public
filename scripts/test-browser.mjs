import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright";

const docs = fileURLToPath(new URL("../docs", import.meta.url));
const deployedPage = process.env.PAGES_URL ? new URL(process.env.PAGES_URL) : null;
const base = deployedPage ? deployedPage.pathname.replace(/\/?$/, "/") : "/erjian-public/";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".png": "image/png",
};
let fontLoaderFixture;
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    if (pathname === "/favicon.ico") {
      response.writeHead(204).end();
      return;
    }
    if (!pathname.startsWith(base)) {
      response.writeHead(404).end();
      return;
    }
    const asset = resolve(docs, pathname.substring(base.length) || "index.html");
    if (!asset.startsWith(docs + sep)) {
      response.writeHead(404).end();
      return;
    }
    const bytes = fontLoaderFixture && pathname === base + "local-bundle.js" ? fontLoaderFixture : await readFile(asset);
    response.writeHead(200, { "Content-Type": types[extname(asset)] || "application/octet-stream" });
    response.end(bytes);
  } catch (error) {
    response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
});

function watch(page, origin) {
  const errors = [];
  const assets = new Map();
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("requestfailed", request => errors.push(request.url() + " " + request.failure()?.errorText));
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin !== origin || response.status() >= 400) {
      errors.push(response.status() + " " + response.url());
    }
    assets.set(url.pathname, response.status());
  });
  return { assets, errors };
}

async function statusMatches(page, selector, expression) {
  await page.waitForFunction(({ selector, source }) =>
    new RegExp(source).test(document.querySelector(selector).textContent), { selector, source: expression.source });
}

async function getDownload(page, selector) {
  const downloading = page.waitForEvent("download");
  await page.locator(selector).click();
  const download = await downloading;
  assert.equal(await download.failure(), null);
  return { filename: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

function assertPdf(pdf, label, text) {
  assert(pdf.filename.includes(label) && pdf.filename.endsWith(".pdf"), pdf.filename);
  assert.equal(pdf.bytes.subarray(0, 8).toString("ascii"), "%PDF-1.7");
  const content = pdf.bytes.toString("latin1");
  assert.match(content, /\/PageArt/);
  assert.match(content, /\/ToUnicode /);
  assert.match(content, /%%EOF\s*$/);
  const mappings = [...content.matchAll(/beginbfchar\r?\n([\s\S]+?)\r?\nendbfchar/g)];
  assert(mappings.length > 0);
  const decoded = mappings.flatMap(section =>
    [...section[1].matchAll(/<[0-9A-F]{2}> <([0-9A-F]+)>/gi)].map(match =>
      Buffer.from(match[1], "hex").swap16().toString("utf16le")));
  const graphemes = Array.from(new Intl.Segmenter("zh",{granularity:"grapheme"}).segment(text),s=>s.segment);
  assert.deepEqual(decoded, [...new Set(graphemes)]);
  const rendered = [];
  for (const [,body] of content.matchAll(/\bBT 3 Tr\n([\s\S]*?)\nET\b/g)) {
    let face = null;
    for (const op of body.matchAll(/\/U(\d+) [\d.]+ Tf|\[([^\]]*)\] TJ/g)) {
      if (op[1] !== undefined) { face = Number(op[1]); continue; }
      assert.notEqual(face,null);
      for (const [,hex] of op[2].matchAll(/<([\da-f]{2})>/gi)) {
        const glyph = decoded[face*255+Number.parseInt(hex,16)-1];
        assert(glyph,'PDF 文字引用了未映射字形');
        rendered.push(glyph);
      }
    }
  }
  assert.equal(rendered.join(''),text,'PDF 正文顺序与重复字');
  const raster = [...content.matchAll(/\/Subtype \/Image \/Width (\d+) \/Height (\d+)/g)];
  const placed = [...content.matchAll(/q ([\d.]+) 0 0 ([\d.]+) [-.\d]+ [-.\d]+ cm \/PageArt Do/g)];
  assert(raster.length>0 && raster.length===placed.length);
  for (const [i,page] of raster.entries()) {
    for (const axis of [1,2]) assert(Math.abs(72*page[axis]/placed[i][axis]-300)<0.1,'PDF 页图须为 300 dpi');
  }
}

async function actualHighFace(context, page) {
  const client = await context.newCDPSession(page);
  try {
    await client.send("DOM.enable");
    await client.send("CSS.enable");
    const { root } = await client.send("DOM.getDocument");
    const { nodeId } = await client.send("DOM.querySelector", { nodeId: root.nodeId,
      selector: "#matches article p .glyph" });
    assert(nodeId, "高的整字转换结果必须含真实显示用字");
    const { fonts } = await client.send("CSS.getPlatformFontsForNode", { nodeId });
    assert(fonts.some(font => font.isCustomFont && font.familyName === "Erjian Open Exact" && font.glyphCount === 1),
      "高 U+E13C 应由真实开放字体绘制，实际显示字体 " + JSON.stringify(fonts));
  } finally {
    await client.detach();
  }
}

async function checkPiaoLookup(context, page) {
  await page.locator("#query").fill("票");
  const card = page.locator("#matches article").filter({ has: page.locator("h3", { hasText: /票.*整字/ }) });
  const selector = "p .glyph, ol .glyph";
  assert.deepEqual(await card.locator(selector).allTextContents(), Array(3).fill("\uE136"));
  const marker = "data-test-piao";
  await card.evaluate((element, name) => element.setAttribute(name, ""), marker);
  await page.evaluate(() => document.fonts.ready);
  const client = await context.newCDPSession(page);
  try {
    await client.send("DOM.enable");
    await client.send("CSS.enable");
    const { root } = await client.send("DOM.getDocument", { depth: 0 });
    const { nodeIds } = await client.send("DOM.querySelectorAll", {
      nodeId: root.nodeId,
      selector: `[${marker}] :is(${selector})`,
    });
    assert.equal(nodeIds.length, 3);
    for (const nodeId of nodeIds) {
      const { fonts } = await client.send("CSS.getPlatformFontsForNode", { nodeId });
      assert(fonts.some(font => font.isCustomFont && font.familyName === "Erjian Open Exact" && font.glyphCount === 1),
        "票 U+E136 的文章采用形和两条分源采用形均须由随仓字体绘制 " + JSON.stringify(fonts));
    }
  } finally {
    await client.detach();
    await card.evaluate((element, name) => element.removeAttribute(name), marker);
  }
}

async function checkPublishedProjectFont(context, page) {
  const tokens = await page.evaluate(async () => {
    const probe = document.createElement("div");
    probe.id = "ci-font-coverage";
    probe.setAttribute("aria-hidden", "true");
    const forms = [
      ...Object.entries(ErjianPublicFullText.defaults).map(([ch,pair])=>ErjianDisplay.defaults[ch]??pair),
      ...ErjianPublicFullText.rows.flatMap((row,i)=>row.sources.map((source,j)=>ErjianDisplay.sources[i+"/"+j]??source.glyph))
    ];
    const tokens = Array.from(new Set(forms.map(pair=>pair[1]).filter(token=>token && /[\uE000-\uF8FF]/u.test(token))));
    for (const token of tokens) {
      const glyph = document.createElement("span");
      glyph.className = "glyph";
      glyph.textContent = token;
      probe.append(glyph);
    }
    document.body.append(probe);
    await document.fonts.ready;
    return tokens.map(token=>"U+"+token.codePointAt(0).toString(16).toUpperCase());
  });
  const client = await context.newCDPSession(page);
  try {
    await client.send("DOM.enable");
    await client.send("CSS.enable");
    const {root} = await client.send("DOM.getDocument", {depth:0});
    const {nodeIds} = await client.send("DOM.querySelectorAll", {
      nodeId:root.nodeId, selector:"#ci-font-coverage .glyph"
    });
    assert.equal(nodeIds.length,tokens.length);
    for (const [i,nodeId] of nodeIds.entries()) {
      const {fonts} = await client.send("CSS.getPlatformFontsForNode", {nodeId});
      assert(fonts.some(font => font.isCustomFont && /^Erjian/.test(font.familyName) &&
        font.glyphCount === 1), tokens[i] + " did not draw from the deployed project face");
    }
  } finally {
    await client.detach();
    await page.locator("#ci-font-coverage").evaluate(probe=>probe.remove());
  }
  console.log("网页字体轮廓实际显示：" + tokens.length + " 个项目码位");
}

async function checkQualifiedStandardFonts(context, page) {
  const tokens = await page.evaluate(async () => {
    const box = document.createElement("div");
    box.id = "standard-font-probe";
    const unique = new Map();
    for (const row of [...Object.values(ErjianChatQualifications.defaults), ...Object.values(ErjianChatQualifications.sources)]) {
      unique.set(row.font + "|" + row.text, row);
    }
    for (const [key, row] of unique) {
      const span = document.createElement("span");
      span.className = "glyph face-" + row.font;
      span.textContent = row.text;
      box.append(span);
      const reference = document.createElement("span");
      reference.textContent = row.text;
      const strict = "EJ-strict-"+row.font;
      reference.style.fontFamily = Array.from(document.fonts).some(face=>face.family===strict)
        ? strict : "EJ-"+row.font;
      box.append(reference);
    }
    document.body.append(box);
    await Promise.all(Array.from(box.querySelectorAll("span[style]"),span=>document.fonts.load("32px "+span.style.fontFamily,span.textContent)));
    await document.fonts.ready;
    return Array.from(unique.keys());
  });
  const client = await context.newCDPSession(page);
  try {
    await client.send("DOM.enable");
    await client.send("CSS.enable");
    const {root} = await client.send("DOM.getDocument");
    const {nodeIds} = await client.send("DOM.querySelectorAll",{nodeId:root.nodeId,selector:"#standard-font-probe span"});
    assert.equal(nodeIds.length,2*tokens.length);
    for (const [i,token] of tokens.entries()) {
      const {fonts} = await client.send("CSS.getPlatformFontsForNode",{nodeId:nodeIds[2*i]});
      const {fonts:expected} = await client.send("CSS.getPlatformFontsForNode",{nodeId:nodeIds[2*i+1]});
      assert.deepEqual(fonts,expected,token+" 查询字面须使用对应核准字体");
      assert(fonts.length && fonts.every(font => font.isCustomFont), tokens[i] + " used a system fallback " + JSON.stringify(fonts));
      assert.equal(fonts.reduce((n,font)=>n+font.glyphCount,0),1,tokens[i]);
    }
  } finally {
    await client.detach();
    await page.locator("#standard-font-probe").evaluate(el=>el.remove());
  }
  console.log("核准标准字真实网页字体：" + tokens.length + " 个字符与字体组合");
}

async function checkArticleFaces(page) {
  const result = await page.evaluate(async () => {
    const stack = getComputedStyle(document.querySelector("#result")).fontFamily;
    const families = new Set(Array.from(document.fonts,f=>f.family));
    const expected = new Map();
    for (const item of Object.values(ErjianChatQualifications.defaults)) {
      const strict = "EJ-strict-"+item.font;
      expected.set(item.text, families.has(strict) ? strict : "EJ-"+item.font);
    }
    for (const [token,family] of [
      ["\uE293","EJ-multi-root"],["\uE30D","EJ-zhi-meng-ji"],
      ...["贸","镏","遛","熘","馏","蹓","溜"].map(ch=>[(ErjianDisplay.defaults[ch]??ErjianPublicFullText.defaults[ch])[0],"EJ-liu-rising"]),
      ["\uE170","EJ-fu-spacing"],["\uE08B","EJ-zhan"]
    ]) expected.set(token,family);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 144;
    const ctx = canvas.getContext("2d",{willReadFrequently:true});
    const sample = (text,font) => {
      ctx.clearRect(0,0,144,144);
      ctx.font = "100px "+font;
      ctx.fillText(text,8,112);
      return new Uint32Array(ctx.getImageData(0,0,144,144).data.buffer);
    };
    await Promise.all(Array.from(expected,([ch,family])=>document.fonts.load('100px "'+family+'"',ch)));
    await document.fonts.load('100px '+stack,Array.from(expected.keys()).join(''));
    const wrong = [];
    for(const [ch,family] of expected) {
      const reference = sample(ch,family);
      const actual = sample(ch,stack);
      if (!reference.some(pixel=>pixel!==0) || !reference.every((pixel,i)=>pixel===actual[i])) {
        wrong.push({ch,code:ch.codePointAt(0).toString(16),family});
      }
    }
    return {count:expected.size,wrong};
  });
  assert.deepEqual(result.wrong,[],"正文与 PDF 的字形须命中核准字面及本次修正的项目字面");
  console.log("正文与 PDF 字体轮廓比对："+result.count+" 个字面");
}

async function verifyStartup(browser, origin) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let releaseData;
  const delayed = new Promise(resolve => { releaseData = resolve; });
  try {
    await page.addInitScript(() => {
      delete Element.prototype.replaceChildren;
      delete Object.hasOwn;
    });
    await page.route(url => url.pathname.endsWith("/data.js"), async route => {
      await delayed;
      await route.continue();
    });
    await page.goto(origin + base, {waitUntil:"commit"});
    const query = page.locator("#query");
    const source = page.locator("#source");
    await query.fill("雷");
    await source.fill("雷，畄。\n");
    assert.equal(await page.getByRole("button", {name:"查字", exact:true}).isDisabled(), true, "字库就绪前禁用查字");
    assert.equal(await page.locator("#run").isDisabled(), true, "字库就绪前禁用转换");
    await statusMatches(page, "#found", /正在加载/);
    await query.press("Enter");
    assert.equal(page.url(), origin + base, "加载时回车不得离开当前页面");
    releaseData();
    await statusMatches(page, "#found", /找到 1 条/);
    assert.equal(await query.inputValue(), "雷");
    assert.equal(await source.inputValue(), "雷，畄。\n");
    assert.equal(await page.locator("#matches article p .glyph").textContent(), "\uE2F7");
    await page.locator("#run").click();
    assert.equal(await page.locator("#result").textContent(), "\uE2F7，畄。\n");
    await page.locator("#mode").selectOption("standard");
    if (!await page.locator("#copy").isEnabled()) await page.locator("#run").click();
    assert.equal(await page.locator("#result").textContent(), "雷，畄。\n");
    assert.deepEqual(errors, []);
  } finally {
    releaseData();
    await page.close();
  }
}

async function verifyStartupRetry(browser, origin) {
  for (const asset of ["data.js", "app.js", "lookup-encoding.js", "local-bundle.js", "article-pdf.js", "document-text.js"]) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    let fail = true;
    try {
      await page.route(url => url.pathname.endsWith("/" + asset), route => fail
        ? route.fulfill({status:503, contentType:"text/plain", body:""}) : route.continue());
      await page.goto(origin + base);
      await statusMatches(page, "#status", new RegExp("加载失败.*" + asset));
      await statusMatches(page, "#found", /加载失败/);
      assert.equal(await page.locator("#run").isDisabled(), true);
      await page.locator("#source").fill("雷，留。");
      await page.locator("#query").fill("U+96F7");
      const retry = page.locator("#lookup [data-retry-load]");
      await retry.click();
      await statusMatches(page, "#found", /重试失败/);
      fail = false;
      await retry.click();
      await statusMatches(page, "#found", /找到 1 条/);
      assert.equal(await page.locator("#query").inputValue(), "U+96F7");
      assert.equal(await page.locator("#source").inputValue(), "雷，留。");
      assert.equal(await retry.isVisible(), false);
      await page.locator("#run").click();
      assert.equal(await page.locator("#result").textContent(), "\uE2F7，畄。");
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
  const page = await browser.newPage();
  try {
    await page.route(url => url.pathname.endsWith("/startup.js"), route => route.abort());
    await page.goto(origin + base);
    await page.locator("#query").fill("雷");
    await statusMatches(page, "#found", /找到 1 条/);
    await page.locator("#source").fill("雷");
    await page.locator("#run").click();
    assert.equal(await page.locator("#result").textContent(), "\uE2F7");
  } finally {
    await page.close();
  }
  console.log("启动回归通过：慢字库、旧浏览器接口、脚本失败、再次重试、输入保留和启动脚本缺失");
}

async function verifyDirectFile(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(pathToFileURL(resolve(docs, "index.html")).href);
    assert.equal(await page.locator("#run").isDisabled(), false);
    await page.locator("#query").fill("雷");
    await statusMatches(page, "#found", /找到 1 条/);
    await page.locator("#source").fill("雷");
    await page.locator("#run").click();
    assert.equal(await page.locator("#result").textContent(), "\uE2F7");
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
  console.log("直接打开 index.html 通过：查字和转换");
}

async function verifyDesktop(browser, origin) {
  const context = await browser.newContext({ acceptDownloads: true, permissions:["clipboard-read","clipboard-write"] });
  try {
    const page = await context.newPage();
    const observations = watch(page, origin);
    assert.equal(await page.goto(origin + base).then(response => response.status()), 200);
    const icon = await page.locator('link[rel="icon"]').getAttribute("href");
    assert.equal(icon, "favicon.png");
    const iconResponse = await page.request.get(new URL(icon, origin + base).href);
    assert.equal(iconResponse.status(), 200);
    assert.match(iconResponse.headers()["content-type"], /^image\/png/);
    const mode = page.locator("#mode");
    const result = page.locator("#result");
    assert.equal(await mode.inputValue(), "full");
    assert.equal(await page.locator("#bundle-file").count(), 0);
    const counts = await page.evaluate(()=>({
      standard:Object.keys(ErjianChatMapping).length,body:ErjianPublicData.defaults,
      standardConversions:Object.entries(ErjianChatMapping).filter(([original, token]) => original !== token).length,
      roles:ErjianPublicData.roles,sources:ErjianPublicData.sources,
    }));
    assert((await page.locator("#coverage").innerText()).includes(counts.standard+" 条标准码映射"));
    assert((await page.locator("#coverage").innerText()).includes(counts.body+" 条完整正文映射"));
    const probes = [["𠀀","Jigmo"],["㝉","Erjian Strict Han"],["\uE19C","Erjian"]];
    const client = await context.newCDPSession(page);
    try {
      await client.send("DOM.enable");
      await client.send("CSS.enable");
      for (const [token,family] of probes) {
        const display = await page.evaluate(async t => {
          const box=document.createElement("span");
          box.id="face-probe";box.className="glyph";box.textContent=t;
          document.body.append(box);
          const matching = Array.from(document.fonts).filter(face=>face.family.startsWith("EJ-"));
          await Promise.allSettled(matching.filter(face=>face.family==="EJ-rare" || face.family==="EJ-rain-dish" || face.family==="EJ-article-han").map(face=>document.fonts.load('32px "'+face.family+'"',t)));
          await document.fonts.ready;
          return box.getBoundingClientRect().width;
        },token);
        assert(display>0);
        const {root} = await client.send("DOM.getDocument");
        const {nodeId} = await client.send("DOM.querySelector",{nodeId:root.nodeId,selector:"#face-probe"});
        const {fonts} = await client.send("CSS.getPlatformFontsForNode",{nodeId});
        assert(fonts.some(face=>face.isCustomFont && face.glyphCount>0 &&
          (face.familyName.includes(family) || (family==="Jigmo" && face.familyName.startsWith("Erjian Reading")))),token+" "+JSON.stringify(fonts));
        await page.locator("#face-probe").evaluate(el=>el.remove());
      }
    } finally { await client.detach(); }

    await page.locator("#run").click();
    await statusMatches(page, "#status", /请输入/);
    await page.locator("#example").click();
    await statusMatches(page, "#status", /已转换/);
    assert.match(await page.locator("#source").inputValue(), /高.*姨.*展/);
    assert.match(await result.textContent(), /\uE13C/);

    const query = page.locator("#query");
    for (const [original, expected] of [["慆", "U+EAF0"], ["韬", "U+EB2B"]]) {
      await query.fill(original);
      const card = page.locator("#matches article").first();
      assert.match(await card.innerText(), /1981年修订稿第8页第12条/);
      assert.match(await card.innerText(), /保留爫、将臼改为日/);
      assert((await card.innerText()).includes(expected));
    }
    for (const [original, ref] of [["懈", "547"], ["蟹", "548"]]) {
      await query.fill(original);
      const card = page.locator("#matches article").first();
      assert.match(await card.innerText(), /原印已简左角，右部仍保留刀、牛/);
      assert.match(await card.innerText(), /将刀、牛改为羊/);
      const figure = card.locator("img.reference-card");
      assert.equal(await figure.getAttribute("src"), "reference/" + ref + ".png");
      await figure.evaluate(img => img.decode());
      assert.equal(await figure.evaluate(img => img.naturalWidth), 635);
    }

    for (const value of ["山","u+5c71"]) {
      await query.fill(value);
      const reference = page.locator('#matches [data-union-original="山"]');
      assert.match(await reference.innerText(), /GB.T 2312-1980 区位码 4129/);
      assert.match(await reference.innerText(), /《通用规范汉字表》第39号/);
      await reference.getByRole("button",{name:"复制原字"}).click();
      assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"山");
    }
    await query.fill("嫄");
    const yuanCard = page.locator("#matches article").filter({has:page.locator("h3",{hasText:/嫄.*整字/})});
    assert.equal(await yuanCard.count(),1);
    assert.match(await yuanCard.innerText(),/妧.*U\+59A7/);
    assert.match(await yuanCard.innerText(),/撤销本条类推/);
    assert.match(await yuanCard.innerText(),/保留嫄原字/);
    assert.equal(await yuanCard.locator("p .glyph").textContent(),"嫄");
    await page.locator("#source").fill("嫄");
    await mode.selectOption("full");
    await page.locator("#run").click();
    assert.equal(await result.textContent(),"嫄");
    await mode.selectOption("standard");
    await page.locator("#run").click();
    assert.equal(await result.textContent(),"嫄");

    await query.fill("高");
    await statusMatches(page, "#found", /找到/);
    const high = page.locator("#matches article").filter({ has: page.locator("h3", { hasText: /高.*整字/ }) });
    assert.equal(await high.count(), 1);
    const highGlyph = high.locator("p .glyph");
    assert.equal(await highGlyph.textContent(), "\uE13C");
    assert.match(await high.innerText(), /U\+E13C/);
    await page.evaluate(() => document.fonts.ready);
    await actualHighFace(context, page);
    await checkPublishedProjectFont(context, page);
    await checkQualifiedStandardFonts(context, page);
    await checkArticleFaces(page);
    const pastedFaces = await page.evaluate(async () => {
      const sample = "奘\u{E0102}\uE2AD\uE9A1\uEB3A";
      const canvas = document.createElement("canvas");
      canvas.width = 290;
      canvas.height = 76;
      const ctx = canvas.getContext("2d", {willReadFrequently:true});
      const rows = [];
      for (const selector of ["#result", "#source", "#query"]) {
        const font = "54px " + getComputedStyle(document.querySelector(selector)).fontFamily;
        await document.fonts.load(font, sample);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = font;
        ctx.fillText(sample, 8, 58);
        rows.push(canvas.toDataURL());
      }
      return rows;
    });
    assert.equal(pastedFaces[1], pastedFaces[0], "粘贴到文章输入框应保留登记异体和项目字");
    assert.equal(pastedFaces[2], pastedFaces[0], "粘贴到查字框应保留登记异体和项目字");
    assert.deepEqual(await high.locator("ol .glyph").allTextContents(), ["\uE13C", "\uE13C"]);
    const highComponent = page.locator("#matches article").filter({has:page.locator("h3",{hasText:/高.*偏旁/})});
    const highOriginal = await high.locator("h3 + .glyph-encoding").innerText();
    assert.match(highOriginal, /GB\/T 2312-1980 区位码 2463/);
    assert.match(highOriginal, /GB\/T 2312 交换码 38 5F.*EUC-CN B8 DF/);
    assert.match(highOriginal, /GBK B8 DF.*GB 18030-2022 B8 DF/);
    assert.match(highOriginal, /Unicode CJK 基本区 U\+4E00–U\+9FFF/);
    assert.match(await high.locator("p .glyph-encoding").innerText(), /私用区.*自造编号 E13C/);
    assert.equal(await high.locator("ol .glyph-encoding").filter({hasText:"自造编号 E13C"}).count(), 2);
    assert.match(await highComponent.locator("ol .glyph-encoding").innerText(), /私用区.*自造编号 E15A/);
    assert.equal(await highComponent.locator("ol .glyph").textContent(), "\uE15A");
    assert.match(await highComponent.innerText(), /U\+E15A/);
    assert.match(await high.locator("ol li").first().innerText(), /采用形/);
    assert.match(await high.locator("img.reference-card").getAttribute("alt"), /分源原印与采用形对照/);
    await checkPiaoLookup(context, page);
    for (const [original, adopted, printedPage, index] of [
      ["准", "\uEA40", 13, 1021], ["淮", "\uE1FB", 14, 673],
    ]) {
      await query.fill(original);
      const card = page.locator("#matches article").filter({has:page.locator("h3", {hasText:new RegExp(original+".*整字")})});
      assert.equal(await card.count(), 1);
      assert.equal(await card.locator("p .glyph").textContent(), adopted);
      assert.deepEqual(await card.locator("ol li .glyph").allTextContents(), [adopted]);
      assert.match(await card.locator("ol li").innerText(), new RegExp("第\\s*"+printedPage+"\\s*页"));
      const reference = card.locator("img.reference-card");
      assert.equal(await reference.getAttribute("src"), "reference/"+String(index).padStart(3,"0")+".png");
      await reference.evaluate(image => image.decode());
    }

    const lookupGroups = [
      ["懊", "第一表·不作简化偏旁的简化字"],
      ["鼻", "第一表·可做简化偏旁用的简化字"],
      ["捍", "第二表 › 1．同音代替字"],
      ["澳", "第二表 › 2．形声字"],
      ["臿", "第二表 › 3．特征字"],
      ["蠢", "第二表 › 4．轮廓字"],
      ["弟", "第二表 › 5．草书楷化字"],
      ["矮", "第二表 › 6．会意字"],
      ["割", "第二表 › 7．符号字"],
      ["敢", "第二表 › 8．简化偏旁 › （1）可作简化偏旁用的简化字"],
      ["爿", "第二表 › 8．简化偏旁 › （2）不能单独成字的简化偏旁"],
    ];
    for (const [character, category] of lookupGroups) {
      await query.fill(character);
      assert((await page.locator("#matches .classification").allTextContents()).includes(category), character);
    }
    await page.locator("#lookup-catalog summary").click();
    assert.equal(await page.locator("#lookup-first-table > li > button").count(), 2);
    assert.equal(await page.locator("#lookup-second-table > li > button").count(), 7);
    const components = page.locator("#lookup-second-table > li").last();
    assert.equal(await components.locator("strong").textContent(), "8、简化偏旁");
    assert.equal(await components.locator("ul > li > button").count(), 2);
    for (let i = 0; i < 2; i++) {
      await components.locator("button").nth(i).click();
      assert.equal(await components.locator("button").nth(i).getAttribute("aria-pressed"), "true");
      assert.equal(new Set(await page.locator("#matches .classification").allTextContents()).size, 1);
      assert((await page.locator("#matches .classification").first().textContent()).includes("8．简化偏旁"));
    }
    await query.fill("解");
    assert.equal(await page.getByText("转换：右部从1981稿，左角从汇总表；原印保留完整的角。").count(), 2);
    await query.fill("粤");
    assert.deepEqual(await page.locator("#matches article ol .glyph").allTextContents(), ["粤", "\uE804"]);
    await query.fill("籍");
    assert.deepEqual(await page.locator("#matches article ol .glyph").allTextContents(), ["\uE67F", "笈"]);
    assert.equal(await page.locator("#matches article").locator("p .glyph").textContent(), "\uE67F");

    await query.fill("聊");
    await statusMatches(page, "#found", /找到/);
    const liao = page.locator("#matches article").filter({has:page.locator("h3",{hasText:/聊.*整字/})});
    assert.equal(await liao.locator("p .glyph").textContent(), "\uE0C7");
    assert.equal(await liao.locator("ol .glyph").textContent(), "\uE0C7");
    await query.fill("U+E13C");
    await statusMatches(page, "#found", /找到/);
    await query.fill("无匹配测试abc");
    await statusMatches(page, "#found", /没有匹配/);
    assert.equal(await page.locator("#matches article").count(), 0);
    await query.fill("鬼");
    const gui = page.locator("#matches article").filter({has:page.locator("h3",{hasText:/鬼.*整字/})});
    assert.equal(await gui.locator("p .glyph").textContent(),"\uE310");
    assert.deepEqual(await gui.locator("ol .glyph").allTextContents(),["\uE310","\uE900","\uE900"]);
    await gui.locator("ol li").nth(1).locator("button").click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"\uE900");

    const article = page.locator("#source");
    await article.fill("留姨展");
    await mode.selectOption("standard");
    await page.locator("#run").click();
    await statusMatches(page, "#status", /已转换 2 处/);
    assert.equal(await result.textContent(), "畄𫰆展");
    await page.locator("#copy").click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"畄𫰆展");
    await query.fill("姨");
    await page.locator("#matches p button").first().click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"𫰆");
    const variants = await page.evaluate(()=>Object.entries(ErjianChatMapping).find(([,v])=>Array.from(v).length>1));
    assert(variants);
    await query.fill(variants[0]);
    await page.locator("#matches p button").first().click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),variants[1]);
    const probe = await page.evaluate(()=> {
      const range=document.createRange();
      range.selectNodeContents(document.querySelector("#matches p .glyph"));
      const select=getSelection();
      select.removeAllRanges();
      select.addRange(range);
      return select.toString();
    });
    assert.equal(probe,variants[1]);
    await page.keyboard.press("Control+c");
    await page.locator("#query").fill("");
    await page.locator("#query").focus();
    await page.keyboard.press("Control+v");
    assert.equal(await page.locator("#query").inputValue(),variants[1]);
    const standard = await getDownload(page, "#txt");
    assert.match(standard.filename, /仅标准字/);
    assert.equal(standard.bytes.toString("utf8"), "畄𫰆展");
    assertPdf(await getDownload(page, "#pdf"), "仅标准字", "畄𫰆展");

    await mode.selectOption("full");
    await page.locator("#run").click();
    await statusMatches(page, "#status", /已转换 3 处/);
    assert.equal(await result.textContent(), "畄𫰆\uE08B");
    assert.equal(await page.locator("#held").isVisible(),false);
    assert.equal(await page.locator("#pdf").textContent(), "下载高清 PDF");
    const full = await getDownload(page, "#txt");
    assert.match(full.filename, /完整简化/);
    assert.equal(full.bytes.toString("utf8"), "畄𫰆\uE08B");
    assertPdf(await getDownload(page, "#pdf"), "完整简化", "畄𫰆\uE08B");

    const directWhole = {"蹈":["𰸁",true],"稻":["𰨛",true],"源":["沅",true],"健":["伣",true],"键":["𰽢",true],"姨":["𫰆",true],"愿":["𫹵",true],"魏":["",false],"滔":["",false],"搯":["",false]};
    await article.fill(Object.keys(directWhole).join("|"));
    for (const modeName of ["full", "standard"]) {
      await mode.selectOption(modeName);
      await page.locator("#run").click();
      const expected = Object.entries(directWhole).map(([source, [target, standard]]) => modeName === "full" || standard ? target : source).join("|");
      assert.equal(await result.textContent(), expected);
    }
    const corpus = await page.evaluate(() => {
      const codes = Object.entries(ErjianPublicFullText.defaults).map(([ch,pair])=>[ch,ErjianDisplay.defaults[ch]??pair]);
      return {
        original:codes.map(([ch]) => ch).join("|"),
        full:codes.map(([,pair]) => pair[0]).join("|"),
        preview:codes.map(([ch,pair]) => pair[1] ?? ch).join("|"),
        previewText:codes.map(([ch,pair]) => pair[1] ? pair[0] : ch).join("|"),
        missing:codes.filter(([,pair])=>!pair[1]).length,
        chat:codes.map(([ch]) => ErjianChatMapping[ch] ?? ch).join("|"),
      };
    });
    await mode.selectOption("full");
    await page.locator("#source").fill(corpus.original);
    await page.locator("#run").click();
    const changedFull=corpus.original.split("|").filter((ch,i)=>ch!==corpus.full.split("|")[i]).length;
    assert.equal(changedFull,1235);
    await statusMatches(page, "#status", new RegExp("已转换 "+changedFull+" 处"));
    assert.equal(await result.textContent(), corpus.full);
    assert.equal(await result.locator('.reference-inline img').count(),corpus.missing);
    assert.equal((await getDownload(page, "#txt")).bytes.toString("utf8"), corpus.full);
    await page.locator("#copy").click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),corpus.full);
    const fullPdf = await getDownload(page, "#pdf");
    assertPdf(fullPdf,"完整简化",corpus.full);
    await mode.selectOption("standard");
    const changedStandard = corpus.original.split("|").filter((ch,i)=>ch!==corpus.chat.split("|")[i]).length;
    assert.equal(changedStandard,313);
    await statusMatches(page, "#status", new RegExp("已转换 "+changedStandard+" 处"));
    assert.equal((await getDownload(page, "#txt")).bytes.toString("utf8"), corpus.chat);
    await page.locator("#copy").click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),corpus.chat);
    assertPdf(await getDownload(page, "#pdf"),"仅标准字",corpus.chat);

    const lookupReview = await page.evaluate(async () => {
      const expected = new Map();
      for (const [i,row] of ErjianPublicData.rows.entries()) {
        if (!expected.has(row.original)) expected.set(row.original,[]);
        expected.get(row.original).push(i);
      }
      const toCode = text=>Array.from(text,ch=>"U+"+ch.codePointAt(0).toString(16).toUpperCase().padStart(4,"0")).join(" ");
      const checkEncoding = (label, token) => {
        const info = ErjianLookupEncoding[token];
        if (!label || !info) return false;
        const scope = info.scope.join(" · ");
        return label.firstElementChild?.textContent === (info.customId ? scope + " · 自造编号 " + info.customId : scope) &&
          label.lastElementChild?.textContent === info.bytes.map(([encoding, bytes]) => encoding + " " + bytes).join(" · ");
      };
      const check = (line,pair,original,q) => {
        const token=q?.text??pair[0];
        const visible=q?.text??pair[1]??token;
        const picture=line?.querySelector('.reference-inline img');
        if (!pair[1] && (!picture || !picture.complete || !picture.naturalWidth)) return false;
        if (q && picture) return false;
        return line?.querySelector("button")?.getAttribute("aria-label")==="复制 "+toCode(token) &&
          line.querySelector("code")?.textContent===toCode(token) &&
          (line.querySelector(".glyph")?.textContent??null)===(visible??null) &&
          checkEncoding(line.querySelector(".glyph-encoding"), token);
      };
      const field = document.getElementById("query");
      let roles = 0, sources = 0, pending = 0;
      for (const [original, indices] of expected) {
        field.value = original;
        field.dispatchEvent(new Event("input"));
        await Promise.all(Array.from(document.querySelectorAll("#matches img"),img=>img.decode()));
        const cards = Array.from(document.querySelectorAll("#matches article"))
          .filter(card => card.querySelector("h3 .glyph").textContent === original);
        const sourceCount = cards.reduce((total, card) => total + card.querySelectorAll("ol li").length, 0);
        if (cards.length !== indices.length) return {original,roles:cards.length};
        for (const [slot,i] of indices.entries()) {
          const row=ErjianPublicFullText.rows[i], card=cards[slot];
          if (!checkEncoding(card.querySelector("h3 + .glyph-encoding"), original)) return {original,encoding:i};
          if (row.default && !check(card.querySelector("p:not(.quiet)"),ErjianDisplay.defaults[original]??row.default,original,ErjianChatQualifications.defaults[original])) return {original,default:i};
          const lines=card.querySelectorAll("ol li");
          if (lines.length!==row.sources.length) return {original, sources:lines.length};
          for (const [j,s] of row.sources.entries()) {
            const key=i+"/"+j;
            const source=ErjianPublicData.rows[i].sources[j];
            if (source.adoptionPending) {
              pending++;
              const witness=lines[j]?.querySelector("img.pending-original");
              if (lines[j]?.querySelector("button") || !witness?.naturalWidth ||
                witness.getAttribute("src")!==source.originalImage ||
                !lines[j].textContent.includes(source.adoptionPending)) return {original,pending:key};
              continue;
            }
            if (!check(lines[j],ErjianDisplay.sources[key]??s.glyph,original,ErjianChatQualifications.sources[key])) return {original,key};
          }
        }
        roles += cards.length;
        sources += sourceCount;
      }
      return {roles, sources, pending};
    });
    const pendingSources = await page.evaluate(() => ErjianPublicData.rows.reduce((count, row) =>
      count + row.sources.filter(source => source.adoptionPending).length, 0));
    assert.deepEqual(lookupReview, {roles:counts.roles, sources:counts.sources, pending:pendingSources});

    const fixture = await page.evaluate(async () => {
      const input = new Uint8Array([2, 11, 5]).buffer;
      await ErjianLocalBundle.cache("put", input);
      const stored = await ErjianLocalBundle.cache("get");
      return Array.from(new Uint8Array(stored));
    });
    assert.deepEqual(fixture, [2, 11, 5]);
    await page.reload();
    await statusMatches(page, "#bundle-status", /字库文件与本版网页不匹配/);
    assert.equal(await page.locator("#clear-bundle").isVisible(), false);
    await page.evaluate(() => ErjianLocalBundle.cache("delete"));
    await page.reload();
    assert.equal(await page.evaluate(() => ErjianLocalBundle.cache("get")), undefined);
    assert.equal(await mode.inputValue(), "full");

    assert.equal(observations.assets.get(base + "chat-data.js"), 200);
    assert.equal(observations.assets.get(base + "full-data.js"), 200);
    assert.deepEqual(observations.errors, [], "桌面浏览器或资源错误");
    console.log("桌面浏览器通过：两模式全量 TXT、PDF 和剪贴板、IVS、"+counts.body+" 条正文、"+counts.standardConversions+" 条标准正文转换、"+counts.roles+" 个角色、"+counts.sources+" 条分源（其中 "+pendingSources+" 条采用形待核）、缓存恢复与清除");
  } finally {
    await context.close();
  }
}

async function verifyMobile(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    const observations = watch(page, origin);
    await page.goto(origin + base);
    assert.equal(await page.locator("#mode").inputValue(), "full");
    assert.equal(await page.locator("#bundle-file").count(), 0);
    await page.locator("#example").click();
    await statusMatches(page, "#status", /已转换/);
    assert.match(await page.locator("#result").textContent(), /\uE13C/);
    const width = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth,
    }));
    assert(width.content <= width.viewport, "移动页面横向溢出 " + JSON.stringify(width));
    assert.deepEqual(observations.errors, [], "移动浏览器或资源错误");
    console.log("360 像素移动端通过：默认完整、示例和布局");
  } finally {
    await context.close();
  }
}

async function verifyRestoredFont(browser, origin, current = false) {
  const context = await browser.newContext();
  try {
    const publicData = {};
    for (const file of ["data.js","full-data.js","display-data.js"]) {
      runInNewContext(await readFile(resolve(docs,file),"utf8"),publicData);
    }
    const loader = await readFile(resolve(docs,"local-bundle.js"),"utf8");
    const font = await readFile(resolve(docs,"fonts/project-reviewed.ttf"));
    const fontSha256 = createHash("sha256").update(font).digest("hex");
    const full = publicData.ErjianPublicFullText;
    const display = current ? publicData.ErjianDisplay : {defaults:{},sources:{}};
    // Use only public data and public font bytes for this cache fixture.
    const pairFor = ([value, display]) => [value, display ?? value];
    const catalog = JSON.stringify({
      format:"erjian-browser-bundle/1", engine:"20261201.1",
      font:{base64:font.toString("base64"),sha256:fontSha256},
      defaults:Object.fromEntries(Object.entries(full.defaults).map(([original, pair]) => [original, pairFor(display.defaults[original] ?? pair)])),
      rows:publicData.ErjianPublicData.rows.map((row,i) => ({
        original:row.original, role:row.role,
        default:row.default ? pairFor(display.defaults[row.original] ?? full.rows[i].default) : null,
        sources:row.sources.map((source,j) => ({
          key:source.key, page:source.page, glyph:pairFor(display.sources[i+"/"+j] ?? full.rows[i].sources[j].glyph),
        })),
      })),
    });
    const digest = createHash("sha256").update(catalog).digest("hex");
    const pinName=current ? "currentBundle" : "expectedBundle";
    fontLoaderFixture = loader.replace(new RegExp(pinName+' = "[a-f0-9]{64}"'), pinName+' = "' + digest + '"');
    assert.notEqual(fontLoaderFixture,loader);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror",error => errors.push(error.message));
    await page.goto(origin + base);
    await page.evaluate(data => ErjianLocalBundle.cache("put", new TextEncoder().encode(data).buffer), catalog);
    await page.reload();
    try {
      await page.waitForFunction(() => document.querySelector("#bundle-status").textContent.includes("完整字库已自动载入"), null, {timeout:8000});
    } catch (error) {
      const status = await page.locator("#bundle-status").innerText();
      throw new Error("自动载入缓存失败：" + status + ". 浏览器错误 " + errors.join(", "), {cause:error});
    }
    assert.equal(await page.locator("#mode").inputValue(), "full");
    assert.equal(await page.locator("#bundle-file").count(), 0);
    assert(await page.evaluate(() => Array.from(document.fonts).some(face => face.family === "ErjianCompleteLocal" && face.status === "loaded")));
    await page.locator("#query").fill("鬼");
    const sourceForms = await page.locator("#matches article").filter({has:page.locator("h3",{hasText:/鬼.*整字/})}).locator("ol .glyph").allTextContents();
    assert.deepEqual(sourceForms,["\uE310","\uE900","\uE900"],"旧本机缓存不得覆盖分源字形");
    await page.locator("#clear-bundle").click();
    await statusMatches(page, "#bundle-status", /完整字库已从此浏览器移除/);
    await page.reload();
    assert.equal(await page.evaluate(() => ErjianLocalBundle.cache("get")), undefined);
    assert.equal(await page.locator("#mode").inputValue(), "full");
    console.log("浏览器通过：从缓存自动加载完整字库以及移除后重新打开");
  } finally {
    await context.close();
    fontLoaderFixture = undefined;
  }
}


let browser;
try {
  if (!deployedPage) {
    server.listen(0,"127.0.0.1");
    await once(server,"listening");
  }
  const origin = deployedPage ? deployedPage.origin : "http://127.0.0.1:" + server.address().port;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;
  browser = await chromium.launch({ executablePath });
  if (!deployedPage) {
    await verifyStartup(browser, origin);
    await verifyStartupRetry(browser, origin);
    await verifyDirectFile(browser);
  }
  await verifyDesktop(browser, origin);
  await verifyMobile(browser, origin);
  if (!deployedPage) {
    await verifyRestoredFont(browser,origin);
    await verifyRestoredFont(browser,origin,true);
  }
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
