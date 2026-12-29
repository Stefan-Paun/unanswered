import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const exec = promisify(execFile);
const BIN = new URL('../bin/ungeloest.mjs', import.meta.url).pathname;

async function imOrdner(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ungeloest-seite-'));
  try {
    const daten = path.join(dir, 'daten');
    await mkdir(daten);
    await fn({ dir, daten, lauf: (...a) => exec(process.execPath, [BIN, ...a], { env: { ...process.env, UNGELOEST_DATEN: daten } }) });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('CLI seite: schreibt die Datei aus dem letzten Scan und lässt den Zustand in Ruhe', () => imOrdner(async ({ dir, daten, lauf }) => {
  const scan = path.join(daten, 'letzter-scan.json');
  await lauf('scan', '--dry-run', '--alle', '--json', scan); // Beispieldaten aus den Fixtures, gleiches Format
  const vorher = await readFile(scan, 'utf8');
  const ziel = path.join(dir, 'seite.html');
  const { stdout } = await lauf('seite', ziel);
  assert.ok(stdout.includes(ziel));
  const h = await readFile(ziel, 'utf8');
  const liste = JSON.parse(/id="daten">([\s\S]*?)<\/script>/.exec(h)[1]);
  assert.equal(liste.length, JSON.parse(vorher).treffer.length, 'alle Treffer, nicht nur die Top 20');
  assert.ok(liste.every((t) => t.url === null || t.url.startsWith('https://')));
  assert.deepEqual(await readdir(daten), ['letzter-scan.json']);
  assert.equal(await readFile(scan, 'utf8'), vorher);
}));

test('CLI seite: ohne Scan, ohne Pfad, mit kaputtem Scan', () => imOrdner(async ({ dir, daten, lauf }) => {
  const ziel = path.join(dir, 'seite.html');
  await assert.rejects(lauf('seite', ziel), /Noch kein Scan vorhanden/);
  await assert.rejects(lauf('seite'), /seite braucht einen Pfad/);
  await writeFile(path.join(daten, 'letzter-scan.json'), '{"meta":{}}');
  await assert.rejects(lauf('seite', ziel), /keine Trefferliste/);
  await assert.rejects(readFile(ziel), /ENOENT/);
  assert.match((await lauf('--help')).stdout, /seite <pfad>/);
}));
