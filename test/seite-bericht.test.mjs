import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { seiteHtml, seitenDaten, alsAusdruck, MAX_AUSZUG } from '../lib/report/seite.mjs';
import { toHtml } from '../lib/report/html.mjs';

const t = (o = {}) => ({ id: 'gh:a/b#1', quelle: 'github', titel: 'Titel', url: 'https://github.com/a/b/issues/1', ort: 'a/b', sprache: 'python', alterTage: 12.4,
  codeVorhanden: true, fehlertext: true, labels: ['bug'], tags: ['x'], text: 'Text', loesbarkeit: 80, wirkung: 50, gesamt: 63, wirkungRoh: { sterne: 5000 }, ...o });
const boese = [
  t({ id: 'gh:a/b#1', titel: '</script><script>alert(1)</script>', text: '<!-- <script> \u2028 \u2029 </SCRIPT >' }),
  t({ id: 'gh:a/b#2', titel: '<img src=x onerror=alert(1)>', url: 'javascript:alert(1)', labels: ['</script>'], ort: '"><b>' }),
  t({ id: 'gh:a/b#3', titel: 'Bug \x1b]0;pwned\x07\x1b[2J\x00 \u202ehier', url: 'http://unsicher.example/' }),
  t({ id: 'gh:a/b#4', url: 'https://nutzer:geheim@a.example/' }),
  t({ id: 'gh:a/b#5', url: 'https://a.example/\u202egnp', sprache: null, alterTage: null }),
];
const scripts = (h) => [...h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map((m) => ({ attr: m[1].trim(), text: m[2] }));

test('Seite: feindliche Titel – JSON-Block lesbar, genau zwei Scripts, nur https', () => {
  const h = seiteHtml(boese);
  const s = scripts(h);
  assert.deepEqual(s.map((x) => x.attr), ['type="application/json" id="daten"', '']);
  assert.equal((h.match(/<script/gi) || []).length, 2);
  assert.equal((h.match(/<\/script/gi) || []).length, 2);
  assert.doesNotMatch(s[0].text, /[<\u2028\u2029]/);
  const daten = JSON.parse(s[0].text);
  assert.equal(daten[0].titel, '</script><script>alert(1)</script>', 'der Titel selbst bleibt erhalten');
  assert.equal(daten[2].titel, 'Bug hier', 'Steuerzeichen und Richtungswechsel sind weg');
  assert.deepEqual(daten.map((d) => d.url), ['https://github.com/a/b/issues/1', null, null, null, 'https://a.example/%E2%80%AEgnp']);
  assert.doesNotMatch(h, /<img|javascript:|http:\/\/|\x1b|\x07|\x00/);
});

test('Seite: Script-Hash stimmt mit der Policy überein, keine Lücken darin', () => {
  const h = seiteHtml(boese);
  const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(h)[1];
  const hash = createHash('sha256').update(scripts(h)[1].text, 'utf8').digest('base64');
  assert.ok(csp.includes(`script-src 'sha256-${hash}'`));
  assert.match(csp, /^default-src 'none';/);
  assert.doesNotMatch(csp.replace("style-src 'unsafe-inline'", ''), /unsafe|https?:|\*/);
});

test('Seite: eingebettetes Script hat gültige Syntax und braucht nichts von außen', () => {
  const h = seiteHtml([t()]);
  const code = scripts(h)[1].text;
  new vm.Script(code); // wirft bei Syntaxfehlern
  assert.doesNotMatch(code, /^\s*(?:import|export)\b/m);
  assert.doesNotMatch(h, /<(?:link|img|iframe|object|embed|base)\b|\bsrc=|@import|url\(|\son\w+=/i);
  assert.match(h, /<noscript>[\s\S]*scan --html[\s\S]*<\/noscript>/);
});

test('Seite: jedes Element, das die Ansicht sucht, steht im Gerüst', () => {
  const h = seiteHtml([]);
  const ids = [...scripts(h)[1].text.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]);
  assert.ok(ids.length > 10);
  for (const id of ids) assert.equal(h.split(` id="${id}"`).length, 2, id);
});

test('Seite: leerer Scan, bekannte und unbekannte Scan-Zeit', () => {
  assert.deepEqual(JSON.parse(scripts(seiteHtml([]))[0].text), []);
  assert.match(seiteHtml([]), /Zeit des Scans unbekannt/);
  assert.match(seiteHtml([], { scanZeit: '2026-11-01T08:00:00.000Z' }), /Scan vom 2026-11-01 08:00 UTC/);
});

test('seitenDaten: nur die nötigen Felder, gekürzt, mit Aufwand und Gründen', () => {
  const [d] = seitenDaten([t({ text: 'a\n\n\n\nb' + 'x'.repeat(5000), geheim: 'nein' })], { cfg: { sprachen: ['python'] } });
  assert.deepEqual(Object.keys(d).sort(), ['alterTage', 'aufwand', 'auszug', 'code', 'gesamt', 'gruende', 'id', 'labels', 'loesbarkeit', 'ort', 'quelle', 'sprache', 'tags', 'titel', 'url', 'wirkung']);
  assert.equal(d.auszug.length, MAX_AUSZUG);
  assert.ok(d.auszug.startsWith('a\n\nb') && d.auszug.endsWith('…'));
  assert.deepEqual([d.quelle, d.alterTage, d.aufwand], ['gh', 12, 'mittel']);
  assert.ok(d.gruende.includes('Sprache im Fokus (python)'));
});

test('seitenDaten: kaputte Einträge, doppelte IDs, fehlende Felder', () => {
  const d = seitenDaten([null, 'x', {}, { id: 7 }, { id: 'a' }, { id: 'a', titel: 'doppelt' }, { id: 'b', quelle: 'constructor', tags: 'x', labels: [1, 'l'], gesamt: 'hoch' }]);
  assert.deepEqual(d.map((x) => x.id), ['a', 'b']);
  assert.deepEqual([d[0].titel, d[0].url, d[0].gesamt, d[0].wirkung, d[0].alterTage, d[0].sprache], ['(ohne Titel)', null, null, null, null, null]);
  assert.deepEqual([d[1].quelle, d[1].tags, d[1].labels], [null, [], ['l']]);
  assert.ok(!JSON.stringify(d).includes('undefined'));
  assert.deepEqual(seitenDaten(undefined), []);
  const emoji = seitenDaten([{ id: 'e', text: 'x'.repeat(MAX_AUSZUG - 2) + '😀😀' }])[0].auszug;
  assert.ok(emoji.isWellFormed?.() ?? !/[\ud800-\udbff](?![\udc00-\udfff])/.test(emoji), 'kein halbes Emoji am Schnitt');
});

test('seitenDaten: lange Leerzeichenfolgen kosten keine quadratische Zeit', () => {
  const start = performance.now();
  const [d] = seitenDaten([t({ text: 'a  \nb' + ' '.repeat(300_000) + 'x' })]);
  assert.ok(performance.now() - start < 3000);
  assert.ok(d.auszug.startsWith('a\nb'));
});

test('seitenDaten: IDs sind auch nach dem Säubern eindeutig, Unsichtbares ist weg', () => {
  assert.equal(seitenDaten([{ id: 'a' }, { id: 'a\u200b' }, { id: '\u200b' }]).length, 1);
  assert.equal(seitenDaten([{ id: 'a', titel: 'x\u061c\u00ad\u{e0041}y 😀' }])[0].titel, 'xy 😀');
});

test('Seite: Policy sperrt base und Formulare, Zahl wird angesagt, hell und dunkel', () => {
  const h = seiteHtml([]);
  assert.match(h, /base-uri 'none'; form-action 'none'/);
  assert.match(h, /id="status"[^>]*aria-live="polite"/);
  assert.match(h, /prefers-color-scheme:dark/);
});

test('alsAusdruck: Exporte als Objekt, import und Script-Enden verboten, CRLF wird LF', () => {
  assert.deepEqual({ ...vm.runInNewContext(alsAusdruck('export const a = 1;\r\nexport function b() { return a + 1; }\r\n')) }.b(), 2);
  assert.ok(!alsAusdruck('const x = 1;\r\n').includes('\r'));
  assert.throws(() => alsAusdruck("import x from 'y';"), /importieren/);
  assert.throws(() => alsAusdruck('const x = "</script>";'), /weder/);
});

test('der einfache Bericht bleibt ohne Script', () => {
  assert.doesNotMatch(toHtml(boese), /<script/i);
});
