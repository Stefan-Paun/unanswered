import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raenge, spearman, paarAnteil, anteilOben, messe, verschiebungen, rueckschritte, alsAusgangswert } from '../lib/messen.mjs';
import { messungText } from '../lib/report/messen.mjs';

const nah = (ist, soll) => assert.ok(Math.abs(ist - soll) < 1e-9, `${ist} statt ${soll}`);

test('raenge: Gleichstände teilen sich den mittleren Rang', () => {
  assert.deepEqual(raenge([10, 20, 20, 5]), [2, 3.5, 3.5, 1]);
  assert.deepEqual(raenge([7, 7, 7]), [2, 2, 2]);
  assert.deepEqual(raenge([]), []);
});

test('spearman: von Hand gerechnete Beispiele, auch mit Gleichständen', () => {
  nah(spearman([1, 2, 3], [10, 20, 30]), 1);
  nah(spearman([1, 2, 3], [30, 20, 10]), -1);
  nah(spearman([1, 2, 3], [1, 3, 2]), 0.5);                  // 1 − 6·2 / (3·8)
  nah(spearman([1, 1, 2, 2], [1, 2, 3, 4]), 4 / Math.sqrt(20)); // Ränge 1,5 1,5 3,5 3,5 gegen 1 2 3 4
  assert.equal(spearman([1, 2, 3], [5, 5, 5]), null, 'ohne Unterschiede gibt es keine Korrelation');
  assert.equal(spearman([], []), null);
  assert.throws(() => spearman([1], [1, 2]), /verschieden lang/);
});

test('paarAnteil: nur Paare verschiedener Stufen, Gleichstand zählt halb', () => {
  nah(paarAnteil([0, 1, 2], [1, 3, 2]), 2 / 3);
  nah(paarAnteil([0, 0, 1], [5, 1, 5]), 0.75);               // ein Gleichstand, ein richtiges Paar
  nah(paarAnteil([0, 1, 2, 3], [4, 4, 4, 4]), 0.5);
  assert.equal(paarAnteil([2, 2], [1, 9]), null);
});

test('anteilOben: Gleichstände an der Grenze zählen anteilig, Reihenfolge egal', () => {
  nah(anteilOben([3, 0, 2, 1], [9, 8, 7, 6], 2), 0.5);
  nah(anteilOben([3, 2, 0], [9, 5, 5], 2), 0.75);            // Platz 2 teilen sich ein guter und ein schlechter
  nah(anteilOben([0, 2, 3], [5, 5, 9], 2), 0.75);
  nah(anteilOben([2, 0], [1, 2], 10), 0.5);                  // weniger Funde als Plätze
  assert.equal(anteilOben([], [], 10), null);
});

const fund = (id, stufe, zusatz = {}) => ({
  id, quelle: 'github', stufe, grund: `Grund ${id}`, titel: `Titel ${id}`, url: 'https://example.com/', ort: 'beispiel/a',
  erstellt: '2026-11-21T00:00:00Z', sprache: 'cobol', labels: [], text: 'wort '.repeat(40), ...zusatz,
});
const mini = [
  fund('a', 0), fund('b', 1, { labels: ['help wanted'] }),
  fund('c', 3, { text: `${'wort '.repeat(40)}\n\`\`\`\nTypeError: x\n\`\`\`` }), fund('d', 2, { text: 'kurz' }),
];

test('messe: Punkte, Signale und Fehlurteile an vier Funden', () => {
  const m = messe(mini);
  // Grundwert 30, fremde Sprache −5, Alter im Fenster +10
  assert.deepEqual(m.funde.map((f) => f.punkte), [35, 50, 75, 20]);
  assert.deepEqual(m.funde[2].signale, { code: 25, fehlertext: 15, sprache: -5, alter: 10 });
  assert.deepEqual(m.funde[3].signale, { sprache: -5, alter: 10, laenge: -15 });
  const signal = Object.fromEntries(m.signale.map((s) => [s.schluessel, s]));
  assert.equal(signal.code.betroffen, 1);
  assert.equal(signal.stimmen.betroffen, 0);
  assert.equal(signal.stimmen.aenderung.spearman, 0);
  assert.ok(signal.laenge.aenderung.spearman > 0, 'der Abzug für kurzen Text schadet hier');
  assert.equal(m.fehlurteile[0].id, 'd');
  assert.equal(m.fehlurteile[0].abstand, -2);
  assert.deepEqual(messe([...mini, { ...mini[0], id: 'e', stufe: 2, schwierig: 'x' }]).gruppen.map((g) => [g.name, g.anzahl, g.paare]),
    [['einfach', 4, 4 / 6], ['schwierig', 1, null]]);
  assert.deepEqual(m.jeStufe[3], { stufe: 3, anzahl: 1, mittel: 75, min: 75, max: 75 });
});

test('messungText beginnt mit dem Hinweis und nennt Fehlurteile mit Grund', () => {
  const m = messe(mini);
  const text = messungText(m);
  assert.ok(text.startsWith(m.hinweis));
  assert.match(text, /−2,0 {2}d {2}„Titel d“\n {4}Stufe 2, 20 Punkte, zu niedrig \(Sprache −5, Alter \+10, Textlänge −15\)\n {4}Grund d/);
  assert.ok(!/NaN|undefined|null/.test(messungText(messe([fund('a', 1), fund('b', 1)]))), 'auch ohne messbare Unterschiede lesbar');
});

test('verschiebungen und rueckschritte vergleichen mit dem Ausgangswert', () => {
  const ausgang = alsAusgangswert(messe(mini));
  const gleich = messe(mini);
  assert.deepEqual(verschiebungen(ausgang, gleich), []);
  const toleranz = { spearman: 0.03, paare: 0.015, oben10: 0.07, oben20: 0.055 };
  assert.deepEqual(rueckschritte(ausgang, gleich, toleranz), []);
  const umgedreht = messe(mini, { bewertung: (t) => (t.codeVorhanden ? 0 : 50) });
  assert.equal(verschiebungen(ausgang, umgedreht)[0].id, 'c');
  assert.deepEqual(rueckschritte(ausgang, umgedreht, toleranz).map((k) => k.schluessel), ['spearman', 'paare']);
  assert.equal(verschiebungen({ punkte: {} }, gleich)[0].vorher, null, 'neuer Fund ohne Ausgangswert');
});
