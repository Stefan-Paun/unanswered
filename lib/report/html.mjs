import { kuerze } from '../normalize.mjs';
import { QUELLE_KURZ, QUELLE_NAME } from './summary.mjs';
import { verlaufHtml, VERLAUF_CSS } from './verlauf.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Nebentext: hellerer Ton der Dracula-Kommentarfarbe #6272a4, die auf #282a36 nur 3,03:1 erreicht (WCAG AA verlangt 4,5:1).
export const NEBENTEXT = '#a3aed0';

const QUELLE_FARBE = { github: '#bd93f9', stackoverflow: '#ffb86c', discourse: '#8be9fd', 'github-discussions': '#ff79c6', gitlab: '#f1fa8c' };

// Nur https-Links kommen ins HTML; alles andere wird zu einem toten Anker.
export const sichereUrl = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(String(u)) ? String(u) : '#');

/** Kürzel einer Quelle mit vollem Namen; leer, wenn die Quelle unbekannt ist. */
export const quelleAbk = (q) => (Object.hasOwn(QUELLE_KURZ, q ?? '') ? `<abbr title="${esc(QUELLE_NAME[q])}">${esc(QUELLE_KURZ[q])}</abbr>` : '');

function balken(n, farbe) {
  const w = Math.max(0, Math.min(100, Number(n) || 0));
  return `<span class="bar"><span class="spur"><i style="width:${w}%;background:${farbe}"></i></span><b>${w}</b></span>`;
}

// Die role-Angaben halten die Tabelle für Vorleseprogramme zusammen: Unter 640 px ist jede Zeile ein Raster,
// und ohne Tabellenlayout lassen manche Browser die Tabellenbedeutung sonst fallen.
function zeile(t) {
  const meta = [t.ort, t.sprache, t.alterTage == null ? null : `${Math.round(t.alterTage)} Tage`, t.codeVorhanden ? 'Code dabei' : null, t.fehlertext ? 'Fehlertext' : null, t.wirkungRoh?.sterneUnbekannt ? 'Sterne ?' : null]
    .filter(Boolean).map(esc).join(' · ');
  return `<tr role="row">
<td role="cell" class="g" data-name="Gesamt">${esc(t.gesamt)}</td>
<td role="cell" data-name="Lösbarkeit">${balken(t.loesbarkeit, '#50fa7b')}</td>
<td role="cell" data-name="Wirkung">${balken(t.wirkung, '#ff79c6')}</td>
<td role="cell" class="k"><span class="q" style="background:${Object.hasOwn(QUELLE_FARBE, t.quelle ?? '') ? QUELLE_FARBE[t.quelle] : NEBENTEXT}">${quelleAbk(t.quelle) || '??'}</span></td>
<td role="cell" class="p"><a href="${esc(sichereUrl(t.url))}" rel="noopener noreferrer">${esc(kuerze(t.titel, 110))}</a><br><small>${meta}<br><code>${esc(t.id)}</code></small></td>
</tr>`;
}

export function toHtml(liste, meta = {}, verlauf = null) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Ungelöst – offene Fehler ohne Antwort</title><style>
:root{color-scheme:dark}
body{margin:0;background:#282a36;color:#f8f8f2;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:2rem;overflow-wrap:anywhere}
h1{font-size:1.5rem;margin:0 0 .25rem}.sub{color:${NEBENTEXT};margin:0 0 1.5rem}
table{border-collapse:collapse;width:100%;max-width:1100px}
caption{color:#bd93f9;font-size:1.1rem;font-weight:700;text-align:left;margin:1.8rem 0 .4rem}
th,td{padding:.55rem .6rem;text-align:left;border-bottom:1px solid #44475a;vertical-align:top}
thead th{color:#bd93f9;font-weight:600;white-space:nowrap}
td.g{font-weight:700;font-size:1.1rem;color:#f1fa8c;text-align:center}
a{color:#8be9fd;text-decoration:none}a:hover{text-decoration:underline}
a:focus-visible{outline:2px solid #f1fa8c;outline-offset:2px;border-radius:2px}
small{color:${NEBENTEXT}}code{color:${NEBENTEXT};font-size:.8rem}
.q{display:inline-block;padding:.1rem .45rem;border-radius:4px;color:#282a36;font-weight:700;font-size:.8rem;white-space:nowrap}
abbr{text-decoration:none}
.bar{display:flex;gap:.4rem;align-items:center;min-height:1.5rem}
.spur{flex:0 0 70px;min-width:0;height:.6rem;background:#44475a;border-radius:3px;overflow:hidden}.spur i{display:block;height:100%}
.bar b{min-width:1.7rem;font-size:.85rem;text-align:right;white-space:nowrap}
.leer{color:${NEBENTEXT};padding:2rem 0}
footer{color:${NEBENTEXT};font-size:.8rem;margin-top:2rem;max-width:1100px}
.err{color:#ff5555}${VERLAUF_CSS}
@media (max-width:639.98px){
body{padding:1rem}
table,caption,tbody{display:block}
thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
tbody tr{display:grid;grid-template-columns:auto 1fr 1fr auto;gap:.4rem .9rem;padding:.8rem 0;border-bottom:1px solid #44475a}
td{padding:0;border:0;min-width:0}
td.p{grid-row:1;grid-column:1/-1}
td.g{text-align:left}
td.k{align-self:end}.spur{flex-shrink:1}
td[data-name]::before{content:attr(data-name);display:block;color:${NEBENTEXT};font-size:.75rem;font-weight:400}
.vl li{flex-wrap:wrap}.vl .t{flex-basis:100%}
}
</style></head><body>
<header>
<h1>Ungelöst</h1>
<p class="sub">${esc(meta.when || '')} · ${esc(meta.gesamt ?? liste.length)} gefunden · ${esc(meta.neu ?? liste.length)} neu · Top ${liste.length}${meta.fehler?.length ? ` · <span class="err">${esc(meta.fehler.length)} Quelle(n) mit Fehler</span>` : ''}</p>
</header>
<main>
${verlaufHtml(verlauf)}
${liste.length ? `<table role="table"><caption>Offene Fehler und Fragen ohne Antwort</caption>
<thead role="rowgroup"><tr role="row">${['Gesamt', 'Lösbarkeit', 'Wirkung', 'Quelle', 'Problem'].map((n) => `<th scope="col" role="columnheader">${n}</th>`).join('')}</tr></thead>
<tbody role="rowgroup">${liste.map(zeile).join('\n')}</tbody></table>` : '<p class="leer">Nichts Neues gefunden.</p>'}
${meta.fehler?.length ? `<p class="err">${meta.fehler.map(esc).join('<br>')}</p>` : ''}
</main>
<footer>Lösbarkeit: Code/Stacktrace dabei, Sprache im Fokus, Alter, Labels. Wirkung: Sterne, Aufrufe, Forum-Gewicht. Gesamt = √(Lösbarkeit × Wirkung).
Antworten und Pull Requests schreibt Stefan selbst, nach eigener Reproduktion. Stack Overflow verbietet KI-generierte Antworten. ungeloest · MIT</footer>
</body></html>`;
}
