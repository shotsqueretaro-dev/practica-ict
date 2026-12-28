// Junta todo en www/index.html y calcula www/version.json (lo que revisa el teléfono)
import fs from 'node:fs'; import crypto from 'node:crypto';
const rd = f => fs.readFileSync(f, 'utf8'), v = JSON.parse(rd('release.json'));
const js = `const BUILD=${v.version};\n` + ['engine', 'chart', 'lessons', 'app'].map(f => rd(`src/${f}.js`)).join('\n').replace('%%EVIDENCIA%%', () => v.evidence);
if (js.includes('</script')) throw new Error('</script dentro del código');
const html = rd('src/template.html').replace('/*CSS*/', () => rd('src/style.css')).replace('/*PACK*/', () => rd('data/pack.json')).replace('/*JS*/', () => js);
fs.mkdirSync('www', { recursive: true }); fs.writeFileSync('www/index.html', html);
fs.writeFileSync('www/version.json', JSON.stringify({ version: v.version, minShell: v.minShell, notes: v.notes, size: Buffer.byteLength(html), sha256: crypto.createHash('sha256').update(html).digest('hex') }, null, 1));
console.log('v' + v.version, Buffer.byteLength(html));
