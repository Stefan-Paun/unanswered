#!/usr/bin/env node
// Misst die Bewertung am Beispielsatz: node tools/messen.mjs [--json | --ausgangswert]. Liest nur, ohne Netz.
import { readFile } from 'node:fs/promises';
import { messe, alsAusgangswert } from '../lib/messen.mjs';
import { messungText } from '../lib/report/messen.mjs';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length && !['--json', '--ausgangswert'].includes(args[0]))) {
  console.error('Aufruf: node tools/messen.mjs [--json | --ausgangswert]');
  process.exitCode = 2;
} else {
  const m = messe(JSON.parse(await readFile(new URL('../test/gold/funde.json', import.meta.url), 'utf8')));
  if (args[0]) console.log(JSON.stringify(args[0] === '--json' ? m : alsAusgangswert(m), null, 2));
  else console.log(messungText(m));
}
