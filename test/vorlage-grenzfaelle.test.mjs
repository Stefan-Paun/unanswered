import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kerntext, zerlege, artVon, werteVorlageAus, ordneVorlage } from '../lib/vorlage.mjs';

// Diese Texte enthalten nur Inhalt: Es darf nichts verloren gehen.
const unveraendert = {
  'Titel ohne Text darunter': '# TypeError: x is undefined when saving',
  'Schritte als Überschriften': '### Steps to reproduce\n\n#### Open the settings\n#### Click save twice',
  'Angaben in der Überschrift': '### Version: 2.1.0\n### OS: Windows 11\n### Description\nIt fails.',
  'Konsole ohne Codeblock': '$ make\n# now as root\n# make install\nfails',
  'fette Sätze mit Doppelpunkt': '**Expected behavior: the dialog closes**\n\n**Actual behavior: it stays open**',
  'fetter Satz mit bekanntem Wort': '**Videos do not play on iOS**\n\n**Links open twice**\n\n**The expected output is missing**',
  'Beispiel der Vorlage steht hinter der Angabe': '**Desktop**\n - OS: Windows 11 [e.g. iOS]\n - Browser: Firefox [e.g. chrome, safari]',
  'offener Kommentar vor Codeblock': 'The parser fails on <!-- like here:\n```html\n<!-- a -->\n<p>x</p>\n```\nEnd',
  'offener Kommentar in Liste': '- it fails on <!-- in a cell\n- my second point\n- and on --> too',
  'offener Kommentar vor Überschrift': 'fails on <!-- here\n## Version\n3 -->',
  'eingerückter Code in Liste': '1. Add this to index.html:\n\n       <div>\n       <!-- app -->\n       </div>',
  'zitierter Zaun im Codeblock': '```md\n> ```\n> <!-- keep -->\n> # T\n> ```\n```\nEnd',
  'eingerückter Zaun im Codeblock': '```md\n      ```\n<!-- keep -->\n```\nEnd',
  'eingerückter Code nach Codeblock': '```\na\n```\n    <!-- keep -->\n    b',
  'Leerzeichen und Tab': 'x\n\n \t<!-- keep -->',
  'pre hinter details': '### Log\n<details><pre>\n# not heading\n<!-- keep -->\n</pre></details>',
  'pre hinter Klapptext': '### Log\n<summary>Log</summary><pre>\n<!-- keep -->\n</pre>',
  'bekanntes Wort im eigenen Titel': '## Wrong result instead of expected output\n\n## Crash in staging environment\n\n# Actual output differs from the docs',
  'fetter Satz mit „expected“': 'It fails when saving.\n\n**I expected it to save the file**',
  'eingerückter Code nach verschachtelter Liste': '- a\n  - b\n\n  then write\n\n      <!-- app -->\n      <div>',
  'Codeblock nur aus Tags': '### Input\n```html\n<details>\n</details>\n```',
  'Antwort nur aus Zeichen': '### Pattern\n`*`',
};
for (const [name, text] of Object.entries(unveraendert)) test(`bleibt ganz: ${name}`, () => assert.equal(kerntext(text), text));

test('Angaben in der Überschrift zählen und stehen im Dossier', () => {
  const text = '### Version: 2.1.0\n\n### Steps to reproduce: N/A';
  assert.deepEqual(zerlege(text).map((a) => [a.art, a.leer]), [['umgebung', false], ['schritte', true]]);
  assert.equal(werteVorlageAus(text).vorlage.umgebung, true);
  assert.equal(ordneVorlage(text).umgebung, '### Version: 2.1.0');
  assert.equal(ordneVorlage('### Steps to reproduce\n#### Open it\n#### Save twice').schritte, '### Steps to reproduce\n\n#### Open it\n\n#### Save twice');
});

test('ein Zitat-Codeblock endet mit dem Zitat', () => {
  assert.equal(kerntext('> ```\n> a\n\n<!-- weg -->\n## Steps\n1. open'), '> ```\n> a\n\n## Steps\n1. open');
});

test('pre: leer, im Kommentar oder nur erwähnt', () => {
  assert.equal(kerntext('### Logs\n<pre>\n</pre>\n### Summary\nx'), '### Summary\nx');
  assert.equal(kerntext('<!-- use <pre> here -->\n## Summary\nx'), '## Summary\nx');
  assert.equal(kerntext('The <pre> tag is ignored\n<!-- weg -->'), 'The <pre> tag is ignored');
});

test('Doppelpunkt im Titel: mit Platzhalter darunter ist das Feld leer', () => {
  const leer = (s) => zerlege(s).map((a) => [a.art, a.leer]);
  assert.deepEqual(leer('### Expected behavior: what should happen?\n\n_No response_\n\n### Steps to reproduce: please list every step\n\n<!-- list -->'), [['erwartet', true], ['schritte', true]]);
  assert.deepEqual(leer('### Part 2: Steps to reproduce\n_No response_\n\n### Optional: Screenshots\n_No response_'), [['schritte', true], ['sonst', true]]);
});

test('mit Tab eingerückter Codeblock endet auch mit Leerzeichen davor', () => {
  assert.equal(zerlege('- a\n\t\t```\n\t\tx\n        ```\n## Version\n3').length, 2);
});

test('artVon: Fragen und Zusätze', () => {
  assert.equal(artVon('Actual behavior / what is happening'), 'tatsaechlich');
  assert.equal(artVon('What is the expected behavior?'), 'erwartet');
  assert.equal(artVon('Describe what is happening'), 'tatsaechlich');
});

test('linear: langer leerer Abschnitt mit vielen Unterabschnitten', () => {
  for (const kopf of ['# a\n', '# Steps\n', '# Notes\n']) {
    const text = kopf + '\n'.repeat(100_000) + '## b\n'.repeat(20_000);
    const start = performance.now();
    werteVorlageAus(text); ordneVorlage(text);
    assert.ok(performance.now() - start < 1000, kopf);
  }
  for (const s of ['<pre', '<pre>', 'x <pre> ', '<a>', '> ```\n', '- ```\n  ', ' \t', 'x <!--\n# ', '`<pre>`', '<details>\n']) {
    const text = s.repeat(200_000 / s.length);
    const start = performance.now();
    werteVorlageAus(text); ordneVorlage(text);
    assert.ok(performance.now() - start < 1000, JSON.stringify(s));
  }
});
