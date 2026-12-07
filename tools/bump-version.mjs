// キャッシュ対策：index.html と全 JS の読み込みパスに ?v=<バージョン> を付け直す。
// 公開前に実行する： node tools/bump-version.mjs
// （GitHub Pages はファイルを約10分キャッシュするため、更新直後に古い CSS/JS が混ざるのを防ぐ）
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const v = new Date().toISOString().replace(/\D/g, '').slice(0, 12); // 例: 202612062215

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : [];
  });
}

const files = [path.join(root, 'index.html'), ...walk(path.join(root, 'js'))];
let changed = 0;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const out = src
    // HTML の <link href> と <script src>
    .replace(/((?:href|src)="(?:css|js)\/[^"?]+\.(?:css|js))(\?v=\w+)?"/g, `$1?v=${v}"`)
    // JS の import 文
    .replace(/(from\s+'\.{1,2}\/[^'?]+\.js)(\?v=\w+)?'/g, `$1?v=${v}'`);
  if (out !== src) {
    fs.writeFileSync(f, out);
    changed++;
  }
}
console.log(`version ${v}: ${changed} files updated`);
