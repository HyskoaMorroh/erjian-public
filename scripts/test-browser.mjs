import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright";

const docs = fileURLToPath(new URL("../docs", import.meta.url));
const base = "/erjian-public/";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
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
  assert.deepEqual(decoded, [...new Set(text)]);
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

async function verifyDesktop(browser, origin) {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    const page = await context.newPage();
    const observations = watch(page, origin);
    assert.equal(await page.goto(origin + base).then(response => response.status()), 200);
    const mode = page.locator("#mode");
    const result = page.locator("#result");
    assert.equal(await mode.inputValue(), "full");
    assert.equal(await page.locator("#bundle-file").count(), 0);
    assert.match(await page.locator("#coverage").innerText(), /296 条标准码映射.*751 条完整正文映射/);

    await page.locator("#run").click();
    await statusMatches(page, "#status", /请输入/);
    await page.locator("#example").click();
    await statusMatches(page, "#status", /已转换/);
    assert.match(await page.locator("#source").inputValue(), /高.*姨.*展/);
    assert.match(await result.textContent(), /\uE13C/);

    const query = page.locator("#query");
    await query.fill("高");
    await statusMatches(page, "#found", /找到/);
    const high = page.locator("#matches article").filter({ has: page.locator("h3", { hasText: /高.*整字/ }) });
    assert.equal(await high.count(), 1);
    const highGlyph = high.locator("p .glyph");
    assert.equal(await highGlyph.textContent(), "\uE13C");
    assert.match(await high.innerText(), /U\+E13C/);
    await page.evaluate(() => document.fonts.ready);
    await actualHighFace(context, page);
    await query.fill("U+E13C");
    await statusMatches(page, "#found", /找到/);
    await query.fill("无匹配测试abc");
    await statusMatches(page, "#found", /没有匹配/);
    assert.equal(await page.locator("#matches article").count(), 0);

    const article = page.locator("#source");
    await article.fill("姨展");
    await mode.selectOption("standard");
    await page.locator("#run").click();
    await statusMatches(page, "#status", /已转换 1 处/);
    assert.equal(await result.textContent(), "𫰆展");
    const standard = await getDownload(page, "#txt");
    assert.match(standard.filename, /仅标准字/);
    assert.equal(standard.bytes.toString("utf8"), "𫰆展");
    assertPdf(await getDownload(page, "#pdf"), "仅标准字", "𫰆展");

    await mode.selectOption("full");
    await page.locator("#run").click();
    await statusMatches(page, "#status", /已转换 2 处.*预览中保留原字/);
    assert.equal(await result.textContent(), "𫰆展");
    assert.match(await page.locator("#held-count").innerText(), /预览保留原字 1 处/);
    assert.equal(await page.locator("#pdf").textContent(), "下载预览 PDF");
    const full = await getDownload(page, "#txt");
    assert.match(full.filename, /完整简化/);
    assert.equal(full.bytes.toString("utf8"), "𫰆\uE08B");
    assertPdf(await getDownload(page, "#pdf"), "字形预览", "𫰆展");

    const corpus = await page.evaluate(() => {
      const codes = Object.entries(ErjianPublicFullText.defaults);
      return {
        original:codes.map(([ch]) => ch).join("|"),
        full:codes.map(([,pair]) => pair[0]).join("|"),
        preview:codes.map(([ch,pair]) => pair[1] ?? ch).join("|"),
        chat:codes.map(([ch]) => ErjianChatMapping[ch] ?? ch).join("|"),
      };
    });
    await page.locator("#source").fill(corpus.original);
    await page.locator("#run").click();
    await statusMatches(page, "#status", /已转换 751 处/);
    assert.equal(await result.textContent(), corpus.preview);
    assert.equal((await getDownload(page, "#txt")).bytes.toString("utf8"), corpus.full);
    await mode.selectOption("standard");
    await statusMatches(page, "#status", /已转换 296 处/);
    assert.equal((await getDownload(page, "#txt")).bytes.toString("utf8"), corpus.chat);

    const lookupReview = await page.evaluate(() => {
      const expected = new Map();
      for (const row of ErjianPublicData.rows) {
        const item = expected.get(row.original) ?? { roles:0, sources:0 };
        item.roles++;
        item.sources += row.sources.length;
        expected.set(row.original, item);
      }
      const field = document.getElementById("query");
      let roles = 0, sources = 0;
      for (const [original, count] of expected) {
        field.value = original;
        field.dispatchEvent(new Event("input"));
        const cards = Array.from(document.querySelectorAll("#matches article"))
          .filter(card => card.querySelector("h3 .glyph").textContent === original);
        const sourceCount = cards.reduce((total, card) => total + card.querySelectorAll("ol li").length, 0);
        if (cards.length !== count.roles || sourceCount !== count.sources) return {original, roles:cards.length, sources:sourceCount};
        roles += cards.length;
        sources += sourceCount;
      }
      return {roles, sources};
    });
    assert.deepEqual(lookupReview, {roles:813, sources:916});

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
    console.log("桌面浏览器通过：首次完整、示例、高字形、两模式 TXT 与 PDF、751／296 条正文、813 个角色及 916 条分源、无效缓存与清除");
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

async function verifyRestoredFont(browser, origin) {
  const context = await browser.newContext();
  try {
    const publicData = {};
    for (const file of ["data.js","full-data.js"]) {
      runInNewContext(await readFile(resolve(docs,file),"utf8"),publicData);
    }
    const loader = await readFile(resolve(docs,"local-bundle.js"),"utf8");
    const font = await readFile(resolve(docs,"fonts/project-reviewed.ttf"));
    const fontSha256 = createHash("sha256").update(font).digest("hex");
    const full = publicData.ErjianPublicFullText;
    // Use only public data and public font bytes for this cache fixture.
    const pairFor = ([value, display]) => [value, display ?? value];
    const catalog = JSON.stringify({
      format:"erjian-browser-bundle/1", engine:"20261201.1",
      font:{base64:font.toString("base64"),sha256:fontSha256},
      defaults:Object.fromEntries(Object.entries(full.defaults).map(([original, pair]) => [original, pairFor(pair)])),
      rows:publicData.ErjianPublicData.rows.map((row,i) => ({
        original:row.original, role:row.role,
        default:row.default ? pairFor(full.rows[i].default) : null,
        sources:row.sources.map((source,j) => ({
          key:source.key, page:source.page, glyph:pairFor(full.rows[i].sources[j].glyph),
        })),
      })),
    });
    const digest = createHash("sha256").update(catalog).digest("hex");
    fontLoaderFixture = loader.replace(/expectedBundle = "[a-f0-9]{64}"/, 'expectedBundle = "' + digest + '"');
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
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;
  browser = await chromium.launch({ executablePath });
  await verifyDesktop(browser, origin);
  await verifyMobile(browser, origin);
  await verifyRestoredFont(browser, origin);
} finally {
  await browser?.close();
  server.close();
}
