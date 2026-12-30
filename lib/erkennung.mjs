// Erkennt Fehlermeldungen und Code in Fremdtext. Beides sind Faustregeln für die Bewertung (lib/score.mjs).
// Alle Muster laufen linear: kein verschachteltes (…+)+, und kein Muster liest von vielen Startpunkten aus denselben Rest.

// ---------- Fehlertext ----------

const FEHLER_MUSTER = [
  // Feste Begriffe, Groß-/Kleinschreibung egal. „exception“ allein steht bewusst nicht hier („with the exception of“).
  /\b(?:TypeError|ReferenceError|SyntaxError|RangeError|ValueError|KeyError|AttributeError|ImportError|ModuleNotFoundError|IndexError|NameError|Traceback|Error:|ENOENT|EADDRINUSE|ECONNREFUSED|undefined is not|is not a function|cannot read propert(?:y|ies)|segfault|panic\w*|crash\w*|stürzt|Fehler)/i,
  // Namen in CamelCase: RuntimeError, java.lang.NullPointerException. Klein beginnende Namen (onError) sind meist Funktionen.
  /\b[A-Z]\w*(?:Error|Exception)\b/,
  /\bjava\.lang\.(?:Error|Exception)\b|\bSystem\.Exception\b/,
  /\berror\[E\d{4}\]/,                       // Rust
  /\bTS\d{4,5}\b|\bts\(\d{4,5}\)/,           // TypeScript
  /\bnpm (?:ERR!|error code\b)/i,
  /\bgoroutine \d+ \[running\b/,             // Go
  // Das Wort „exception“ nur mit Doppelpunkt oder im passenden Zusammenhang.
  /\bexceptions?:/i,
  /\b(?:unhandled|uncaught|unexpected|fatal|runtime|null ?pointer)\s{1,3}exceptions?\b/i,
  /\b(?:throw(?:s|n|ing)?|threw|rais(?:e|es|ed|ing)|wirft|warf)\s{1,3}(?:(?:an?|the|this|eine|die)\s{1,3})?exceptions?\b/i,
  /\b(?:gets?|got|getting|bekomme|erhalte)\s{1,3}(?:an?|the|this|eine|die)\s{1,3}exception\b(?!\s{1,3}(?:of|to|for|für|von)\b)/i,
  /\bexceptions?\s{1,3}(?:in\s{1,3}thread|(?:(?:is|was|gets|being)\s{1,3})?(?:thrown|raised)|occurr?(?:s|ed)|geworfen)\b/i,
];

export function hatFehlertext(text = '') {
  return FEHLER_MUSTER.some((m) => m.test(text));
}

// ---------- Code ----------

const STACK_MUSTER = [
  /Traceback \(most recent call last\)/,
  /File "[^"]+", line \d+/,                                                     // Python
  /\bat (?:async )?(?:new )?[\w$.<>]+ (?:\[as [\w$.]+\] )?\([^()\n]*:\d+:\d+\)/, // JavaScript: at async load (/app/a.js:1:2)
  /^[ \t>]*at (?:async )?(?:file:\/\/|https?:\/\/|node:|\.{0,2}\/|[A-Za-z]:[\\/])[^\s()]*:\d+:\d+(?!\S)/m, // ohne Klammern
  /\bat [\w$./@<>-]+\((?:[\w$-]+\.(?:java|kt|scala|groovy):\d+|Native Method|Unknown Source)\)/,           // Java
  /^[ \t>]*at [^\s()]+\.rs:\d+/m,                                               // Rust-Backtrace
  /^[ \t>]*--> [^\s()]+\.rs:\d+:\d+/m,                                          // Rust-Compiler
  /\bpanicked at [^\n]{0,200}\.rs:\d+/,
];

// Leerraum, Zitatzeichen und Zeichen ohne Breite gelten nicht als sichtbarer Inhalt.
const SICHTBAR = /[^\s>\u200b-\u200f\u2060\ufeff]/;
const TILDEN = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(~{3,})/;
const NUR_EIN_WORT = /^[\s\w+#.-]*$/;

// Codeblock mit Backticks oder Tilden, in dem nach der Sprachzeile etwas steht. Ein nicht geschlossener Block reicht
// wie bei GitHub bis zum Textende (gekürzte Texte verlieren oft genau das Ende).
function hatCodeblock(zeilen) {
  let offen = null; // Zaun, der den Block geöffnet hat
  for (const zeile of zeilen) {
    let rest = zeile;
    if (offen?.[0] === '~') {
      const zu = TILDEN.exec(rest);
      if (!zu || zu[1].length < offen.length) {
        if (SICHTBAR.test(rest)) return true;
        continue;
      }
      offen = null;
      continue;
    }
    if (offen) {
      const zu = rest.indexOf(offen);
      if (SICHTBAR.test(zu < 0 ? rest : rest.slice(0, zu))) return true;
      if (zu < 0) continue;
      rest = rest.slice(zu).replace(/^`+/, '');
      offen = null;
    } else {
      const tilden = TILDEN.exec(rest);
      if (tilden) { offen = tilden[1]; continue; }
    }
    // Backticks dürfen mitten in der Zeile beginnen; ```foo()``` in einer Zeile zählt, ein leeres ```shell``` nicht.
    for (let auf = /`{3,}/.exec(rest); auf; auf = /`{3,}/.exec(rest)) {
      rest = rest.slice(auf.index + auf[0].length);
      const zu = rest.indexOf(auf[0]);
      if (zu < 0) { offen = auf[0]; break; }
      if (!NUR_EIN_WORT.test(rest.slice(0, zu))) return true;
      rest = rest.slice(zu).replace(/^`+/, '');
    }
  }
  return false;
}

const EINGERUECKT = /^(?: {4}|\t)\S/;
const LISTENPUNKT = /^\s+(?:[-*+]|\d{1,9}[.)])\s/;

// Zwei eingerückte Zeilen hintereinander; verschachtelte Listen zählen nicht.
function hatEinzug(zeilen) {
  let vorher = false;
  for (const z of zeilen) {
    const jetzt = EINGERUECKT.test(z) && !LISTENPUNKT.test(z);
    if (jetzt && vorher) return true;
    vorher = jetzt;
  }
  return false;
}

// <pre> aus HTML (Stack Overflow, GitHub) mit mindestens 10 Zeichen, davon etwas sichtbar.
function hatPre(text) {
  const auf = /<pre\b[^<>]*>/gi;
  const zu = /<\/pre>/gi;
  while (auf.exec(text)) {
    zu.lastIndex = auf.lastIndex;
    const ende = zu.exec(text);
    if (!ende) return false;
    const inhalt = text.slice(auf.lastIndex, ende.index);
    if (inhalt.length >= 10 && SICHTBAR.test(inhalt.replace(/<[^<>]*>/g, ''))) return true;
    auf.lastIndex = zu.lastIndex;
  }
  return false;
}

export function hatCode(text = '') {
  const t = String(text);
  if (STACK_MUSTER.some((m) => m.test(t))) return true;
  const zeilen = t.split('\n');
  return hatCodeblock(zeilen) || hatEinzug(zeilen) || hatPre(t);
}
