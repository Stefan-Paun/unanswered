// Lesbarkeit des HTML-Berichts: Kontrast nach WCAG AA, Tabellenbeschriftung, schmale Bildschirme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toHtml } from '../lib/report/html.mjs';
import { QUELLE_KURZ, QUELLE_NAME } from '../lib/report/summary.mjs';
import { QUELLEN } from '../lib/sources/index.mjs';

const fund = (quelle, o = {}) => ({ id: `x:${quelle}/1`, quelle, titel: `Fund ${quelle}`, url: 'https://example.com/1', ort: 'a/b', alterTage: 3, loesbarkeit: 100, wirkung: 40, gesamt: 63, ...o });
const punkt = (zeit, stimmen) => ({ zeit, stimmen, kommentare: 0 });
const eintrag = (id, o = {}) => ({ id, quelle: 'gitlab', titel: id, url: 'https://example.com/2', verlauf: [punkt('2026-11-01T08:00:00Z', 1), punkt('2026-11-03T08:00:00Z', 4)], ...o });
const VERLAUF = {
  letzter: '2026-11-03T08:00:00Z', vergleichMit: '2026-11-01T08:00:00Z', erster: false,
  neu: [eintrag('n')], steigt: [eintrag('s', { proTag: 1.5, zuwachs: 3, tage: 2 })], geloest: [eintrag('g', { zustand: 'geschlossen' })],
  verschwunden: [eintrag('v')], liegtLange: [eintrag('l', { scansOffen: 9 })], trefferliste: { topGesamt: 0 },
};
const namen = Object.values(QUELLEN).map((q) => q.name);
const bericht = toHtml([...namen, 'unbekannt'].map((q) => fund(q)), { fehler: ['so: kaputt'] }, VERLAUF);
const css = /<style>([\s\S]*?)<\/style>/.exec(bericht)[1];

// Inhalt des @media-Blocks (Klammern zählen) und das übrige CSS getrennt.
function teile(text) {
  const start = text.indexOf('@media');
  assert.ok(start >= 0, 'Regel für schmale Breiten fehlt');
  const auf = text.indexOf('{', start);
  let tiefe = 1;
  let i = auf + 1;
  for (; tiefe && i < text.length; i++) tiefe += text[i] === '{' ? 1 : text[i] === '}' ? -1 : 0;
  assert.equal(tiefe, 0);
  return { bedingung: text.slice(start, auf), schmal: text.slice(auf + 1, i - 1), breit: text.slice(0, start) + text.slice(i) };
}

// Letzter Wert einer Eigenschaft für genau diesen Selektor.
function wert(text, selektor, eigenschaft) {
  let w = null;
  for (const [, selektoren, rumpf] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selektoren.split(',').some((s) => s.trim() === selektor)) continue;
    for (const d of rumpf.split(';')) {
      const [name, ...rest] = d.split(':');
      if (name.trim() === eigenschaft) w = rest.join(':').trim();
    }
  }
  assert.ok(w, `${selektor} hat kein ${eigenschaft}`);
  return w;
}

function helligkeit(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function kontrast(a, b) {
  const [h, d] = [helligkeit(a), helligkeit(b)].sort((x, y) => y - x);
  return (h + 0.05) / (d + 0.05);
}

test('Kontrastformel: bekannte Werte', () => {
  assert.equal(kontrast('#000000', '#ffffff'), 21);
  assert.equal(kontrast('#6272a4', '#282a36').toFixed(2), '3.03');
});

test('jeder Text hat mindestens 4,5:1 auf seinem Hintergrund', () => {
  // Text-Selektor → Selektor des Elements, auf dessen Hintergrund er steht
  const paare = [
    ['body', 'body'], ['.sub', 'body'], ['small', 'body'], ['code', 'body'], ['footer', 'body'], ['.leer', 'body'], ['.err', 'body'],
    ['a', 'body'], ['thead th', 'body'], ['caption', 'body'], ['td.g', 'body'], ['h2', 'body'], ['.vgl', 'body'], ['.stat', 'body'], ['.vl small', 'body'],
    ['td[data-name]::before', 'body'],
    ['body', '.hinweis'],
    ['.ab', '.ab.neu'], ['.ab', '.ab.steigt'], ['.ab', '.ab.geloest'], ['.ab', '.ab.lange'], ['.ab', '.ab.weg'],
  ];
  for (const [text, grund] of paare) {
    const k = kontrast(wert(css, text, 'color'), wert(css, grund, 'background'));
    assert.ok(k >= 4.5, `${text} auf ${grund}: ${k.toFixed(2)}`);
  }
  // Jede Textfarbe im CSS muss oben stehen; Deckkraft würde die Rechnung umgehen.
  const bekannt = new Set([...paare.map(([t]) => t), '.q']);
  for (const [, selektoren, rumpf] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/(^|;)\s*color:/.test(rumpf)) continue;
    for (const s of selektoren.split(',')) assert.ok(bekannt.has(s.trim()), `Textfarbe ohne Kontrastprüfung: ${s.trim()}`);
  }
  assert.ok(!/opacity/.test(css));
  const marken = [...bericht.matchAll(/class="q" style="background:(#[0-9a-f]{6})"/g)].map((m) => m[1]);
  assert.equal(marken.length, namen.length + 1, 'auch die unbekannte Quelle hat eine Farbe');
  for (const m of marken) assert.ok(kontrast(wert(css, '.q', 'color'), m) >= 4.5, `Quelle auf ${m}`);
});

test('die Zahl steht neben dem Balken, nicht darin', () => {
  assert.match(bericht, /<span class="bar"><span class="spur"><i style="width:100%;background:#50fa7b"><\/i><\/span><b>100<\/b><\/span>/);
  assert.ok(bericht.includes('<i style="width:40%;background:#ff79c6"></i></span><b>40</b>'), 'Füllung folgt dem Wert');
  assert.equal(wert(css, '.spur i', 'display'), 'block');
  assert.equal(wert(css, '.spur i', 'height'), '100%');
  assert.ok(!/\.bar b\{[^}]*position/.test(css));
  // Gleich lange Spuren, sonst sind Lösbarkeit und Wirkung nicht vergleichbar: Die Spaltenköpfe sind verschieden breit.
  assert.equal(wert(teile(css).breit, '.spur', 'flex'), '0 0 70px');
});

test('Tabelle: Beschriftung und scope je Spalte', () => {
  assert.match(bericht, /<table[^>]*><caption>[^<]+<\/caption>/);
  const koepfe = bericht.match(/<th\b[^>]*>/g);
  assert.equal(koepfe.length, 5);
  for (const k of koepfe) assert.match(k, /scope="col"/);
});

test('jede Quelle hat einen ausgeschriebenen Namen am Kürzel', () => {
  assert.deepEqual(Object.keys(QUELLE_NAME).sort(), [...namen].sort());
  assert.deepEqual(Object.keys(QUELLE_KURZ).sort(), [...namen].sort());
  const zeilen = bericht.slice(bericht.indexOf('<tbody'));
  for (const q of namen) assert.ok(zeilen.includes(`<abbr title="${QUELLE_NAME[q]}">${QUELLE_KURZ[q]}</abbr>`), q);
  const abschnitte = bericht.slice(0, bericht.indexOf('<table'));
  assert.ok(abschnitte.includes('<abbr title="GitLab">GL</abbr>'), 'auch im Verlauf');
});

test('unbekannte Quelle: ?? ohne erfundenen Namen, auch bei „constructor“', () => {
  for (const q of ['unbekannt', 'constructor', undefined]) {
    const h = toHtml([fund(q)], {});
    assert.match(h, /class="q"[^>]*>\?\?<\/span>/);
    assert.ok(!h.includes('<abbr'));
  }
});

test('header, main und footer; Verlauf und Tabelle liegen in main', () => {
  for (const tag of ['header', 'main', 'footer']) assert.equal(bericht.split(`<${tag}>`).length, 2, tag);
  const pos = (s) => { const i = bericht.indexOf(s); assert.ok(i >= 0, s); return i; };
  const folge = ['<header>', '<h1>', '</header>', '<main>', 'class="vgl"', '<table', '</table>', '</main>', '<footer>'].map(pos);
  assert.deepEqual(folge, [...folge].sort((a, b) => a - b));
});

test('unter 640 px: Zeile als Block, Titel oben, Zahlen in einer Reihe mit Namen', () => {
  const { bedingung, schmal } = teile(css);
  assert.match(bedingung, /max-width:\s*639(\.\d+)?px/);
  assert.equal(wert(schmal, 'tbody tr', 'display'), 'grid');
  assert.equal(wert(schmal, 'td.p', 'grid-row'), '1');
  assert.equal(wert(schmal, 'td.p', 'grid-column'), '1/-1');
  // Gesamt, Lösbarkeit, Wirkung, Kürzel nebeneinander
  assert.equal(wert(schmal, 'tbody tr', 'grid-template-columns').split(' ').length, 4);
  for (const s of ['table', 'caption', 'tbody']) assert.equal(wert(schmal, s, 'display'), 'block');
  assert.equal(wert(schmal, '.vl li', 'flex-wrap'), 'wrap');
  assert.ok(bericht.includes('<meta name="viewport" content="width=device-width,initial-scale=1">'));
  // Nichts darf breiter werden als der Bildschirm: kein festes Mindestmaß, Umbruchverbot nur für Kurzes.
  assert.ok(!/min-width:\s*\d{3,}/.test(css.replace(/@media[^{]*/, '')));
  const fest = [...css.matchAll(/([^{}]+)\{[^{}]*white-space:\s*nowrap/g)].map((m) => m[1].trim());
  assert.deepEqual(fest.sort(), ['.bar b', '.q', 'thead', 'thead th']);
  // Spaltenköpfe nur optisch verstecken, sonst fehlen sie Vorleseprogrammen.
  assert.ok(!/display:\s*none|visibility:\s*hidden/.test(css));
  assert.match(wert(schmal, 'td[data-name]::before', 'content'), /attr\(data-name\)/);
  for (const n of ['Gesamt', 'Lösbarkeit', 'Wirkung']) assert.ok(bericht.includes(`data-name="${n}"`), n);
  assert.equal(wert(css, 'body', 'overflow-wrap'), 'anywhere');
});

test('Tabellenrollen bleiben, obwohl schmale Zeilen kein Tabellenlayout haben', () => {
  const n = (r) => bericht.split(`role="${r}"`).length - 1;
  const zeilen = namen.length + 1;
  assert.deepEqual([n('table'), n('rowgroup'), n('row'), n('columnheader'), n('cell')], [1, 2, zeilen + 1, 5, zeilen * 5]);
});

test('Links haben einen sichtbaren Fokusrahmen', () => {
  assert.ok(!/outline:\s*(none|0)/.test(css));
  const rahmen = wert(css, 'a:focus-visible', 'outline');
  assert.ok(kontrast(/#[0-9a-f]{6}/i.exec(rahmen)[0], wert(css, 'body', 'background')) >= 3);
});

test('Fremdtext ist in jedem Textfeld maskiert', () => {
  const x = '"><img src=x>';
  const boese = { id: x, titel: x, ort: x, sprache: x, quelle: x, gesamt: x, loesbarkeit: x, wirkung: x };
  const h = toHtml([fund('github', boese)], { when: x, gesamt: x, neu: x, fehler: [x] }, { ...VERLAUF, neu: [eintrag(x, { quelle: x, titel: x })] });
  assert.ok(!h.includes('<img'));
  assert.ok(h.includes('&quot;&gt;&lt;img src=x&gt;'));
});
