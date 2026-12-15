import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const docs = path.join(root, 'docs');
const files = [
  'docs/fonts/erjian-zan-original-slots.ttf','docs/fonts/erjian-zan-source-characters.ttf',
  'docs/fonts/erjian-zhen-shu-gan-hai-piao-slots.ttf','docs/fonts/erjian-zhen-shu-gan-hai-piao-source.ttf',
  'docs/fonts/erjian-jian-shu-lan-cha-fu-slots.ttf','docs/fonts/erjian-jian-shu-lan-cha-fu-source.ttf',
  'docs/fonts/erjian-yi-insect-source-slot.ttf','docs/fonts/erjian-yi-insect-source-character.ttf',
  'docs/fonts/erjian-sang-page-slots.ttf','docs/fonts/erjian-sang-page-source-characters.ttf',
  'docs/fonts/erjian-yao-jian-nang-yuan-slots.ttf','docs/fonts/erjian-yao-jian-nang-yuan-source-characters.ttf',
  'docs/fonts/erjian-zhui-bilang-slots.ttf','docs/fonts/erjian-zhui-bilang-source-characters.ttf',
  'docs/fonts/erjian-zhui-seven-verified-slots.ttf','docs/fonts/erjian-zhui-seven-source-characters.ttf',
  'docs/fonts/erjian-ying-pang-seven-slots.ttf','docs/fonts/erjian-ying-pang-seven-source-characters.ttf',
  'docs/fonts/erjian-meng-bird-left-slot.ttf','docs/fonts/erjian-meng-bird-left-source-characters.ttf',
  'docs/fonts/erjian-cu-gai-gan-yan-slot.ttf','docs/fonts/erjian-cu-gai-gan-yan-source-characters.ttf',
  'docs/fonts/erjian-jian-yi-meng-original-slots.ttf','docs/fonts/erjian-jian-yi-meng-source-characters.ttf',
  'docs/fonts/erjian-zun-six-original-slots.ttf','docs/fonts/erjian-zun-six-source-characters.ttf',
  'docs/fonts/erjian-huo-rain-zhui-original-slot.ttf','docs/fonts/erjian-huo-rain-zhui-original.ttf',
  'docs/fonts/erjian-gan-fish-original-slot.ttf','docs/fonts/erjian-gan-fish-original.ttf',
  'docs/fonts/erjian-jian-slots.ttf','docs/fonts/erjian-jian-wood-moon-ox-original.ttf',
  'docs/fonts/erjian-she-jing-original-slot.ttf','docs/fonts/erjian-she-jing-original.ttf',
  'docs/fonts/erjian-han-liu-original-slot.ttf','docs/fonts/erjian-han-liu-original.ttf',
  'docs/fonts/erjian-bi-two-original-slot.ttf','docs/fonts/erjian-bi-two-original.ttf',
  'docs/fonts/erjian-meng-boat-original-slot.ttf','docs/fonts/erjian-meng-boat-original.ttf',
  'docs/fonts/erjian-meng-paw-original-slot.ttf','docs/fonts/erjian-meng-paw-original.ttf',
  'docs/fonts/erjian-qian-bird-original-slot.ttf','docs/fonts/erjian-qian-bird-original.ttf',
  'docs/fonts/erjian-boat-two-original-slot.ttf','docs/fonts/erjian-boat-two-original.ttf',
  'docs/fonts/erjian-mian-enclosed-original-slot.ttf','docs/fonts/erjian-mian-enclosed-original.ttf',
  'docs/fonts/erjian-cha-original-slot.ttf','docs/fonts/erjian-cha-original.ttf',
  'docs/fonts/erjian-gan-two-original-slot.ttf','docs/fonts/erjian-gan-two-original.ttf',
  'docs/fonts/erjian-di-three-original-slot.ttf','docs/fonts/erjian-di-three-original.ttf',
  'docs/fonts/erjian-tao-original-slot.ttf','docs/fonts/erjian-tao-original.ttf',
  'docs/fonts/erjian-yao-two-original-slot.ttf','docs/fonts/erjian-yao-two-original.ttf',
  'docs/fonts/erjian-fu-three-original-slot.ttf','docs/fonts/erjian-fu-three-original.ttf',
  'docs/fonts/erjian-nan-four-original-slot.ttf','docs/fonts/erjian-nan-original.ttf',
  'docs/fonts/erjian-gao-wood-original-slot.ttf','docs/fonts/erjian-gao-wood-original.ttf',
  'docs/fonts/erjian-gao-original-slot.ttf','docs/fonts/erjian-gao-left-original.ttf',
  'docs/fonts/erjian-jian-original-slot.ttf','docs/fonts/erjian-jian-original.ttf',
  'docs/fonts/erjian-jue-standard-slot.ttf','docs/fonts/erjian-jue-original.ttf',
  'docs/fonts/erjian-sang-mian-original-slot.ttf','docs/fonts/erjian-sang-mian-original.ttf',
  'docs/fonts/erjian-tang-left-original-slot.ttf','docs/fonts/erjian-tang-left-original.ttf',
  'docs/fonts/erjian-mei-original-slot.ttf','docs/fonts/erjian-mei-original.ttf',
  'docs/fonts/erjian-ti-yi-original-slot.ttf','docs/fonts/erjian-ti-yi-original.ttf',
  'docs/fonts/erjian-yu-zhan-original-slot.ttf','docs/fonts/erjian-yu-zhan-original.ttf',
  'docs/fonts/erjian-yu-original-slot.ttf','docs/fonts/erjian-yu-original.ttf',
  'docs/fonts/erjian-qian-u4880.ttf','docs/fonts/erjian-qian-original.ttf',
  'docs/fonts/erjian-yuan-original-slot.ttf','docs/fonts/erjian-yuan-original.ttf',
  'docs/fonts/erjian-shu-original-slot.ttf','docs/fonts/erjian-shu-original.ttf','docs/fonts/erjian-yuan-b-joining.ttf',
  'docs/fonts/erjian-xi-original-slot.ttf','docs/fonts/erjian-xi-original.ttf',
  'docs/fonts/erjian-liu-liao-preserved.ttf','docs/fonts/erjian-liu-liao-original.ttf',
  'docs/fonts/erjian-yi-two-original-slot.ttf','docs/fonts/erjian-yi-two-original.ttf',
  'docs/fonts/erjian-ke-page-preserved.ttf','docs/fonts/erjian-ke-original.ttf',
  'docs/fonts/erjian-meng-yi-original-slot.ttf','docs/fonts/erjian-meng-yi-original.ttf',
  'docs/fonts/erjian-yu-qualified-ipa.ttf','docs/fonts/erjian-yu-qualified-ipa-original.ttf',
  'docs/fonts/erjian-union-six-standard.ttf','docs/fonts/erjian-union-six-standard-original.ttf',
  'docs/fonts/erjian-su-preserved-cave.ttf','docs/fonts/erjian-su-original.ttf',
  'docs/fonts/erjian-liao-original-slot.ttf','docs/fonts/erjian-liao-originals.ttf',
  'docs/fonts/erjian-nested-slot-analogy.ttf','docs/fonts/erjian-nested-slot-original.ttf',
  'docs/fonts/erjian-zu-bi-slot-analogy.ttf','docs/fonts/erjian-zu-bi-slot-original.ttf',
  'docs/fonts/erjian-zu-standard-song.ttf','docs/fonts/erjian-zu-standard-original.ttf',
  'docs/fonts/erjian-hai-originalslot-analogy.ttf','docs/fonts/erjian-hai-originalslot-original.ttf',
  'docs/fonts/erjian-jie-two-source-analogy.ttf','docs/fonts/erjian-jie-two-source-original.ttf',
  'docs/fonts/erjian-jiao-four-analogy.ttf','docs/fonts/erjian-jiao-four-original.ttf',
  'docs/fonts/erjian-zhuang-registered-ivs.ttf','docs/fonts/erjian-zhuang-original.ttf',
  'docs/fonts/erjian-pan-zhi-qi-analogy.ttf','docs/fonts/erjian-pan-zhi-qi-original.ttf',
  'docs/fonts/erjian-zhi-standard-song.ttf','docs/fonts/erjian-zhi-standard-original.ttf',
  'docs/fonts/erjian-sou-you-shape.ttf','docs/fonts/erjian-sou-original.ttf',
  'docs/fonts/erjian-kui-qi-analogy.ttf','docs/fonts/erjian-kui-qi-original.ttf',
  'docs/fonts/erjian-wei-field-analogy.ttf','docs/fonts/erjian-wei-original.ttf',
  'docs/fonts/erjian-qing-bottom-dot-retouched.ttf','docs/fonts/erjian-qing-bottom-dot-originals.ttf',
  'docs/fonts/erjian-qing-originalslot.ttf','docs/fonts/erjian-qing-noto-originals.ttf',
  'docs/fonts/erjian-dot-ear-ghost-analogy.ttf','docs/fonts/erjian-dot-ear-ghost-originals.ttf',
  'docs/fonts/erjian-zhun-A13.ttf','docs/fonts/erjian-zhun-original.ttf',
  'docs/fonts/erjian-flat-zhui-analogy.ttf','docs/fonts/erjian-zhui-originals.ttf',
  'docs/fonts/erjian-nested-dish-analogy.ttf','docs/fonts/erjian-nested-dish-originals.ttf',
  'docs/fonts/erjian-nested-rain-analogy.ttf','docs/fonts/erjian-nested-rain-originals.ttf',
  'docs/fonts/erjian-piao-analogy.ttf','docs/fonts/erjian-piao-originals.ttf',
  'docs/fonts/erjian-di-further-analogy.ttf','docs/fonts/erjian-di-further-originals.ttf',
  'docs/fonts/erjian-ti-jia-analogy.ttf','docs/fonts/erjian-ti-jia-originals.ttf',
  'docs/fonts/erjian-yi-analogy.ttf','docs/fonts/erjian-yi-original.ttf',
  'docs/fonts/erjian-xing-analogy.ttf','docs/fonts/erjian-xing-original.ttf',
  'docs/fonts/erjian-gao-analogy.ttf','docs/fonts/erjian-gao-originals.ttf',
  'docs/fonts/erjian-hall-mixed-analogy.ttf','docs/fonts/erjian-hall-mixed-originals.ttf',
  'docs/fonts/erjian-union-rain-analogy.ttf','docs/fonts/erjian-union-rain-originals.ttf',
  'docs/fonts/erjian-union-dish-analogy.ttf','docs/fonts/erjian-union-dish-originals.ttf',
  'docs/fonts/erjian-straight-south-ear-analogy.ttf','docs/fonts/erjian-straight-south-ear-originals.ttf',
  'docs/fonts/erjian-true-and-dish-analogy.ttf','docs/fonts/erjian-true-and-dish-originals.ttf',
  'docs/fonts/erjian-original-site-deletions.ttf','docs/fonts/erjian-original-site-originals.ttf',
  'docs/fonts/erjian-ear-face-analogy.ttf','docs/fonts/erjian-ear-face-originals.ttf',
  'docs/fonts/erjian-a10-analogy.ttf','docs/fonts/erjian-a10-originals.ttf','docs/font-licenses/erjian-a10-analogy-OFL.txt',
  'docs/fonts/revised-roots.ttf','docs/font-licenses/revised-roots-notice.txt',
  'docs/fonts/a-source-forms.ttf','docs/fonts/a-source-standard.ttf','docs/font-licenses/a-source-forms-notice.txt','docs/font-licenses/a-source-standard-notice.txt',
  'docs/fonts/ji-b-source.ttf','docs/font-licenses/ji-b-source-notice.txt',
  'docs/fonts/compact-forms.ttf','docs/font-licenses/compact-forms-notice.txt','docs/fonts/printed-whole.ttf','docs/font-licenses/printed-whole-notice.txt',
  '.gitignore', '.gitattributes', '.github/workflows/pages.yml', 'README.md', 'package.json', 'package-lock.json',
  'scripts/check-public.mjs', 'scripts/test-browser.mjs', 'scripts/check-live.mjs',
  'docs/display-data.js','docs/strict-fonts.css','docs/strict-private.css',
  'docs/four-components.css','docs/fonts/four-components.ttf','docs/font-licenses/four-components-notice.txt',
  'docs/honoka-replayed.css','docs/fonts/honoka-replayed.ttf','docs/font-licenses/honoka-notice.txt','docs/font-licenses/honoka-CC-BY-4.0.txt',
  'docs/article-fonts.css','docs/rain-dish.css','docs/fonts/rain-dish.ttf','docs/font-licenses/rain-dish-notice.txt',
  'docs/reading-extra.css','docs/fonts/reading-1.woff','docs/fonts/reading-2.woff','docs/fonts/reading-3.woff',
  'docs/scoped-song.css','docs/fonts/scoped-song.ttf','docs/font-licenses/scoped-song-notice.txt',
  'docs/frame-ghost.css','docs/fonts/frame-ghost.ttf','docs/font-licenses/frame-ghost-notice.txt',
  'docs/fonts/you-ivs.woff','docs/font-licenses/variation-notice.txt','scripts/subset-variation.py',
  'docs/font-licenses/bi-ipa-notice.txt','docs/font-licenses/bi-ipa-outlines.json','scripts/rebuild-bi-ipa-outlines.py',
  'docs/font-licenses/jian-yi-meng-ipa-notice.txt','docs/font-licenses/jian-yi-meng-ipa-outlines.json','scripts/rebuild-jian-yi-meng-ipa-outlines.py',
  'docs/fonts/erjian-original-table-a-forms.ttf','docs/font-licenses/source-a-glyph-notice.txt',
  'docs/fonts/erjian-yi-ancestor-original-corrections.ttf',
  'docs/fonts/erjian-1981-zan-source-form.ttf',
  'docs/fonts/erjian-huo-ni-a12-verified.ttf',
  'docs/fonts/erjian-zun-a5-reviewed.ttf',
  'docs/fonts/b1981-a9-reviewed.ttf','docs/fonts/erjian-a9-frame.ttf','docs/font-licenses/b1981-a9-notice.txt','docs/font-licenses/b1981-a9-outlines.json','scripts/rebuild-b1981-a9.py',
  'docs/font-licenses/han-liu-ipa-notice.txt','docs/font-licenses/han-liu-ipa-outlines.json','scripts/rebuild-han-liu-ipa-outlines.py',
  'docs/fonts/strict-jigmo-main.ttf','docs/fonts/strict-jigmo2.ttf',
  'docs/flat-zhui.css','docs/fonts/flat-zhui.ttf','docs/fonts/source-standard-song.ttf','docs/font-licenses/flat-zhui-notice.txt',
  'docs/fonts/source-project-yao.ttf','docs/source-project-yao.css',
  'docs/zhi-meng-ji.css','docs/fonts/zhi-meng-ji.ttf','docs/font-licenses/zhi-meng-ji-notice.txt',
  'docs/position-forms.css','docs/fonts/position-forms.ttf','docs/font-licenses/position-forms-notice.txt',
  'docs/position-fix.css','docs/fonts/position-fix.ttf','docs/font-licenses/position-fix-notice.txt',
  'docs/additional-forms.css','docs/fonts/retained-forms.ttf','docs/fonts/mainland-rain.ttf','docs/font-licenses/retained-forms-notice.txt','docs/font-licenses/mainland-rain-notice.txt',
  'docs/fonts/multi-root.ttf','docs/font-licenses/multi-root-notice.txt',
  'docs/fonts/source-root.ttf','docs/font-licenses/source-root-notice.txt','docs/reference-glyphs.js','docs/fonts/fu-spacing.ttf','docs/font-licenses/fu-spacing-notice.txt',
  'docs/fonts/liu-rising.ttf','docs/fonts/liu-source-standard.ttf','docs/font-licenses/liu-rising-notice.txt',
  'docs/fonts/ghost-retained.ttf','docs/font-licenses/ghost-retained-notice.txt',
  'docs/fonts/special-strokes.ttf','docs/font-licenses/special-strokes-notice.txt',
  'docs/fonts/reading.woff','docs/fonts/zhan.ttf','docs/fonts/strict-han.ttf','docs/fonts/strict-han-extra.ttf',
  'docs/fonts/strict-plangothic.ttf','docs/fonts/strict-private-apl.ttf',
  'docs/font-licenses/plangothic.txt','docs/font-licenses/strict-private-notice.txt',
  ...Array.from({length:813},(_,i)=>'docs/reference/'+String(i).padStart(3,'0')+'.png'),
  'docs/reference/1021.png',
  'docs/.nojekyll', 'docs/favicon.png', 'docs/index.html', 'docs/credits.html', 'docs/fonts.css', 'docs/site.css',
  'docs/data.js', 'docs/chat-data.js', 'docs/lookup-encoding.js', 'docs/full-data.js', 'docs/local-bundle.js', 'docs/startup.js', 'docs/app.js', 'docs/article-modes.js', 'docs/article-pdf.js', 'docs/document-text.js',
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
if (fs.existsSync(path.join(root,'.git'))) {
  const distributable = execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:root,encoding:'utf8'});
  assert.deepEqual(distributable.split('\0').filter(Boolean).sort(),files,'Git 可提交文件须与发布清单一致');
}

const hasPrivate = /[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u;
const risk = [
  /[A-Z]:\\{1,2}(?:Users|Documents|output)\\|(?:file:\/\/|\/Users\/|\/home\/)/i,
  /\b(?:gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|sk-(?:proj-)?[\w-]{20,})\b/,
  /-----BEGIN (?:.*?)PRIVATE KEY-----/
];
const assets = [];
for (const name of files.filter(name => !/\.(?:ttf|woff|png)$/.test(name))) {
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
const pendingSources = data.rows.flatMap((row,i)=>row.sources.flatMap((source,j)=>
  source.adoptionPending ? [{ key:i+'/'+j, source, original:row.original }] : []
));
for (const {key,source} of pendingSources) {
  assert(!qualified.sources[key]);
  assert.equal(source.key,'A');
  assert(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(source.originalImage));
}
vm.runInContext(fs.readFileSync(path.join(docs,'lookup-encoding.js'),'utf8'),context);
const encoding = context.ErjianLookupEncoding;
const unionEntries = Object.values(encoding).filter(entry => entry.inUnion);
assert.equal(unionEntries.length,8230,'并集原字查询覆盖');
assert.equal(unionEntries.filter(entry=>entry.scope.some(label=>label.startsWith('《通用规范汉字表》'))).length,8105);
assert.equal(unionEntries.filter(entry=>entry.scope.some(label=>label.startsWith('GB/T 2312-1980 区位码'))).length,6763);
const annotatedTokens = new Set(data.rows.map(row => row.original));
for (const [ch, pair] of Object.entries(full.defaults)) annotatedTokens.add((display.defaults[ch] ?? pair)[0]);
for (const [i, row] of full.rows.entries()) {
  for (const [j, source] of row.sources.entries()) annotatedTokens.add((display.sources[i + '/' + j] ?? source.glyph)[0]);
}
for (const token of annotatedTokens) {
  const label = encoding[token];
  assert(label?.scope?.length, '查询缺字集标注 ' + token);
  assert.equal(label.code, Array.from(token, toCode).join(' '));
  const utf8 = Buffer.from(token, 'utf8').toString('hex').match(/../g).join(' ').toUpperCase();
  assert(label.bytes.some(([name, bytes]) => name === 'UTF-8' && bytes === utf8));
  if (hasPrivate.test(token)) {
    assert.equal(label.customId, token.codePointAt(0).toString(16).toUpperCase());
    assert(label.scope.some(entry => entry.includes('私用区')));
    assert(label.bytes.every(([name]) => name === 'UTF-8'));
  }
}
assert.deepEqual(Object.keys(chat).sort(),Object.keys(qualified.defaults).sort());
for (const [original,q] of Object.entries(qualified.defaults)) {
  assert.equal(q.text,chat[original]);
  assert(q.font && q.family);
}
assert.equal(display.sources['396/0'][0],'\uE901');
assert.equal(display.sources['477/0'][0],'\uE901');
assert(!qualified.sources['396/0'] && !qualified.sources['477/0']);
assert.equal(chat['答'],'荅');
assert.equal(qualified.defaults['答'].font,'source-standard-song');
assert.equal(chat['副'],'付');
assert.equal(display.defaults['展'][1],'\uE08B');
for (const [original, token] of Object.entries({蹈:'𰸁',稻:'𰨛',源:'沅',健:'伣',键:'𰽢',姨:'𫰆',愿:'𫹵'})) {
  assert.equal(chat[original], token);
  const index = data.rows.findIndex(row => row.original === original && row.role === 'whole');
  assert.equal(qualified.sources[index+'/0'].text, token);
  assert.equal(qualified.defaults[original].font, qualified.sources[index+'/0'].font);
}
for (const [original, scalar] of Object.entries({魏:0xe149,滔:0xe967,搯:0xe968})) {
  assert(!Object.hasOwn(chat,original));
  assert.equal(display.defaults[original][0], String.fromCodePoint(scalar));
}
for (const [original, scalar] of Object.entries({滔:0xe201,搯:0xe32c})) {
  const index = data.rows.findIndex(row => row.original === original && row.role === 'whole');
  assert(index >= 0 && data.rows[index].sources[0].key === 'A');
  assert.equal(display.sources[index+'/0'][0], String.fromCodePoint(scalar));
}
assert(!Object.hasOwn(chat,'展'));
assert(!hasPrivate.test(JSON.stringify(chat)));
for (const [original,pair] of Object.entries(full.defaults)) {
  const actual = display.defaults[original] ?? pair;
  if (hasPrivate.test(actual[0])) assert(!Object.hasOwn(chat,original));
  else if (actual[0]===original) {
    if (original === "粤") assert.equal(chat[original], original);
    else assert(!Object.hasOwn(chat,original));
  }
  else assert.equal(actual[0],chat[original]);
}
for (const [key,q] of Object.entries(qualified.sources)) {
  const [i,n] = key.split('/').map(Number);
  const actual = display.sources[key] ?? full.rows[i].sources[n].glyph;
  assert.equal(actual[0],q.text);
  assert.equal(actual[1],q.text);
  assert(!hasPrivate.test(q.text));
  assert(q.font && q.family);
}
for (const [ch,text] of Object.entries(chat)) assert.equal((display.defaults[ch]??full.defaults[ch])[0],text);
for (const [original,text] of Object.entries(data.mapping)) assert.equal(chat[original],text);
for (const [original,text] of Object.entries(chat)) assert(data.rows.some(row=>row.original===original && row.default &&
  toCode((display.defaults[original]??full.defaults[original])[0])===toCode(text)),original);
const modes = await import('../docs/article-modes.js');
const paired = modes.default.convert("榴展", ch => ch === "榴" ? [chat[ch],String.fromCodePoint(0xe000)] : undefined, "standard");
assert.equal(paired.result, chat['榴'] + '展');
assert.equal(modes.default.copySelection(paired,0,1),chat['榴']);
const styles = ['fonts.css','article-fonts.css','strict-fonts.css','strict-private.css','four-components.css','honoka-replayed.css','rain-dish.css','reading-extra.css','scoped-song.css','frame-ghost.css','flat-zhui.css','zhi-meng-ji.css','position-forms.css','position-fix.css','source-project-yao.css','additional-forms.css'].map(name=>fs.readFileSync(path.join(docs,name),'utf8')).join('\n');
for (const [,src] of styles.matchAll(/url\("([^"]+)"\)/g)) if (!src.startsWith('data:font/')) assets.push(src.split(/[?#]/)[0]);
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
const inlineDefaults = Object.entries(full.defaults).filter(([ch,pair])=>(display.defaults[ch]??pair)[1]).length;
const inlineSources = full.rows.reduce((n,row,i)=>n+row.sources.filter((s,j)=>
  !data.rows[i].sources[j].adoptionPending && (display.sources[i+'/'+j]??s.glyph)[1]).length,0);
const changedStandard = Object.entries(chat).filter(([original, token]) => original !== token).length;
console.log('项目静态检查通过：'+files.length+' 文件，'+data.roles+' 字形角色，'+changedStandard+' 条标准正文转换，'+Object.keys(qualified.sources).length+' 条分源标准字面。');
console.log('查询编码覆盖：'+annotatedTokens.size+' 个原字或采用形字符串。');
console.log('首次访问直接排印：正文 '+inlineDefaults+'/'+data.defaults+'，分源 '+inlineSources+'/'+data.sources+'。');
if (pendingSources.length) console.log('分源采用形待核：'+pendingSources.map(({original,source})=>original+' '+source.key).join('、')+'。');
vm.runInContext(fs.readFileSync(path.join(docs,'reference-glyphs.js'),'utf8'),context);
const illustrations=context.ErjianReferenceGlyphs;
function checkFigure(pair,key) {
  if (pair[1]) { assert(!key); return; }
  assert(hasPrivate.test(pair[0]) && key);
  const bytes=Buffer.from(illustrations.images[key].split(',')[1],'base64');
  assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,20),key);
  assert(bytes.length>100 && bytes.readUInt32BE(16)>=116);
}
for (const [ch,pair] of Object.entries(full.defaults)) checkFigure(display.defaults[ch]??pair,illustrations.defaults[ch]);
for (const [i,row] of full.rows.entries()) for(const [j,src] of row.sources.entries()) checkFigure(display.sources[i+'/'+j]??src.glyph,illustrations.sources[i+'/'+j]);
assert.equal(chat['留'],'畄');
for(const ch of '豫鞭鞝鞠靪'){
  assert.deepEqual(Array.from(display.defaults[ch]),[ch,ch]);
  assert(!Object.hasOwn(chat,ch));
  const i=data.rows.findIndex(r=>r.original===ch);
  assert.deepEqual(Array.from(display.sources[i+'/0']),[ch,ch]);
}
assert.equal(chat['锨'],'铣');
assert.equal(chat['宣'],'㝉');
assert.equal(chat['演'],'𰛑');
assert(!Object.hasOwn(full.defaults,'渲'));
for (const [i,row] of data.rows.entries()) if ('解懈蟹'.includes(row.original)) {
  for(const [n,s] of full.rows[i].sources.entries()) assert.equal((display.sources[i+'/'+n]??s.glyph)[0],(display.defaults[row.original]??full.defaults[row.original])[0]);
}
if (process.argv.includes('--require-complete')) {
  assert.equal(pendingSources.length,0,'仍有分源采用形待核，发布冻结');
  assert.equal(inlineDefaults,data.defaults,'完整公开版的每一条正文映射都须有随仓字面');
  assert.equal(inlineSources,data.sources,'完整公开版的每条分源记录都须有随仓字面');
  for (const [,asset,version] of landing.matchAll(/(?:src|href)="([^":?#]+\.(?:css|js))(?:\?v=([^"]+))?"/g)) {
    // Compare the text that Git will serve on Pages, including checkouts with CRLF.
    const contents = fs.readFileSync(path.join(docs,asset),'utf8').replace(/\r\n/g,'\n');
    const hash = createHash('sha256').update(contents).digest('hex').slice(0,12);
    assert.equal(version,hash,'入口缓存版本与文件内容不符 '+asset);
  }
}
