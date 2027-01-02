// Zerlegt Issue-Texte, die aus einer Vorlage oder einem Formular stammen, und trennt Ausgefülltes von Ballast.
// Reine Funktionen, linear in der Textlänge. Regeln und Zuordnung: docs/issue-vorlagen.md

// ---------- Zeilen lesen ----------

const ZAUN = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(`{3,}|~{3,})/;
const ZAUN_ENDE = /^[ \t>]*(`{3,}|~{3,})\s*$/;
const LISTENPUNKT = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const EINGERUECKT = /^(?: {4}|\t)/;
const PRE = /^ {0,3}<pre[\s>]/i;

/** Sucht `muster` (mit g-Flag) ab einer Stelle. Die Stellen müssen aufsteigen, dann wird der Text nur einmal gelesen. */
function vorwaerts(text, muster) {
  let fund = -2; // -2 = noch nicht gesucht, -1 = keiner mehr
  return (ab) => {
    if (fund === -1 || fund >= ab) return fund;
    muster.lastIndex = ab;
    fund = muster.exec(text)?.index ?? -1;
    return fund;
  };
}

/** Marken einer Zeile: Kommentaranfänge außerhalb von `Inline-Code`, als Liste von Stellen. */
function kommentarAnfaenge(zeile) {
  if (!zeile.includes('<!--')) return [];
  const marken = [...zeile.matchAll(/`+|<!--/g)];
  // Inline-Code endet beim nächsten gleich langen Lauf von Backticks derselben Zeile.
  const partner = new Array(marken.length).fill(-1);
  const naechster = new Map();
  for (let i = marken.length - 1; i >= 0; i--) {
    if (marken[i][0][0] !== '`') continue;
    partner[i] = naechster.get(marken[i][0].length) ?? -1;
    naechster.set(marken[i][0].length, i);
  }
  const out = [];
  for (let i = 0; i < marken.length; i++) {
    if (marken[i][0] === '<!--') out.push(marken[i].index);
    else if (partner[i] >= 0) i = partner[i];
  }
  return out;
}

/**
 * Text → Zeilen { sicht, code, gekuerzt }: `sicht` ist die Zeile ohne Kommentare, `gekuerzt` sagt, ob einer darin stand.
 * Ein offener Codeblock und ein offener Kommentar am Zeilenanfang reichen wie bei GitHub bis zum Textende. Ein `<!--`
 * mitten im Satz ist nur dann ein Kommentar, wenn er noch im selben Absatz endet.
 */
function liesZeilen(text) {
  const naechstesEnde = vorwaerts(text, /-->/g);
  const naechsteLeerzeile = vorwaerts(text, /\n[ \t]*\n/g);
  const out = [];
  let zaun = null;
  let pre = false;
  let kommentarBis = 0; // Stelle im Text, bis zu der ein Kommentar reicht
  let inListe = false;
  let vorher = 'leer'; // leer | einzug | text
  let start = 0;
  for (const zeile of text.split('\n')) {
    const von = start;
    const bis = start + zeile.length;
    start = bis + 1;
    const code = () => out.push({ sicht: zeile, code: true, gekuerzt: false });

    if (zaun) {
      const zu = ZAUN_ENDE.exec(zeile)?.[1];
      if (zu && zu[0] === zaun[0] && zu.length >= zaun.length) zaun = null;
      code();
      continue;
    }
    if (pre) {
      if (/<\/pre>/i.test(zeile)) pre = false;
      code();
      continue;
    }
    if (kommentarBis <= von) {
      const auf = ZAUN.exec(zeile);
      // ```foo``` in einer Zeile ist Inline-Code, kein Block.
      if (auf && !(auf[1][0] === '`' && zeile.includes('`', auf[0].length))) { zaun = auf[1]; vorher = 'text'; code(); continue; }
      if (PRE.test(zeile)) { pre = !/<\/pre>/i.test(zeile); vorher = 'text'; code(); continue; }
      const leer = !zeile.trim();
      if (!leer && !inListe && vorher !== 'text' && EINGERUECKT.test(zeile)) { vorher = 'einzug'; code(); continue; }
      if (LISTENPUNKT.test(zeile)) inListe = true;
      else if (!leer && !/^\s/.test(zeile)) inListe = false;
    }

    const teile = [];
    let pos = Math.min(Math.max(kommentarBis, von), bis);
    let gekuerzt = kommentarBis > von;
    let nurRand = !gekuerzt; // bisher nichts Sichtbares: Der Kommentar steht am Zeilenanfang
    for (const i of kommentarAnfaenge(zeile)) {
      const auf = von + i;
      if (auf < pos) continue;
      const davor = text.slice(pos, auf);
      nurRand = nurRand && !davor.trim();
      const ende = naechstesEnde(auf + 2); // +2: auch <!--> ist ein ganzer Kommentar
      const absatzEnde = nurRand ? -1 : naechsteLeerzeile(auf);
      if (!nurRand && (ende < 0 || (absatzEnde >= 0 && absatzEnde < ende))) continue;
      teile.push(davor);
      gekuerzt = true;
      kommentarBis = ende < 0 ? Infinity : ende + 3;
      pos = Math.min(kommentarBis, bis);
    }
    teile.push(text.slice(pos, bis));
    const sicht = gekuerzt ? teile.join('').trimEnd() : zeile;
    out.push({ sicht, code: false, gekuerzt });
    if (sicht.trim()) vorher = UEBERSCHRIFT.test(sicht) ? 'leer' : 'text';
    else vorher = vorher === 'einzug' ? 'einzug' : 'leer';
  }
  return out;
}

// ---------- Überschriften und ihre Art ----------

const UEBERSCHRIFT = /^ {0,3}(#{1,4})(?=\s|$)/;
const MAX_TITEL = 200;
const EBENE_FETT = 5; // fette Zeilen stehen unter jeder #-Überschrift

/** { titel, ebene } oder null. Fett zählt nur, wenn die ganze Zeile fett ist (ein Doppelpunkt dahinter ist erlaubt). */
function alsUeberschrift({ sicht, code }) {
  if (code) return null;
  const raute = UEBERSCHRIFT.exec(sicht);
  if (raute) {
    const titel = sicht.slice(raute[0].length).trim();
    let ende = titel.length;
    while (ende > 0 && titel[ende - 1] === '#') ende--; // „## Titel ##“
    const ohne = ende === 0 || /\s/.test(titel[ende - 1]) ? titel.slice(0, ende).trim() : titel;
    return { titel: ohne, ebene: raute[1].length };
  }
  if (sicht.length > MAX_TITEL) return null;
  const fett = /^ {0,3}(\*\*|__)(.+)\1\s*:?\s*$/.exec(sicht);
  if (!fett || fett[2].includes(fett[1])) return null;
  const titel = fett[2].trim();
  return titel ? { titel, ebene: EBENE_FETT, fett: true } : null;
}

// Erste passende Zeile gewinnt. Geprüft wird der Titel klein geschrieben, ohne Nummer, Emoji und Zusätze in Klammern.
const ARTEN = [
  ['sonst', /^(?:can|could|did|does|is|are|have|do) (?:you|this|it|the|there)\b/],
  ['erwartet', /\bexpected\b|\b(?:you|i|we) expect(?:ed)?\b|\bexpectations?\b|^erwart|\berwartete?[sn]?\b|^soll\b|what should happen|was sollte passieren/],
  ['tatsaechlich', /\bactual\b|\b(?:current|observed) (?:behaviou?r|result|output)|\bwhat (?:actually )?(?:happen(?:s|ed)|is happening|went wrong)\b|^tatsächlich|^aktuelles verhalten|^ist (?:verhalten|zustand)|^was (?:passiert|ist passiert)/],
  ['schritte', /^steps?$|\bsteps? to\b|\bto reproduce\b|\breproduc(?:e|tion|ing)\b|^repro\b|^(?:minimal|reproducible) .*example|^mcve$|^schritte\b|nachstellen|\breproduktion\b|\breproduzier/],
  ['log', /^(?:(?:relevant|error|full|console|debug|crash|server|browser) )*(?:logs?|output|stack ?trace|traceback|backtrace|error messages?)(?: (?:output|files?|messages?|entries))?$|^(?:fehlermeldung(?:en)?|fehlerausgabe|protokoll(?:e)?|ausgabe|konsolenausgabe)$/],
  ['umgebung', /\benvironment\b|^umgebung|^(?:system|device|platform|setup) ?(?:info|information|informationen|details|specs)?$|^systeminfo|^(?:your |my )?setup$|^(?:software |app |package |node |browser |os )?versions?(?: (?:info|information|number|used))?$|\bversions? (?:of|are you|do you|does)\b|^(?:operating system|os|browsers?|desktop|smartphone|mobile|hardware|runtime)$|^(?:betriebssystem|plattform|gerät|versionen)$|^os (?:and|&) /],
  ['beschreibung', /^describe\b|^(?:(?:bug|issue|problem|short|brief|detailed) )?(?:description|summary)$|^(?:the )?(?:bug|problem|issue)$|^bug report$|^what is the (?:bug|problem|issue)|^(?:kurz|fehler|problem)?beschreibung$|^(?:zusammenfassung|fehlerbericht|fehler|worum geht es)$/],
];
// Häufige Felder ohne eigene Art. Fett gedruckt gelten sie auch dann als Überschrift, wenn nichts darunter steht.
const FELD = /^(?:screenshots?|videos?|additional|further|other|any other|anything else|notes?|(?:possible|suggested|proposed) |checklist|prerequisites|code of conduct|context|links?|references|bildschirmfotos?|weitere|zusätzliche|sonstiges|anmerkungen|lösungs|checkliste)/;

const kernTitel = (titel) => titel.slice(0, MAX_TITEL).toLowerCase()
  .replace(/\([^()]*\)/g, ' ')
  .replace(/[^\p{L}\p{N}&/]+/gu, ' ')
  .trim()
  .replace(/^\d+ /, '');

/** Art eines Abschnitts aus seiner Überschrift, siehe ARTEN; unbekannt → 'sonst'. Lange Titel sind meist echte Sätze. */
export function artVon(titel) {
  const t = kernTitel(titel);
  return (t.length <= 80 && ARTEN.find(([, m]) => m.test(t))?.[0]) || 'sonst';
}

// ---------- Leer oder ausgefüllt ----------

const AUFZAEHLUNG = /^[\s>]*(?:(?:[-*+]|\d{1,9}[.)])(?:\s+|$))?/;
const HUELLE = /<summary>[^<]*<\/summary>|<\/?(?:details|summary|br|p)\b[^<>]*>/gi; // Klapptexte und Abstände
const PLATZHALTER = [
  /^(?:no response|keine antwort|n\/a|k\. ?a\.)\.?$/i,
  /^[.…\-–—=]+$/,
  /^[^:]{1,60}:$/,                                     // „OS:“ ohne Wert
  /^[^[\]]{0,60}\[(?:e\.g\.|z\. ?b\.)[^[\]]*\]$/i,     // „OS: [e.g. iOS]“
  // Sätze der Standardvorlagen von GitHub, die oft stehen bleiben.
  /^a clear and concise description of what (?:the bug is|you expected to happen)\.?$/i,
  /^if applicable, add screenshots to help explain your problem\.?$/i,
  /^add any other context about the problem here\.?$/i,
  /^(?:go to|click on|scroll down to) '\.+'$/i,
  /^see error$/i,
];

function hatInhalt({ sicht, code }) {
  if (code) return !ZAUN.test(sicht) && !!sicht.replace(/^[\s>]+/, '');
  if (sicht.length > 300) return !!sicht.trim();
  const s = sicht.replace(HUELLE, '').replace(AUFZAEHLUNG, '').replace(/[*_`]/g, '').trim();
  return !!s && !PLATZHALTER.some((m) => m.test(s));
}

const HAKEN = /^[\s>]*[-*+]\s+\[([ xX])\](?:\s|$)/;

/** Nur Ankreuzfelder. In der Umgebung ist ein Haken aber eine Angabe („[x] Windows“). */
function nurAnkreuzliste(a) {
  const zeilen = a.zeilen.filter(hatInhalt);
  const haken = zeilen.map((z) => (z.code ? null : HAKEN.exec(z.sicht)));
  return zeilen.length > 0 && haken.every(Boolean) && !(a.art === 'umgebung' && haken.some((h) => h[1] !== ' '));
}

// ---------- Gliederung ----------

/**
 * Text → Abschnitte { titel, art, ebene, kopf, zeilen, leer, ankreuz, textLeer }. Der erste ist der Text vor jeder
 * Überschrift (ebene 0, kopf null) und immer dabei.
 */
function gliedere(text) {
  const abschnitte = [{ titel: '', art: 'sonst', ebene: 0, kopf: null, zeilen: [] }];
  // Eine fette Zeile mit unbekanntem Titel und ohne alles darunter ist ein betonter Satz, keine Überschrift.
  const pruefeLetzten = () => {
    const a = abschnitte[abschnitte.length - 1];
    if (!a.fett || a.art !== 'sonst' || FELD.test(kernTitel(a.titel)) || a.zeilen.some((z) => z.code || z.gekuerzt || z.sicht.trim())) return;
    abschnitte.pop();
    const ziel = abschnitte[abschnitte.length - 1].zeilen;
    ziel.push(a.kopf);
    for (const z of a.zeilen) ziel.push(z);
  };
  for (const zeile of liesZeilen(text)) {
    const u = alsUeberschrift(zeile);
    if (!u) { abschnitte[abschnitte.length - 1].zeilen.push(zeile); continue; }
    pruefeLetzten();
    abschnitte.push({ ...u, art: artVon(u.titel), kopf: zeile, zeilen: [] });
  }
  pruefeLetzten();

  // Unterabschnitte ohne eigene Art gehören zum Abschnitt darüber („Environment“ → „Runtime“).
  const pfad = [];
  for (const a of abschnitte) {
    while (pfad.length && pfad[pfad.length - 1].ebene >= a.ebene) pfad.pop();
    a.eltern = pfad[pfad.length - 1] || null;
    a.eigen = a.art !== 'sonst' || FELD.test(kernTitel(a.titel)); // bekanntes Feld, nicht nur geerbt
    if (!a.eigen && a.eltern) a.art = a.eltern.art;
    pfad.push(a);
    a.leer = !a.zeilen.some(hatInhalt);
    a.ankreuz = nurAnkreuzliste(a);
  }
  // Von hinten: Ein Abschnitt mit ausgefülltem Unterabschnitt ist selbst nicht leer. Bei bekannten Feldern zählen nur
  // Unterabschnitte derselben Art, sonst gälte „Steps“ wegen „**Expected**“ darunter als ausgefüllt.
  for (let i = abschnitte.length - 1; i > 0; i--) {
    const { eltern, leer, art } = abschnitte[i];
    const platzhalter = eltern?.zeilen.some((z) => z.gekuerzt || z.sicht.trim());
    if (eltern?.kopf && !leer && eltern.leer && (eltern.eigen ? art === eltern.art : !platzhalter)) eltern.leer = false;
  }
  return abschnitte;
}

const ohneLeereRaender = (zeilen) => {
  let von = 0;
  let bis = zeilen.length;
  while (von < bis && !zeilen[von].trim()) von++;
  while (bis > von && !zeilen[bis - 1].trim()) bis--;
  return zeilen.slice(von, bis).join('\n');
};
// Zeilen, von denen nach dem Entfernen eines Kommentars nichts bleibt, fallen ganz weg.
const sichtbare = (zeilen) => zeilen.filter((z) => !z.gekuerzt || z.sicht.trim()).map((z) => z.sicht);
const inhaltVon = (a) => ohneLeereRaender(sichtbare(a.zeilen));

/** Text → [{ titel, art, inhalt, leer }]. Text vor der ersten Überschrift hat den Titel ''. */
export function zerlege(text = '') {
  return gliedere(String(text))
    .filter((a) => a.kopf || inhaltVon(a))
    .map((a) => ({ titel: a.titel, art: a.art, inhalt: inhaltVon(a), leer: a.leer }));
}

function kernVon(text, abschnitte) {
  const vorlage = abschnitte.length > 1 || abschnitte[0].zeilen.some((z) => z.gekuerzt);
  const bleibt = (a) => !(vorlage && a.ankreuz) && !(a.kopf && a.leer);
  if (abschnitte.every((a) => bleibt(a) && !a.kopf?.gekuerzt && !a.zeilen.some((z) => z.gekuerzt))) return text;
  return ohneLeereRaender(abschnitte.filter(bleibt).flatMap((a) => sichtbare(a.kopf ? [a.kopf, ...a.zeilen] : a.zeilen)));
}

/** Text ohne Kommentare, leere Abschnitte und reine Ankreuzlisten. Ohne Vorlage kommt genau derselbe Text zurück. */
export function kerntext(text = '') {
  const t = String(text);
  return kernVon(t, gliedere(t));
}

// ---------- Für Treffer, Aufwand und Dossier ----------

/** Nur hier schreiben Leute Markdown in Vorlagen; Stack Overflow und Foren bleiben unberührt. */
export const hatVorlagen = (quelle) => ['github', 'github-discussions', 'gitlab'].includes(quelle);

const zaehlt = (a) => !a.leer && !a.ankreuz;

/** { kern, vorlage } für einen Treffer. `anteilLeer` ist der Anteil leerer Abschnitte an allen mit Überschrift. */
export function werteVorlageAus(text = '') {
  const t = String(text);
  const abschnitte = gliedere(t);
  const kern = kernVon(t, abschnitte);
  const mitKopf = abschnitte.slice(1);
  const ausgefuellt = (art) => mitKopf.some((a) => a.art === art && zaehlt(a));
  const anteil = mitKopf.length ? mitKopf.filter((a) => a.leer).length / mitKopf.length : 0;
  return {
    kern,
    vorlage: {
      schritte: ausgefuellt('schritte'), erwartet: ausgefuellt('erwartet'), umgebung: ausgefuellt('umgebung'),
      anteilLeer: Math.round(anteil * 100) / 100, kernLaenge: kern.length,
    },
  };
}

/** Ist eine Reproduktion beschrieben? Ausgefüllter Abschnitt (Schritte, erwartet, tatsächlich) oder `muster` im Fließtext. */
export function beschreibtReproduktion(text, muster) {
  return gliedere(String(text)).some((a) => zaehlt(a)
    && ((a.kopf && ['schritte', 'erwartet', 'tatsaechlich'].includes(a.art)) || muster.test(inhaltVon(a))));
}

/**
 * Ordnet die Abschnitte fürs Dossier: { schritte, soll, umgebung, rest, offen }, die ersten vier als Text. `offen` nennt
 * leere Felder nur mit unseren eigenen Namen, nie mit dem fremden Titel. Ohne erkannte Vorlage null.
 */
export function ordneVorlage(text = '') {
  const [vorspann, ...mitKopf] = gliedere(String(text));
  const gruppen = { schritte: ['schritte'], soll: ['erwartet', 'tatsaechlich'], umgebung: ['umgebung'] };
  const vorn = Object.values(gruppen).flat();
  if (!mitKopf.some((a) => a.leer || vorn.includes(a.art))) return null;

  const mitTitel = (a) => ohneLeereRaender(sichtbare(a.kopf ? [a.kopf, ...a.zeilen] : a.zeilen));
  const voll = mitKopf.filter((a) => !a.leer);
  const out = {};
  for (const [name, arten] of Object.entries(gruppen)) {
    const teile = voll.filter((a) => arten.includes(a.art) && !a.ankreuz);
    out[name] = teile.length === 1 ? inhaltVon(teile[0]) : teile.map(mitTitel).join('\n\n');
  }
  // Ankreuzlisten sind meist nur Bestätigungen und stehen deshalb am Schluss.
  const uebrig = [vorspann, ...voll].filter((a) => !vorn.includes(a.art) && !a.ankreuz);
  const ankreuz = [vorspann, ...voll].filter((a) => a.ankreuz);
  out.rest = [...uebrig, ...ankreuz].map(mitTitel).filter(Boolean).join('\n\n');

  const namen = { beschreibung: 'Beschreibung', schritte: 'Schritte', erwartet: 'Erwartet', tatsaechlich: 'Tatsächlich', umgebung: 'Umgebung', log: 'Log' };
  const ausgefuellt = new Set(voll.map((a) => a.art));
  const offen = new Set();
  let weitere = 0;
  for (const a of mitKopf.filter((x) => x.leer)) {
    if (!namen[a.art] || ausgefuellt.has(a.art)) weitere++;
    else offen.add(namen[a.art]);
  }
  out.offen = [...offen, ...(weitere ? [`${weitere} ${weitere === 1 ? 'weiteres Feld' : 'weitere Felder'}`] : [])];
  return out;
}
