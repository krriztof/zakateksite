#!/usr/bin/env node
/**
 * Restauracja Zakątek - generator stron (czysty Node.js; paczka "sharp" tylko do miniatur zdjęć).
 *
 * Składa gotowe pliki *.html w katalogu głównym z części w folderze _src/:
 *
 *   _src/site.json             dane wspólne: telefon, e-mail, adres, godziny, PDF-y, pozycje menu
 *   _src/data/galeria.json     zdjęcia galerii (jedno zdjęcie = jeden wpis)
 *   _src/data/wydarzenia.json  wydarzenia w aktualnościach i na stronie głównej
 *   _src/layout.html           szkielet każdej strony: <head>, nagłówek, {{tresc}}, stopka
 *   _src/partials/*.html       powtarzalne fragmenty (nagłówek, stopka, pasek CTA...)
 *   _src/pages/*.html          treść podstron (nazwa pliku = nazwa strony wynikowej)
 *
 * Użycie:   node build.js        (lub: npm run build)
 *
 * Składnia w plikach _src:
 *   {{nazwa}}               wartość z nagłówka strony (patrz niżej) lub z site.json
 *   {{> partial}}           wstawia _src/partials/partial.html
 *   {{nawigacjaNaglowek}}   linki menu (z oznaczeniem bieżącej strony)
 *   {{nawigacjaStopka}}     linki menu do stopki
 *   {{galeriaFiltry}}       przyciski filtrów galerii (z kategorii w galeria.json)
 *   {{galeria}}             wszystkie zdjęcia z galeria.json
 *   {{galeriaGlowna}}       zdjęcia oznaczone "naGlownej" (zajawka na stronie głównej)
 *   {{wydarzenia}}          karty wydarzeń z wydarzenia.json (posortowane wg daty zakończenia)
 *   <faq-item id="..." pytanie="...">odpowiedź (HTML)</faq-item>   - pytanie FAQ (accordion)
 *   {{!-- notatka --}}      komentarz tylko dla edytujących (nie trafia na stronę)
 *
 * Nagłówek strony w _src/pages/*.html (między liniami ---):
 *   tytul, opis              - <title> i meta description
 *   naglowek, wstep, okruszek - tytuł podstrony, opis pod nim i nazwa w okruszkach
 *
 * Build tworzy też:
 *   assets/img/miniatury/   miniatury WebP zdjęć z assets/img/galeria i /wydarzenia (+ srcset w <img>);
 *                           bez zainstalowanego "sharp" krok jest pomijany z ostrzeżeniem
 *   assets/css/vendor.css   tylko te reguły Bootstrap / Bootstrap Icons, których strona używa
 *
 * Na koniec build sprawdza, czy wszystkie lokalne linki i pliki (zdjęcia, PDF-y, kotwice #)
 * istnieją. Strony są zapisywane dopiero, gdy nie ma żadnego błędu.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const SRC = path.join(ROOT, '_src');
const IMG = 'assets/img/'; // ścieżki zdjęć w plikach JSON podaje się względem tego folderu
const PLACEHOLDER = { src: 'assets/img/placeholder.svg', width: 1200, height: 1200 };

// Miniatury: mniejsze kopie zdjęć (WebP) do kafelków i kart; pełne zdjęcie tylko w powiększeniu
// i na ekranach, które go potrzebują. Tworzy je paczka "sharp" (npm install) - bez niej strona
// po prostu używa pełnych zdjęć.
const THUMB_DIR = 'assets/img/miniatury/';
const THUMB_SOURCES = ['galeria', 'wydarzenia']; // foldery w assets/img, z których powstają miniatury
const THUMB_WIDTH = 800;
const THUMB_QUALITY = 75;
// Atrybut sizes: ile miejsca zajmuje zdjęcie na ekranie - przeglądarka wybiera według tego plik
const SIZES = {
  kafelek: '(max-width: 575px) 50vw, 340px',                                 // galeria, zajawka galerii
  karta: '(max-width: 575px) 100vw, (max-width: 767px) 540px, 420px',      // karty wydarzeń
  domyslne: '(max-width: 991px) 100vw, 640px',                              // pozostałe zdjęcia w treści
};

/* ==========================================================================
   Narzędzia
   ========================================================================== */
const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const fail = (message) => { throw new Error(message); };
const pad = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const indentLines = (text, indent) => text.split('\n').map((l) => (l ? indent + l : l)).join('\n');

function readJson(relPath) {
  try {
    return JSON.parse(read(path.join(SRC, relPath)));
  } catch (err) {
    fail(`_src/${relPath}: niepoprawny JSON - ${err.message}`);
  }
}

function requireFields(obj, fields, where) {
  for (const f of fields) if (!obj[f]) fail(`${where}: brak pola "${f}"`);
}

/* ==========================================================================
   Wymiary zdjęć (width/height w HTML zapobiegają "skakaniu" strony przy ładowaniu)
   ========================================================================== */
function imageSize(relPath, where) {
  const file = path.join(ROOT, relPath);
  if (!fs.existsSync(file)) fail(`${where}: nie ma pliku ${relPath}`);
  const buf = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();

  if (ext === '.jpg' || ext === '.jpeg') return jpegSize(buf, relPath);
  if (ext === '.png') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (ext === '.svg') {
    const m = buf.toString('utf8').match(/<svg[^>]*?\bwidth="(\d+)"[^>]*?\bheight="(\d+)"/);
    if (m) return { width: Number(m[1]), height: Number(m[2]) };
  }
  return fail(`${where}: nie umiem odczytać wymiarów ${relPath} (obsługiwane: JPG, PNG, SVG z width/height)`);
}

function jpegSize(buf, relPath) {
  let pos = 2;
  let orientation = 1;
  while (pos < buf.length - 9) {
    if (buf[pos] !== 0xff) { pos++; continue; }
    const marker = buf[pos + 1];
    if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { pos++; continue; }
    const length = buf.readUInt16BE(pos + 2);
    if (marker === 0xe1 && buf.toString('ascii', pos + 4, pos + 8) === 'Exif') orientation = exifOrientation(buf, pos + 10);
    // SOF0-SOF15 (bez DHT/JPG/DAC) zawiera wysokość i szerokość obrazu
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = buf.readUInt16BE(pos + 5);
      const width = buf.readUInt16BE(pos + 7);
      // orientacja EXIF 5-8 = zdjęcie obrócone o 90° (np. z telefonu)
      return orientation >= 5 ? { width: height, height: width } : { width, height };
    }
    pos += 2 + length;
  }
  return fail(`${relPath}: nie udało się odczytać wymiarów pliku JPG`);
}

function exifOrientation(buf, tiff) {
  const le = buf.toString('ascii', tiff, tiff + 2) === 'II';
  const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const ifd = tiff + u32(tiff + 4);
  for (let i = 0, n = u16(ifd); i < n; i++) {
    const entry = ifd + 2 + i * 12;
    if (u16(entry) === 0x0112) return u16(entry + 8);
  }
  return 1;
}

/* ==========================================================================
   Daty po polsku (wydarzenia)
   ========================================================================== */
const DNI = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
const MIESIACE = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const MIESIACE_MIANOWNIK = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const MIESIACE_SKROT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

function parseDate(value, where, field) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value || '');
  if (!m) fail(`${where}: pole "${field}" musi mieć postać RRRR-MM-DD (lub RRRR-MM), jest "${value}"`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null];
  const check = new Date(y, mo - 1, d || 1);
  if (mo < 1 || mo > 12 || check.getMonth() !== mo - 1) fail(`${where}: nieistniejąca data "${value}" w polu "${field}"`);
  return { y, m: mo, d };
}

/**
 * Z pól "od" (i opcjonalnie "do") wylicza wszystko, co potrzebne karcie wydarzenia:
 * datę zakończenia (data-date), datetime, plakietkę dzień/miesiąc i tekst z dniem tygodnia.
 */
function eventDates(ev, where) {
  const od = parseDate(ev.od, where, 'od');
  const doo = ev.do ? parseDate(ev.do, where, 'do') : null;
  if (doo && !doo.d) fail(`${where}: pole "do" musi być pełną datą RRRR-MM-DD`);
  const end = doo || (od.d ? od : { y: od.y, m: od.m, d: new Date(od.y, od.m, 0).getDate() });
  const iso = (x) => `${x.y}-${pad(x.m)}-${pad(x.d)}`;
  if (od.d && iso(od) > iso(end)) fail(`${where}: data "od" jest późniejsza niż "do"`);

  const single = !doo || (od.d && iso(od) === iso(end));
  const sameMonth = od.y === end.y && od.m === end.m;
  let badge;
  let text;

  if (!od.d) {
    badge = [MIESIACE_SKROT[od.m - 1], String(od.y)];
    text = `${MIESIACE_MIANOWNIK[od.m - 1]} ${od.y}`;
  } else if (single) {
    badge = [pad(od.d), MIESIACE_SKROT[od.m - 1]];
    text = `${DNI[new Date(od.y, od.m - 1, od.d).getDay()]}, ${od.d} ${MIESIACE[od.m - 1]} ${od.y}`;
  } else if (sameMonth) {
    badge = [`${od.d}-${end.d}`, MIESIACE_SKROT[od.m - 1]];
    text = `${od.d} - ${end.d} ${MIESIACE[od.m - 1]} ${od.y}`;
  } else {
    badge = [pad(od.d), MIESIACE_SKROT[od.m - 1]];
    text = od.y === end.y
      ? `${od.d} ${MIESIACE[od.m - 1]} - ${end.d} ${MIESIACE[end.m - 1]} ${end.y}`
      : `${od.d} ${MIESIACE[od.m - 1]} ${od.y} - ${end.d} ${MIESIACE[end.m - 1]} ${end.y}`;
  }

  return { endDate: iso(end), datetime: ev.od, badge, text: ev.dataOpis || text };
}

/* ==========================================================================
   Dane: wydarzenia i galeria -> HTML
   ========================================================================== */
function renderEvents(data, site) {
  if (!Array.isArray(data.wydarzenia)) fail('wydarzenia.json: brak listy "wydarzenia"');

  return data.wydarzenia
    .map((ev, i) => {
      const where = `wydarzenia.json, wpis ${i + 1}${ev.tytul ? ` ("${ev.tytul}")` : ''}`;
      requireFields(ev, ['tytul', 'od', 'opis', 'przycisk'], where);
      if (!ev.drugiPrzycisk && !ev.temat) fail(`${where}: podaj "temat" (temat e-maila) albo "drugiPrzycisk"`);
      return { ev, where, dates: eventDates(ev, where) };
    })
    .sort((a, b) => a.dates.endDate.localeCompare(b.dates.endDate))
    .map(({ ev, where, dates }, i) => {
      const img = ev.obraz
        ? { src: IMG + ev.obraz, ...imageSize(IMG + ev.obraz, where), alt: ev.obrazOpis || '' }
        : { ...PLACEHOLDER, alt: '' };

      const meta = [['calendar-event', dates.text]];
      if (ev.godziny) meta.push(['clock', ev.godziny]);
      if (ev.osoby) meta.push(['people', ev.osoby]);
      if (ev.dodatkowo) meta.push([ev.dodatkowo.ikona, ev.dodatkowo.tekst]);
      if (ev.cena) meta.push(['cash-coin', ev.cena]);

      const second = ev.drugiPrzycisk || {
        tekst: 'Napisz do nas',
        link: `mailto:${site.email}?subject=${encodeURIComponent(ev.temat)}`,
      };
      const delay = i % 3 ? ` data-reveal-delay="${(i % 3) * 100}"` : '';

      return [
        `<div class="event-col col-lg-4 col-md-6" data-reveal${delay}>`,
        `  <article class="event-card" data-date="${dates.endDate}">`,
        '    <div class="event-img">',
        `      ${imgTag(img, SIZES.karta)}`,
        `      <time class="event-date" datetime="${dates.datetime}"><span class="day">${dates.badge[0]}</span><span class="month">${dates.badge[1]}</span></time>`,
        ev.etykieta ? `      <span class="event-badge">${esc(ev.etykieta)}</span>` : null,
        '    </div>',
        '    <div class="event-body">',
        `      <h3>${esc(ev.tytul)}</h3>`,
        '      <ul class="event-meta">',
        ...meta.map(([icon, t]) => `        <li><i class="bi bi-${icon}" aria-hidden="true"></i>${esc(t)}</li>`),
        '      </ul>',
        `      <p>${esc(ev.opis)}</p>`,
        '      <div class="event-actions">',
        `        <a class="btn-accent btn-sm" href="${site.telefonLink}"><i class="bi bi-telephone"></i> ${esc(ev.przycisk)}</a>`,
        `        <a class="btn-outline btn-sm" href="${esc(second.link)}">${esc(second.tekst)}</a>`,
        '      </div>',
        '    </div>',
        '  </article>',
        '</div>',
      ].filter((l) => l !== null).join('\n');
    })
    .join('\n');
}

function galleryImages(data) {
  const kategorie = data.kategorie || fail('galeria.json: brak obiektu "kategorie"');
  if (!Array.isArray(data.zdjecia)) fail('galeria.json: brak listy "zdjecia"');

  return data.zdjecia.map((z, i) => {
    const where = `galeria.json, wpis ${i + 1}${z.podpis ? ` ("${z.podpis}")` : ''}`;
    requireFields(z, ['kategoria', 'podpis'], where);
    if (!kategorie[z.kategoria]) fail(`${where}: nieznana kategoria "${z.kategoria}" (dostępne: ${Object.keys(kategorie).join(', ')})`);
    if (z.plik && !z.opis) fail(`${where}: brak pola "opis" (opis zdjęcia dla niewidomych i Google)`);
    const img = z.plik
      ? { src: IMG + z.plik, ...imageSize(IMG + z.plik, where), alt: z.opis }
      : { ...PLACEHOLDER, alt: `Zdjęcie wkrótce: ${z.podpis}` };
    return { ...z, img, etykieta: kategorie[z.kategoria] };
  });
}

/** Znacznik <img>; "sizes" tylko dla prawdziwych zdjęć (grafika zastępcza nie ma miniatur). */
const imgTag = (img, sizes) => {
  const sizesAttr = sizes && img.src !== PLACEHOLDER.src ? ` sizes="${sizes}"` : '';
  return `<img src="${esc(img.src)}" width="${img.width}" height="${img.height}" loading="lazy"${sizesAttr} alt="${esc(img.alt)}">`;
};

function renderGallery(data) {
  return galleryImages(data).map((z) => [
    `<li class="gallery-item" data-category="${z.kategoria}">`,
    `  <a href="${esc(z.img.src)}" data-lightbox="galeria" data-caption="${esc(z.podpis)}">`,
    `    ${imgTag(z.img, SIZES.kafelek)}`,
    `    <span class="gallery-tag">${esc(z.etykieta)}</span>`,
    '  </a>',
    '</li>',
  ].join('\n')).join('\n');
}

function renderGalleryHome(data) {
  return galleryImages(data)
    .filter((z) => z.naGlownej)
    .sort((a, b) => a.naGlownej - b.naGlownej)
    .map((z) => `<li class="gallery-item"><a href="${esc(z.img.src)}" data-lightbox="home">${imgTag(z.img, SIZES.kafelek)}</a></li>`)
    .join('\n');
}

function renderGalleryFilters(data) {
  const buttons = [['all', 'Wszystkie'], ...Object.entries(data.kategorie)];
  return buttons
    .map(([key, label], i) => `<button type="button" data-filter="${key}" aria-pressed="${i === 0}">${esc(label)}<span class="count"></span></button>`)
    .join('\n');
}

/* ==========================================================================
   Komponent FAQ: <faq-item id="..." pytanie="...">odpowiedź</faq-item>
   ========================================================================== */
function expandFaqItems(text, plik) {
  const ids = new Set();
  const out = text.replace(
    /^([ \t]*)<faq-item id="([^"]+)" pytanie="([^"]+)">[ \t]*\n([\s\S]*?)\n[ \t]*<\/faq-item>[ \t]*$/gm,
    (all, b, id, pytanie, body) => {
      if (ids.has(id)) fail(`${plik}: powtórzone id pytania FAQ "${id}" - każde musi być unikalne`);
      ids.add(id);
      const lines = body.split('\n');
      const minIndent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
      const answer = lines.map((l) => (l.trim() ? `${b}      ${l.slice(minIndent)}` : '')).join('\n');
      return [
        `${b}<div class="faq-item" id="${id}">`,
        `${b}  <h3><button type="button" class="faq-question" aria-expanded="false" aria-controls="faq-a-${id}">${pytanie}<i class="faq-icon bi bi-chevron-down" aria-hidden="true"></i></button></h3>`,
        `${b}  <div class="faq-answer" id="faq-a-${id}">`,
        `${b}    <div class="faq-answer-inner"><div>`,
        answer,
        `${b}    </div></div>`,
        `${b}  </div>`,
        `${b}</div>`,
      ].join('\n');
    }
  );
  if (out.includes('<faq-item')) fail(`${plik}: niepoprawny znacznik <faq-item> (wymagane: id, pytanie i zamykające </faq-item> w osobnej linii)`);
  return out;
}

/* ==========================================================================
   Szablony
   ========================================================================== */
function loadSite() {
  const site = readJson('site.json');
  requireFields(site, ['telefon', 'email'], '_src/site.json');
  site.telefonLink = 'tel:' + site.telefon.replace(/\s+/g, '');
  site.telefonKrotki = site.telefon.replace(/^\+48\s*/, '');
  return site;
}

function parsePage(text, file) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) fail(`${file}: brak nagłówka --- ... --- na początku pliku`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    if (!line.trim()) continue;
    const i = line.indexOf(':');
    if (i < 1) fail(`${file}: niepoprawna linia nagłówka: "${line}"`);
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
  if (stack.includes(name)) fail(`Zapętlone dołączanie partiala: ${[...stack, name].join(' > ')}`);
  const file = path.join(SRC, 'partials', `${name}.html`);
  if (!fs.existsSync(file)) fail(`Brak pliku partiala: _src/partials/${name}.html`);
  return render(read(file), { ...ctx, attrs: { ...ctx.attrs, ...attrs } }, [...stack, name]);
}

/**
 * Podstawia {{> partial}}, {{pomocnik}} i {{zmienna}}.
 * Znacznik stojący samotnie w linii zastępuje całą linię: partial zachowuje własne wcięcia,
 * a wynik pomocnika (lista nawigacji, galeria, wydarzenia) dostaje wcięcie znacznika.
 */
function render(text, ctx, stack = []) {
  const parseAttrs = (s = '') => Object.fromEntries([...s.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const helpers = {
    nawigacjaNaglowek: () => navList(ctx.site, ctx.plik, true),
    nawigacjaStopka: () => navList(ctx.site, ctx.plik, false),
    galeria: () => ctx.cache('galeria', () => renderGallery(ctx.data.galeria)),
    galeriaGlowna: () => ctx.cache('galeriaGlowna', () => renderGalleryHome(ctx.data.galeria)),
    galeriaFiltry: () => ctx.cache('galeriaFiltry', () => renderGalleryFilters(ctx.data.galeria)),
    wydarzenia: () => ctx.cache('wydarzenia', () => renderEvents(ctx.data.wydarzenia, ctx.site)),
  };

  // 0. Komentarze tylko dla edytujących {{!-- ... --}} - nie trafiają na stronę
  text = text.replace(/^[ \t]*\{\{!--[\s\S]*?--\}\}[ \t]*\n/gm, '').replace(/\{\{!--[\s\S]*?--\}\}/g, '');

  // 1. Znaczniki w osobnej linii
  text = text.replace(/^([ \t]*)\{\{(>?)\s*([\w-]+)([^}]*)\}\}[ \t]*\n/gm, (all, indent, isPartial, name, rest) => {
    if (isPartial) {
      const out = renderPartial(name, parseAttrs(rest), ctx, stack);
      return out.endsWith('\n') ? out : out + '\n';
    }
    if (name === 'tresc') return ctx.tresc;
    if (helpers[name]) return indentLines(helpers[name](), indent) + '\n';
    return all; // zwykła zmienna - obsłuży ją krok 2
  });

  // 2. Znaczniki w środku linii
  text = text.replace(/\{\{(>?)\s*([\w-]+)([^}]*)\}\}/g, (all, isPartial, name, rest) => {
    if (isPartial) return renderPartial(name, parseAttrs(rest), ctx, stack).replace(/\n$/, '');
    if (helpers[name]) return helpers[name]();
    const source = [ctx.attrs || {}, ctx.page, ctx.site].find((s) => name in s);
    const value = source ? source[name] : undefined;
    if (value === undefined || typeof value === 'object') {
      fail(`Nieznana zmienna {{${name}}} (strona ${ctx.plik}, ${stack.length ? 'partial ' + stack.join(' > ') : 'treść strony'})`);
    }
    return String(value);
  });

  return text;
}

/* ==========================================================================
   Kontrola linków: każdy lokalny href/src musi wskazywać istniejący plik,
   a kotwica #id - istniejący element na stronie docelowej.
   ========================================================================== */
function checkLinks(output, data, generatedFiles = []) {
  const generated = new Set(generatedFiles);
  const ids = new Map(output.map(([plik, html]) => [plik, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
  const galleryFilters = new Set(Object.keys(data.galeria.kategorie));
  const errors = [];

  for (const [plik, html] of output) {
    for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      if (/^(?:[a-z]+:|\/\/)/i.test(url)) continue; // http:, mailto:, tel:, data:
      const [rawPath, hash] = url.replace(/&amp;/g, '&').split('#');
      const target = (rawPath.split('?')[0] || plik);
      if (!ids.has(target) && !generated.has(target) && !fs.existsSync(path.join(ROOT, decodeURI(target)))) {
        errors.push(`${plik}: link do nieistniejącego pliku "${url}"`);
        continue;
      }
      if (hash && ids.has(target) && !ids.get(target).has(hash) && !(target === 'galeria.html' && galleryFilters.has(hash))) {
        errors.push(`${plik}: kotwica "#${hash}" nie istnieje w ${target}`);
      }
    }
  }
  if (errors.length) fail(`Znaleziono błędne linki:\n  - ${errors.join('\n  - ')}`);
}

/* ==========================================================================
   CSS bibliotek: z pełnego Bootstrapa i Bootstrap Icons zostawiamy tylko reguły
   dla klas faktycznie użytych na stronach i w main.js -> assets/css/vendor.css
   (zamiast ~330 KB). Nowa klasa Bootstrapa w HTML = po prostu kolejny build.
   ========================================================================== */
const VENDOR_SOURCES = [
  { file: 'assets/vendor/bootstrap/css/bootstrap.min.css' },
  {
    file: 'assets/vendor/bootstrap-icons/bootstrap-icons.css',
    // ścieżki do fontów względem nowego położenia pliku (assets/css/)
    fix: (css) => css.replace(/url\("\.\/fonts\//g, 'url("../vendor/bootstrap-icons/fonts/'),
  },
];
const VENDOR_OUT = 'assets/css/vendor.css';

/** Dzieli tekst po separatorze, pomijając wnętrza nawiasów i cudzysłowów. */
function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === separator && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts;
}

/** Prosty parser CSS: zwraca listę komentarzy /*! *\/, reguł i bloków @media/@supports. */
function parseCss(css) {
  const nodes = [];
  let i = 0;
  while (i < css.length) {
    if (/\s/.test(css[i])) { i++; continue; }
    if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2) + 2;
      if (css.startsWith('/*!', i)) nodes.push({ comment: css.slice(i, end) });
      i = end;
      continue;
    }
    // prelude (selektor lub @reguła) do "{" albo ";"
    let j = i;
    let quote = null;
    while (j < css.length && (quote || (css[j] !== '{' && css[j] !== ';'))) {
      if (quote) { if (css[j] === '\\') j++; else if (css[j] === quote) quote = null; } else if (css[j] === '"' || css[j] === "'") quote = css[j];
      j++;
    }
    const prelude = css.slice(i, j).trim();
    if (css[j] === ';') { i = j + 1; continue; } // @charset / @import - pomijamy
    // ciało do pasującego "}"
    let depth = 1;
    let k = j + 1;
    quote = null;
    while (k < css.length && depth) {
      const ch = css[k];
      if (quote) { if (ch === '\\') k++; else if (ch === quote) quote = null; } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') depth--;
      k++;
    }
    const body = css.slice(j + 1, k - 1);
    nodes.push(/^@(media|supports|container|layer)\b/.test(prelude) ? { prelude, children: parseCss(body) } : { prelude, body });
    i = k;
  }
  return nodes;
}

function purgeCss(nodes, used) {
  const keepSelector = (sel) => {
    if (sel.includes('data-bs-theme=dark')) return false; // ciemny motyw Bootstrapa - nieużywany
    const withoutNot = sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '');
    const classes = [...withoutNot.matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => m[1].replace(/\\/g, ''));
    return classes.every((c) => used.has(c));
  };
  const keyframes = [];
  const out = [];
  for (const node of nodes) {
    if (node.comment) out.push(node.comment);
    else if (node.children) {
      const inner = purgeCss(node.children, used);
      if (inner) out.push(`${node.prelude}{${inner}}`);
    } else if (/^@(-webkit-)?keyframes\b/.test(node.prelude)) keyframes.push(node);
    else if (node.prelude.startsWith('@')) out.push(`${node.prelude}{${node.body}}`); // @font-face itp.
    else {
      const selectors = splitTopLevel(node.prelude, ',').map((s) => s.trim()).filter(keepSelector);
      if (selectors.length) out.push(`${selectors.join(',')}{${node.body}}`);
    }
  }
  const css = out.join('\n');
  // animacje zostają tylko, jeśli któraś z zachowanych reguł ich używa
  const usedKeyframes = keyframes.filter((k) => css.includes(k.prelude.split(/\s+/)[1]));
  return [css, ...usedKeyframes.map((k) => `${k.prelude}{${k.body}}`)].filter(Boolean).join('\n');
}

function collectUsedClasses(output) {
  const used = new Set();
  const addTokens = (text) => text.split(/[^\w-]+/).forEach((t) => t && used.add(t));
  const scripts = [read(path.join(ROOT, 'assets/js/main.js'))];
  for (const [, html] of output) {
    for (const m of html.matchAll(/\sclass="([^"]*)"/g)) addTokens(m[1]);
    for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) scripts.push(m[1]);
  }
  // klasy dodawane przez JS: wszystkie słowa z napisów w skryptach (nadmiar nie szkodzi)
  for (const js of scripts) for (const m of js.matchAll(/(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g)) addTokens(m[2]);
  return used;
}

function buildVendorCss(output) {
  const used = collectUsedClasses(output);
  let before = 0;
  const css = VENDOR_SOURCES.map(({ file, fix }) => {
    const source = read(path.join(ROOT, file));
    before += Buffer.byteLength(source);
    return purgeCss(parseCss(fix ? fix(source) : source), used);
  }).join('\n');
  const header = `/* PLIK GENEROWANY przez build.js - reguły Bootstrap i Bootstrap Icons użyte na stronie.\n   Nie edytuj ręcznie; źródła: ${VENDOR_SOURCES.map((s) => s.file).join(', ')} */\n`;
  return { css: header + css + '\n', before };
}

/* ==========================================================================
   Miniatury zdjęć (WebP) + srcset
   Spis miniatur: assets/img/miniatury/miniatury.json (skrót pliku źródłowego -> miniatura).
   Miniatura powstaje ponownie tylko, gdy zmieni się zdjęcie albo ustawienia (szerokość/jakość).
   ========================================================================== */
function listThumbSources() {
  const found = [];
  const walk = (rel) => {
    const dir = path.join(ROOT, IMG, rel);
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (/\.(jpe?g|png)$/i.test(entry.name)) found.push(child);
    }
  };
  THUMB_SOURCES.forEach(walk);
  return found.sort();
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}

async function ensureThumbnails() {
  const thumbRoot = path.join(ROOT, THUMB_DIR);
  const manifestFile = path.join(thumbRoot, 'miniatury.json');
  const previous = fs.existsSync(manifestFile) ? JSON.parse(read(manifestFile)) : {};
  const settings = `${THUMB_WIDTH}px/q${THUMB_QUALITY}`;
  const manifest = {};
  const missing = [];
  let created = 0;

  let sharp = null;
  try {
    sharp = require('sharp');
  } catch {
    /* paczka nie jest zainstalowana - miniatury zostaną pominięte */
  }

  for (const rel of listThumbSources()) {
    const source = path.join(ROOT, IMG, rel);
    const hash = crypto.createHash('sha1').update(fs.readFileSync(source)).digest('hex');
    const plik = rel.replace(/\.[^.]+$/, '.webp');
    const target = path.join(thumbRoot, plik);
    const prev = previous[rel];

    if (prev && prev.hash === hash && prev.ustawienia === settings && fs.existsSync(target)) {
      manifest[rel] = prev;
      continue;
    }
    if (!sharp) {
      missing.push(rel);
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const info = await sharp(source)
      .rotate() // obrót według EXIF (zdjęcia z telefonu)
      .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
      .webp({ quality: THUMB_QUALITY })
      .toFile(target);
    manifest[rel] = { hash, ustawienia: settings, plik, width: info.width, height: info.height };
    created++;
  }

  // Usuń miniatury zdjęć, których już nie ma (albo które się zmieniły, a nie powstały na nowo)
  const keep = new Set(Object.values(manifest).map((t) => path.join(thumbRoot, t.plik)));
  let removed = 0;
  for (const file of listFiles(thumbRoot)) {
    if (file.endsWith('.webp') && !keep.has(file)) { fs.unlinkSync(file); removed++; }
  }

  const json = JSON.stringify(manifest, null, 2) + '\n';
  const hasThumbs = Object.keys(manifest).length > 0;
  if (!hasThumbs && fs.existsSync(manifestFile)) fs.unlinkSync(manifestFile);
  else if (hasThumbs && (!fs.existsSync(manifestFile) || read(manifestFile) !== json)) {
    fs.mkdirSync(thumbRoot, { recursive: true });
    fs.writeFileSync(manifestFile, json, 'utf8');
  }
  return { manifest, created, removed, missing };
}

/** Zdjęcia z assets/img/galeria|wydarzenia dostają miniaturę jako src i srcset z pełnym plikiem. */
function addResponsiveImages(html, thumbs) {
  return html.replace(/<img\b([^>]*)>/g, (all, attrs) => {
    const src = attrs.match(/\ssrc="assets\/img\/([^"]+)"/); // kolejność atrybutów dowolna
    const thumb = src && thumbs[src[1]];
    if (!thumb || /\ssrcset=/.test(attrs)) return all;
    const rel = src[1];
    const thumbSrc = THUMB_DIR + thumb.plik;
    const { width } = imageSize(IMG + rel, 'miniatury');
    if (thumb.width >= width) return `<img${attrs.replace(src[0], ` src="${thumbSrc}"`)}>`; // zdjęcie i tak małe
    const sizes = /\ssizes="/.test(attrs) ? '' : ` sizes="${SIZES.domyslne}"`;
    return `<img${attrs.replace(src[0], ` src="${thumbSrc}" srcset="${thumbSrc} ${thumb.width}w, ${IMG}${rel} ${width}w"${sizes}`)}>`;
  });
}

/* ==========================================================================
   Budowanie
   ========================================================================== */
async function build() {
  const site = loadSite();
  const data = { galeria: readJson('data/galeria.json'), wydarzenia: readJson('data/wydarzenia.json') };
  const layout = read(path.join(SRC, 'layout.html'));
  const pagesDir = path.join(SRC, 'pages');
  const files = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.html')).sort();
  const memo = new Map();
  const cache = (key, fn) => (memo.has(key) ? memo.get(key) : memo.set(key, fn()).get(key));

  const thumbs = await ensureThumbnails();

  // Najpierw składamy wszystkie strony, zapisujemy dopiero gdy żadna nie zgłosiła błędu
  const output = files.map((plik) => {
    const { meta, body } = parsePage(read(path.join(pagesDir, plik)), plik);
    const ctx = { site, data, cache, page: { ...meta, plik }, plik };
    ctx.tresc = render(expandFaqItems(body, plik), ctx);
    const html = addResponsiveImages(render(layout, ctx), thumbs.manifest);
    if (/\{\{|\}\}/.test(html)) fail(`${plik}: w wyniku zostały nierozwinięte znaczniki {{ }}`);
    return [plik, html];
  });

  checkLinks(output, data, [VENDOR_OUT]);
  const vendor = buildVendorCss(output);

  for (const [plik, html] of output) {
    fs.writeFileSync(path.join(ROOT, plik), html, 'utf8');
    console.log(`  zbudowano ${plik}`);
  }
  fs.writeFileSync(path.join(ROOT, VENDOR_OUT), vendor.css, 'utf8');
  const kb = (n) => `${Math.round(n / 1024)} KB`;
  console.log(`  zbudowano ${VENDOR_OUT} (${kb(Buffer.byteLength(vendor.css))} zamiast ${kb(vendor.before)})`);
  const thumbCount = Object.keys(thumbs.manifest).length;
  console.log(`  miniatury: ${thumbCount} (nowe: ${thumbs.created}, usunięte: ${thumbs.removed})`);
  console.log(`Gotowe: ${output.length} stron, ${data.galeria.zdjecia.length} pozycji w galerii, ${data.wydarzenia.wydarzenia.length} wydarzeń.`);

  if (thumbs.missing.length) {
    const pkg = JSON.parse(read(path.join(ROOT, 'package.json')));
    const install = pkg.devDependencies && pkg.devDependencies.sharp ? 'npm install' : 'npm install --save-dev sharp';
    console.warn(
      `\nUWAGA: brak miniatur dla ${thumbs.missing.length} zdjęć - strona użyje dla nich pełnych plików:\n` +
      thumbs.missing.map((f) => `  - ${IMG}${f}`).join('\n') +
      `\nAby je utworzyć, zainstaluj raz paczkę do obróbki zdjęć: ${install} - i uruchom build ponownie.`
    );
  }
}

build().catch((err) => {
  console.error(`BŁĄD: ${err.message}`);
  process.exit(1);
});
