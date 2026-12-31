import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { treffer } from '../lib/normalize.mjs';

const roh = await readFile(new URL('gold/funde.json', import.meta.url), 'utf8');
const funde = JSON.parse(roh);
const QUELLEN = ['github', 'stackoverflow', 'discourse', 'github-discussions', 'gitlab'];
const anzahl = (feld, wert) => funde.filter((f) => f[feld] === wert).length;

test('Beispielsatz: genug Funde, alle Stufen und Quellen, genug schwierige Fälle', () => {
  assert.ok(funde.length >= 60, `${funde.length} Funde`);
  for (const s of [0, 1, 2, 3]) assert.ok(anzahl('stufe', s) >= 10, `Stufe ${s}: ${anzahl('stufe', s)}`);
  for (const q of QUELLEN) assert.ok(anzahl('quelle', q) >= 8, `${q}: ${anzahl('quelle', q)}`);
  for (const q of QUELLEN) for (const s of [0, 1, 2, 3]) assert.ok(funde.some((f) => f.quelle === q && f.stufe === s), `${q} ohne Stufe ${s}`);
  assert.ok(funde.filter((f) => f.schwierig).length >= 15);
});

test('Beispielsatz: jeder Fund hat Rohform, Stufe und Grund, IDs sind eindeutig', () => {
  assert.equal(new Set(funde.map((f) => f.id)).size, funde.length);
  for (const f of funde) {
    assert.ok([0, 1, 2, 3].includes(f.stufe), f.id);
    assert.ok(QUELLEN.includes(f.quelle), f.id);
    for (const feld of ['titel', 'text', 'url', 'ort', 'grund']) assert.ok(typeof f[feld] === 'string' && f[feld].trim(), `${f.id}: ${feld}`);
    assert.ok(!f.grund.includes('\n'), `${f.id}: ein Satz als Grund`);
    // Vorberechnetes würde die Erkennung umgehen, die mitgemessen werden soll.
    for (const feld of ['codeVorhanden', 'fehlertext', 'alterTage', 'loesbarkeit', 'gesamt']) assert.ok(!(feld in f), `${f.id}: ${feld}`);
    const t = treffer(f, Date.parse('2026-12-01T00:00:00Z'));
    assert.ok(t.alterTage > 0 && t.erstellt === f.erstellt, f.id);
    assert.equal(t.text, f.text, `${f.id}: enthält Steuerzeichen`);
  }
});

test('Beispielsatz: nur Beispiel-Domains, keine Mailadressen und keine persönlichen Pfade', () => {
  const adressen = [...roh.matchAll(/\b[a-z][a-z\d+.-]*:\/\/([^/\s"'`<>()\\:]+)/gi)].map((m) => m[1]);
  assert.ok(adressen.length >= funde.length);
  for (const host of adressen) assert.match(host, /^(?:[\w-]+\.)*example\.(?:com|org|net)$/);
  assert.ok(!/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(roh), 'Mailadresse');
  assert.ok(!/\b(?:github|gitlab|stackoverflow|npmjs|pypi|discourse)\.(?:com|org|io)\b/i.test(roh), 'echte Adresse ohne Protokoll');
  assert.ok(!/www\.|\/Users\/|\/home\/|[A-Z]:\\\\Users/i.test(roh), 'Adresse ohne Protokoll oder Pfad');
});
