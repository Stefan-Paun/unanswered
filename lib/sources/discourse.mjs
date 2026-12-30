import { erstelleAbruf } from '../abruf.mjs';
import { treffer, erkenneSprache, entferneHtml } from '../normalize.mjs';
import { begrenze, zahl, labelListe, istNummer, zeitpunkt, MAX_TITEL, MAX_TEXT, MAX_HTML } from './gemeinsam.mjs';

// Reiner Hostname mit mindestens einem Punkt: kein Port, kein Pfad, keine Zugangsdaten, keine IP-Adresse.
const HOST_MUSTER = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/i;
export const istHost = (h) => typeof h === 'string' && HOST_MUSTER.test(h);

// Slug nur aus Buchstaben, Ziffern, Bindestrichen und kodierten Nicht-ASCII-Bytes; sonst genügt Discourse die Nummer.
const SLUG_MUSTER = /^(?:[\p{L}\p{M}\p{N}_~-]|%[89a-f][0-9a-f])+$/iu;
const themenPfad = (slug, id) => (typeof slug === 'string' && slug.length <= 255 && SLUG_MUSTER.test(slug) ? `${slug}/${id}` : String(id));

/** Reine Funktion: Suchantwort eines Forums → { treffer, kaputt } (kaputt = Zahl der übersprungenen, unbrauchbaren Themen). */
export function leseThemen(json, forum, { jetzt = Date.now() } = {}) {
  const posts = Array.isArray(json?.posts) ? json.posts : [];
  const blurbs = new Map(posts.filter((p) => typeof p?.blurb === 'string').map((p) => [p.topic_id, p.blurb]));
  let kaputt = 0;
  const out = [];
  for (const t of Array.isArray(json?.topics) ? json.topics : []) {
    if (!t || typeof t !== 'object') { kaputt++; continue; }
    if ((t.posts_count || 1) > 1 || t.closed || t.archived || t.pinned || t.visible === false || t.has_accepted_answer) continue;
    const titel = begrenze(t.title, MAX_TITEL, { einzeilig: true });
    if (!istNummer(t.id) || !titel) { kaputt++; continue; }
    const tags = labelListe((Array.isArray(t.tags) ? t.tags : []).map((l) => (typeof l === 'string' ? l : l?.name)));
    out.push(treffer({
      id: `dc:${forum.host}/${t.id}`,
      quelle: 'discourse',
      titel,
      url: `https://${forum.host}/t/${themenPfad(t.slug, t.id)}`,
      text: begrenze(entferneHtml((blurbs.get(t.id) || '').slice(0, MAX_HTML)), MAX_TEXT),
      erstellt: zeitpunkt(t.created_at),
      sprache: erkenneSprache([forum.sprache, ...tags]),
      tags,
      ort: forum.host,
      wirkungRoh: { gewicht: forum.gewicht ?? 50, aufrufe: zahl(t.views) ?? 0 },
    }, jetzt));
  }
  return { treffer: out, kaputt };
}

export const parseThemen = (json, forum, optionen) => leseThemen(json, forum, optionen).treffer;

/** Themen ohne Antwort je Forum. Ein Forum, das nicht antwortet, bricht die anderen nicht ab. */
export async function sucheDiscourse(cfg, { fetchImpl = fetch, jetzt = Date.now(), log = () => {}, fehler = [], schlaf, uhr } = {}) {
  const alle = [];
  for (const forum of cfg.discourse?.foren || []) {
    if (!istHost(forum?.host)) {
      const msg = `discourse: ungültiger Forum-Host ${begrenze(JSON.stringify(forum?.host) ?? 'fehlt', 80, { einzeilig: true })} – übersprungen (erwartet z. B. forum.example.org)`;
      log(msg);
      fehler.push(msg);
      continue;
    }
    const name = `discourse ${forum.host}`;
    const q = encodeURIComponent('status:noreplies order:latest');
    try {
      const { daten } = await erstelleAbruf({ name, fetchImpl, log, schlaf, uhr })(`https://${forum.host}/search.json?q=${q}`);
      // Ohne Ergebnis lässt Discourse `topics` weg; alles andere als eine Liste ist keine Suchantwort.
      if (!daten || typeof daten !== 'object' || Array.isArray(daten) || !Array.isArray(daten.topics ?? [])) throw new Error(`${name}: unerwartete Antwort ohne Themenliste`);
      const neu = leseThemen(daten, forum, { jetzt });
      log(`${name}: ${neu.treffer.length} Themen ohne Antwort`);
      if (neu.kaputt) log(`${name}: ${neu.kaputt} unbrauchbare Einträge übersprungen`);
      alle.push(...neu.treffer);
    } catch (e) {
      const msg = e.message.startsWith(`${name}: `) ? e.message.slice(name.length + 2) : e.message;
      log(`${name}: Fehler – ${msg}`);
      fehler.push(`${name}: ${msg}`);
    }
  }
  return alle;
}
