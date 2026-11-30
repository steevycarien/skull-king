// Construit site/ : l'appli (source = artifact Claude) + l'adaptateur Firebase.
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

await build({ entryPoints: ['src/shim.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', outfile: 'site/claude-shim.js' });

let html = readFileSync('src/app-claude.html', 'utf8');
// Claude enveloppe la page publiée dans un squelette (doctype, viewport, charset) : on fait pareil.
if (!/^\s*<!doctype/i.test(html)) html = readFileSync('src/skeleton.html', 'utf8') + '\n' + html;
const swaps = [
  ['<meta name="claude:viewport-fit-sides" content="cover">', '<meta name="description" content="Carnet de score Skull King : annonces, plis, classement en direct sur la TV et les téléphones.">'],
  ['Partage impossible ici : ouvrez le lien dans claude.ai, connecté à votre compte.', 'Partage impossible : la connexion au carnet partagé a échoué. Rechargez la page.'],
  ['Plusieurs parties en même temps nécessitent le carnet partagé : ouvrez le lien dans claude.ai, connecté à votre compte.', 'Plusieurs parties en même temps nécessitent le carnet partagé : vérifiez la connexion et rechargez la page.'],
];
for (const [a, b] of swaps) {
  if (!html.includes(a)) throw new Error('Texte introuvable : ' + a.slice(0, 60));
  html = html.split(a).join(b);
}
const inject = '<script src="firebase-config.js"></script><script src="claude-shim.js"></script>\n<script>\n(function(){';
const marker = '<script>\n(function(){';
if (html.split(marker).length !== 2) throw new Error('Script principal introuvable');
html = html.replace(marker, inject);
writeFileSync('site/index.html', html);
console.log('site/index.html', html.length, 'octets');
