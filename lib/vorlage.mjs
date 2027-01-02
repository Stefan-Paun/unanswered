// Zerlegt Issue-Texte, die aus einer Vorlage oder einem Formular stammen, und trennt Ausgefülltes von Ballast.
// Reine Funktionen, linear in der Textlänge. Regeln und Zuordnung: docs/issue-vorlagen.md

// ---------- Zeilen lesen ----------

const ZAUN = /^([ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?)(`{3,}|~{3,})/;
const ZAUN_ENDE = /^([ \t>]*)(`{3,}|~{3,})\s*$/;
const LISTENPUNKT = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const PRE_ANFANG = /^ {0,3}(?:<[^!<>][^<>]*>\s*)*<pre[\s>]/i; // auch <details><pre>
// Hier endet ein Absatz: Leerzeile oder Beginn von Überschrift, Liste, Zitat oder Codeblock.
const ABSATZ_ENDE = /\n(?=[ \t]*(?:\n|#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>|```|~~~|<pre[\s>]))/gi;

/** Einrückung in Spalten; ein Tab reicht bis zur nächsten durch 4 teilbaren Spalte. */
function einzug(zeile) {
  let spalte = 0;
  for (const z of zeile) {
    if (z === ' ') spalte++;
    else if (z === '\t') spalte += 4 - (spalte % 4);
    else break;
  }
  return spalte;
}
const breite = (rand) => rand.replace(/\t/g, '    ').length;
const zitatTiefe = (zeile) => /^[ \t>]*/.exec(zeile)[0].replace(/[^>]/g, '').length;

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
  const absatzEndeAb = vorwaerts(text, ABSATZ_ENDE);
  const preEndeAb = vorwaerts(text, /<\/pre>/gi);
  const out = [];
  let zaun = null; // { zeichen, tiefe, rand } des offenen Codeblocks
  let pre = false;
  let kommentarBis = 0; // Stelle im Text, bis zu der ein Kommentar reicht
  const listen = []; // offene Listenebenen: Spalte, ab der der Text des Punkts steht
  let vorher = 'leer'; // leer (auch nach einem Block) | einzug | text
  let start = 0;
  for (const zeile of text.split('\n')) {
    const von = start;
    const bis = start + zeile.length;
    start = bis + 1;
    const code = (ausPre = false) => out.push({ sicht: zeile, code: true, ausPre, gekuerzt: false });

    if (zaun && zitatTiefe(zeile) < zaun.tiefe) zaun = null; // Ende des Zitats beendet auch seinen Codeblock
    if (zaun) {
      const zu = ZAUN_ENDE.exec(zeile);
      if (zu && zu[2].startsWith(zaun.zeichen) && zitatTiefe(zeile) === zaun.tiefe && breite(zu[1]) <= zaun.rand + 3) zaun = null;
      code();
      continue;
    }
    if (pre) {
      if (/<\/pre>/i.test(zeile)) pre = false;
      code(true);
      continue;
    }
    if (kommentarBis <= von) {
      const auf = ZAUN.exec(zeile);
      // ```foo``` in einer Zeile ist Inline-Code, kein Block.
      if (auf && !(auf[2][0] === '`' && zeile.includes('`', auf[0].length))) {
        zaun = { zeichen: auf[2], tiefe: zitatTiefe(zeile), rand: breite(auf[1]) };
        vorher = 'leer';
        code();
        continue;
      }
      const preStelle = zeile.search(/<pre[\s>]/i);
      if (preStelle >= 0 && !zeile.slice(0, preStelle).includes('<!--')) {
        // Mitten in der Zeile zählt <pre> nur mit Ende und nicht als `Inline-Code`.
        const ende = preEndeAb(von + preStelle);
        if (PRE_ANFANG.test(zeile) || (ende >= 0 && !zeile.includes('`'))) { pre = ende < 0 || ende > bis; vorher = 'leer'; code(true); continue; }
      }
      const leer = !zeile.trim();
      const spalte = einzug(zeile);
      const punkt = LISTENPUNKT.exec(zeile);
      const neuerBlock = vorher !== 'text' || punkt || UEBERSCHRIFT.test(zeile);
      while (!leer && neuerBlock && spalte < listen[listen.length - 1]) listen.pop();
      if (!leer && vorher !== 'text' && spalte >= (listen[listen.length - 1] ?? 0) + 4) { vorher = 'einzug'; code(); continue; }
      if (punkt) listen.push(spalte + punkt[0].trim().length + 1);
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
      const absatzEnde = nurRand ? -1 : absatzEndeAb(auf);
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
  ['umgebung', /\benvironment\b|^umgebung|^(?:system|device|platform|setup) ?(?:info|information|informationen|details|specs)?$|^systeminfo|^(?:your |my )?setup$|^(?:\S+ ){0,2}versions?(?: (?:info|information|number|used))?$|\bversions? (?:of|are you|do you|does)\b|^(?:operating system|os|browsers?|desktop|smartphone|mobile|hardware|runtime)$|^(?:betriebssystem|plattform|gerät|versionen)$|^(?:os|browsers?) (?:and|&|\/) /],
  ['beschreibung', /^describe\b|^(?:(?:bug|issue|problem|short|brief|detailed) )?(?:description|summary)$|^(?:the )?(?:bug|problem|issue)$|^bug report$|^what is the (?:bug|problem|issue)|^(?:kurz|fehler|problem)?beschreibung$|^(?:zusammenfassung|fehlerbericht|fehler|worum geht es)$/],
];
// Häufige Felder ohne eigene Art.
const FELD = new RegExp(`^(?:${[
  '(?:screenshots?|videos?|images?|recordings?)(?: (?:and|or|&|/) (?:screenshots?|videos?|images?|recordings?|logs?))?',
  '(?:any )?(?:additional|further|other) (?:context|information|info|details|notes|comments|remarks)', 'anything else(?: .{1,40})?',
  'notes?', '(?:possible|suggested|proposed) (?:solutions?|fix|fixes|workarounds?|implementation|causes?)', 'checklist', 'prerequisites',
  'code of conduct', 'context', 'links?', 'references?', 'related issues?',
  'bildschirmfotos?', '(?:weitere|zusätzliche|sonstige) \\S+', 'sonstiges', 'anmerkungen', 'lösungs(?:vorschlag|ansatz|idee)', 'checkliste',
].join('|')})$`);
const FRAGE = /^(?:what|which|how|describe|please|was|welche|wie|beschreib|bitte)/;
// Nur aus diesen Wörtern bestehen übliche Feldnamen. „Crash in production environment“ enthält mehr und ist ein eigener Titel.
const FELDWOERTER = new Set(`a an the to of and or & / vs for your my this is
  steps step reproduce reproducing reproduction repro minimal reproducible example mcve expected expectation expectations actual current observed
  behavior behaviour result results output outcome environment version versions system device platform setup info information details specs os
  operating browser browsers desktop smartphone mobile hardware runtime software app package node number used logs log relevant error full console
  debug crash server stack trace stacktrace traceback backtrace message messages files entries bug issue problem short brief detailed description
  summary report schritte schritt zum zur reproduzieren nachstellen reproduktion des der die das und oder fehlers problems erwartet erwartetes erwartete
  erwartung tatsächlich tatsächliches tatsächliche aktuelles ist soll verhalten ergebnis ausgabe zustand umgebung systeminformationen informationen
  betriebssystem plattform gerät versionen fehlermeldung fehlermeldungen fehlerausgabe protokoll protokolle konsolenausgabe beschreibung
  kurzbeschreibung fehlerbeschreibung problembeschreibung zusammenfassung fehlerbericht fehler`.split(/\s+/));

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

const UNBEKANNT = { art: 'sonst', eigen: false, name: false, wert: false };

/**
 * Was sagt eine Überschrift? `art` wie artVon, `eigen`: bekanntes Feld, `name`: sie besteht nur aus einem Feldnamen,
 * `wert`: Angabe hinter dem Doppelpunkt („Version: 2.1.0“); Zusätze in Klammern und Platzhalter zählen dafür nicht.
 */
function deuteTitel(titel) {
  const ohne = titel.slice(0, MAX_TITEL).replace(/\([^()]*\)/g, ' ');
  const i = ohne.indexOf(':');
  const wert = i < 0 ? '' : ohne.slice(i + 1).trim();
  // Das Feld steht meist vor dem Doppelpunkt, manchmal dahinter („Part 2: Steps to reproduce“).
  for (const teil of wert ? [ohne.slice(0, i), wert] : [titel]) {
    const t = kernTitel(teil);
    const art = artVon(teil);
    if (art !== 'sonst') return { art, eigen: true, name: FRAGE.test(t) || t.split(' ').every((w) => FELDWOERTER.has(w)), wert: hatInhalt({ sicht: wert }) };
    if (FELD.test(t)) return { art, eigen: true, name: true, wert: hatInhalt({ sicht: wert }) };
  }
  return UNBEKANNT;
}

// ---------- Leer oder ausgefüllt ----------

const AUFZAEHLUNG = /^[\s>]*(?:(?:[-*+]|\d{1,9}[.)])(?:\s+|$))?/;
const HUELLE = /<summary>[^<]*<\/summary>|<\/?(?:details|summary|br|p)\b[^<>]*>/gi; // Klapptexte und Abstände
const PLATZHALTER = [
  /^(?:no response|keine antwort|n\/a|k\. ?a\.)\.?$/i,
  /^[.…\-–—=]+$/,
  /^[^:]{1,60}:$/,                                     // „OS:“ ohne Wert
  /^(?:[^:[\]]{0,60}:|\S{1,30})?\s*\[(?:e\.g\.|z\. ?b\.)[^[\]]*\]$/i, // „OS: [e.g. iOS]“, aber nicht „OS: Linux [e.g. iOS]“
  // Sätze der Standardvorlagen von GitHub, die oft stehen bleiben.
  /^a clear and concise description of what (?:the bug is|you expected to happen)\.?$/i,
  /^if applicable, add screenshots to help explain your problem\.?$/i,
  /^add any other context about the problem here\.?$/i,
  /^(?:go to|click on|scroll down to) '\.+'$/i,
  /^see error$/i,
];

function hatInhalt({ sicht, code, ausPre }) {
  if (ausPre) return !!sicht.replace(/<\/?(?:pre|code|details|summary)\b[^<>]*>/gi, '').trim();
  if (code) return !ZAUN.test(sicht) && !!sicht.replace(/^[\s>]+/, '');
  if (sicht.length > 300) return !!sicht.trim();
  const roh = sicht.replace(HUELLE, '').replace(AUFZAEHLUNG, '');
  const s = roh.replace(/[*_`]/g, '').trim();
  if (!s) return /`[^`\s][^`]*`/.test(roh); // „`*`“ ist eine Antwort
  return !PLATZHALTER.some((m) => m.test(s));
}

const HAKEN = /^[\s>]*[-*+]\s+\[([ xX])\](?:\s|$)/;

/** Nur Ankreuzfelder. In der Umgebung ist ein Haken aber eine Angabe („[x] Windows“). */
function nurAnkreuzliste(a) {
  const zeilen = a.zeilen.filter(hatInhalt);
  const haken = zeilen.map((z) => (z.code ? null : HAKEN.exec(z.sicht)));
  return zeilen.length > 0 && haken.every(Boolean) && !(a.art === 'umgebung' && haken.some((h) => h[1] !== ' '));
}

// ---------- Gliederung ----------

// Alle Felder von Anfang an: Nachträglich ergänzte machen viele tausend Abschnitte langsam.
const abschnitt = ({ titel, ebene, fett = false }, { art, eigen, name, wert }, kopf) => ({
  titel, ebene, fett, art, eigen, name, wert, kopf, zeilen: [], eltern: null, nackt: false, titelZaehlt: false, leer: false, ankreuz: false,
});

/**
 * Text → Abschnitte (Felder siehe abschnitt). Der erste ist der Text vor jeder
 * Überschrift (ebene 0, kopf null) und immer dabei.
 */
function gliedere(text) {
  const abschnitte = [abschnitt({ titel: '', ebene: 0 }, UNBEKANNT, null)];
  const deutungen = new Map(); // gleiche Titel nur einmal deuten
  const deute = (titel) => {
    if (!deutungen.has(titel)) deutungen.set(titel, deuteTitel(titel));
    return deutungen.get(titel);
  };
  // Steht unter einer Überschrift gar nichts, zählt ihr Titel als Inhalt, außer er ist bloß ein Feldname
  // („# Crash when saving“, „### Version: 2.1.0“). Eine solche fette Zeile ist ein betonter Satz, keine Überschrift.
  const pruefeLetzten = () => {
    const a = abschnitte[abschnitte.length - 1];
    a.nackt = !a.zeilen.some((z) => z.code || z.gekuerzt || z.sicht.trim()); // gar nichts darunter, auch kein Platzhalter
    a.titelZaehlt = a.nackt && (a.wert || !a.name);
    if (!a.fett || a.wert || !a.titelZaehlt) return;
    abschnitte.pop();
    const ziel = abschnitte[abschnitte.length - 1].zeilen;
    ziel.push(a.kopf);
    for (const z of a.zeilen) ziel.push(z);
  };
  for (const zeile of liesZeilen(text)) {
    const u = alsUeberschrift(zeile);
    if (!u) { abschnitte[abschnitte.length - 1].zeilen.push(zeile); continue; }
    pruefeLetzten();
    abschnitte.push(abschnitt(u, deute(u.titel), zeile));
  }
  pruefeLetzten();

  // Unterabschnitte ohne eigene Art gehören zum Abschnitt darüber („Environment“ → „Runtime“).
  const pfad = [];
  for (const a of abschnitte) {
    while (pfad.length && pfad[pfad.length - 1].ebene >= a.ebene) pfad.pop();
    a.eltern = pfad[pfad.length - 1] || null;
    if (!a.eigen && a.eltern) a.art = a.eltern.art;
    pfad.push(a);
    a.leer = !(a.kopf && a.titelZaehlt) && !a.zeilen.some(hatInhalt);
    a.ankreuz = a.zeilen.length > 0 && nurAnkreuzliste(a);
  }
  // Von hinten: Ein Abschnitt mit ausgefülltem Unterabschnitt derselben Art ist selbst nicht leer. Andere Arten zählen
  // nicht, sonst gälte „Steps“ wegen „**Expected**“ darunter als ausgefüllt.
  for (let i = abschnitte.length - 1; i > 0; i--) {
    const { eltern, leer, art } = abschnitte[i];
    if (eltern?.kopf && !leer && eltern.leer && art === eltern.art) eltern.leer = false;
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
    out[name] = teile.length === 1 && inhaltVon(teile[0]) ? inhaltVon(teile[0]) : teile.map(mitTitel).join('\n\n');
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
