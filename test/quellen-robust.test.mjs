// Stack Overflow und Discourse: Wiederholung bei Serverfehlern, kaputte Einträge, Kürzung, Geheimnisse, Links im Markdown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sucheStackoverflow, parseFragen, leseFragen, MAX_BACKOFF_SEK } from '../lib/sources/stackoverflow.mjs';
import { sucheDiscourse, parseThemen, leseThemen, istHost } from '../lib/sources/discourse.mjs';
import { sammle } from '../lib/sources/index.mjs';
import { MAX_TEXT, MAX_TITEL, MAX_LABELS } from '../lib/sources/gemeinsam.mjs';
import { erkenneSprache, alsIso } from '../lib/normalize.mjs';
import { toMarkdown } from '../lib/report/markdown.mjs';

const JETZT = Date.parse('2026-11-01T00:00:00Z');
const ok = (daten) => ({ ok: true, status: 200, headers: new Map(), text: async () => JSON.stringify(daten) });
const fehl = (status, text = 'boom', h = {}) => ({ ok: false, status, headers: new Map(Object.entries(h)), text: async () => text });

const frage = (extra = {}) => ({ question_id: 1, title: 'Frage', link: 'https://stackoverflow.com/questions/1/frage', body: '<p>Text</p>', creation_date: 1793000000, tags: ['python'], view_count: 5, score: -1, answer_count: 0, is_answered: false, ...extra });
const thema = (extra = {}) => ({ id: 7, title: 'Thema', slug: 'thema', posts_count: 1, created_at: '2026-10-20T00:00:00Z', tags: [], ...extra });
const FORUM = { host: 'forum.example.org', sprache: 'python', gewicht: 60 };

// Führt eine Suche mit vorbereiteten Antworten aus; `antworten` bekommt (url, nummer).
async function lauf(suche, cfg, antworten, extra = {}) {
  const r = { urls: [], schlaf: [], logs: [], fehler: [] };
  const fetchImpl = async (url) => { r.urls.push(url); return antworten(url, r.urls.length); };
  r.treffer = await suche(cfg, { fetchImpl, jetzt: JETZT, schlaf: async (ms) => { r.schlaf.push(ms); }, log: (s) => r.logs.push(s), fehler: r.fehler, key: null, ...extra });
  return r;
}
const soCfg = (...tags) => ({ stackoverflow: { tags }, alterTage: { max: 60 } });
const dcCfg = (...foren) => ({ discourse: { foren } });
const tagAus = (url) => new URL(url).searchParams.get('tagged');

// ---- Stack Overflow: Abruf
test('SO: 502 und danach 200 ergibt Treffer ohne Fehlermeldung', async () => {
  const r = await lauf(sucheStackoverflow, soCfg('a'), (u, n) => (n === 1 ? fehl(502) : ok({ items: [frage()], quota_remaining: 100 })));
  assert.deepEqual(r.treffer.map((t) => t.id), ['so:1']);
  assert.deepEqual(r.fehler, []);
  assert.deepEqual(r.schlaf, [1000]);
});

test('SO: bleibender Serverfehler meldet einen Fehler, der nächste Tag läuft weiter', async () => {
  const r = await lauf(sucheStackoverflow, soCfg('a', 'b'), (u) => (tagAus(u) === 'a' ? fehl(503) : ok({ items: [frage()] })));
  assert.equal(r.treffer.length, 1);
  assert.equal(r.fehler.length, 1);
  assert.match(r.fehler[0], /^stackoverflow a: HTTP 503/);
  assert.deepEqual(r.urls.map(tagAus), ['a', 'a', 'a', 'b']);
});

test('SO: HTTP 400 beendet die übrigen Tags sofort, 429 nach den Wiederholungen', async () => {
  const a = await lauf(sucheStackoverflow, soCfg('a', 'b'), () => fehl(400, '{"error_name":"throttle_violation"}'));
  assert.equal(a.urls.length, 1);
  assert.match(a.fehler[0], /throttle_violation/);
  const b = await lauf(sucheStackoverflow, soCfg('a', 'b'), () => fehl(429, 'langsam', { 'retry-after': '1' }));
  assert.deepEqual(b.urls.map(tagAus), ['a', 'a', 'a']);
  assert.equal(b.fehler.length, 1);
  const c = await lauf(sucheStackoverflow, soCfg('a', 'b'), () => fehl(429, 'langsam', { 'retry-after': '9999' }));
  assert.equal(c.urls.length, 1, 'zu lange Sperre: Fehler ohne .status, trotzdem Schluss');
  assert.match(c.fehler[0], /Ratenlimit/);
});

test('SO: backoff wird eingehalten, eine übermäßige Pause beendet die übrigen Tags mit Meldung', async () => {
  const a = await lauf(sucheStackoverflow, soCfg('a', 'b'), () => ok({ items: [], backoff: 7 }));
  assert.deepEqual(a.schlaf, [7200, 7200]);
  assert.equal(a.urls.length, 2);
  const b = await lauf(sucheStackoverflow, soCfg('a', 'b'), () => ok({ items: [frage()], backoff: MAX_BACKOFF_SEK + 1 }));
  assert.equal(b.urls.length, 1);
  assert.deepEqual(b.schlaf, []);
  assert.equal(b.treffer.length, 1, 'schon gelesene Fragen bleiben');
  assert.match(b.fehler[0], /übrige Tags übersprungen/);
});

test('SO: minQuota gilt weiter, unlesbare Kontingente stören nicht', async () => {
  const a = await lauf(sucheStackoverflow, soCfg('a', 'b'), () => ok({ items: [], quota_remaining: 5 }));
  assert.equal(a.urls.length, 1);
  const b = await lauf(sucheStackoverflow, soCfg('a', 'b'), () => ok({ items: [], quota_remaining: 'x\u001b[2J', quota_max: {}, backoff: 'lang' }));
  assert.equal(b.urls.length, 2);
  assert.ok(b.logs.every((s) => !s.includes('\u001b')));
});

test('SO: Antwort ohne Fragenliste ist ein Fehler und kein leeres Ergebnis', async () => {
  for (const daten of [null, [], {}, { items: 'x' }]) {
    const r = await lauf(sucheStackoverflow, soCfg('a'), () => ok(daten));
    assert.deepEqual(r.treffer, []);
    assert.match(r.fehler[0], /unerwartete Antwort/, JSON.stringify(daten));
  }
});

test('SO: der Schlüssel taucht in keiner Meldung auf, auch nicht kodiert oder angeschnitten', async () => {
  const key = 'Geh*eim8Schluessel((';
  const kodiert = new URLSearchParams({ k: key }).toString().slice(2);
  assert.notEqual(kodiert, key);
  const texte = [`bad key ${key}`, `bad url ?key=${kodiert}`, `bad url ?key=${encodeURIComponent(key)}`];
  // Fehlertexte werden nach 200 (Fehlerstatus) bzw. 120 Zeichen (kein JSON) gekürzt: Schlüssel genau auf die Kante legen.
  for (const kante of [112, 192]) texte.push('x'.repeat(kante) + key, 'x'.repeat(kante) + kodiert);
  const antworten = texte.flatMap((t) => [() => fehl(400, t), () => fehl(500, t), () => fehl(429, t), () => ({ ...ok(0), text: async () => t }), () => { throw new TypeError(`fetch failed ${t}`); }]);
  for (const a of antworten) {
    const r = await lauf(sucheStackoverflow, soCfg('a'), a, { key });
    assert.ok(r.urls[0].includes(kodiert), 'der Schlüssel wird mitgeschickt');
    assert.equal(r.fehler.length, 1);
    assert.ok([...r.logs, ...r.fehler].every((s) => !/Geh\*?/.test(s)), r.fehler[0]);
  }
});

// ---- Stack Overflow: Einträge
test('SO: null, falsche Typen und fehlende Felder werden übersprungen und gezählt', async () => {
  const kaputt = [null, 3, 'x', {}, frage({ question_id: '1' }), frage({ question_id: undefined }), frage({ title: null }), frage({ title: ' <b></b> ' }),
    frage({ link: undefined }), frage({ link: 'http://stackoverflow.com/q/1' }), frage({ link: 'javascript:alert(1)' }), frage({ link: 'https://boese.example/q/1' })];
  assert.equal(leseFragen({ items: kaputt }).kaputt, kaputt.length);
  const r = await lauf(sucheStackoverflow, soCfg('a'), () => ok({ items: [...kaputt, frage()] }));
  assert.equal(r.treffer.length, 1);
  assert.deepEqual(r.fehler, [], 'übersprungene Einträge machen den Scan nicht fehlerhaft');
  assert.ok(r.logs.some((s) => s.includes(`${kaputt.length} unbrauchbare Einträge übersprungen`)));
});

test('SO: unwichtige Felder mit falschem Typ kosten den Eintrag nicht', () => {
  const [t] = parseFragen({ items: [frage({ body: 5, tags: [null, 'constructor', { a: 1 }, 'python'], view_count: '9', score: 'x', creation_date: 1e300 })] });
  assert.equal(t.text, '');
  assert.deepEqual(t.tags, ['constructor', 'python']);
  assert.equal(t.sprache, 'python');
  assert.deepEqual(t.wirkungRoh, { aufrufe: 0, punkte: 0 });
  assert.equal(t.erstellt, null);
  assert.equal(t.alterTage, null);
  for (const d of [null, {}, [], { toString: 1, valueOf: 1 }, true]) assert.equal(parseFragen({ items: [frage({ creation_date: d })] })[0].erstellt, null);
});

test('SO: Titel, Text und Tags werden gekürzt', () => {
  const [t] = parseFragen({ items: [frage({ title: 'T'.repeat(5000), body: `<p>${'a'.repeat(50_000)}</p>`, tags: Array.from({ length: 40 }, (_, i) => `tag${i}`) })] });
  assert.equal(t.titel.length, MAX_TITEL);
  assert.equal(t.text.length, MAX_TEXT);
  assert.ok(t.text.endsWith('…'));
  assert.equal(t.tags.length, MAX_LABELS);
});

test('SO: ein beim Kürzen angeschnittener Codeblock bleibt als Code erkannt', () => {
  const [t] = parseFragen({ items: [frage({ body: `<p>x</p><pre><code>${'&lt;a&gt;1&lt;/a&gt;\n'.repeat(2800)}</code></pre>` })] });
  assert.equal(t.codeVorhanden, true);
  assert.equal(t.text.length, MAX_TEXT);
});

// ---- Discourse
test('DC: 502 und danach 200 ergibt Treffer; bleibender Fehler kostet nur dieses Forum', async () => {
  const a = await lauf(sucheDiscourse, dcCfg(FORUM), (u, n) => (n === 1 ? fehl(502) : ok({ topics: [thema()] })));
  assert.deepEqual(a.treffer.map((t) => t.url), ['https://forum.example.org/t/thema/7']);
  assert.deepEqual(a.fehler, []);
  const b = await lauf(sucheDiscourse, dcCfg({ host: 'kaputt.example' }, FORUM), (u) => (u.includes('kaputt') ? fehl(502) : ok({ topics: [thema()] })));
  assert.equal(b.urls.filter((u) => u.includes('kaputt')).length, 3);
  assert.equal(b.treffer.length, 1);
  assert.equal(b.fehler.length, 1);
  assert.match(b.fehler[0], /^discourse kaputt\.example: HTTP 502/);
});

test('DC: ein Ratenlimit sperrt nur das eine Forum', async () => {
  const r = await lauf(sucheDiscourse, dcCfg({ host: 'voll.example' }, FORUM), (u) => (u.includes('voll') ? fehl(429, 'slow', { 'retry-after': '900' }) : ok({ topics: [thema()] })));
  assert.equal(r.treffer.length, 1);
  assert.deepEqual(r.schlaf, []);
  assert.match(r.fehler[0], /^discourse voll\.example: Ratenlimit/);
});

test('DC: null, falsche Typen und fehlende Felder werden übersprungen und gezählt', async () => {
  const kaputt = [null, 1, {}, thema({ id: '7' }), thema({ id: -1 }), thema({ title: undefined }), thema({ title: {} })];
  assert.equal(leseThemen({ topics: kaputt }, FORUM).kaputt, kaputt.length);
  const r = await lauf(sucheDiscourse, dcCfg(FORUM), () => ok({ posts: [null, 4, { topic_id: 7, blurb: 9 }], topics: [...kaputt, thema()] }));
  assert.deepEqual(r.treffer.map((t) => [t.id, t.text]), [['dc:forum.example.org/7', '']]);
  assert.deepEqual(r.fehler, []);
  assert.ok(r.logs.some((s) => s.includes(`${kaputt.length} unbrauchbare Einträge übersprungen`)));
});

test('DC: ohne Themen ist das Ergebnis leer, eine fremde Antwort dagegen ein Fehler', async () => {
  const leer = await lauf(sucheDiscourse, dcCfg(FORUM), () => ok({ posts: [], grouped_search_result: {} }));
  assert.deepEqual([leer.treffer, leer.fehler], [[], []]);
  for (const daten of [null, [], 'x', { topics: {} }]) {
    const r = await lauf(sucheDiscourse, dcCfg(FORUM), () => ok(daten));
    assert.match(r.fehler[0], /^discourse forum\.example\.org: unerwartete Antwort/, JSON.stringify(daten));
  }
});

test('DC: Text, Titel und Tags gekürzt; Tags als Objekte liefern ihren Namen', () => {
  const [t] = parseThemen({ posts: [{ topic_id: 7, blurb: 'b'.repeat(50_000) }], topics: [thema({ title: 'T'.repeat(5000), tags: ['a', { id: 1, name: 'typing' }, null, {}] })] }, FORUM);
  assert.equal(t.text.length, MAX_TEXT);
  assert.equal(t.titel.length, MAX_TITEL);
  assert.deepEqual(t.tags, ['a', 'typing']);
});

test('DC: Adresse ohne oder mit unbrauchbarem Slug ist /t/<id>', () => {
  const url = (slug) => parseThemen({ topics: [thema({ slug })] }, FORUM)[0].url;
  for (const s of [undefined, null, '', 5, '..', 'a/b', 'a?b', '%2e%2e', 'a b', 'x'.repeat(300)]) assert.equal(url(s), 'https://forum.example.org/t/7', String(s));
  assert.equal(url('fehler-beim-größer'), 'https://forum.example.org/t/fehler-beim-größer/7');
  assert.equal(url('%E3%81%82'), 'https://forum.example.org/t/%E3%81%82/7');
});

test('DC: nur reine Hostnamen; ein ungültiger wird gemeldet und nie abgefragt', async () => {
  for (const h of ['discuss.python.org', 'users.rust-lang.org', 'a.example']) assert.ok(istHost(h), h);
  const schlecht = ['a.example/pfad', 'a.example:8080', 'nutzer@a.example', 'https://a.example', '127.0.0.1', 'localhost', '-a.example', 'a..example', 'a.example\n', '', null, undefined, 5];
  for (const h of schlecht) assert.ok(!istHost(h), String(h));
  const r = await lauf(sucheDiscourse, dcCfg(...schlecht.map((host) => ({ host })), null, FORUM), () => ok({ topics: [thema()] }));
  assert.equal(r.urls.length, 1);
  assert.equal(r.treffer.length, 1);
  assert.equal(r.fehler.length, schlecht.length + 1);
  assert.ok(r.fehler.every((f) => /^discourse: ungültiger Forum-Host /.test(f)));
});

test('sammle reicht schlaf an beide Quellen weiter', async () => {
  const pausen = [];
  const { fehler } = await sammle({ ...soCfg('a'), ...dcCfg(FORUM) }, { quellen: ['so', 'dc'], jetzt: JETZT, fetchImpl: async () => fehl(500), schlaf: async (ms) => { pausen.push(ms); } });
  assert.deepEqual(pausen, [1000, 2000, 1000, 2000]);
  assert.equal(fehler.length, 2);
});

// ---- Hilfen und Bericht
test('erkenneSprache und alsIso halten ungewöhnliche Werte aus', () => {
  assert.equal(erkenneSprache(['constructor', 'toString']), null);
  assert.equal(erkenneSprache(['constructor', 'java']), 'java');
  assert.equal(alsIso(1e300), null);
});

test('Markdown verlinkt nur https, alles andere erscheint als Text', () => {
  const zeile = (url, titel = 'Titel') => toMarkdown([{ id: 'x:1', quelle: 'github', titel, url, gesamt: 1, loesbarkeit: 1, wirkung: 1 }]).split('\n').find((z) => z.includes('x:1'));
  assert.match(zeile('https://a.example/x'), /\[Titel\]\(https:\/\/a\.example\/x\)/);
  for (const u of ['http://a.example/x', 'javascript:alert(1)', 'data:text/html,x', '//a.example', 'https:///x']) {
    const z = zeile(u);
    assert.ok(!z.includes(']('), z);
    assert.ok(z.includes(`Titel (\`${u}\`)`), z);
  }
  for (const u of ['', null, undefined]) assert.ok(zeile(u).includes('| Titel `x:1` |'));
  assert.equal(zeile('x`|\n| a').split('|').length, zeile('x').split('|').length, 'eine fremde Adresse sprengt die Tabelle nicht');
  assert.ok(zeile('', 'siehe http://b.example und www.c.example').includes('http\\://b.example und www\\.c.example'));
});

test('Markdown: Fremdtext in Fehlermeldungen wird kein Link und keine Überschrift, | und \\ brechen den Link nicht', () => {
  const m = toMarkdown([{ id: 'x:1', quelle: 'github', titel: 'T', url: 'https://a.example/1|x\\', gesamt: 1, loesbarkeit: 1, wirkung: 1 }],
    { fehler: ['HTTP 404: [k](http://b.example) ![](https://b.example/p.png)\n\n# Kopf _www.b.example'] });
  assert.ok(!m.includes('](http'.concat('://b')) && !/https?:\/\/b\.example/.test(m) && !/^# Kopf/m.test(m) && !m.includes('www.b'), m);
  assert.ok(m.includes('[T](https://a.example/1%7Cx%5C)'), m);
});
