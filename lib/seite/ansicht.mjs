// Ergebnisseite: zeichnet die Liste und hört auf Eingaben. Kein import, wird wörtlich eingebettet.
// Fremdtext kommt nur über textContent ins Dokument; Adressen werden vor dem Verlinken noch einmal geprüft.

export const BLOCK = 200; // so viele Treffer zeichnet die Seite auf einmal

const QUELLE_NAME = { gh: 'GitHub', so: 'Stack Overflow', dc: 'Foren', gd: 'GitHub Discussions', gl: 'GitLab' };

/**
 * @param dokument Document der Seite (Gerüst siehe lib/report/seite.mjs)
 * @param fenster Window (Adresse, Verlauf, hashchange)
 * @param logik die Funktionen aus logik.mjs
 */
export function starte(dokument, fenster, logik) {
  const $ = (id) => dokument.getElementById(id);
  const treffer = JSON.parse($('daten').textContent);
  const sprachen = logik.zaehle(treffer, logik.spracheVon);

  let zustand = logik.leererZustand();
  let sichtbar = [];      // gefiltert und sortiert
  let eintraege = [];     // gezeichnete Elemente, gleiche Reihenfolge wie sichtbar
  const offen = new Set(); // IDs mit aufgeklappten Details

  const el = (name, { klasse, text, attr = {} } = {}, ...kinder) => {
    const e = dokument.createElement(name);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
    e.append(...kinder);
    return e;
  };
  const zahl = (n) => (n == null ? '?' : String(n));

  // ---------- Treffer ----------

  function details(t) {
    const d = el('div', { klasse: 'details' });
    if (t.gruende.length) d.append(el('p', {}, el('b', { text: 'Warum: ' }), t.gruende.join(', ')));
    if (t.labels.length) d.append(el('p', {}, el('b', { text: 'Labels: ' }), t.labels.join(', ')));
    if (t.tags.length) d.append(el('p', {}, el('b', { text: 'Tags: ' }), t.tags.join(', ')));
    d.append(el('p', {}, el('b', { text: 'ID: ' }), el('code', { text: t.id })));
    if (t.auszug) d.append(el('pre', { text: t.auszug }));
    return d;
  }

  function baue(t) {
    const link = /^https:\/\//.test(t.url || '')
      ? el('a', { text: t.titel, attr: { href: t.url, target: '_blank', rel: 'noopener noreferrer' } })
      : null;
    const alter = t.alterTage == null ? 'Alter unbekannt' : `${t.alterTage} ${t.alterTage === 1 ? 'Tag' : 'Tage'}`;
    const wo = [QUELLE_NAME[t.quelle] || 'andere Quelle', t.ort, t.sprache, alter, t.code ? 'Code dabei' : null].filter(Boolean).join(' · ');
    const knopf = el('button', { text: 'Details', attr: { type: 'button', 'aria-expanded': 'false' } });
    const li = el('li', { klasse: 'treffer', attr: { tabindex: '-1' } },
      el('h2', { text: link ? null : t.titel }, ...(link ? [link] : [])),
      el('p', { klasse: 'wo', text: wo }),
      el('p', { klasse: 'zahlen' },
        el('b', { text: `Gesamt ${zahl(t.gesamt)}` }),
        el('span', { text: `Lösbarkeit ${zahl(t.loesbarkeit)}` }),
        el('span', { text: `Wirkung ${zahl(t.wirkung)}` }),
        el('span', { klasse: `aufwand ${t.aufwand}`, text: `Aufwand: ${t.aufwand}` }),
        knopf));
    const eintrag = { li, link, knopf, kasten: null };
    knopf.addEventListener('click', () => klappe(t, eintrag));
    if (offen.has(t.id)) zeigeDetails(t, eintrag);
    return eintrag;
  }

  function zeigeDetails(t, e) {
    e.kasten = details(t);
    e.li.append(e.kasten);
    e.knopf.setAttribute('aria-expanded', 'true');
  }

  function klappe(t, e) {
    if (e.kasten) {
      e.kasten.remove();
      e.kasten = null;
      e.knopf.setAttribute('aria-expanded', 'false');
      offen.delete(t.id);
    } else {
      offen.add(t.id);
      zeigeDetails(t, e);
    }
  }

  // ---------- Liste ----------

  function ladeNach(bis) {
    const neu = sichtbar.slice(eintraege.length, bis).map(baue);
    eintraege.push(...neu);
    $('liste').append(...neu.map((e) => e.li));
    $('weitere').hidden = eintraege.length >= sichtbar.length;
    $('status').textContent = logik.statusText(sichtbar.length, treffer.length, eintraege.length);
  }

  function markiere(i, { fokus = false } = {}) {
    eintraege[zustand.auswahl]?.li.removeAttribute('aria-current');
    zustand.auswahl = i;
    if (i < 0) return;
    // Auswahl über das Ende des gezeichneten Teils hinaus: Block nachladen.
    if (i >= eintraege.length) ladeNach(Math.ceil((i + 1) / BLOCK) * BLOCK);
    const { li } = eintraege[i];
    li.setAttribute('aria-current', 'true');
    if (fokus) {
      li.focus({ preventScroll: true });
      li.scrollIntoView({ block: 'nearest' });
    }
  }

  function zeichne() {
    sichtbar = logik.sortiere(logik.filtere(treffer, zustand), zustand.sortierung, zustand.richtung);
    eintraege = [];
    $('liste').replaceChildren();
    zustand.auswahl = -1;
    ladeNach(BLOCK);
    $('leer').hidden = sichtbar.length > 0;
  }

  // ---------- Filter ----------

  const kaestchen = []; // { feld: 'quellen' | 'sprachen' | 'aufwand', wert, input }

  function baueKaestchen(ziel, feld, werte, nameVon) {
    for (const [wert, anzahl] of werte) {
      const input = el('input', { attr: { type: 'checkbox' } });
      input.addEventListener('change', ausFeldern);
      kaestchen.push({ feld, wert, input });
      $(ziel).append(el('label', {}, input, ` ${nameVon(wert)} (${anzahl})`));
    }
  }

  function inFelder() {
    // Nicht neu setzen, was schon stimmt: sonst springt beim Tippen die Schreibmarke.
    // Steht Unlesbares in einem Zahlenfeld, meldet value schon '' – dann trotzdem setzen, sonst bleibt der Text stehen.
    const setze = (id, wert) => { if ($(id).value !== wert || $(id).validity?.badInput) $(id).value = wert; };
    setze('q', zustand.q);
    setze('alter', zustand.maxAlter == null ? '' : String(zustand.maxAlter));
    setze('min', zustand.minGesamt == null ? '' : String(zustand.minGesamt));
    setze('sort', zustand.sortierung);
    setze('richtung', zustand.richtung);
    $('code').checked = zustand.nurCode;
    for (const k of kaestchen) k.input.checked = zustand[k.feld].includes(k.wert);
  }

  function merkeAdresse() {
    const { href } = fenster.location;
    const neu = href.split('#')[0] + logik.hashAusZustand(zustand);
    // Browser bremsen viele Änderungen kurz hintereinander mit einem Fehler; die Seite geht trotzdem weiter.
    try { if (neu !== href) fenster.history.replaceState(null, '', neu); } catch { /* nur die Adresse hinkt nach */ }
  }

  function ausFeldern() {
    const gewaehlt = (feld) => kaestchen.filter((k) => k.feld === feld && k.input.checked).map((k) => k.wert);
    zustand = {
      ...zustand,
      q: $('q').value.slice(0, logik.MAX_SUCHE),
      quellen: gewaehlt('quellen'), sprachen: gewaehlt('sprachen'), aufwand: gewaehlt('aufwand'),
      maxAlter: logik.leseAlter($('alter').value), minGesamt: logik.leseMindestwert($('min').value),
      nurCode: $('code').checked,
      sortierung: $('sort').value, richtung: $('richtung').value,
    };
    merkeAdresse();
    zeichne();
  }

  function ausAdresse() {
    zustand = { ...logik.zustandAusHash(fenster.location.hash, { sprachen: sprachen.map(([s]) => s) }), hilfe: zustand.hilfe };
    inFelder();
    zeichne();
  }

  function zeigeHilfe(an) {
    zustand.hilfe = an;
    $('hilfe').hidden = !an;
    $('hilfeknopf').setAttribute('aria-expanded', String(an));
  }

  // ---------- Tasten ----------

  const feldArt = (ziel) => {
    const name = String(ziel?.tagName || '').toLowerCase();
    if (name === 'input' && ziel.type === 'checkbox') return null; // dort wird nichts getippt
    if (name === 'select' || (name === 'input' && ziel.type === 'number')) return 'wert';
    return name === 'input' || name === 'textarea' ? 'text' : null;
  };

  function beiTaste(ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing || ev.defaultPrevented) return;
    // Enter auf einem Link oder Knopf macht, was dort steht.
    if (ev.key === 'Enter' && ['a', 'button'].includes(String(ev.target?.tagName || '').toLowerCase())) return;
    if (ev.shiftKey && ev.key.startsWith('Arrow')) return; // Text markieren
    if (ev.repeat && ['Enter', 'o', '?'].includes(ev.key)) return; // gehaltene Taste: nicht zehnmal öffnen
    const r = logik.taste({ ...zustand, anzahl: sichtbar.length, feld: feldArt(ev.target) }, ev.key);
    if (!r) return;
    ev.preventDefault();
    const e = eintraege[zustand.auswahl];
    if (r.aktion === 'suche') { $('q').focus(); $('q').select(); }
    else if (r.aktion === 'verlassen') ev.target.blur();
    else if (r.aktion === 'oeffnen') e.link?.click();
    else if (r.aktion === 'details') klappe(sichtbar[zustand.auswahl], e);
    else if (r.zustand.hilfe !== zustand.hilfe) zeigeHilfe(r.zustand.hilfe);
    else if (r.zustand.q !== zustand.q) {
      // Der gewählte Treffer bleibt gewählt: ohne Suche ist er sicher noch in der Liste.
      const id = sichtbar[zustand.auswahl]?.id;
      const fokus = !feldArt(ev.target);
      zustand.q = r.zustand.q;
      inFelder();
      merkeAdresse();
      zeichne();
      if (id != null) markiere(sichtbar.findIndex((t) => t.id === id), { fokus });
    } else markiere(r.zustand.auswahl, { fokus: true });
  }

  // ---------- Los ----------

  baueKaestchen('quellen', 'quellen', logik.zaehle(treffer, (t) => t.quelle), (q) => QUELLE_NAME[q] || q);
  baueKaestchen('sprachen', 'sprachen', sprachen, (s) => (s === logik.OHNE_SPRACHE ? 'ohne Angabe' : s));
  const klassen = new Map(logik.zaehle(treffer, (t) => t.aufwand));
  baueKaestchen('aufwand', 'aufwand', logik.AUFWAND_KLASSEN.map((k) => [k, klassen.get(k) || 0]), (k) => k);

  for (const id of ['q', 'alter', 'min']) $(id).addEventListener('input', ausFeldern);
  for (const id of ['code', 'sort', 'richtung']) $(id).addEventListener('change', ausFeldern);
  $('filter').addEventListener('submit', (ev) => ev.preventDefault());
  $('zurueck').addEventListener('click', () => {
    zustand = { ...logik.leererZustand(), hilfe: zustand.hilfe };
    inFelder();
    merkeAdresse();
    zeichne();
  });
  $('weitere').addEventListener('click', () => {
    const ab = eintraege.length;
    ladeNach(ab + BLOCK);
    markiere(ab, { fokus: true }); // der Knopf verschwindet am Ende, der Fokus soll nicht verloren gehen
  });
  $('hilfeknopf').addEventListener('click', () => zeigeHilfe(!zustand.hilfe));
  // Klick oder Tabulator in einen Treffer wählt ihn aus.
  $('liste').addEventListener('focusin', (ev) => {
    const i = eintraege.findIndex((e) => e.li.contains(ev.target));
    if (i >= 0 && i !== zustand.auswahl) markiere(i);
  });
  dokument.addEventListener('keydown', beiTaste);
  fenster.addEventListener('hashchange', ausAdresse);

  ausAdresse();
  $('app').hidden = false;
}
