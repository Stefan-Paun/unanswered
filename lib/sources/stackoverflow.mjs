import { schlafe } from '../http.mjs';
import { erstelleAbruf, verdecke } from '../abruf.mjs';
import { treffer, erkenneSprache, entferneHtml } from '../normalize.mjs';
import { begrenze, httpsUrl, zahl, labelListe, istNummer, zeitpunkt, MAX_TITEL, MAX_TEXT, MAX_HTML } from './gemeinsam.mjs';

const API = 'https://api.stackexchange.com/2.3';
const WEB = 'https://stackoverflow.com/';
export const MAX_BACKOFF_SEK = 300;

// Rohes HTML begrenzen; ein dabei angeschnittenes <pre> wird geschlossen, sonst ginge der Codeblock verloren.
function schneideHtml(html) {
  if (html.length <= MAX_HTML) return html;
  const h = html.slice(0, MAX_HTML);
  return h.lastIndexOf('<pre') > h.lastIndexOf('</pre>') ? `${h}</pre>` : h;
}

/** Reine Funktion: Antwort der API → { treffer, kaputt } (kaputt = Zahl der übersprungenen, unbrauchbaren Einträge). */
export function leseFragen(json, { jetzt = Date.now() } = {}) {
  let kaputt = 0;
  const out = [];
  for (const f of Array.isArray(json?.items) ? json.items : []) {
    if (!f || typeof f !== 'object') { kaputt++; continue; }
    if (f.is_answered || (f.answer_count || 0) !== 0) continue;
    const titel = typeof f.title === 'string' ? begrenze(entferneHtml(f.title.slice(0, 5 * MAX_TITEL)), MAX_TITEL, { einzeilig: true }) : '';
    const url = httpsUrl(f.link);
    if (!istNummer(f.question_id) || !titel || !url?.startsWith(WEB)) { kaputt++; continue; }
    const tags = labelListe(f.tags);
    out.push(treffer({
      id: `so:${f.question_id}`,
      quelle: 'stackoverflow',
      titel,
      url,
      text: typeof f.body === 'string' ? begrenze(entferneHtml(schneideHtml(f.body)), MAX_TEXT) : '',
      erstellt: zeitpunkt(f.creation_date),
      sprache: erkenneSprache(tags),
      tags,
      antworten: 0,
      ort: 'stackoverflow.com',
      wirkungRoh: { aufrufe: zahl(f.view_count) ?? 0, punkte: Number.isFinite(f.score) ? f.score : 0 },
    }, jetzt));
  }
  return { treffer: out, kaputt };
}

export const parseFragen = (json, optionen) => leseFragen(json, optionen).treffer;

// Der Schlüssel, wie er ist und wie er in der Adresse steht (Stack-Apps-Schlüssel enthalten oft Klammern).
const schluesselFormen = (key) => (key ? [key, new URLSearchParams({ k: key }).toString().slice(2), encodeURIComponent(key)] : []);

/**
 * Unbeantwortete Fragen je Tag. Ohne Key 300 Anfragen/Tag – wir lesen quota_remaining aus jeder
 * Antwort und hören bei minQuota auf. `backoff` (Sekunden) wird eingehalten. Vorübergehende Fehler wiederholt
 * erstelleAbruf; bleibt ein Serverfehler, geht es mit dem nächsten Tag weiter. HTTP 400 (so meldet die API auch
 * ihre Drosselung) und ein bleibendes Ratenlimit beenden die übrigen Tags.
 */
export async function sucheStackoverflow(cfg, { key = process.env.STACKAPPS_KEY, fetchImpl = fetch, jetzt = Date.now(), log = () => {}, fehler = [], schlaf = schlafe, uhr } = {}) {
  const so = cfg.stackoverflow || {};
  const ab = Math.floor((jetzt - (cfg.alterTage?.max || 60) * 86_400_000) / 1000);
  const geheimnisse = schluesselFormen(key);
  // Schon im Antworttext verdecken: Fehlermeldungen kürzen ihn, ein angeschnittener Schlüssel wäre danach nicht mehr zu erkennen.
  const holen = async (url, opt) => {
    const r = await fetchImpl(url, opt);
    return { ok: r.ok, status: r.status, headers: r.headers, text: async () => verdecke(await r.text(), geheimnisse) };
  };
  const abruf = erstelleAbruf({ name: 'stackoverflow', fetchImpl: holen, geheimnisse, log, schlaf, uhr });
  const alle = [];
  let quota = null;
  const tags = so.tags || [];
  for (const [nr, tag] of tags.entries()) {
    if (quota != null && quota < (so.minQuota ?? 20)) {
      log(`stackoverflow: Quota fast leer (${quota}), stoppe`);
      break;
    }
    const p = new URLSearchParams({
      order: 'desc', sort: 'creation', tagged: tag, site: 'stackoverflow',
      pagesize: String(so.proTag || 30), filter: 'withbody', fromdate: String(ab),
    });
    if (key) p.set('key', key);
    const melde = (msg) => { log(`stackoverflow ${tag}: Fehler – ${msg}`); fehler.push(`stackoverflow ${tag}: ${msg}`); };
    try {
      const { daten } = await abruf(`${API}/questions/no-answers?${p}`);
      quota = zahl(daten?.quota_remaining) ?? quota;
      if (Array.isArray(daten?.items)) {
        const neu = leseFragen(daten, { jetzt });
        log(`stackoverflow ${tag}: ${neu.treffer.length} Fragen (Quota ${quota ?? '?'}/${zahl(daten.quota_max) ?? '?'})`);
        if (neu.kaputt) log(`stackoverflow ${tag}: ${neu.kaputt} unbrauchbare Einträge übersprungen`);
        alle.push(...neu.treffer);
      } else melde('unerwartete Antwort ohne Fragenliste');
      const backoff = zahl(daten?.backoff);
      if (backoff > MAX_BACKOFF_SEK) {
        if (nr < tags.length - 1) melde(`verlangte Pause von ${backoff} s über der Grenze von ${MAX_BACKOFF_SEK} s – übrige Tags übersprungen`);
        break;
      }
      if (backoff) await schlaf(backoff * 1000 + 200);
    } catch (e) {
      melde(e.message.replace(/^stackoverflow: /, ''));
      if (e.ratenlimit || e.status === 400 || e.status === 429) break;
    }
  }
  // dieselbe Frage kann unter mehreren Tags kommen
  const gesehen = new Set();
  return alle.filter((t) => !gesehen.has(t.id) && gesehen.add(t.id));
}
