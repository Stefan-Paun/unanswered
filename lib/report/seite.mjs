// Ergebnisseite: eine einzige HTML-Datei mit allen Treffern, offline durchsuchbar.
// Die Daten stehen als JSON in der Datei, das Script (lib/seite/*.mjs) ist über seinen Hash in der Policy freigegeben.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { saeubere } from '../normalize.mjs';
import { aufwand, begruende, richte } from '../digest.mjs';
import { esc, sichereUrl } from './html.mjs';
import { QUELLE_KURZ } from './summary.mjs';

export const MAX_AUSZUG = 600;

// Richtungswechsel (Bidi), Zeichen ohne Breite und Tag-Zeichen können Text optisch verdrehen oder verstecken.
const UNSICHTBAR = /[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u{e0000}-\u{e007f}]/gu;
const kappe = (s, max) => (s.length > max ? s.slice(0, max - 1).replace(/[\ud800-\udbff]$/, '') + '…' : s);
const klar = (s) => saeubere(s ?? '').replace(UNSICHTBAR, '');
const eineZeile = (s, max = 200) => kappe(klar(s).replace(/\s+/g, ' ').trim(), max);
// Zeilenenden ohne regulären Ausdruck kürzen: /[ \t]+\n/ braucht bei langen Leerzeichenfolgen quadratisch lange.
const absaetze = (s, max) => kappe(klar(s).split('\n').map((z) => z.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim(), max);
const zahlOderNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);

/** Nur https, ohne Zugangsdaten; `href` kodiert alles Nicht-ASCII, Unsichtbares bleibt also nicht unsichtbar. */
function httpsUrl(u) {
  if (sichereUrl(u) === '#') return null;
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && !x.username && !x.password ? x.href : null;
  } catch {
    return null;
  }
}

/** Je Treffer nur, was die Seite braucht. Kaputte Einträge und doppelte IDs fallen weg. */
export function seitenDaten(treffer, { cfg = {} } = {}) {
  const schonDa = new Set();
  return (Array.isArray(treffer) ? treffer : [])
    .filter((t) => t && typeof t === 'object' && typeof t.id === 'string')
    .map((roh) => {
      const t = richte(roh);
      return {
        id: eineZeile(t.id, 500),
        titel: eineZeile(t.titel, 300) || '(ohne Titel)',
        url: httpsUrl(t.url),
        quelle: Object.hasOwn(QUELLE_KURZ, t.quelle) ? QUELLE_KURZ[t.quelle].toLowerCase() : null,
        ort: eineZeile(t.ort, 120),
        sprache: t.sprache ? eineZeile(t.sprache, 40) || null : null,
        alterTage: zahlOderNull(t.alterTage),
        gesamt: zahlOderNull(roh.gesamt), loesbarkeit: zahlOderNull(roh.loesbarkeit), wirkung: zahlOderNull(roh.wirkung),
        aufwand: aufwand(t).klasse,
        gruende: begruende({ ...t, gesamt: zahlOderNull(roh.gesamt) ?? 'unbekannt' }, { cfg }).map((g) => eineZeile(g)),
        code: t.codeVorhanden,
        tags: t.tags.map((s) => eineZeile(s, 60)).filter(Boolean),
        labels: t.labels.map((s) => eineZeile(s, 60)).filter(Boolean),
        auszug: absaetze(t.text, MAX_AUSZUG),
      };
    })
    .filter((t) => t.id && !schonDa.has(t.id) && schonDa.add(t.id)); // nach dem Säubern: die Seite unterscheidet Treffer nur an der ID
}

/** JSON für einen <script>-Block: ohne `<` kann darin weder `</script>` noch `<!--` stehen. */
export const jsonImScript = (wert) => JSON.stringify(wert)
  .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** Macht aus einem Modul ohne import einen Ausdruck, der dessen Exporte als Objekt liefert. */
export function alsAusdruck(code) {
  const text = code.replace(/\r\n?/g, '\n'); // der HTML-Parser macht das auch; sonst stimmt der Hash nicht
  if (/^\s*import\b/m.test(text)) throw new Error('Module für die Seite dürfen nichts importieren');
  if (/<\/?script|<!--/i.test(text)) throw new Error('Script-Text für die Seite darf weder <script noch <!-- enthalten');
  const namen = [...text.matchAll(/^export (?:const|function) (\w+)/gm)].map((m) => m[1]);
  return `(() => {\n${text.replace(/^export /gm, '')}\nreturn { ${namen.join(', ')} };\n})()`;
}

export function seitenScript() {
  const lies = (n) => readFileSync(new URL(`../seite/${n}`, import.meta.url), 'utf8');
  return `'use strict';\n{\nconst logik = ${alsAusdruck(lies('logik.mjs'))};\nconst ansicht = ${alsAusdruck(lies('ansicht.mjs'))};\nansicht.starte(document, window, logik);\n}\n`;
}

export const scriptHash = (code) => `sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}`;

const STIL = `
:root{color-scheme:light dark;--bg:#f6f5f1;--karte:#fff;--text:#22252b;--leise:#5b6270;--linie:#d5d2c7;--rand:#7d8290;--akzent:#5b4bc4;--kurz:#1a7f4b;--mittel:#8a5c00;--lang:#b42318}
@media (prefers-color-scheme:dark){:root{--bg:#1e1f29;--karte:#282a36;--text:#f8f8f2;--leise:#a3aac8;--linie:#3b3e51;--rand:#7a81a3;--akzent:#bd93f9;--kurz:#50fa7b;--mittel:#f1fa8c;--lang:#ff8080}}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:1.5rem 1rem}
main{max-width:860px;margin:0 auto}h1{font-size:1.35rem;margin:0}.stand{color:var(--leise);margin:.2rem 0 1rem}
a{color:var(--akzent)}:focus-visible{outline:3px solid var(--akzent);outline-offset:2px}
form,.hilfe{background:var(--karte);border:1px solid var(--linie);border-radius:10px;padding:1rem;margin:0 0 1rem}
label{display:inline-flex;align-items:center;gap:.3rem;overflow-wrap:anywhere;min-width:0}
.suche{display:block;font-weight:600}.suche input{display:block;width:100%;margin-top:.25rem}
input,select,button{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--rand);border-radius:6px;padding:.35rem .6rem;max-width:100%}
input[type=checkbox]{width:1.1rem;height:1.1rem;flex:none;accent-color:var(--akzent)}input[type=number]{width:5.5rem}
input:invalid{border:2px solid var(--lang)}
button{cursor:pointer}
fieldset{border:0;padding:0;margin:.8rem 0 0;display:flex;flex-wrap:wrap;gap:.3rem 1rem;min-width:0}legend{padding:0;font-weight:600;font-size:.9rem;margin-bottom:.2rem}
.reihe{display:flex;flex-wrap:wrap;gap:.6rem 1rem;margin-top:.8rem}
.status{font-weight:600;margin:0 0 .6rem}
ol{list-style:none;margin:0;padding:0}
.treffer{background:var(--karte);border:1px solid var(--linie);border-left:4px solid var(--linie);border-radius:10px;padding:.8rem 1rem;margin:0 0 .7rem}
.treffer[aria-current]{border-color:var(--akzent)}
h2{font-size:1.05rem;margin:0;overflow-wrap:anywhere}p{margin:.35rem 0}
.wo,.zahlen{color:var(--leise);font-size:.9rem;overflow-wrap:anywhere}
.zahlen{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .9rem;margin-bottom:0}.zahlen b{color:var(--text)}
.aufwand.kurz{color:var(--kurz)}.aufwand.mittel{color:var(--mittel)}.aufwand.lang{color:var(--lang)}
.details{border-top:1px solid var(--linie);margin-top:.7rem;padding-top:.4rem;font-size:.92rem;overflow-wrap:anywhere}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--bg);border-radius:6px;padding:.7rem;margin:.5rem 0 0;font-size:.85rem}
.hilfe dl{display:grid;grid-template-columns:auto 1fr;gap:.3rem 1rem;margin:.5rem 0 0}.hilfe dd{margin:0}
kbd{border:1px solid var(--rand);border-radius:4px;padding:0 .35rem;font-size:.85rem}
.weitere{display:block;margin:1rem auto}footer{color:var(--leise);font-size:.85rem;margin-top:2rem}
`;

const GERUEST = `<div id="app" hidden>
<form id="filter" role="search" aria-label="Treffer filtern">
<label class="suche">Suche in Titel, Ort, Tags, Labels und Text<input id="q" type="search" maxlength="200" autocomplete="off" spellcheck="false"></label>
<fieldset id="quellen"><legend>Quelle</legend></fieldset>
<fieldset id="sprachen"><legend>Sprache</legend></fieldset>
<fieldset id="aufwand"><legend>Aufwand</legend></fieldset>
<div class="reihe">
<label>höchstens <input id="alter" type="number" min="0" max="99999" inputmode="numeric"> Tage alt</label>
<label>Gesamt ab <input id="min" type="number" min="1" max="100" inputmode="numeric"></label>
<label><input id="code" type="checkbox"> nur mit Code</label>
</div>
<div class="reihe">
<label>Sortieren nach <select id="sort"><option value="gesamt">Gesamt</option><option value="loesbarkeit">Lösbarkeit</option><option value="wirkung">Wirkung</option><option value="alter">Alter</option></select></label>
<label>Richtung <select id="richtung"><option value="ab">absteigend</option><option value="auf">aufsteigend</option></select></label>
<button id="zurueck" type="button">Filter zurücksetzen</button>
<button id="hilfeknopf" type="button" aria-expanded="false" aria-controls="hilfe">Tasten (?)</button>
</div>
</form>
<section id="hilfe" class="hilfe" aria-label="Tasten" hidden>
<b>Tasten</b>
<dl>
<dt><kbd>/</kbd></dt><dd>in die Suche springen</dd>
<dt><kbd>j</kbd> <kbd>k</kbd> <kbd>↓</kbd> <kbd>↑</kbd></dt><dd>nächster, voriger Treffer (Pfeile auch aus der Suche)</dd>
<dt><kbd>Enter</kbd></dt><dd>gewählten Treffer öffnen</dd>
<dt><kbd>o</kbd></dt><dd>Details auf- und zuklappen</dd>
<dt><kbd>Esc</kbd></dt><dd>Hilfe schließen, sonst Suche leeren</dd>
<dt><kbd>?</kbd></dt><dd>diese Hilfe</dd>
</dl>
</section>
<p id="status" class="status" role="status" aria-live="polite"></p>
<p id="leer" hidden>Kein Treffer passt zu diesen Filtern.</p>
<ol id="liste"></ol>
<button id="weitere" class="weitere" type="button" hidden>weitere anzeigen</button>
</div>
<noscript><p>Diese Liste braucht JavaScript. Der einfache Bericht ohne Script heißt <code>ungeloest scan --html bericht.html</code>.</p></noscript>`;

/**
 * Die fertige Seite.
 * @param treffer bewertete Treffer des letzten Scans
 * @param scanZeit ISO-Zeit des Scans oder null (unbekannt)
 */
export function seiteHtml(treffer, { cfg = {}, scanZeit = null } = {}) {
  const daten = seitenDaten(treffer, { cfg });
  const code = seitenScript();
  const stand = scanZeit ? `Scan vom ${String(scanZeit).slice(0, 16).replace('T', ' ')} UTC` : 'Zeit des Scans unbekannt';
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src '${scriptHash(code)}'; base-uri 'none'; form-action 'none'">
<title>Ungelöst – alle Treffer</title><style>${STIL}</style></head><body><main>
<h1>Ungelöst · alle Treffer</h1>
<p class="stand">${esc(stand)}, Altersangaben von damals</p>
${GERUEST}
<footer>Gesamt = √(Lösbarkeit × Wirkung). Titel und Auszüge sind Fremdtext aus dem Netz. Die Seite lädt nichts nach und sendet nichts; Antworten schreibst du selbst, nach eigener Reproduktion.</footer>
</main>
<script type="application/json" id="daten">${jsonImScript(daten)}</script>
<script>${code}</script>
</body></html>
`;
}
