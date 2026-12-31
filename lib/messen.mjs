// Misst die Lösbarkeit aus lib/score.mjs gegen den eingestuften Beispielsatz (test/gold). Rein: kein Netz, keine Uhr, keine Dateien.
// Was die Zahlen aussagen und was nicht: docs/goldsatz.md
import { loesbarkeit } from './score.mjs';
import { treffer } from './normalize.mjs';

export const HINWEIS = 'Die Beispiele sind erfunden und selbst eingestuft: Die Zahlen vergleichen zwei Fassungen der Bewertung, sie belegen keine Treffer bei echten Funden.';

// Feste Werte statt ungeloest.config.json und Uhr, damit nur eine geänderte Bewertung die Zahlen verschiebt.
export const MESS_JETZT = Date.parse('2026-12-01T00:00:00Z');
export const MESS_CONFIG = Object.freeze({
  sprachen: Object.freeze(['javascript', 'typescript', 'python']),
  alterTage: Object.freeze({ min: 2, max: 60 }),
});

// ---------- Kennzahlen ----------

/** Ränge ab 1, aufsteigend; Gleichstände teilen sich den mittleren Rang. */
export function raenge(werte) {
  const folge = werte.map((_, i) => i).sort((a, b) => werte[a] - werte[b]);
  const out = new Array(werte.length);
  for (let i = 0; i < folge.length;) {
    let ende = i;
    while (ende + 1 < folge.length && werte[folge[ende + 1]] === werte[folge[i]]) ende++;
    for (let k = i; k <= ende; k++) out[folge[k]] = (i + ende) / 2 + 1;
    i = ende + 1;
  }
  return out;
}

/** Rangkorrelation nach Spearman (−1 bis 1), mit Gleichständen. null, wenn eine Seite nur einen Wert kennt. */
export function spearman(a, b) {
  if (a.length !== b.length) throw new Error('spearman: Listen sind verschieden lang');
  const [ra, rb] = [raenge(a), raenge(b)];
  const mitte = (a.length + 1) / 2;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < ra.length; i++) {
    const [x, y] = [ra[i] - mitte, rb[i] - mitte];
    ab += x * y; aa += x * x; bb += y * y;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : null;
}

/** Anteil der Paare verschiedener Stufen, bei denen die höhere Stufe mehr Punkte hat. Punktgleich zählt halb (Raten ergibt 0,5). */
export function paarAnteil(stufen, werte) {
  let paare = 0, richtig = 0;
  for (let i = 0; i < stufen.length; i++) {
    for (let j = i + 1; j < stufen.length; j++) {
      if (stufen[i] === stufen[j]) continue;
      paare++;
      const d = (stufen[i] - stufen[j]) * (werte[i] - werte[j]);
      richtig += d > 0 ? 1 : d === 0 ? 0.5 : 0;
    }
  }
  return paare ? richtig / paare : null;
}

/**
 * Anteil der Funde ab Stufe `ab` unter den ersten k nach Punkten. Punktgleiche an der Grenze zählen anteilig,
 * damit nicht die Reihenfolge in der Datei entscheidet.
 */
export function anteilOben(stufen, werte, k, ab = 2) {
  const n = Math.min(k, werte.length);
  if (n <= 0) return null;
  const grenze = [...werte].sort((a, b) => b - a)[n - 1];
  let drueber = 0, gut = 0, gleich = 0, gleichGut = 0;
  werte.forEach((w, i) => {
    const passt = stufen[i] >= ab ? 1 : 0;
    if (w > grenze) { drueber++; gut += passt; } else if (w === grenze) { gleich++; gleichGut += passt; }
  });
  return (gut + ((n - drueber) * gleichGut) / gleich) / n;
}

export const KENNZAHLEN = [
  { schluessel: 'spearman', name: 'Rangkorrelation (Spearman)' },
  { schluessel: 'paare', name: 'richtig geordnete Paare' },
  { schluessel: 'oben10', name: 'Stufe 2–3 unter den ersten 10' },
  { schluessel: 'oben20', name: 'Stufe 2–3 unter den ersten 20' },
];

export function kennzahlen(stufen, werte) {
  return {
    spearman: spearman(stufen, werte), paare: paarAnteil(stufen, werte),
    oben10: anteilOben(stufen, werte, 10), oben20: anteilOben(stufen, werte, 20),
  };
}

// ---------- Beitrag der Signale ----------

// Jedes Signal setzt ein Merkmal am fertigen Treffer auf den Wert, für den loesbarkeit weder Punkte gibt noch abzieht.
export const SIGNALE = [
  { schluessel: 'code', name: 'Code', neutral: (t) => ({ ...t, codeVorhanden: false }) },
  { schluessel: 'fehlertext', name: 'Fehlertext', neutral: (t) => ({ ...t, fehlertext: false }) },
  { schluessel: 'sprache', name: 'Sprache', neutral: (t) => ({ ...t, sprache: null }) },
  { schluessel: 'alter', name: 'Alter', neutral: (t) => ({ ...t, alterTage: null }) },
  { schluessel: 'labels', name: 'Labels', neutral: (t) => ({ ...t, labels: [] }) },
  { schluessel: 'laenge', name: 'Textlänge', neutral: (t) => ({ ...t, text: 'x'.repeat(1000) }) },
  { schluessel: 'stimmen', name: 'Stimmen', neutral: (t) => ({ ...t, wirkungRoh: { ...t.wirkungRoh, punkte: 0 } }) },
];

const differenz = (neu, alt) => (neu == null || alt == null ? null : neu - alt);

// ---------- Messung ----------

/** Fehlurteile: größter Abstand zwischen dem Rang nach Punkten und dem Rang nach Stufe. Positiv heißt zu hoch bewertet. */
function fehlurteile(funde, anzahl) {
  const [soll, ist] = [raenge(funde.map((f) => f.stufe)), raenge(funde.map((f) => f.punkte))];
  return funde.map((f, i) => ({ ...f, abstand: ist[i] - soll[i] }))
    .filter((f) => f.abstand !== 0)
    .sort((a, b) => Math.abs(b.abstand) - Math.abs(a.abstand) || (a.id < b.id ? -1 : 1))
    .slice(0, anzahl);
}

/** Rohfunde mit `stufe` und `grund` → Kennzahlen, Beitrag je Signal, Mittel je Stufe, größte Fehlurteile, Punkte je Fund. */
export function messe(rohfunde, { cfg = MESS_CONFIG, jetzt = MESS_JETZT, bewertung = loesbarkeit, anzahlFehlurteile = 5 } = {}) {
  const liste = rohfunde.map((f) => treffer(f, jetzt));
  const stufen = rohfunde.map((f) => f.stufe);
  const punkte = liste.map((t) => bewertung(t, cfg));
  const gesamt = kennzahlen(stufen, punkte);

  const ohne = SIGNALE.map((s) => liste.map((t) => bewertung(s.neutral(t), cfg)));
  const signale = SIGNALE.map((s, i) => {
    const k = kennzahlen(stufen, ohne[i]);
    return {
      schluessel: s.schluessel, name: s.name,
      betroffen: ohne[i].filter((p, n) => p !== punkte[n]).length,
      aenderung: Object.fromEntries(KENNZAHLEN.map(({ schluessel }) => [schluessel, differenz(k[schluessel], gesamt[schluessel])])),
    };
  });

  const funde = rohfunde.map((f, n) => ({
    id: f.id, titel: liste[n].titel, stufe: f.stufe, punkte: punkte[n], grund: f.grund,
    signale: Object.fromEntries(SIGNALE.map((s, i) => [s.schluessel, punkte[n] - ohne[i][n]]).filter(([, p]) => p !== 0)),
  }));
  const jeStufe = [...new Set(stufen)].sort((a, b) => a - b).map((stufe) => {
    const p = funde.filter((f) => f.stufe === stufe).map((f) => f.punkte);
    return { stufe, anzahl: p.length, mittel: p.reduce((s, x) => s + x, 0) / p.length, min: Math.min(...p), max: Math.max(...p) };
  });
  const gruppen = [['einfach', (f) => !f.schwierig], ['schwierig', (f) => Boolean(f.schwierig)]].map(([name, passt]) => {
    const n = rohfunde.map((f, i) => (passt(f) ? i : -1)).filter((i) => i >= 0);
    const [st, pu] = [n.map((i) => stufen[i]), n.map((i) => punkte[i])];
    return { name, anzahl: n.length, spearman: spearman(st, pu), paare: paarAnteil(st, pu) };
  });
  return { hinweis: HINWEIS, anzahl: funde.length, kennzahlen: gesamt, gruppen, jeStufe, signale, fehlurteile: fehlurteile(funde, anzahlFehlurteile), funde };
}

// ---------- Ausgangswert ----------

const runde = (n, stellen = 4) => (n == null ? null : Number(n.toFixed(stellen)));

/** Was test/gold/ausgangswert.json festhält: Kennzahlen und Punkte je Fund. */
export function alsAusgangswert(m) {
  return {
    kennzahlen: Object.fromEntries(KENNZAHLEN.map(({ schluessel }) => [schluessel, runde(m.kennzahlen[schluessel])])),
    punkte: Object.fromEntries(m.funde.map((f) => [f.id, f.punkte])),
  };
}

/** Funde, deren Punkte vom Ausgangswert abweichen, größte Verschiebung zuerst. */
export function verschiebungen(ausgang, m) {
  return m.funde.filter((f) => ausgang.punkte[f.id] !== f.punkte)
    .map((f) => ({ id: f.id, titel: f.titel, stufe: f.stufe, vorher: ausgang.punkte[f.id] ?? null, nachher: f.punkte }))
    .sort((a, b) => Math.abs(b.nachher - (b.vorher ?? 0)) - Math.abs(a.nachher - (a.vorher ?? 0)) || (a.id < b.id ? -1 : 1));
}

/** Kennzahlen, die um mehr als die Toleranz unter den Ausgangswert gefallen sind. */
export function rueckschritte(ausgang, m, toleranz) {
  return KENNZAHLEN.map(({ schluessel, name }) => ({ schluessel, name, vorher: ausgang.kennzahlen[schluessel], nachher: runde(m.kennzahlen[schluessel]) }))
    .filter((k) => k.nachher == null || k.nachher < k.vorher - toleranz[k.schluessel]);
}
