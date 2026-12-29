import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as logik from '../lib/seite/logik.mjs';
import { starte, BLOCK } from '../lib/seite/ansicht.mjs';

// Kleinster Ersatz für das DOM, gerade genug für die Ansicht. Er kennt absichtlich kein innerHTML.
class El {
  constructor(name, dok) { Object.assign(this, { tagName: name.toUpperCase(), dok, kinder: [], attr: {}, hoerer: {}, eltern: null, hidden: false, value: '', checked: false, className: '' }); }
  set textContent(s) { this.kinder = [String(s)]; }
  get textContent() { return this.kinder.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
  get type() { return this.attr.type || ''; }
  append(...k) { for (const x of k) { if (x instanceof El) x.eltern = this; this.kinder.push(x); } }
  replaceChildren(...k) { this.kinder = []; this.append(...k); }
  remove() { this.eltern.kinder = this.eltern.kinder.filter((k) => k !== this); this.eltern = null; }
  setAttribute(k, v) { this.attr[k] = String(v); }
  removeAttribute(k) { delete this.attr[k]; }
  contains(x) { for (let e = x; e; e = e.eltern) if (e === this) return true; return false; }
  addEventListener(n, f) { (this.hoerer[n] ||= []).push(f); }
  sende(n, ev = {}) { for (const f of this.hoerer[n] || []) f({ target: this, preventDefault() {}, ...ev }); }
  focus() { this.dok.aktiv = this; if (this.eltern) for (let e = this.eltern; e; e = e.eltern) e.sende('focusin', { target: this }); }
  blur() { this.dok.aktiv = null; }
  select() {} scrollIntoView() {}
  click() { this.geklickt = (this.geklickt || 0) + 1; this.sende('click'); }
  alle(name) { return this.kinder.flatMap((k) => (k instanceof El ? [...(k.tagName === name.toUpperCase() ? [k] : []), ...k.alle(name)] : [])); }
}

function seite(treffer, hash = '') {
  const dok = { ids: {}, hoerer: {}, aktiv: null };
  dok.createElement = (n) => new El(n, dok);
  dok.addEventListener = (n, f) => { dok.hoerer[n] = f; };
  dok.getElementById = (id) => dok.ids[id];
  const namen = { q: 'input', alter: 'input', min: 'input', code: 'input', sort: 'select', richtung: 'select', zurueck: 'button', weitere: 'button', hilfeknopf: 'button', liste: 'ol' };
  for (const id of ['daten', 'app', 'filter', 'quellen', 'sprachen', 'aufwand', 'hilfe', 'status', 'leer', ...Object.keys(namen)]) dok.ids[id] = new El(namen[id] || 'div', dok);
  dok.ids.alter.attr.type = dok.ids.min.attr.type = 'number';
  dok.ids.code.attr.type = 'checkbox';
  dok.ids.hilfe.hidden = dok.ids.app.hidden = true;
  dok.ids.daten.textContent = JSON.stringify(treffer);
  const fenster = { hoerer: {}, addEventListener(n, f) { this.hoerer[n] = f; }, location: { get href() { return `file:///s.html${this.hash}`; }, hash } };
  fenster.history = { replaceState: (a, b, u) => { fenster.location.hash = u.includes('#') ? u.slice(u.indexOf('#')) : ''; } };
  starte(dok, fenster, logik);
  const $ = dok.ids;
  const druecke = (key, o = {}) => {
    let verhindert = false;
    dok.hoerer.keydown({ key, target: dok.aktiv || new El('body', dok), preventDefault() { verhindert = true; }, ...o });
    return verhindert;
  };
  const auswahl = () => $.liste.kinder.findIndex((li) => 'aria-current' in li.attr);
  const tippe = (id, wert, art = 'input') => { $[id].value = wert; $[id].sende(art); };
  const kasten = (id, text) => $[id].kinder.find((l) => l.textContent.includes(text)).kinder[0];
  return { $, dok, fenster, druecke, auswahl, tippe, kasten };
}

const t = (i, o = {}) => ({ id: `gh:a/b#${String(i).padStart(4, '0')}`, titel: `Fehler ${i}`, url: `https://github.com/a/b/issues/${i}`, quelle: 'gh', ort: 'a/b', sprache: 'python', alterTage: 3,
  gesamt: 50, loesbarkeit: 50, wirkung: 50, aufwand: 'kurz', gruende: ['Grund'], code: false, tags: [], labels: [], auszug: 'Auszug', ...o });

test('Ansicht nutzt weder innerHTML noch Verwandtes noch Netzaufrufe', async () => {
  const code = await readFile(new URL('../lib/seite/ansicht.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /\.innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|fetch\(|XMLHttpRequest|sendBeacon|^\s*import\b/m);
});

test('Ansicht zeichnet Treffer; Fremdtext bleibt Text, nur https wird verlinkt', () => {
  const { $ } = seite([t(1, { titel: '<img onerror=x>' }), t(2, { url: null }), t(3, { url: 'javascript:alert(1)' })]);
  assert.equal($.app.hidden, false);
  assert.equal($.status.textContent, '3 Treffer');
  const [x, y, z] = $.liste.kinder;
  assert.equal(x.alle('a')[0].textContent, '<img onerror=x>');
  assert.equal(x.alle('a')[0].attr.rel, 'noopener noreferrer');
  assert.equal(y.alle('a').length + z.alle('a').length, 0);
  assert.equal(y.alle('h2')[0].textContent, 'Fehler 2');
});

test('Ansicht: leere Daten und fehlende Werte', () => {
  const leer = seite([]);
  assert.equal(leer.$.leer.hidden, false);
  assert.equal(leer.druecke('j'), false);
  const { $ } = seite([t(1, { sprache: null, alterTage: null, gesamt: null, quelle: null })]);
  assert.match($.liste.textContent, /Alter unbekannt.*Gesamt \?/);
  assert.match($.sprachen.textContent, /ohne Angabe \(1\)/);
});

test('Ansicht: Blöcke nachladen, per Knopf und durch Weiterblättern', () => {
  const viele = Array.from({ length: BLOCK * 2 + 5 }, (_, i) => t(i));
  const { $, auswahl, druecke, dok } = seite(viele);
  assert.equal($.liste.kinder.length, BLOCK);
  assert.match($.status.textContent, /die ersten 200 angezeigt/);
  $.weitere.click();
  assert.equal($.liste.kinder.length, BLOCK * 2);
  assert.equal(auswahl(), BLOCK, 'der erste neue Treffer bekommt den Fokus');
  assert.equal(dok.aktiv, $.liste.kinder[BLOCK]);
  $.liste.kinder[BLOCK * 2 - 1].focus();
  druecke('j');
  assert.equal($.liste.kinder.length, viele.length);
  assert.equal(auswahl(), BLOCK * 2);
  assert.equal($.weitere.hidden, true);
  assert.equal(seite(viele.slice(0, BLOCK)).$.weitere.hidden, true, 'genau ein Block');
});

test('Ansicht: Filter, Adresse und Zurücksetzen', () => {
  const { $, fenster, tippe, kasten } = seite([t(1), t(2, { quelle: 'so', sprache: null, code: true, alterTage: 40, titel: 'Größe' })]);
  tippe('q', 'grösse'); // ß und ss sind verschieden
  assert.equal($.liste.kinder.length, 0);
  tippe('q', 'größe');
  assert.equal($.liste.kinder.length, 1);
  assert.equal(fenster.location.hash, '#q=gr%C3%B6%C3%9Fe');
  $.zurueck.click();
  assert.deepEqual([$.liste.kinder.length, $.q.value, fenster.location.hash], [2, '', '']);
  const so = kasten('quellen', 'Stack Overflow');
  so.checked = true;
  so.sende('change');
  assert.match(fenster.location.hash, /quelle=so/);
  assert.equal($.status.textContent, '1 von 2 Treffern');
});

test('Ansicht: Adresse beim Start und bei hashchange', () => {
  const { $, fenster, kasten } = seite([t(1), t(2, { quelle: 'so' })], '#quelle=so&alter=9&sort=alter&sprache=cobol');
  assert.equal($.status.textContent, '1 von 2 Treffern');
  assert.deepEqual([$.alter.value, $.sort.value, kasten('quellen', 'Stack').checked], ['9', 'alter', true]);
  fenster.location.hash = '#q=fehler+1';
  fenster.hoerer.hashchange();
  assert.deepEqual([$.q.value, $.alter.value, $.liste.kinder.length], ['fehler 1', '', 1]);
});

test('Ansicht: Tasten', () => {
  const { $, dok, druecke, auswahl, tippe } = seite([t(1), t(2), t(3)]);
  druecke('j'); druecke('j');
  assert.equal(auswahl(), 1);
  const li = $.liste.kinder[1];
  druecke('Enter');
  assert.equal(li.alle('a')[0].geklickt, 1);
  druecke('o');
  assert.equal(li.alle('pre')[0].textContent, 'Auszug');
  assert.equal(li.alle('button')[0].attr['aria-expanded'], 'true');
  druecke('o');
  assert.equal(li.alle('pre').length, 0);
  assert.equal(druecke('j', { ctrlKey: true }), false, 'Tastenkürzel des Browsers bleiben');
  dok.aktiv = li.alle('button')[0];
  assert.equal(druecke('Enter'), false, 'Enter auf einem Knopf gehört dem Knopf');
  druecke('?');
  assert.equal($.hilfe.hidden, false);
  druecke('Escape');
  assert.equal($.hilfe.hidden, true);
  assert.equal(druecke('/'), true);
  assert.equal(dok.aktiv, $.q);
  assert.equal(druecke('j'), false, 'im Suchfeld wird getippt');
  tippe('q', 'fehler 3');
  druecke('ArrowDown');
  assert.equal(dok.aktiv, $.liste.kinder[0], 'Pfeil führt aus der Suche in die Liste');
  druecke('Escape');
  assert.deepEqual([$.q.value, $.liste.kinder.length, auswahl()], ['', 3, 2], 'gewählter Treffer bleibt gewählt');
});

test('Ansicht: aufgeklappte Details überstehen das Filtern', () => {
  const { $, druecke, tippe } = seite([t(1), t(2)]);
  druecke('j'); druecke('o');
  tippe('q', 'fehler');
  assert.equal($.liste.kinder[0].alle('pre').length, 1);
});

test('Ansicht: Sortierung, Richtung, Mindestwert und „nur mit Code“ wirken', () => {
  const { $, fenster, tippe } = seite([t(1, { gesamt: 90, alterTage: 1 }), t(2, { gesamt: 40, alterTage: 9, code: true })]);
  const erster = () => $.liste.kinder[0].alle('h2')[0].textContent;
  assert.equal(erster(), 'Fehler 1');
  tippe('sort', 'alter', 'change');
  assert.equal(erster(), 'Fehler 2');
  tippe('richtung', 'auf', 'change');
  assert.equal(erster(), 'Fehler 1');
  tippe('min', '50');
  assert.equal($.liste.kinder.length, 1);
  tippe('min', '');
  $.code.checked = true;
  $.code.sende('change');
  assert.deepEqual([$.liste.kinder.length, erster()], [1, 'Fehler 2']);
  assert.equal(fenster.location.hash, '#code=1&sort=alter&richtung=auf');
  assert.equal(seite([t(1)], '#code=1&min=7').$.code.checked, true);
});

test('Ansicht: Tasten je nach Feld, gehaltene Tasten, Umschalt+Pfeil', () => {
  const { $, dok, druecke, auswahl } = seite([t(1), t(2)]);
  for (const id of ['alter', 'min', 'sort', 'richtung']) {
    dok.aktiv = $[id];
    assert.equal(druecke('ArrowDown'), false, `${id} braucht die Pfeile selbst`);
  }
  dok.aktiv = $.code;
  assert.equal(druecke('j'), true, 'im Ankreuzfeld wird nichts getippt');
  assert.equal(auswahl(), 0);
  druecke('Enter', { repeat: true });
  assert.equal($.liste.kinder[0].alle('a')[0].geklickt, undefined, 'gehaltenes Enter öffnet nicht immer wieder');
  dok.aktiv = $.liste.kinder[0].alle('a')[0];
  assert.equal(druecke('Enter'), false, 'Enter auf einem Link gehört dem Browser');
  dok.aktiv = $.q;
  assert.equal(druecke('ArrowUp', { shiftKey: true }), false, 'Text markieren bleibt möglich');
  assert.equal(druecke('ArrowDown', { isComposing: true }), false);
  $.hilfeknopf.click();
  assert.deepEqual([$.hilfe.hidden, $.hilfeknopf.attr['aria-expanded']], [false, 'true']);
});

test('Ansicht: Zurücksetzen räumt auch Unlesbares aus Zahlenfeldern', () => {
  const { $ } = seite([t(1)]);
  let geschrieben = 0;
  Object.defineProperty($.alter, 'value', { get: () => '', set: () => { geschrieben++; } });
  $.alter.validity = { badInput: true };
  $.zurueck.click();
  assert.equal(geschrieben, 1);
});
