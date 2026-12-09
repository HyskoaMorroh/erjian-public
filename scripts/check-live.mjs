import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const site = new URL(process.env.PAGES_URL);
assert.equal(site.protocol, "https:");
if (!site.pathname.endsWith("/")) site.pathname += "/";
const docs = new URL("../docs/",import.meta.url);
const checks = (await readdir(docs,{recursive:true})).map(name=>name.replaceAll("\\","/"))
  .filter(name=>/\.(?:html|js|css|ttf|woff2?|png|txt)$/.test(name)).sort();
const sha256 = data => createHash("sha256").update(data).digest("hex");
const expected = await Promise.all(checks.map(async name => {
  return [name, sha256(await readFile(new URL("../docs/" + name, import.meta.url)))];
}));

async function verify(name, hash, retry) {
    const address = new URL(name, site);
    address.searchParams.set("release", process.env.GITHUB_SHA);
    address.searchParams.set("attempt", String(retry));
    const response = await fetch(address, {signal:AbortSignal.timeout(60000)});
    assert.equal(response.status, 200, name);
    const actual = sha256(Buffer.from(await response.arrayBuffer()));
    assert.equal(actual, hash, "部署内容与本次提交不符 " + name);
}

let pending = expected;
for (let attempt = 0; pending.length; attempt++) {
  const failed = [];
  for (let i=0;i<pending.length;i+=8) {
    await Promise.all(pending.slice(i,i+8).map(async ([name,hash])=>{
      try { await verify(name,hash,attempt); }
      catch (error) {
        if (attempt === 7) throw error;
        failed.push([name,hash]);
      }
    }));
  }
  pending = failed;
  if (pending.length) await sleep(5000);
}
console.log("已核对线上网页、字表、字体、图版和许可，共 " + checks.length + " 项资源。");
