import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const docs = path.join(root, 'docs');
const files = [
  '.gitignore', '.gitattributes', '.github/workflows/pages.yml', 'README.md', 'package.json', 'package-lock.json',
  'scripts/check-public.mjs', 'scripts/test-browser.mjs', 'scripts/check-live.mjs',
  'docs/display-data.js','docs/strict-fonts.css','docs/strict-private.css',
  'docs/four-components.css','docs/fonts/four-components.ttf','docs/font-licenses/four-components-notice.txt',
  'docs/honoka-replayed.css','docs/fonts/honoka-replayed.ttf','docs/font-licenses/honoka-notice.txt','docs/font-licenses/honoka-CC-BY-4.0.txt',
  'docs/fonts/reading.woff','docs/fonts/zhan.ttf','docs/fonts/strict-han.ttf','docs/fonts/strict-han-extra.ttf',
  'docs/fonts/strict-plangothic.ttf','docs/fonts/strict-private-apl.ttf',
  'docs/font-licenses/plangothic.txt','docs/font-licenses/strict-private-notice.txt',
  ...Array.from({length:813},(_,i)=>'docs/reference/'+String(i).padStart(3,'0')+'.png'),
  'docs/.nojekyll', 'docs/index.html', 'docs/credits.html', 'docs/fonts.css', 'docs/site.css',
  'docs/data.js', 'docs/chat-data.js', 'docs/full-data.js', 'docs/local-bundle.js', 'docs/app.js', 'docs/article-modes.js', 'docs/article-pdf.js', 'docs/document-text.js',
  'docs/fonts/project-reviewed.ttf', 'docs/fonts/kui-reviewed.ttf', 'docs/fonts/han-reviewed.ttf', 'docs/fonts/han-extra-reviewed.ttf', 'docs/fonts/ipa.ttf', 'docs/fonts/jigmo.ttf',
  'docs/font-licenses/project-apl.txt', 'docs/font-licenses/project-notice.txt', 'docs/font-licenses/han.txt', 'docs/font-licenses/han-extra.txt', 'docs/font-licenses/ipa.txt', 'docs/font-licenses/jigmo.txt'
].sort();

function walk(folder, rel = '') {
  return fs.readdirSync(folder, {withFileTypes:true}).flatMap(entry => {
    const where = path.posix.join(rel,entry.name);
    if (where === '.git' || where === 'node_modules') return [];
    assert(!entry.isSymbolicLink(), 'Symbolic link in package ' + where);
    return entry.isDirectory() ? walk(path.join(folder,entry.name),where) : [where];
  });
}
assert.deepEqual(walk(root).sort(),files,'只允许发布清单中的文件');

const hasPrivate = /[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u;
const risk = [
  /[A-Z]:\\{1,2}(?:Users|Documents|output)\\|(?:file:\/\/|\/Users\/|\/home\/)/i,
  /\b(?:gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|sk-(?:proj-)?[\w-]{20,})\b/,
  /-----BEGIN (?:.*?)PRIVATE KEY-----/
];
const assets = [];
for (const name of files.filter(name => !/\.(?:ttf|woff|png)$/.test(name) && !name.startsWith('docs/font-licenses/'))) {
  const contents = fs.readFileSync(path.join(root,name),'utf8');
  if (name !== 'scripts/check-public.mjs') assert(risk.every(pattern => !pattern.test(contents)), '敏感内容 '+name);
  if (name.endsWith('.js')) new vm.Script(contents,{filename:name});
  if (name.endsWith('.html')) {
    for (const [,link] of contents.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^https:\/\//.test(link) || link.startsWith('#') || link === './') continue;
      assets.push(link.split(/[?#]/)[0]);
    }
  }
}
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(docs,'data.js'),'utf8'),context);
const data = context.ErjianPublicData;
vm.runInContext(fs.readFileSync(path.join(docs,'full-data.js'),'utf8'),context);
const full = context.ErjianPublicFullText;
assert.equal(Object.keys(full.defaults).length,data.defaults);
assert.equal(full.rows.length,data.roles);
assert.equal(full.defaults['高'][1],String.fromCodePoint(0xe13c));
assert.equal(full.defaults['姨'][0],String.fromCodePoint(0x2bc06));
const publicPoints = new Set(full.projectFont.codepoints);
const toCode = token => Array.from(token,ch=>'U+'+ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')).join(' ');
assert.equal(publicPoints.size,87);
const checkPair = pair => {
  assert(Array.isArray(pair) && pair.length===2 && typeof pair[0]==='string' && pair[0]);
  assert(pair[1]===null || (typeof pair[1]==='string' && pair[1]));
  if (pair[1] && hasPrivate.test(pair[1])) assert(publicPoints.has(toCode(pair[1])));
};
for (const pair of Object.values(full.defaults)) checkPair(pair);
for (const [index,row] of full.rows.entries()) {
  const baseline = data.rows[index];
  assert.equal(row.sources.length,baseline.sources.length);
  if (baseline.default) {
    checkPair(row.default);
    assert.equal(row.default.join('|'),full.defaults[baseline.original].join('|'));
  } else assert.equal(row.default,null);
  for (const source of row.sources) checkPair(source.glyph);
}
const landing = fs.readFileSync(path.join(docs,'index.html'),'utf8');
assert(!landing.includes('id="bundle-file"'));
assert(landing.includes('value="full" selected'));
vm.runInContext(fs.readFileSync(path.join(docs,'chat-data.js'),'utf8'),context);
const chat = context.ErjianChatMapping;
vm.runInContext(fs.readFileSync(path.join(docs,'display-data.js'),'utf8'),context);
const display = context.ErjianDisplay;
const qualified = context.ErjianChatQualifications;
assert.equal(Object.keys(chat).length,225);
assert.equal(Object.keys(qualified.sources).length,275);
assert.equal(display.defaults['展'][1],'\uE08B');
assert.equal(chat['姨'],String.fromCodePoint(0x2bc06));
assert(!Object.hasOwn(chat,'展'));
assert(!hasPrivate.test(JSON.stringify(chat)));
for (const [original,pair] of Object.entries(full.defaults)) {
  const actual = display.defaults[original] ?? pair;
  if (hasPrivate.test(actual[0])) assert(!Object.hasOwn(chat,original));
  else assert.equal(actual[0],chat[original]);
}
for (const [key,q] of Object.entries(qualified.sources)) {
  const [i,n] = key.split('/').map(Number);
  const actual = display.sources[key] ?? full.rows[i].sources[n].glyph;
  assert.equal(actual[0],q.text);
  assert.equal(actual[1],q.text);
  assert(!hasPrivate.test(q.text));
}
for (const [ch,text] of Object.entries(chat)) assert.equal(full.defaults[ch][0],text);
for (const [original,text] of Object.entries(data.mapping)) assert.equal(chat[original],text);
for (const [original,text] of Object.entries(chat)) assert(data.rows.some(row=>row.original===original && row.default &&
  row.default.code===Array.from(text,ch=>'U+'+ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')).join(' ')),original);
const modes = await import('../docs/article-modes.js');
const paired = modes.default.convert("姨展", ch => ch === "姨" ? [chat[ch],String.fromCodePoint(0xe000)] : undefined, "standard");
assert.equal(paired.result, chat['姨'] + '展');
assert.equal(modes.default.copySelection(paired,0,1),chat['姨']);
const styles = ['fonts.css','strict-fonts.css','strict-private.css','four-components.css','honoka-replayed.css'].map(name=>fs.readFileSync(path.join(docs,name),'utf8')).join('\n');
for (const [,src] of styles.matchAll(/url\("([^"]+)"\)/g)) assets.push(src.split(/[?#]/)[0]);
for (const src of assets) assert(files.includes('docs/'+src) && fs.existsSync(path.join(docs,src)), '失效的公开资源 '+src);
assert(!hasPrivate.test(JSON.stringify(data)), '公开字表含私用码');
assert.equal(data.roles,data.rows.length);
assert.equal(data.defaults,data.rows.filter(row => row.default).length);
assert.equal(data.sources,data.rows.reduce((n,row) => n+row.sources.length,0));
assert.equal(data.publicSourceStandardCount,data.rows.flatMap(row=>row.sources).filter(item=>item.state==='standard').length);
assert.equal(data.states.standard,Object.keys(data.mapping).length);
const byFont = new Map(data.fonts.map(font => [font.id,font]));
for (const f of [...data.fonts,data.kuiRenderFont,full.projectFont]) {
  const font = fs.readFileSync(path.join(docs,f.file));
  assert.equal(createHash('sha256').update(font).digest('hex'),f.assetSHA256);
  assert(fs.statSync(path.join(docs,f.licenseFile)).size > 1000);
}
const forms = data.rows.flatMap(row=>[...row.sources,...(row.default?[row.default]:[])]);
for (const item of forms) {
  assert(['standard','project','held','original'].includes(item.state));
  if (item.state === 'standard') {
    assert(item.text && !hasPrivate.test(item.text) && byFont.has(item.font));
    assert(/^\p{Script=Han}[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]?$/u.test(item.text));
  } else {
    assert(!item.text && !item.font);
  }
}
assert.equal(data.mapping['展'],undefined);
assert.equal(data.mapping['静'],'𰁓');
console.log('发布检查通过：'+files.length+' 文件，'+data.roles+' 字形角色，'+Object.keys(chat).length+' 条标准正文转换，'+Object.keys(qualified.sources).length+' 条分源标准字面。');
