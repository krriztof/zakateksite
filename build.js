#!/usr/bin/env node
/**
 * Restauracja Zakątek - generator stron (czysty Node.js, bez zależności).
 *
 * Składa gotowe pliki *.html w katalogu głównym z części w folderze _src/:
 *
 *   _src/site.json          dane wspólne: telefon, e-mail, adres, godziny, PDF-y, pozycje menu
 *   _src/layout.html        szkielet każdej strony: <head>, nagłówek, {{tresc}}, stopka
 *   _src/partials/*.html    powtarzalne fragmenty (nagłówek, stopka, pasek CTA, wydarzenia...)
 *   _src/pages/*.html       treść poszczególnych podstron (nazwa pliku = nazwa strony wynikowej)
 *
 * Użycie:   node build.js        (lub: npm run build)
 *
 * Składnia w plikach _src:
 *   {{nazwa}}                  wstawia wartość z site.json lub z nagłówka strony (patrz niżej)
 *   {{> partial}}              wstawia _src/partials/partial.html
 *   {{> partial limit="4"}}    jw., ale tylko pierwsze 4 elementy oddzielone linią <!-- @item -->
 *   {{nawigacjaNaglowek}}      lista linków menu (z oznaczeniem bieżącej strony)
 *   {{nawigacjaStopka}}        lista linków menu do stopki
 *
 * Nagłówek strony w _src/pages/*.html (między liniami ---):
 *   tytul      - <title> strony
 *   opis       - meta description
 *   naglowek   - duży tytuł podstrony (partial page-title)
 *   wstep      - krótki opis pod tytułem
 *   okruszek   - nazwa strony w okruszkach (Strona główna / ...)
 *
 * Pliki wynikowe są nadpisywane przy każdym uruchomieniu - zmiany wprowadzaj w _src/.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SRC = path.join(ROOT, '_src');
const ITEM_MARKER = /^[ \t]*<!-- @item -->[ \t]*\r?\n/m;

const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

/* Dane wspólne + wartości wyliczane (jedno źródło prawdy dla numeru telefonu) */
function loadSite() {
  const site = JSON.parse(read(path.join(SRC, 'site.json')));
  site.telefonLink = 'tel:' + site.telefon.replace(/\s+/g, '');
  site.telefonKrotki = site.telefon.replace(/^\+48\s*/, '');
  return site;
}

/* Nagłówek strony: linie "klucz: wartość" między dwiema liniami --- */
function parsePage(text, file) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error(`${file}: brak nagłówka --- ... --- na początku pliku`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    if (!line.trim()) continue;
    const i = line.indexOf(':');
    if (i < 1) throw new Error(`${file}: niepoprawna linia nagłówka: "${line}"`);
    meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: text.slice(match[0].length) };
}

function navList(site, currentFile, withActive) {
  return site.nawigacja
    .map(({ plik, nazwa }) => {
      const active = withActive && plik === currentFile ? ' class="active" aria-current="page"' : '';
      return `<li><a href="${plik}"${active}>${nazwa}</a></li>`;
    })
    .join('\n');
}

function renderPartial(name, attrs, ctx, stack) {
  if (stack.includes(name)) throw new Error(`Zapętlone dołączanie partiala: ${[...stack, name].join(' > ')}`);
  const file = path.join(SRC, 'partials', `${name}.html`);
  if (!fs.existsSync(file)) throw new Error(`Brak pliku partiala: _src/partials/${name}.html`);
  let text = read(file);

  if (ITEM_MARKER.test(text)) {
    // tekst przed pierwszym @item to komentarz/instrukcja - nie trafia do wyniku
    let items = text.split(ITEM_MARKER).slice(1);
    if (attrs.limit) items = items.slice(0, Number(attrs.limit));
    text = items.join('');
  }
  return render(text, { ...ctx, attrs: { ...ctx.attrs, ...attrs } }, [...stack, name]);
}

/**
 * Podstawia {{> partial}} oraz {{zmienna}}.
 * Znacznik stojący samotnie w linii zastępuje całą linię (partial zachowuje własne wcięcia,
 * listy nawigacji dostają wcięcie znacznika) - dzięki temu wynikowy HTML jest równo sformatowany.
 */
function render(text, ctx, stack = []) {
  const parseAttrs = (s = '') => Object.fromEntries([...s.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const blockHelpers = {
    nawigacjaNaglowek: () => navList(ctx.site, ctx.plik, true),
    nawigacjaStopka: () => navList(ctx.site, ctx.plik, false),
    tresc: () => ctx.tresc,
  };

  // 1. Znaczniki w osobnej linii
  text = text.replace(/^([ \t]*)\{\{(>?)\s*([\w-]+)([^}]*)\}\}[ \t]*\n/gm, (all, indent, isPartial, name, rest) => {
    if (isPartial) {
      const out = renderPartial(name, parseAttrs(rest), ctx, stack);
      return out.endsWith('\n') ? out : out + '\n';
    }
    if (name === 'tresc') return ctx.tresc;
    if (blockHelpers[name]) return blockHelpers[name]().split('\n').map((l) => indent + l).join('\n') + '\n';
    return all; // zwykła zmienna - obsłuży ją krok 2
  });

  // 2. Znaczniki w środku linii
  text = text.replace(/\{\{(>?)\s*([\w-]+)([^}]*)\}\}/g, (all, isPartial, name, rest) => {
    if (isPartial) return renderPartial(name, parseAttrs(rest), ctx, stack).replace(/\n$/, '');
    if (blockHelpers[name]) return blockHelpers[name]();
    const sources = [ctx.attrs || {}, ctx.page, ctx.site];
    const source = sources.find((s) => name in s);
    const value = source ? source[name] : undefined;
    if (value === undefined || typeof value === 'object') {
      throw new Error(`Nieznana zmienna {{${name}}} (strona ${ctx.plik}, ${stack.length ? 'partial ' + stack.join(' > ') : 'treść strony'})`);
    }
    return String(value);
  });

  return text;
}

function build() {
  const site = loadSite();
  const layout = read(path.join(SRC, 'layout.html'));
  const pagesDir = path.join(SRC, 'pages');
  const files = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.html')).sort();

  // Najpierw składamy wszystkie strony, zapisujemy dopiero gdy żadna nie zgłosiła błędu
  const output = files.map((plik) => {
    const { meta, body } = parsePage(read(path.join(pagesDir, plik)), plik);
    const ctx = { site, page: { ...meta, plik }, plik };
    ctx.tresc = render(body, ctx);
    const html = render(layout, ctx);
    if (/\{\{|\}\}/.test(html)) throw new Error(`${plik}: w wyniku zostały nierozwinięte znaczniki {{ }}`);
    return [plik, html];
  });

  for (const [plik, html] of output) {
    fs.writeFileSync(path.join(ROOT, plik), html, 'utf8');
    console.log(`  zbudowano ${plik}`);
  }
  console.log(`Gotowe: ${output.length} stron.`);
}

try {
  build();
} catch (err) {
  console.error(`BŁĄD: ${err.message}`);
  process.exit(1);
}
