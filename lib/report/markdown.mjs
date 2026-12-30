import { kuerze } from '../normalize.mjs';
import { QUELLE_KURZ } from './summary.mjs';

const mdText = (s) => String(s).replace(/[\\`*_\[\]()<>|#]/g, (c) => '\\' + c);
const mdUrl = (u) => String(u).replace(/[\s()<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
const mdCode = (s) => String(s).replace(/`/g, '');

// Nur https wird verlinkt. Sonst steht der Titel als Text da; ':', '@' und 'www.' maskiert, damit der Renderer daraus keinen Link macht.
function problem(t) {
  const titel = mdText(kuerze(t.titel, 90));
  if (/^https:\/\/[^/]/i.test(String(t.url))) return `[${titel}](${mdUrl(t.url)})`;
  const adresse = mdCode(kuerze(t.url ?? '', 200)).replace(/\|/g, '%7C');
  return titel.replace(/[:@]/g, (c) => '\\' + c).replace(/\bwww\./gi, (w) => w.slice(0, 3) + '\\.') + (adresse ? ` (\`${adresse}\`)` : '');
}

export function toMarkdown(liste, meta = {}) {
  const z = [`# Ungelöst – ${meta.when || ''}`, '', `${meta.gesamt ?? liste.length} gefunden, ${meta.neu ?? liste.length} neu, Top ${liste.length}.`, ''];
  if (meta.fehler?.length) z.push(`> Fehler: ${meta.fehler.join(' | ')}`, '');
  z.push('| Ges | Lös | Wirk | Q | Alter | Problem |', '|---:|---:|---:|---|---:|---|');
  for (const t of liste) {
    const alter = t.alterTage == null ? '?' : `${Math.round(t.alterTage)}d`;
    z.push(`| ${t.gesamt} | ${t.loesbarkeit} | ${t.wirkung} | ${QUELLE_KURZ[t.quelle] || '??'} | ${alter} | ${problem(t)} \`${mdCode(t.id)}\`${t.wirkungRoh?.sterneUnbekannt ? ' (Sterne ?)' : ''} |`);
  }
  return z.join('\n') + '\n';
}
