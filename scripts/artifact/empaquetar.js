#!/usr/bin/env node
/**
 * Empaqueta ClaudeNews en un solo HTML para el artifact de previsualización (issue 013).
 *
 *   node scripts/artifact/empaquetar.js            # → .artifact/ClaudeNews.html
 *
 * - Código (HTML, CSS, JS) y casos de uso: los de la copia local (la evolución en curso).
 * - Novedades y ediciones: las de origin/main (`git fetch` antes), para que el artifact tenga
 *   exactamente las mismas que la web publicada.
 * - Quita el gate (el artifact ya es privado) y el webhook de comentarios; «Proponer» abre la web real.
 * - Añade modo oscuro, un aviso de previsualización y, en el pie, la fecha y el commit de los datos.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, '.artifact/ClaudeNews.html');
const LIVE = 'https://almawolflab.github.io/ClaudeNews/';
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();

// ── Datos: novedades y ediciones de origin/main; casos de la copia local ──────────
git('fetch', '-q', 'origin', 'main');
const commit = git('rev-parse', '--short', 'origin/main');
const fechaCommit = git('log', '-1', '--format=%cs', 'origin/main');
const EMBED = {
  'data/editions.json': JSON.parse(git('show', 'origin/main:data/editions.json')),
  'data/items.json': JSON.parse(git('show', 'origin/main:data/items.json')),
  'data/casos.json': fs.existsSync(path.join(ROOT, 'data/casos.json')) ? JSON.parse(rd('data/casos.json')) : null,
};

// ── HTML base ────────────────────────────────────────────────────────────────────
let html = rd('index.html');
const quitar = (re, nombre) => {
  const antes = html;
  html = html.replace(re, '');
  if (html === antes) throw new Error(`No se encontró en index.html: ${nombre}`);
};
quitar(/<!-- Gate de acceso[\s\S]*?(?=<div id="app" hidden>)/, 'gate');
html = html.replace('<div id="app" hidden>', '<div id="app">');
quitar(/<link rel="icon"[^>]*>\n/, 'favicon');
quitar(/(<link rel="stylesheet" href="assets\/[^"]+">\n)+/, 'hojas de estilo');
quitar(/<script type="module" src="assets\/js\/app.js"><\/script>\n/, 'app.js');
quitar(/<script src="assets\/js\/review-config.js"><\/script>\n<script src="vendor\/web-review-mode.js" defer><\/script>\n/, 'modo comentarios');
html = html.replace(/<title>[^<]*<\/title>/, '<title>ClaudeNews</title>'
  + '\n<meta name="claude:search" content="Previsualización privada de un portal interno de novedades de Claude organizadas por ediciones mensuales. Se filtra por empresa y categoría, se lee la novedad destacada, la cronología y una lista de casos de uso propuestos para evaluar. Diseño editorial claro con tarjetas y chips, parecido a un boletín de noticias.">');
if (/id="gate"|src="assets\/js|vendor\//.test(html)) throw new Error('Quedan restos del gate o de scripts externos en el HTML');

// ── CSS ──────────────────────────────────────────────────────────────────────────
const css = ['assets/css/tokens.css', 'assets/css/base.css', 'assets/css/components.css', 'scripts/artifact/artifact.css'].map(rd).join('\n');

// ── JS: módulos en orden de dependencia, sin import/export ───────────────────────
const orden = ['taxonomy', 'dom', 'icons', 'format', 'data', 'filters', 'modal', 'render', 'app'];
const declarados = new Map();
let js = orden
  .map((m) => {
    let src = rd(`assets/js/${m}.js`)
      .replace(/^import .*$/gm, '')
      .replace(/^export (async function|function|const|let)/gm, '$1');
    for (const [, nombre] of src.matchAll(/^(?:async function|function|const|let|class) ([A-Za-z_$][\w$]*)/gm)) {
      if (declarados.has(nombre)) throw new Error(`"${nombre}" está declarado en ${declarados.get(nombre)}.js y en ${m}.js`);
      declarados.set(nombre, m);
    }
    if (m === 'data') {
      const antes = src;
      src = src.replace(/async function getJSON\(path\) \{[\s\S]*?\n\}/, () => 'async function getJSON(path) {\n  if (!EMBED[path]) throw new Error(`Sin datos: ${path}`);\n  return structuredClone(EMBED[path]);\n}');
      if (src === antes) throw new Error('No se pudo sustituir getJSON');
    }
    if (m === 'app') {
      src = src
        .replace(/function proponer\(\) \{[\s\S]*?\n\}/, () => `function proponer() {\n  window.open(${JSON.stringify(LIVE)}, '_blank', 'noopener');\n}`)
        .replace('initGate(start);', 'start();');
      if (!/\nstart\(\);/.test(src) || src.includes('initGate')) throw new Error('No se pudo quitar el gate en app.js');
    }
    return `// ── ${m}.js ──\n${src}`;
  })
  .join('\n');

const prelude = `const EMBED = ${JSON.stringify(EMBED)};
// Si una miniatura externa no carga, se quita y queda el fondo de la tarjeta.
document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement) e.target.remove(); }, true);
`;
const extras = `
const banner = document.createElement('div');
banner.className = 'preview-banner';
banner.append('Previsualización privada: casos de uso, Valnatir y destacada renovable aún no están en la web publicada.');
document.getElementById('app').prepend(banner);
const nota = document.createElement('span');
nota.className = 'artifact-note';
nota.append('Novedades y ediciones de main ${commit} (${fechaCommit}) · ', Object.assign(document.createElement('a'), { href: ${JSON.stringify(LIVE)}, target: '_blank', rel: 'noopener', textContent: 'web publicada' }));
document.querySelector('.site-footer').append(nota);
`;

html = html
  // Reemplazos con función: los "$$" o "$&" del código no se interpretan como patrones.
  .replace('</head>', () => `<style>\n${css}\n</style>\n</head>`)
  .replace('</body>', () => `<script type="module">\n${prelude}\n${js}\n${extras}\n</script>\n</body>`);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html);
new Function(html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]); // falla si el JS no es válido
const n = (k) => EMBED[k]?.items?.length ?? EMBED[k]?.casos?.length ?? 0;
console.log(`OK → ${path.relative(ROOT, OUT)} (${(html.length / 1024).toFixed(1)} KB) · main ${commit} · ${n('data/items.json')} ítems · ${n('data/casos.json')} casos`);
