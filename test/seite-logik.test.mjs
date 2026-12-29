import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  filtere, sortiere, taste, zustandAusHash, hashAusZustand, leererZustand, zaehle, spracheVon, statusText, QUELLEN_KUERZEL, MAX_SUCHE,
} from '../lib/seite/logik.mjs';
import { QUELLEN } from '../lib/sources/index.mjs';
import { QUELLE_KURZ } from '../lib/report/summary.mjs';

const a = { id: 'gh:a/b#1', titel: 'TypeError beim Öffnen', quelle: 'gh', ort: 'a/b', sprache: 'python', alterTage: 5, gesamt: 70, loesbarkeit: 80, wirkung: 60, aufwand: 'kurz', code: true, tags: ['asyncio'], labels: ['bug'], auszug: 'Traceback in Zeile 3' };
const b = { id: 'so:2', titel: 'Vite baut nicht', quelle: 'so', ort: 'Stack Overflow', sprache: 'javascript', alterTage: 30, gesamt: 50, loesbarkeit: 40, wirkung: 90, aufwand: 'mittel', code: false, tags: ['vite'], labels: [], auszug: '' };
const leer = { id: 'dc:x/3', titel: 'Ohne alles', quelle: 'dc', sprache: null, alterTage: null, gesamt: null };
const alle = [a, b, leer];
const ids = (l) => l.map((t) => t.id);
const f = (z, l = alle) => ids(filtere(l, z));

test('logik.mjs kommt ohne import und ohne DOM aus', async () => {
  const code = await readFile(new URL('../lib/seite/logik.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /^\s*import\b|\bimport\(|\bdocument\.|\bwindow\./m);
});

test('Kürzel der Seite sind dieselben wie in der CLI', () => {
  assert.deepEqual([...QUELLEN_KUERZEL].sort(), Object.keys(QUELLEN).sort());
  for (const [k, q] of Object.entries(QUELLEN)) assert.equal(QUELLE_KURZ[q.name].toLowerCase(), k);
});

test('filtere: Suche in Titel, Ort, Tags, Labels, Auszug; alle Wörter, Groß/Klein egal', () => {
  for (const q of ['typeerror', 'A/B', 'ASYNCIO', 'Bug', 'traceback']) assert.deepEqual(f({ q }), [a.id], q);
  assert.deepEqual(f({ q: '  bug   zeile ' }), [a.id], 'Wörter dürfen in verschiedenen Feldern stehen');
  assert.deepEqual(f({ q: 'bug vite' }), []);
  assert.deepEqual(f({ q: '' }), ids(alle));
  assert.deepEqual(f({ q: '.*' }), [], 'kein regulärer Ausdruck');
});

test('filtere: Umlaute in jeder Schreibweise', () => {
  assert.deepEqual(f({ q: 'ÖFFNEN' }), [a.id]);
  assert.deepEqual(f({ q: 'o\u0308ffnen' }), [a.id], 'zerlegtes ö');
});

test('filtere: Quelle, Sprache, Aufwand, Alter, Bewertung, Code', () => {
  assert.deepEqual(f({ quellen: ['gh', 'dc'] }), [a.id, leer.id]);
  assert.deepEqual(f({ sprachen: ['python'] }), [a.id]);
  assert.deepEqual(f({ sprachen: ['-', 'javascript'] }), [b.id, leer.id], '- steht für „ohne Sprache“');
  assert.deepEqual(f({ aufwand: ['mittel'] }), [b.id]);
  assert.deepEqual(f({ maxAlter: 30 }), [a.id, b.id], 'Grenze zählt mit, unbekanntes Alter nicht');
  assert.deepEqual(f({ maxAlter: 0 }), []);
  assert.deepEqual(f({ minGesamt: 70 }), [a.id]);
  assert.deepEqual(f({ nurCode: true }), [a.id]);
  assert.deepEqual(f({ quellen: ['gh'], sprachen: ['javascript'] }), [], 'Filter gelten zusammen');
});

test('filtere und sortiere: leere und fehlende Listen, Eingabe bleibt unverändert', () => {
  assert.deepEqual(filtere([], { q: 'x' }), []);
  assert.deepEqual(filtere(undefined), []);
  assert.deepEqual(sortiere([]), []);
  const l = [b, a];
  sortiere(l);
  assert.deepEqual(l, [b, a]);
});

test('sortiere: jedes Feld, beide Richtungen, Fehlendes hinten', () => {
  assert.deepEqual(ids(sortiere(alle)), [a.id, b.id, leer.id]);
  assert.deepEqual(ids(sortiere(alle, 'gesamt', 'auf')), [b.id, a.id, leer.id]);
  assert.deepEqual(ids(sortiere(alle, 'loesbarkeit', 'ab')), [a.id, b.id, leer.id]);
  assert.deepEqual(ids(sortiere(alle, 'wirkung', 'ab')), [b.id, a.id, leer.id]);
  assert.deepEqual(ids(sortiere(alle, 'alter', 'ab')), [b.id, a.id, leer.id]);
  assert.deepEqual(ids(sortiere(alle, 'alter', 'auf')), [a.id, b.id, leer.id]);
  assert.deepEqual(ids(sortiere(alle, 'constructor')), [a.id, b.id, leer.id], 'unbekanntes Feld = Gesamt');
});

test('sortiere: Gleichstand entscheidet die ID, unabhängig von Eingabe und Richtung', () => {
  const g = ['c', 'a', 'b'].map((id) => ({ id, gesamt: 5 }));
  for (const r of ['auf', 'ab']) {
    assert.deepEqual(ids(sortiere(g, 'gesamt', r)), ['a', 'b', 'c']);
    assert.deepEqual(ids(sortiere([...g].reverse(), 'gesamt', r)), ['a', 'b', 'c']);
  }
});

const z = (o = {}) => ({ ...leererZustand(), anzahl: 3, feld: null, ...o });

test('taste: j/k und Pfeile bewegen die Auswahl und bleiben in der Liste', () => {
  for (const t of ['j', 'ArrowDown']) {
    assert.equal(taste(z(), t).zustand.auswahl, 0);
    assert.equal(taste(z({ auswahl: 1 }), t).zustand.auswahl, 2);
    assert.equal(taste(z({ auswahl: 2 }), t).zustand.auswahl, 2);
  }
  for (const t of ['k', 'ArrowUp']) {
    assert.equal(taste(z({ auswahl: 2 }), t).zustand.auswahl, 1);
    assert.equal(taste(z({ auswahl: 0 }), t).zustand.auswahl, 0);
    assert.equal(taste(z(), t).zustand.auswahl, 0);
  }
  assert.equal(taste(z({ anzahl: 0 }), 'j'), null, 'leere Liste');
});

test('taste: / Suche, ? Hilfe, Enter öffnet, o klappt auf', () => {
  assert.equal(taste(z(), '/').aktion, 'suche');
  assert.equal(taste(z(), '?').zustand.hilfe, true);
  assert.equal(taste(z({ hilfe: true }), '?').zustand.hilfe, false);
  assert.equal(taste(z({ auswahl: 1 }), 'Enter').aktion, 'oeffnen');
  assert.equal(taste(z({ auswahl: 1 }), 'o').aktion, 'details');
  assert.equal(taste(z(), 'Enter'), null, 'ohne Auswahl nichts zu öffnen');
  assert.equal(taste(z(), 'o'), null);
  assert.equal(taste(z({ auswahl: 1 }), 'x'), null);
});

test('taste: Esc schließt erst die Hilfe, leert dann die Suche, verlässt dann das Feld', () => {
  const s1 = taste(z({ q: 'abc', hilfe: true, feld: 'text' }), 'Escape');
  assert.deepEqual([s1.zustand.hilfe, s1.zustand.q], [false, 'abc']);
  const s2 = taste(s1.zustand, 'Escape');
  assert.deepEqual([s2.zustand.q, s2.aktion], ['', null]);
  assert.equal(taste(s2.zustand, 'Escape').aktion, 'verlassen');
  assert.equal(taste(z(), 'Escape'), null);
});

test('taste: in Eingabefeldern wirken nur Esc und Pfeile', () => {
  for (const t of ['j', 'k', 'o', '/', '?', 'Enter']) {
    assert.equal(taste(z({ feld: 'text', auswahl: 1 }), t), null, t);
    assert.equal(taste(z({ feld: 'wert', auswahl: 1 }), t), null, t);
  }
  assert.equal(taste(z({ feld: 'text' }), 'ArrowDown').zustand.auswahl, 0);
  assert.equal(taste(z({ feld: 'wert' }), 'ArrowDown'), null, 'Zahlenfelder und Auswahllisten brauchen die Pfeile selbst');
  assert.equal(taste(z({ feld: 'wert', q: 'x' }), 'Escape').zustand.q, '');
});

test('Hash: hin und zurück, Umlaute und Sonderzeichen', () => {
  const voll = { ...leererZustand(), q: 'größe & #1 100%', quellen: ['gh', 'so'], sprachen: ['c++', '-'], aufwand: ['kurz'], maxAlter: 30, minGesamt: 50, nurCode: true, sortierung: 'alter', richtung: 'auf' };
  assert.deepEqual(zustandAusHash(hashAusZustand(voll)), voll);
  assert.equal(hashAusZustand(leererZustand()), '');
  assert.deepEqual(zustandAusHash(''), leererZustand());
  assert.deepEqual(zustandAusHash(undefined), leererZustand());
  assert.equal(hashAusZustand({ ...leererZustand(), auswahl: 4, hilfe: true, q: '  ' }), '');
  assert.deepEqual(zustandAusHash('#q=abc&quelle=gh').quellen, ['gh']);
});

test('Hash: unbekannte und kaputte Werte werden ignoriert', () => {
  const k = zustandAusHash('#quelle=xx&quelle=gh&quelle=gh&aufwand=riesig&alter=-3&min=999&code=ja&sort=__proto__&richtung=quer&fremd=1&sprache=');
  assert.deepEqual(k, { ...leererZustand(), quellen: ['gh'] });
  assert.equal(zustandAusHash('#alter=12abc').maxAlter, null);
  assert.equal(zustandAusHash('#min=0').minGesamt, null);
  assert.equal(typeof zustandAusHash('#q=%E0%A4%A').q, 'string', 'kaputte Prozentkodierung wirft nicht');
  assert.deepEqual(zustandAusHash('#sprache=cobol&sprache=python', { sprachen: ['python'] }).sprachen, ['python']);
  assert.equal(zustandAusHash(`#q=${'x'.repeat(999)}`).q.length, MAX_SUCHE);
});

test('zaehle und statusText', () => {
  assert.deepEqual(zaehle([a, a, b, leer], spracheVon), [['python', 2], ['-', 1], ['javascript', 1]]);
  assert.deepEqual(zaehle([], spracheVon), []);
  assert.equal(statusText(3, 3, 3), '3 Treffer');
  assert.equal(statusText(1, 3, 1), '1 von 3 Treffern');
  assert.equal(statusText(450, 500, 200), '450 von 500 Treffern, die ersten 200 angezeigt');
});
