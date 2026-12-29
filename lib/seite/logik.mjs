// Ergebnisseite: Filter, Sortierung, Tasten und Adresse als reine Funktionen.
// Kein DOM und kein import: derselbe Text wird in Node getestet und wörtlich in die Seite eingebettet
// (siehe lib/report/seite.mjs). Exporte stehen deshalb immer am Zeilenanfang.

export const QUELLEN_KUERZEL = ['gh', 'so', 'dc', 'gd', 'gl'];
export const AUFWAND_KLASSEN = ['kurz', 'mittel', 'lang'];
export const SORTIERFELDER = { gesamt: 'gesamt', loesbarkeit: 'loesbarkeit', wirkung: 'wirkung', alter: 'alterTage' };
export const OHNE_SPRACHE = '-'; // Filterwert für Treffer ohne erkannte Sprache
export const MAX_SUCHE = 200;

/** Der Zustand der Seite. Leere Listen und null heißen: dieser Filter ist aus. */
export function leererZustand() {
  return {
    q: '', quellen: [], sprachen: [], aufwand: [], maxAlter: null, minGesamt: null, nurCode: false,
    sortierung: 'gesamt', richtung: 'ab',
    auswahl: -1, hilfe: false,
  };
}

const istZahl = (v) => typeof v === 'number' && Number.isFinite(v);
const liste = (v) => (Array.isArray(v) ? v : []);
// NFC: „ü“ als ein Zeichen und „u“ mit angehängten Punkten sollen gleich gefunden werden.
const klein = (s) => String(s ?? '').normalize('NFC').toLowerCase();

export const suchwoerter = (q) => klein(q).split(/\s+/).filter(Boolean);
export const spracheVon = (t) => t.sprache || OHNE_SPRACHE;

/** Alle eingestellten Filter müssen passen. Fehlt einem Treffer der gefragte Wert, passt er nicht. */
export function filtere(treffer, zustand = {}) {
  const z = { ...leererZustand(), ...zustand };
  const woerter = suchwoerter(z.q);
  return liste(treffer).filter((t) => {
    if (z.quellen.length && !z.quellen.includes(t.quelle)) return false;
    if (z.sprachen.length && !z.sprachen.includes(spracheVon(t))) return false;
    if (z.aufwand.length && !z.aufwand.includes(t.aufwand)) return false;
    if (z.maxAlter != null && !(istZahl(t.alterTage) && t.alterTage <= z.maxAlter)) return false;
    if (z.minGesamt != null && !(istZahl(t.gesamt) && t.gesamt >= z.minGesamt)) return false;
    if (z.nurCode && t.code !== true) return false;
    if (!woerter.length) return true;
    const heu = klein([t.titel, t.ort, ...liste(t.tags), ...liste(t.labels), t.auszug].filter(Boolean).join('\n'));
    return woerter.every((w) => heu.includes(w));
  });
}

/** Neue, sortierte Liste. Fehlende Werte stehen in beiden Richtungen hinten; bei Gleichstand entscheidet die ID. */
export function sortiere(treffer, feld = 'gesamt', richtung = 'ab') {
  const schluessel = Object.hasOwn(SORTIERFELDER, feld) ? SORTIERFELDER[feld] : 'gesamt';
  const vorzeichen = richtung === 'auf' ? 1 : -1;
  return [...liste(treffer)].sort((a, b) => {
    const x = a[schluessel];
    const y = b[schluessel];
    if (istZahl(x) !== istZahl(y)) return istZahl(x) ? -1 : 1;
    if (istZahl(x) && x !== y) return (x - y) * vorzeichen;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Tastendruck auswerten.
 * @param zustand Seitenzustand, dazu `anzahl` (Treffer in der gefilterten Liste) und `feld`:
 *   null = kein Eingabefeld, 'text' = Eingabefeld, 'wert' = Feld, das Pfeile selbst braucht (Zahl, Auswahlliste)
 * @returns null (Taste geht uns nichts an) oder { zustand, aktion }, aktion: null | 'suche' | 'verlassen' | 'oeffnen' | 'details'
 */
export function taste(zustand, name) {
  const { anzahl = 0, feld = null, auswahl = -1 } = zustand;
  const neu = (teil, aktion = null) => ({ zustand: { ...zustand, ...teil }, aktion });
  if (name === 'Escape') {
    if (zustand.hilfe) return neu({ hilfe: false });
    if (zustand.q) return neu({ q: '' });
    return feld ? neu({}, 'verlassen') : null;
  }
  const pfeil = name === 'ArrowDown' || name === 'ArrowUp';
  if (feld && !(pfeil && feld === 'text')) return null;
  if (pfeil || name === 'j' || name === 'k') {
    if (!anzahl) return null;
    const schritt = name === 'ArrowDown' || name === 'j' ? 1 : -1;
    return neu({ auswahl: Math.max(0, Math.min(anzahl - 1, auswahl + schritt)) });
  }
  if (name === '/') return neu({}, 'suche');
  if (name === '?') return neu({ hilfe: !zustand.hilfe });
  if (auswahl < 0 || auswahl >= anzahl) return null;
  if (name === 'Enter') return neu({}, 'oeffnen');
  if (name === 'o') return neu({}, 'details');
  return null;
}

const ganzeZahl = (s, min, max) => (/^\d{1,5}$/.test(s ?? '') && Number(s) >= min && Number(s) <= max ? Number(s) : null);
export const leseAlter = (s) => ganzeZahl(s, 0, 99999);
export const leseMindestwert = (s) => ganzeZahl(s, 1, 100); // 0 schließt nichts aus, ist also kein Filter

/**
 * Filter aus der Adresse (`#q=…&quelle=gh&quelle=so`). Unbekannte und kaputte Werte fallen weg.
 * @param sprachen Sprachen, die in den Daten vorkommen; ohne Angabe gilt jede
 */
export function zustandAusHash(hash, { sprachen = null } = {}) {
  const p = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  const auswahlAus = (name, erlaubt) => [...new Set(p.getAll(name))].filter((v) => v && (!erlaubt || erlaubt.includes(v)));
  const z = leererZustand();
  z.q = (p.get('q') ?? '').slice(0, MAX_SUCHE);
  z.quellen = auswahlAus('quelle', QUELLEN_KUERZEL);
  z.sprachen = auswahlAus('sprache', sprachen);
  z.aufwand = auswahlAus('aufwand', AUFWAND_KLASSEN);
  z.maxAlter = leseAlter(p.get('alter'));
  z.minGesamt = leseMindestwert(p.get('min'));
  z.nurCode = p.get('code') === '1';
  if (Object.hasOwn(SORTIERFELDER, p.get('sort') ?? '')) z.sortierung = p.get('sort');
  if (p.get('richtung') === 'auf') z.richtung = 'auf';
  return z;
}

/** Gegenstück dazu; nur was vom Standard abweicht, sonst leerer Text. Auswahl und Hilfe stehen nicht in der Adresse. */
export function hashAusZustand(zustand) {
  const z = { ...leererZustand(), ...zustand };
  const p = new URLSearchParams();
  if (z.q.trim()) p.set('q', z.q.trim());
  for (const v of z.quellen) p.append('quelle', v);
  for (const v of z.sprachen) p.append('sprache', v);
  for (const v of z.aufwand) p.append('aufwand', v);
  if (z.maxAlter != null) p.set('alter', String(z.maxAlter));
  if (z.minGesamt != null) p.set('min', String(z.minGesamt));
  if (z.nurCode) p.set('code', '1');
  if (z.sortierung !== 'gesamt') p.set('sort', z.sortierung);
  if (z.richtung !== 'ab') p.set('richtung', z.richtung);
  const s = p.toString();
  return s ? `#${s}` : '';
}

/** Vorkommende Werte mit Anzahl, häufigste zuerst, dann nach Name: [['python', 12], …] */
export function zaehle(treffer, wertVon) {
  const n = new Map();
  for (const t of liste(treffer)) {
    const w = wertVon(t);
    if (w) n.set(w, (n.get(w) || 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

export function statusText(gefunden, gesamt, gezeigt) {
  const kopf = gefunden === gesamt ? `${gesamt} Treffer` : `${gefunden} von ${gesamt} Treffern`;
  return gezeigt < gefunden ? `${kopf}, die ersten ${gezeigt} angezeigt` : kopf;
}
