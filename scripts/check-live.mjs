import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const site = new URL(process.env.PAGES_URL);
assert.equal(site.protocol, "https:");
if (!site.pathname.endsWith("/")) site.pathname += "/";
const checks = [
  "index.html", "app.js", "chat-data.js", "full-data.js", "data.js", "fonts.css",
  "fonts/project-reviewed.ttf", "local-bundle.js", "article-pdf.js", "site.css",
  "display-data.js","strict-fonts.css","strict-private.css","four-components.css",
  "fonts/strict-han.ttf","fonts/strict-han-extra.ttf","fonts/strict-plangothic.ttf",
  "fonts/strict-private-apl.ttf","fonts/four-components.ttf","fonts/reading.woff","fonts/zhan.ttf",
  "honoka-replayed.css","fonts/honoka-replayed.ttf","reference/000.png","reference/013.png","reference/812.png"
];
const sha256 = data => createHash("sha256").update(data).digest("hex");
const expected = await Promise.all(checks.map(async name => {
  return [name, sha256(await readFile(new URL("../docs/" + name, import.meta.url)))];
}));

async function verify(retry) {
  await Promise.all(expected.map(async ([name, hash]) => {
    const address = new URL(name, site);
    address.searchParams.set("release", process.env.GITHUB_SHA);
    address.searchParams.set("attempt", String(retry));
    const response = await fetch(address, {signal:AbortSignal.timeout(15000)});
    assert.equal(response.status, 200, name);
    const actual = sha256(Buffer.from(await response.arrayBuffer()));
    assert.equal(actual, hash, "部署内容与本次提交不符 " + name);
  }));
}

for (let attempt = 0; ; attempt++) {
  try {
    await verify(attempt);
    console.log("已核对线上入口、字表、脚本和公开字库，共 " + checks.length + " 项资源。");
    break;
  } catch (error) {
    if (attempt === 7) throw error;
    await sleep(5000);
  }
}
