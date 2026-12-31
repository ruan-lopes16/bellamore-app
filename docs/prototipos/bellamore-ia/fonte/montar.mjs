// Junta o Assistente ao protótipo aprovado (bellamore-vivo.html), sem alterá-lo. Uso: node montar.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const aqui = path.dirname(fileURLToPath(import.meta.url)), raiz = path.resolve(aqui, '../../../..'), ler = f => fs.readFileSync(path.join(aqui, f), 'utf8');
let html = fs.readFileSync(path.join(raiz, 'docs/prototipos/bellamore-vivo.html'), 'utf8').replace(/\r\n/g, '\n');
const js = ler('ia.js'), dir = path.join(raiz, 'web/node_modules/lucide-react/dist/esm/icons');
const troca = (de, para, todas) => { const n = html.split(de).length - 1; if (!n || (n > 1 && !todas)) throw new Error(`Esperava 1 trecho, achei ${n}: ${de.slice(0, 70)}`); html = html.split(de).join(para); };
let simbolos = '';
for (const n of new Set([...js.matchAll(/'([a-z][a-z0-9]*(?:-[a-z0-9]+)*)'/g)].map(m => m[1]))) {
  const f = path.join(dir, n + '.mjs'); if (html.includes(`id="i-${n}"`) || !fs.existsSync(f)) continue; const no = (await import(pathToFileURL(f))).__iconNode; if (!no) continue;
  simbolos += `<symbol id="i-${n}" viewBox="0 0 24 24">${no.map(([t, a]) => `<${t} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')}</symbol>`;
}
const falta = [...js.matchAll(/ic\('([a-z0-9-]+)'/g)].map(m => m[1]).filter(n => !(html + simbolos).includes(`id="i-${n}"`)); if (falta.length) throw new Error('Ícones sem desenho: ' + [...new Set(falta)]);
troca('<title>Bellamore Vivo</title>', '<title>Bellamore com Assistente</title>');
troca("'bellamore-vivo'", "'bellamore-ia'", true);
troca('</style>\n</head>', ler('ia.css') + '</style>\n</head>');
troca('<svg width="0" height="0" style="position:absolute" aria-hidden="true">', '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' + simbolos);
troca('<button type="button" class="tq" id="sino"', '${btIA()}<button type="button" class="tq" id="sino"');
troca("const podeVer = r => !PERM_TELA[r] || valPermD(PERM_TELA[r]);", "const podeVer = r => r === 'ia' ? usaIA() : !PERM_TELA[r] || valPermD(PERM_TELA[r]);");
troca('/* ─────────────────────────────────────────────────────────────\n   Controles do protótipo', js + '\n/* ─────────────────────────────────────────────────────────────\n   Controles do protótipo');
troca("ir(T[r] ? r : 'inicio', a || null); new", "ir(T[r] ? r : 'ia', a || null); new");
const sai = path.join(raiz, 'docs/prototipos/bellamore-ia.html'); fs.writeFileSync(sai, html); console.log(path.relative(raiz, sai), (html.length / 1024).toFixed(0) + ' KB');
