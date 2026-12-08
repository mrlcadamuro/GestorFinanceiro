// Gera a versão de arquivo único usada dentro do Claude (dist/claude.html)
// a partir dos mesmos styles.css e app.js do site.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const css = readFileSync('public/styles.css', 'utf8');
const js = readFileSync('public/core.js', 'utf8') + '\n' + readFileSync('public/app.js', 'utf8');
const html = `<title>Rumo · Finanças</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@600;700;800&family=Red+Hat+Text:wght@400;500;700&display=swap" rel="stylesheet">
<style>
${css}</style>
<div id="root"></div>
<script>
${js}</script>
`;
mkdirSync('dist', { recursive: true });
writeFileSync('dist/claude.html', html);
console.log('dist/claude.html');
