import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { treffer } from '../lib/normalize.mjs';
import { loesbarkeit } from '../lib/score.mjs';
import { aufwand } from '../lib/digest.mjs';

const faelle = JSON.parse(await readFile(new URL('fixtures/vorlagen.json', import.meta.url), 'utf8'));
const textVon = (name) => faelle.find((f) => f.name === name).text;
const LEER = textVon('Fehlervorlage leer, nur Anweisungen in Kommentaren');
const VOLL = textVon('dieselbe Vorlage ausgefüllt');
const JETZT = Date.parse('2026-12-01T00:00:00Z');
const cfg = { sprachen: ['python'], alterTage: { min: 2, max: 60 } };
const baue = (text, mehr = {}) => treffer({ id: 'gh:beispiel/projekt#1', quelle: 'github', titel: 'List is empty', url: 'https://example.org/1', text, erstellt: '2026-11-20T00:00:00Z', ...mehr }, JETZT);
const repro = (t) => aufwand(t).gruende.includes('Reproduktion beschrieben');

test('treffer: leere Vorlage hat weder Code noch Fehlertext, der Originaltext bleibt', () => {
  const t = baue(LEER);
  assert.equal(t.text, LEER);
  assert.equal(t.codeVorhanden, false);
  assert.equal(t.fehlertext, false);
  assert.deepEqual(t.vorlage, { schritte: false, erwartet: false, umgebung: false, anteilLeer: 1, kernLaenge: 0 });
});

test('treffer: ausgefüllte Felder stehen in vorlage', () => {
  const t = baue(textVon('Issue-Formular halb ausgefüllt'));
  assert.deepEqual(t.vorlage, { schritte: false, erwartet: false, umgebung: true, anteilLeer: 0.5, kernLaenge: 71 });
  assert.equal(baue(VOLL).vorlage.schritte, true);
  assert.equal(baue(VOLL).vorlage.erwartet, true);
});

test('treffer: Text ohne Vorlage zählt mit voller Länge, Fehler im Titel zählt weiter', () => {
  const t = baue('It stops.', { titel: 'TypeError on start' });
  assert.deepEqual(t.vorlage, { schritte: false, erwartet: false, umgebung: false, anteilLeer: 0, kernLaenge: 9 });
  assert.equal(t.fehlertext, true);
});

test('treffer: Stack Overflow und Foren haben keine Issue-Vorlagen', () => {
  const text = 'How do I match <!-- TypeError: x --> with a regex?';
  for (const quelle of ['stackoverflow', 'discourse']) {
    const t = baue(text, { quelle });
    assert.equal('vorlage' in t, false);
    assert.equal(t.fehlertext, true);
  }
});

test('Lösbarkeit: leere Vorlage bekommt den Abzug für zu kurzen Text, die ausgefüllte nicht', () => {
  const ohneSignale = { codeVorhanden: false, fehlertext: false };
  assert.equal(loesbarkeit({ ...baue(VOLL), ...ohneSignale }, cfg) - loesbarkeit({ ...baue(LEER), ...ohneSignale }, cfg), 15);
});

test('Lösbarkeit: kernLaenge gilt nur als Zahl, sonst die Länge von text', () => {
  const basis = { quelle: 'github', text: 'x'.repeat(200), wirkungRoh: {} };
  const normal = loesbarkeit(basis, cfg);
  assert.equal(loesbarkeit({ ...basis, vorlage: { kernLaenge: 0 } }, cfg), normal - 15);
  assert.equal(loesbarkeit({ ...basis, vorlage: { kernLaenge: 7000 } }, cfg), normal - 5);
  for (const vorlage of [undefined, null, {}, { kernLaenge: null }, { kernLaenge: '0' }, { kernLaenge: NaN }]) assert.equal(loesbarkeit({ ...basis, vorlage }, cfg), normal);
});

test('Aufwand: Reproduktion nur bei ausgefülltem Abschnitt oder im Fließtext', () => {
  assert.equal(repro(baue(LEER)), false);
  assert.equal(repro(baue(VOLL)), true);
  assert.equal(repro(baue('## Steps to reproduce\n_No response_\n\n## Actual behavior\nNothing happens.')), true, 'tatsächlich ist ausgefüllt');
  assert.equal(repro(baue('## Steps to reproduce\n_No response_\n\n## Summary\nNothing happens.')), false);
  assert.equal(repro(baue('## Summary\nI can reproduce it with two files.\n\n## Steps to reproduce\n')), true, 'im Fließtext');
  assert.equal(repro(baue('## Summary\nIt stops.\n\n## Checklist\n- [x] I added steps to reproduce')), false, 'Ankreuzliste zählt nicht');
  assert.equal(repro(baue('Steps to reproduce: open it twice.')), true);
});

test('Aufwand: alter Scan ohne die neuen Felder und andere Quellen', () => {
  const { vorlage, ...alt } = baue(LEER);
  assert.ok(vorlage);
  assert.equal(repro(alt), false, 'wird beim Anzeigen aus dem Text bestimmt');
  assert.equal(aufwand({ ...alt, text: undefined }).klasse, 'mittel');
  assert.equal(repro(baue('## Steps to reproduce', { quelle: 'stackoverflow' })), true, 'wie bisher');
});
