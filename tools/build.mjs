// Builds the animated SVGs of the profile README and the apps block in README.md.
//
//   node tools/build.mjs          rebuild only if an app changed App Store status
//   node tools/build.mjs --force  rebuild everything
//
// Inputs: tools/apps.json, assets/src/icons/<slug>.jpg, assets/src/shots/<slug>/*.jpg
// Output: assets/hero-{light,dark}.svg, assets/apps/<slug>-{light,dark}.svg, README.md
// Needs network: the iTunes lookup for status and Google Fonts for font subsets.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const appsFile = path.join(root, 'tools/apps.json');
const apps = JSON.parse(fs.readFileSync(appsFile, 'utf8'));
const force = process.argv.includes('--force');

// ---------- App Store status ----------
const lookup = await fetch(
  `https://itunes.apple.com/lookup?id=${apps.map((a) => a.id).join(',')}&country=us`,
);
if (!lookup.ok) throw new Error(`iTunes lookup failed: ${lookup.status}`);
const found = new Set((await lookup.json()).results.map((r) => String(r.trackId)));
if (found.size === 0 && apps.some((a) => a.live)) {
  throw new Error('iTunes lookup returned no apps; refusing to mark everything as unreleased');
}
let changed = false;
for (const a of apps) {
  const live = found.has(a.id);
  if (live !== a.live) {
    console.log(`${a.name}: ${a.live ? 'live -> not live' : 'now on the App Store'}`);
    a.live = live;
    changed = true;
  }
}
if (!changed && !force) {
  console.log('No status change, nothing to build.');
  process.exit(0);
}
fs.writeFileSync(appsFile, JSON.stringify(apps, null, 2) + '\n');

// ---------- Themes ----------
const THEMES = {
  light: {
    bg: '#f4f0e6', card: '#fbf9f3', ink: '#1c1b18', ink2: '#47433b', ink3: '#6b665b',
    line: 'rgba(28,27,24,0.14)', red: '#cf3f2a', pillBg: '#1c1b18', pillInk: '#f4f0e6',
    shadow: 0.22,
  },
  dark: {
    bg: '#191814', card: '#1d1c18', ink: '#f4f0e6', ink2: '#cfc8b8', ink3: '#9a9384',
    line: 'rgba(244,240,230,0.13)', red: '#e5583f', pillBg: '#f4f0e6', pillInk: '#1c1b18',
    shadow: 0.5,
  },
};
const MAT = '#1e2b47';
const PAPER = '#fbf9f3';
const GREEN = '#3aa864';
const EASE_OUT = 'cubic-bezier(0.23,1,0.32,1)';
const EASE_IN_OUT = 'cubic-bezier(0.65,0,0.35,1)';

// ---------- Fonts: per-file subsets from Google Fonts, embedded as data URIs ----------
const FONTS = {
  disp: 'Fraunces:opsz,wght@144,300',
  dispi: 'Fraunces:ital,opsz,wght@1,144,300',
  title: 'Fraunces:opsz,wght@48,400',
  body: 'Fraunces:opsz,wght@14,400',
  mono: 'JetBrains+Mono:wght@500',
};
const FALLBACK = {
  disp: 'Georgia,serif', dispi: 'Georgia,serif', title: 'Georgia,serif', body: 'Georgia,serif',
  mono: 'ui-monospace,Menlo,Consolas,monospace',
};
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function fontCss(used) {
  let css = '';
  for (const [alias, chars] of Object.entries(used)) {
    const text = encodeURIComponent([...chars].sort().join(''));
    const r = await fetch(`https://fonts.googleapis.com/css2?family=${FONTS[alias]}&text=${text}`, {
      headers: { 'User-Agent': UA },
    });
    if (!r.ok) throw new Error(`Google Fonts ${alias}: ${r.status}`);
    const url = (await r.text()).match(/url\((https:[^)]+)\)/)[1];
    const woff2 = Buffer.from(await (await fetch(url)).arrayBuffer()).toString('base64');
    css += `@font-face{font-family:${alias};src:url(data:font/woff2;base64,${woff2}) format('woff2')}`;
  }
  css += Object.keys(used)
    .map((a) => `.${a}{font-family:${a},${FALLBACK[a]}}`)
    .join('');
  return css;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const img = (file) => `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`;
const r1 = (n) => Math.round(n * 100) / 100;

// Tracks which characters each font needs, so every SVG embeds only those glyphs.
class Doc {
  used = {};
  t(font, str) {
    (this.used[font] ??= new Set());
    for (const ch of str) this.used[font].add(ch);
    return esc(str);
  }
}

// Width of a JetBrains Mono string: every glyph advances 0.6 em.
const monoWidth = (str, size, spacing) => str.length * size * 0.6 + (str.length - 1) * spacing;

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const BASE_CSS = `
.a{animation:up .7s ${EASE_OUT} both}
@keyframes up{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

function svgOpen(w, h, label) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">` +
    `<title>${esc(label)}</title>`
  );
}

// ---------- Hero ----------
async function hero(themeName) {
  const c = THEMES[themeName];
  const d = new Doc();
  const W = 848;
  const H = 372;
  const live = apps.filter((a) => a.live).length;
  const review = apps.length - live;
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

  const mx = 456;
  const my = 36;
  const mw = 360;
  const mh = 300;
  // Icon spots on the mat: x, y, rotation (deg). Newest app first.
  const spots = [
    [26, 30, -6], [138, 18, 4], [252, 34, 7],
    [44, 126, 4], [152, 118, -7], [262, 138, -3],
  ];
  const size = 74;

  const icons = apps.slice(0, spots.length).map((a, i) => {
    const [x, y, rot] = spots[i];
    const delay = 420 + i * 90;
    return (
      `<g transform="translate(${mx + x} ${my + y}) rotate(${rot} ${size / 2} ${size / 2})">` +
      `<g class="drop" style="animation-delay:${delay}ms">` +
      `<g class="bob" style="animation-delay:${1600 + i * 650}ms">` +
      `<rect x="2" y="7" width="${size - 4}" height="${size - 4}" rx="17" fill="#000" opacity="0.45" filter="url(#soft)"/>` +
      `<image href="${img(path.join(root, 'assets/src/icons', a.slug + '.jpg'))}" width="${size}" height="${size}" clip-path="url(#squircle)"/>` +
      `<rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="16.5" fill="none" stroke="#fff" stroke-opacity="0.14"/>` +
      `</g></g></g>`
    );
  });

  // Ruler numbers along the top of the mat, one unit = 24px.
  const ruler = [5, 10]
    .map((n) => `<text class="body" x="${mx + n * 24}" y="${my + 15}" font-size="10" text-anchor="middle" fill="${PAPER}" fill-opacity="0.5">${d.t('body', String(n))}</text>`)
    .join('');
  const ticks = Array.from({ length: 14 }, (_, i) => {
    const x = mx + (i + 1) * 24;
    const len = (i + 1) % 5 === 0 ? 0 : 4;
    return len ? `<line x1="${x}" y1="${my}" x2="${x}" y2="${my + len}" stroke="${PAPER}" stroke-opacity="0.35"/>` : '';
  }).join('');

  const noteX = mx + 18;
  const noteY = my + 210;
  const note =
    `<g transform="translate(${noteX} ${noteY}) rotate(-3)">` +
    `<g class="a" style="animation-delay:1050ms;animation-duration:.8s">` +
    `<rect x="2" y="6" width="164" height="78" rx="4" fill="#000" opacity="0.4" filter="url(#soft)"/>` +
    `<rect width="164" height="80" rx="4" fill="${PAPER}"/>` +
    `<rect x="62" y="-6" width="42" height="12" fill="${c.red}" opacity="0.55" transform="rotate(2 83 0)"/>` +
    `<text class="mono" x="12" y="20" font-size="8" letter-spacing="1" fill="#6b665b">${d.t('mono', 'NOV – DEC 2026')}</text>` +
    `<text class="title" x="12" y="42" font-size="19" fill="#1c1b18">${d.t('title', `${apps.length} iOS apps`)}</text>` +
    `<circle cx="15" cy="55.5" r="3" fill="${GREEN}"/>` +
    `<text class="mono" x="23" y="58.5" font-size="8" fill="#47433b">${d.t('mono', `${live} on the App Store`)}</text>` +
    (review
      ? `<circle cx="15" cy="68.5" r="2.6" fill="none" stroke="#6b665b" stroke-width="1"/>` +
        `<text class="mono" x="23" y="71.5" font-size="8" fill="#47433b">${d.t('mono', `${review} in Apple review`)}</text>`
      : '') +
    `</g></g>`;

  const bodyLines = [
    "I'm a software engineer. My day job is device",
    'telemetry, system health and real-time data.',
    "Since November 2026 I've also been shipping",
    'small games and apps for iPhone.',
  ];
  const body = bodyLines
    .map((l, i) => `<text class="body a" x="40" y="${262 + i * 23}" font-size="15.5" fill="${c.ink2}" style="animation-delay:${300 + i * 60}ms">${d.t('body', l)}</text>`)
    .join('');

  const label = `Emre Can Gunal, software engineer in Istanbul. ${words[apps.length] ?? apps.length} iPhone apps: ${apps.map((a) => a.name).join(', ')}.`;

  const content =
    `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="20" fill="${c.bg}" stroke="${c.line}"/>` +
    // left column
    `<g class="a"><circle cx="44" cy="62" r="3.4" fill="${c.red}"/>` +
    `<text class="mono" x="55" y="65.5" font-size="10" letter-spacing="1.6" fill="${c.ink3}">${d.t('mono', 'SOFTWARE ENGINEER · ISTANBUL')}</text></g>` +
    `<text class="disp a" x="37" y="142" font-size="72" letter-spacing="-1.5" fill="${c.ink}" style="animation-delay:80ms">${d.t('disp', 'Emre Can')}</text>` +
    `<text class="a" x="37" y="216" font-size="72" letter-spacing="-1.5" fill="${c.ink}" style="animation-delay:160ms">` +
    `<tspan class="dispi">${d.t('dispi', 'Gunal')}</tspan><tspan class="disp" fill="${c.red}">${d.t('disp', '.')}</tspan></text>` +
    body +
    // mat
    `<g class="a" style="animation-delay:150ms;animation-duration:.9s">` +
    `<rect x="${mx + 4}" y="${my + 14}" width="${mw - 8}" height="${mh - 8}" rx="16" fill="#000" opacity="${c.shadow}" filter="url(#mat)"/>` +
    `<rect x="${mx}" y="${my}" width="${mw}" height="${mh}" rx="14" fill="${MAT}"/>` +
    `<rect x="${mx}" y="${my}" width="${mw}" height="${mh}" rx="14" fill="url(#grid)"/>` +
    ticks + ruler +
    `<text class="mono" x="${mx + mw - 14}" y="${my + mh - 14}" font-size="8" letter-spacing="1" text-anchor="end" fill="${PAPER}" fill-opacity="0.5">${d.t('mono', 'APPS BELOW ↓')}</text>` +
    `</g>` +
    icons.join('') +
    note;

  const css =
    (await fontCss(d.used)) +
    BASE_CSS +
    `.drop{animation:drop .8s cubic-bezier(0.34,1.32,0.64,1) both;transform-box:fill-box;transform-origin:center}` +
    `@keyframes drop{from{opacity:0;transform:translateY(-28px) rotate(-8deg) scale(.94)}to{opacity:1;transform:none}}` +
    `.bob{animation:bob 6.5s ease-in-out infinite}` +
    `@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}`;

  return (
    svgOpen(W, H, label) +
    `<defs>` +
    `<clipPath id="squircle" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.2237"/></clipPath>` +
    `<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>` +
    `<filter id="mat" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="12"/></filter>` +
    `<pattern id="grid" width="120" height="120" patternUnits="userSpaceOnUse" x="${mx}" y="${my}">` +
    `<path d="M24 0V120M48 0V120M72 0V120M96 0V120M0 24H120M0 48H120M0 72H120M0 96H120" stroke="${PAPER}" stroke-opacity="0.07" fill="none"/>` +
    `<path d="M0 0V120M0 0H120" stroke="${PAPER}" stroke-opacity="0.16" fill="none"/></pattern>` +
    `</defs><style>${css}</style>` +
    content +
    `</svg>`
  );
}

// ---------- App card ----------
async function card(themeName, app, idx) {
  const c = THEMES[themeName];
  const d = new Doc();
  const W = 420;
  const H = 476;
  const cw = 412; // card drawn 4px inside the canvas, so cards in a row get a gap
  const ch = 468;

  const shotDir = path.join(root, 'assets/src/shots', app.slug);
  const shots = fs.readdirSync(shotDir).filter((f) => f.endsWith('.jpg')).sort();
  const N = shots.length;
  const SW = 106;
  const SH = 230;
  const STEP = SW + 12;
  const sx = 28;
  const sy = 26;
  const T = 3.2; // seconds each screenshot rests
  const M = 0.75; // seconds a move takes
  const D = 1.4 + idx * 0.53; // start, staggered so the cards don't move in sync

  const lightTint = luminance(app.tint[0]) > 0.55;
  const onTint = lightTint ? '#1c1b18' : PAPER;

  const defsShots = shots
    .map((f, i) =>
      `<g id="s${i}"><image href="${img(path.join(shotDir, f))}" width="${SW}" height="${SH}" preserveAspectRatio="xMidYMid slice" clip-path="url(#shot)"/>` +
      `<rect x="0.5" y="0.5" width="${SW - 1}" height="${SH - 1}" rx="10" fill="none" stroke="${onTint}" stroke-opacity="0.16"/></g>`,
    )
    .join('');
  const strip = Array.from({ length: N + 4 }, (_, k) => `<use href="#s${k % N}" x="${sx + k * STEP}" y="${sy}"/>`).join('');

  // Strip keyframes: rest, then slide one screenshot to the left, N times; the last
  // N+4 copies make the jump from -N*STEP back to 0 invisible.
  const total = N * T;
  const pct = (t) => r1((t / total) * 100);
  let kf = '';
  for (let k = 0; k < N; k++) {
    kf += `${pct(k * T)}%{transform:translateX(${-k * STEP}px)}`;
    kf += `${pct((k + 1) * T - M)}%{transform:translateX(${-k * STEP}px);animation-timing-function:${EASE_IN_OUT}}`;
  }
  kf += `100%{transform:translateX(${-N * STEP}px)}`;

  const dotGap = 10;
  const dots = shots
    .map((_, i) => {
      const cx = 12 + 388 / 2 - ((N - 1) * dotGap) / 2 + i * dotGap;
      const delay = r1(D + i * T - M / 2);
      return `<circle class="dot" cx="${cx}" cy="266" r="2.4" fill="${onTint}" style="opacity:${i === 0 ? 1 : 0.32};animation-delay:${delay}s"/>`;
    })
    .join('');
  const dotOn = r1(100 / N);
  const dotKf = `0%{opacity:.32}4%{opacity:1}${r1(dotOn - 4)}%{opacity:1}${dotOn}%{opacity:.32}100%{opacity:.32}`;

  const status = app.live ? 'ON THE APP STORE' : 'IN REVIEW';
  const pfs = 9;
  const pls = 1;
  const pw = 10 + 6 + 6 + monoWidth(status, pfs, pls) + 10;
  const px = 396 - pw;
  const pill = app.live
    ? `<rect x="${r1(px)}" y="321" width="${r1(pw)}" height="19" rx="9.5" fill="${c.pillBg}"/>` +
      `<circle cx="${r1(px + 13)}" cy="330.5" r="3" fill="${GREEN}"/>`
    : `<rect x="${r1(px + 0.5)}" y="321.5" width="${r1(pw - 1)}" height="18" rx="9" fill="none" stroke="${c.ink3}"/>` +
      `<circle cx="${r1(px + 13)}" cy="330.5" r="2.6" fill="none" stroke="${c.ink3}"/>`;
  const pillText = `<text class="mono" x="${r1(px + 22)}" y="333.6" font-size="${pfs}" letter-spacing="${pls}" fill="${app.live ? c.pillInk : c.ink2}">${d.t('mono', status)}</text>`;

  const desc = app.lines
    .map((l, i) => `<text class="body a" x="16" y="${372 + i * 21.5}" font-size="15" fill="${c.ink2}" style="animation-delay:${idx * 90 + 260 + i * 50}ms">${d.t('body', l)}</text>`)
    .join('');
  const footer = app.live ? 'VIEW ON THE APP STORE ↗' : 'MORE ON EMREGUNAL.GITHUB.IO ↗';

  const label = `${app.name}, ${app.kind} on iPhone. ${app.lines.join(' ')} ${app.live ? 'On the App Store.' : 'In Apple review.'}`;
  const del = (ms) => `style="animation-delay:${idx * 90 + ms}ms"`;

  const content =
    `<g transform="translate(4 4)">` +
    `<rect x="0.5" y="0.5" width="${cw - 1}" height="${ch - 1}" rx="22" fill="${c.card}" stroke="${c.line}"/>` +
    `<g class="a" ${del(0)}>` +
    `<rect x="12" y="12" width="388" height="262" rx="14" fill="url(#tint)"/>` +
    `<rect x="12" y="12" width="388" height="262" rx="14" fill="url(#grid)"/>` +
    `<g clip-path="url(#panel)"><g class="strip">${strip}</g></g>` +
    dots +
    `</g>` +
    `<g class="a" ${del(120)}>` +
    `<rect x="17" y="295" width="54" height="54" rx="12" fill="#000" opacity="${c.shadow * 0.8}" filter="url(#soft)"/>` +
    `<image href="${img(path.join(root, 'assets/src/icons', app.slug + '.jpg'))}" x="16" y="290" width="54" height="54" clip-path="url(#squircle)"/>` +
    `<rect x="16.5" y="290.5" width="53" height="53" rx="11.8" fill="none" stroke="${c.ink}" stroke-opacity="0.1"/>` +
    `</g>` +
    `<text class="title a" x="82" y="313" font-size="24" letter-spacing="-0.3" fill="${c.ink}" ${del(160)}>${d.t('title', app.name)}</text>` +
    `<text class="mono a" x="83" y="334" font-size="9.5" letter-spacing="1.2" fill="${c.ink3}" ${del(200)}>${d.t('mono', app.meta.toUpperCase())}</text>` +
    `<g class="a" ${del(220)}>${pill}${pillText}</g>` +
    desc +
    `<text class="mono a" x="16" y="446" font-size="9.5" letter-spacing="1.2" fill="${c.red}" ${del(420)}>${d.t('mono', footer)}</text>` +
    `</g>`;

  const css =
    (await fontCss(d.used)) +
    BASE_CSS +
    `.strip{animation:strip ${r1(total)}s linear ${D}s infinite}@keyframes strip{${kf}}` +
    `.dot{animation:dot ${r1(total)}s linear infinite}@keyframes dot{${dotKf}}`;

  return (
    svgOpen(W, H, label) +
    `<defs>` +
    `<linearGradient id="tint" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${app.tint[0]}"/><stop offset="1" stop-color="${app.tint[1]}"/></linearGradient>` +
    `<pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse" x="12" y="12"><path d="M0 0V24M0 0H24" stroke="${onTint}" stroke-opacity="0.07" fill="none"/></pattern>` +
    `<clipPath id="panel"><rect x="12" y="12" width="388" height="262" rx="14"/></clipPath>` +
    `<clipPath id="shot" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="${r1(10 / SW * 100) / 100}" ry="${r1(10 / SH * 100) / 100}"/></clipPath>` +
    `<clipPath id="squircle" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.2237"/></clipPath>` +
    `<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>` +
    defsShots +
    `</defs><style>${css}</style>` +
    content +
    `</svg>`
  );
}

// ---------- README apps block ----------
function appsBlock() {
  const items = apps.map((a) => {
    const href = a.live ? `https://apps.apple.com/app/id${a.id}` : 'https://emregunal.github.io/#apps';
    const alt = `${a.name}, ${a.kind} on iPhone. ${a.lines.join(' ')} ${a.live ? 'On the App Store.' : 'In Apple review.'}`;
    return (
      `<a href="${href}"><picture>` +
      `<source media="(prefers-color-scheme: dark)" srcset="assets/apps/${a.slug}-dark.svg">` +
      `<img src="assets/apps/${a.slug}-light.svg" width="420" alt="${esc(alt).replace(/"/g, '&quot;')}">` +
      `</picture></a>`
    );
  });
  return `<p align="center">\n${items.join('\n')}\n</p>`;
}

// ---------- Write ----------
fs.mkdirSync(path.join(root, 'assets/apps'), { recursive: true });
for (const theme of Object.keys(THEMES)) {
  fs.writeFileSync(path.join(root, `assets/hero-${theme}.svg`), await hero(theme));
  for (const [i, a] of apps.entries()) {
    fs.writeFileSync(path.join(root, `assets/apps/${a.slug}-${theme}.svg`), await card(theme, a, i));
  }
}

const readmeFile = path.join(root, 'README.md');
const readme = fs.readFileSync(readmeFile, 'utf8');
const start = '<!-- apps:start -->';
const end = '<!-- apps:end -->';
if (readme.includes(start) && readme.includes(end)) {
  const next =
    readme.slice(0, readme.indexOf(start) + start.length) +
    '\n' + appsBlock() + '\n' +
    readme.slice(readme.indexOf(end));
  fs.writeFileSync(readmeFile, next);
}
console.log(`Built ${apps.length} cards, ${apps.filter((a) => a.live).length} live.`);
