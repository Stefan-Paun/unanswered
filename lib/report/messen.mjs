import { KENNZAHLEN, SIGNALE } from '../messen.mjs';

const komma = (n, stellen) => n.toFixed(stellen).replace('.', ',').replace('-', '−');
const zahl = (n, stellen = 3) => (n == null ? '–' : komma(n, stellen));
const mitVorzeichen = (n, stellen = 3) => {
  if (n == null) return '–';
  const s = komma(n, stellen);
  if (!/[1-9]/.test(s)) return s.replace('−', ''); // gerundet 0: kein Vorzeichen
  return n > 0 ? `+${s}` : s;
};

function tabelle(kopf, zeilen) {
  const alle = [kopf, ...zeilen];
  const breiten = kopf.map((_, i) => Math.max(...alle.map((z) => z[i].length)));
  // Erste Spalte links, Zahlen rechtsbündig.
  return alle.map((z) => z.map((f, i) => (i ? f.padStart(breiten[i]) : f.padEnd(breiten[i]))).join('  ').trimEnd());
}

const signalText = (signale) => SIGNALE.filter((s) => signale[s.schluessel]).map((s) => `${s.name} ${mitVorzeichen(signale[s.schluessel], 0)}`).join(', ') || 'keine Punkte aus Signalen';

/** Textausgabe von messe(). */
export function messungText(m) {
  const kurz = { spearman: 'Spearman', paare: 'Paare', oben10: 'erste 10', oben20: 'erste 20' };
  return [
    m.hinweis, '',
    `Kennzahlen der Lösbarkeit (${m.anzahl} Beispiele)`,
    ...tabelle(['Kennzahl', 'Wert'], KENNZAHLEN.map((k) => [k.name, zahl(m.kennzahlen[k.schluessel])])), '',
    'Einfache und schwierige Fälle getrennt',
    ...tabelle(['Fälle', 'Anzahl', kurz.spearman, kurz.paare], m.gruppen.map((g) => [g.name, String(g.anzahl), zahl(g.spearman), zahl(g.paare)])), '',
    'Punkte je Stufe',
    ...tabelle(['Stufe', 'Anzahl', 'Mittel', 'von', 'bis'], m.jeStufe.map((s) => [String(s.stufe), String(s.anzahl), zahl(s.mittel, 1), String(s.min), String(s.max)])), '',
    'Ohne dieses Signal ändert sich die Kennzahl um … (negativ: das Signal hilft)',
    ...tabelle(['Signal', 'Funde', ...KENNZAHLEN.map((k) => kurz[k.schluessel])],
      m.signale.map((s) => [s.name, String(s.betroffen), ...KENNZAHLEN.map((k) => mitVorzeichen(s.aenderung[k.schluessel]))])), '',
    `Die ${m.fehlurteile.length} größten Fehlurteile (Abstand in Rängen)`,
    ...m.fehlurteile.flatMap((f) => [
      `${mitVorzeichen(f.abstand, 1)}  ${f.id}  „${f.titel}“`,
      `    Stufe ${f.stufe}, ${f.punkte} Punkte, ${f.abstand > 0 ? 'zu hoch' : 'zu niedrig'} (${signalText(f.signale)})`,
      `    ${f.grund}`,
    ]),
  ].join('\n');
}
