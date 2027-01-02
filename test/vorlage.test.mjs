import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { zerlege, kerntext, artVon } from '../lib/vorlage.mjs';

// Erfundene Issues. `kern: null` heißt: der Text kommt unverändert zurück.
const faelle = JSON.parse(await readFile(new URL('fixtures/vorlagen.json', import.meta.url), 'utf8'));

test('Beispielsatz hat mindestens 20 Fälle', () => assert.ok(faelle.length >= 20));

for (const f of faelle) {
  test(`Vorlage: ${f.name}`, () => {
    assert.deepEqual(zerlege(f.text).map((a) => [a.titel, a.art, a.leer]), f.abschnitte);
    assert.equal(kerntext(f.text), f.kern ?? f.text);
  });
}

test('zerlege: Inhalt ohne Kommentare und ohne leere Ränder', () => {
  assert.deepEqual(zerlege('## Steps\n\n<!-- Hinweis -->\n1. öffnen <!-- hier -->\n\n'), [{ titel: 'Steps', art: 'schritte', inhalt: '1. öffnen', leer: false }]);
});

test('kerntext: zweimal angewendet ändert sich nichts mehr', () => {
  for (const f of faelle) assert.equal(kerntext(kerntext(f.text)), kerntext(f.text), f.name);
});

test('Überschriften: # bis #### mit Leerzeichen, sonst Text', () => {
  const titel = (s) => zerlege(s).map((a) => a.titel);
  assert.deepEqual(titel('# A ##\nx\n#### B\nx'), ['A', 'B']);
  assert.deepEqual(titel('#12 ist gemeint'), ['']);
  assert.deepEqual(titel('##### Zu tief\nx'), ['']);
  assert.deepEqual(titel('__Version__:\n3'), ['Version']);
  assert.deepEqual(titel('**OS:** Linux'), [''], 'fetter Anfang ist keine Überschrift');
  assert.deepEqual(titel('**a** und **b**'), ['']);
});

test('artVon: Zuordnung Englisch und Deutsch', () => {
  const soll = {
    schritte: ['Steps to Reproduce', '🔁 Reproduction', 'How to reproduce?', '1. Minimal reproducible example', 'Schritte zum Reproduzieren', 'Steps'],
    erwartet: ['Expected Behaviour', 'What did you expect?', 'Erwartetes Ergebnis', 'Soll-Verhalten', 'Expected vs. actual'],
    tatsaechlich: ['Actual behavior', 'Current Behavior', 'What happened?', 'What actually happened', 'Tatsächliches Ergebnis', 'Was passiert?'],
    umgebung: ['Environment', 'Your environment', 'System Info', 'OS', 'Version', 'What version of the tool are you using?', 'Umgebung (bitte ausfüllen)', 'Browser', 'Browser and platform', 'Extension version', 'Betriebssystem'],
    log: ['Logs', 'Relevant log output', 'Stack trace', 'Error message', 'Fehlermeldung', 'Protokoll'],
    beschreibung: ['Describe the bug', 'Description', 'Bug description', 'Summary', 'Beschreibung', 'Problem'],
    sonst: ['Screenshots', 'Additional context', 'Unexpected restart', 'Can you reproduce this on main?', 'Login', 'Versioning is confusing', 'Crash after updating to the new version', 'Is this reproducible?', ''],
  };
  for (const [art, titel] of Object.entries(soll)) for (const t of titel) assert.equal(artVon(t), art, t);
});

test('linear: 200 000 Zeichen ungünstiger Text unter einer Sekunde', (t) => {
  const n = 200_000;
  const voll = (s) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  const texte = {
    kommentarAnfang: voll('<!--'), kommentarImSatz: `a ${voll('<!-- ')}`, kommentarZeilen: voll('a <!--\n'), kommentarEnde: `a ${voll('<!-- ')}\n\n-->`,
    zaeune: voll('```\n'), langerZaun: `${'`'.repeat(n)}\nx`, backticks: voll('` `` ``` '), rauten: voll('# '), rautenZeilen: voll('#\n'),
    titel: `# ${voll(' #')}x`, titelLeer: `# a${' '.repeat(n)}x`, fett: voll('**'), fettZeilen: voll('**a**\n'), leerzeichen: voll(' '), leerzeilen: voll(' \n'), tabs: `${voll('\t')}x`,
    zitate: `${voll('> ')}x`, listen: voll('- '), spitz: voll('<'), details: voll('<details '), ziffern: voll('1. '), haken: voll('- [ ] a\n'), pre: voll('<pre>\n'),
    bekannt: voll('**Steps**\n'), leereZeileDazwischen: `a <!--${voll('\n \t')}x-->`, tief: voll('## a\n### b\n'), version: `## ${voll('what version ')}`,
  };
  const zeiten = [];
  for (const [name, text] of Object.entries(texte)) {
    const start = performance.now();
    kerntext(text); zerlege(text);
    const ms = performance.now() - start;
    zeiten.push([name, Math.round(ms)]);
  }
  zeiten.sort((a, b) => b[1] - a[1]);
  t.diagnostic(`am langsamsten: ${zeiten.slice(0, 3).map(([n, ms]) => `${n} ${ms} ms`).join(', ')}`);
  for (const [name, ms] of zeiten) assert.ok(ms < 1000, `${name}: ${ms} ms`);
});
