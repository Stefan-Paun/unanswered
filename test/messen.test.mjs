// Netz unter der Bewertung: Fällt eine Kennzahl am Beispielsatz deutlich, nennt der Test die verschobenen Funde.
// Ausgangswert bewusst erneuern: node tools/messen.mjs --ausgangswert > test/gold/ausgangswert.json
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { messe, rueckschritte, verschiebungen, SIGNALE, MESS_CONFIG, MESS_JETZT } from '../lib/messen.mjs';
import { loesbarkeit } from '../lib/score.mjs';
import { treffer } from '../lib/normalize.mjs';

const lies = async (name) => JSON.parse(await readFile(new URL(`gold/${name}`, import.meta.url), 'utf8'));
const funde = await lies('funde.json');
const ausgang = await lies('ausgangswert.json');

// So viel verschiebt höchstens ein einzelner Fund, der 15 Punkte (ein übliches Signal) verliert oder gewinnt, leicht aufgerundet.
// Ein Grenzfall allein macht den Test also nicht rot. Grenzen des Netzes: docs/goldsatz.md, „Netz im Test“.
const TOLERANZ = { spearman: 0.03, paare: 0.015, oben10: 0.07, oben20: 0.055 };

function meldung(m) {
  const tief = rueckschritte(ausgang, m, TOLERANZ);
  if (!tief.length) return null;
  return [
    'Die Bewertung ordnet den Beispielsatz schlechter als vorher:',
    ...tief.map((k) => `  ${k.name}: ${k.vorher} → ${k.nachher} (Toleranz ${TOLERANZ[k.schluessel]})`),
    'Verschobene Funde:',
    ...verschiebungen(ausgang, m).map((f) => `  ${f.id} (Stufe ${f.stufe}): ${f.vorher ?? 'neu'} → ${f.nachher} Punkte, „${f.titel}“`),
    'Ist das gewollt: node tools/messen.mjs --ausgangswert > test/gold/ausgangswert.json',
  ].join('\n');
}

test('Bewertung: Kennzahlen fallen nicht unter den Ausgangswert', (t) => {
  const m = messe(funde);
  // Auch ohne Rückschritt sichtbar machen, was sich verschoben hat; das allein ist kein Fehler.
  for (const v of verschiebungen(ausgang, m)) t.diagnostic(`${v.id} (Stufe ${v.stufe}): ${v.vorher ?? 'neu'} → ${v.nachher} Punkte`);
  const text = meldung(m);
  assert.ok(text === null, text ?? '');
});

test('Ausgangswert und Beispielsatz enthalten dieselben Funde', () => {
  assert.deepEqual(Object.keys(ausgang.punkte).sort(), funde.map((f) => f.id).sort(), 'Ausgangswert erneuern');
});

test('das Netz schlägt an, wenn Code nichts mehr zählt, und nennt die verschobenen Funde', () => {
  const text = meldung(messe(funde, { bewertung: (t, cfg) => loesbarkeit({ ...t, codeVorhanden: false }, cfg) }));
  assert.match(text, /Rangkorrelation \(Spearman\): 0\.\d+ → 0\.\d+/);
  assert.match(text, /gh:beispiel-gh\/projekt-\d+#\d+ \(Stufe \d\): \d+ → \d+ Punkte/);
});

test('alle Signale neutral: jeder Fund bekommt denselben Grundwert', () => {
  // Schlägt das fehl, kennt lib/score.mjs ein Signal, das in SIGNALE (lib/messen.mjs) noch fehlt.
  const werte = funde.map((f) => loesbarkeit(SIGNALE.reduce((t, s) => s.neutral(t), treffer(f, MESS_JETZT)), MESS_CONFIG));
  assert.deepEqual([...new Set(werte)], [30]);
});

const starte = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../tools/messen.mjs', import.meta.url)), ...args], { encoding: 'utf8' });

test('tools/messen.mjs: zweimal dieselbe Ausgabe, JSON mit Hinweis, unbekannte Option abgelehnt', () => {
  const eins = starte();
  assert.equal(eins.status, 0, eins.stderr);
  assert.equal(starte().stdout, eins.stdout);
  assert.match(eins.stdout, /^Die Beispiele sind erfunden/);
  const json = JSON.parse(starte('--json').stdout);
  assert.match(json.hinweis, /erfunden/);
  assert.equal(json.fehlurteile.length, 5);
  assert.ok(json.fehlurteile.every((f) => f.grund));
  assert.deepEqual(Object.keys(JSON.parse(starte('--ausgangswert').stdout)), ['kennzahlen', 'punkte']);
  const falsch = starte('--jsno');
  assert.equal(falsch.status, 2);
  assert.match(falsch.stderr, /Aufruf/);
});
