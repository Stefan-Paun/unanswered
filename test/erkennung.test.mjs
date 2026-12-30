// Fehlermeldungen und Code erkennen (lib/erkennung.mjs): Tabelle erfundener Beispiele, dazu Laufzeit bei ungünstigem Text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hatCode, hatFehlertext } from '../lib/erkennung.mjs';
import * as normalize from '../lib/normalize.mjs';

const Z = '```'; // Zaun
const zeilen = (...z) => z.join('\n');

const FEHLER = {
  ja: [
    'RuntimeError: Event loop is closed',
    'AssertionError',
    'FileNotFoundError: [Errno 2]',
    'java.lang.NullPointerException',
    'error[E0499]: cannot borrow',
    'npm ERR! code ERESOLVE',
    'npm error code ENOTFOUND',
    'mein.paket.EigeneException beim Start',
    'Fehlt etwas? java.lang.Exception',
    'System.Exception was the only output',
    'src/a.ts(3,1): error TS2345',
    "Argument of type 'string' is not assignable. ts(2345)",
    "thread 'main' panicked at src/main.rs:4:5",
    'goroutine 1 [running]:',
    'goroutine 17 [running, locked to thread]:',
    'Unhandled exception while loading',
    'It throws an exception on startup',
    'an exception was thrown',
    'Exception in thread "main"',
    'exception: broken pipe',
    'I get an exception when calling foo()',
    'Die Methode wirft eine Exception',
    'typeerror: x is undefined',
    'Der Server stürzt ab',
    'raise an exception',
    'grpc._channel._InactiveRpcError',
    'It fails with an exception',
    'this leads to an exception',
    'Getting exception when calling foo()',
    'Exception while reading the file',
    'exception on startup',
  ],
  nein: [
    'exceptionally slow',
    'with the exception of Windows',
    'This is an exceptional case',
    'Works everywhere, one exception to the rule',
    'We got an exception for this policy',
    'How do I handle exceptions properly?',
    'Is there an exception hierarchy?',
    'What does onError do?',
    'ErrorBoundary docs are outdated',
    'the error page looks nice',
    'npm install is slow',
    'NOERROR in the DNS reply',
    'TS is great, 2345 users agree',
    'E0499 is my flight number',
    'a goroutine per request',
    'log.Error is the wrong level here',
    'errors are handled',
    'Terrorists win',
    'no exception on Windows for this rule',
    'made an exception at work',
    'Wie sortiere ich eine Liste?',
    '',
  ],
};

const CODE = {
  ja: [
    zeilen(`${Z}js`, 'a()', Z),
    zeilen('Text davor ' + Z, 'a = 1', Z),
    zeilen('~~~python', 'x = 1', '~~~'),
    zeilen('- Schritt', `  ${Z}sh`, '  make', `  ${Z}`),
    zeilen(`> ${Z}`, '> make', `> ${Z}`),
    zeilen(`${Z}shell`, '', Z, '', `${Z}js`, 'a()', Z),
    zeilen(Z, 'gekürzter Text ohne Ende …'),
    zeilen('````md', Z, '````'),
    zeilen(`${Z}`, `foo();${Z}`),
    `Bitte ${Z}npm run build${Z} ausführen`,
    zeilen(`<!-- Logs in ${Z} setzen -->`, `${Z}shell`, 'make', Z),
    `Aufruf ${Z}foo(1)${Z} geht nicht`,
    zeilen('Beispiel:', '', '    a = 1', '    b = 2'),
    zeilen('Beispiel:', '\ta = 1', '\tb = 2'),
    '    at async load (/app/a.js:1:2)',
    '    at new Foo (/app/foo.js:10:3)',
    '    at async new Foo (/app/foo.js:10:3)',
    'at Foo.bar [as baz] (/app/foo.js:10:3)',
    'at file:///app/a.mjs:3:1',
    '    at async file:///app/a.mjs:3:1',
    '    at /app/node_modules/x/index.js:3:1',
    '    at node:internal/main/run_main_module:28:49',
    '    at C:\\app\\a.js:3:1',
    'at com.example.Main.run(Main.java:12)',
    'at java.base/java.util.ArrayList.get(ArrayList.java:427)',
    'at com.example.Main$Inner.<init>(Main.java:7)',
    '             at ./src/main.rs:4:5',
    '  --> src/main.rs:3:5',
    "thread 'main' panicked at src/main.rs:4:5:",
    'File "a.py", line 3',
    '<pre><code>const a = 1;</code></pre>',
    '<pre lang="js">const a = 1;</pre>',
  ],
  nein: [
    zeilen(`${Z}shell`, '', Z),
    zeilen(`${Z}shell`, Z),
    zeilen(Z, '   ', '\t', Z, 'Danach kommt normaler Text.'),
    zeilen('~~~text', '', '~~~', 'Danach kommt normaler Text.'),
    zeilen(`> ${Z}sh`, '> ', `> ${Z}`),
    zeilen('### Log', `${Z}shell`, '', Z, '### Umgebung', '_No response_', `${Z}text`, '', Z),
    `leer: ${Z}shell${Z}`,
    `leer: ${Z} ${Z}`,
    zeilen(`<!-- Logs bitte in ${Z} setzen -->`, 'Es ist langsam.'),
    zeilen(`<!-- Logs bitte in ${Z} setzen -->`, `${Z}shell`, '', Z, 'Es ist langsam.'),
    zeilen('1. Log:', `    ${Z}shell`, `    ${Z}`),
    zeilen('- a', '    - b', '    - c'),
    zeilen('1. a', '    1. b', '    2. c'),
    zeilen('* a', '\t* b', '\t+ c'),
    zeilen('Absatz', '    nur eine Zeile eingerückt', 'weiter'),
    'Treffen um 12:30:15 (heute)',
    'look at the file (page 3)',
    'at home (10:30)',
    'meet at noon',
    'at https://a.example/seite',
    'das kostet ~~~ 5 Euro ~~~ ungefähr',
    '<pre></pre>',
    '<pre>            </pre>',
    '<pre><code>          </code></pre>',
    'ein `kurzer` Name',
    '',
  ],
};

for (const [name, fn, tabelle] of [['hatFehlertext', hatFehlertext, FEHLER], ['hatCode', hatCode, CODE]]) {
  test(`${name}: Beispieltabelle (${tabelle.ja.length} ja, ${tabelle.nein.length} nein)`, () => {
    for (const s of tabelle.ja) assert.equal(fn(s), true, `ja erwartet: ${JSON.stringify(s)}`);
    for (const s of tabelle.nein) assert.equal(fn(s), false, `nein erwartet: ${JSON.stringify(s)}`);
  });
}

test('normalize gibt dieselben Funktionen weiter', () => {
  assert.equal(normalize.hatCode, hatCode);
  assert.equal(normalize.hatFehlertext, hatFehlertext);
  assert.equal(hatCode(), false);
  assert.equal(hatFehlertext(), false);
});

test('200 000 Zeichen ungünstiger Text: jeweils unter einer Sekunde', () => {
  const stuecke = ['a', 'A', ' ', '\n', '\t', '`', '~', '>', '<', ':1', '1', '"', '.', '- ', 'at ', 'at (', 'at a (', 'at a (:1', 'at new ', 'at async ', 'at a.', 'at /', 'at /:1:1', '\nat /:1',
    '\nat a.rs:', '\n--> a.rs:', 'File "', 'File "a', '<pre', '<pre>', '<pre></pre>', '<pre>a</pre>', '``` ', '```\n', '```a```', '```\n```\n', 'x ```\n', 'x ```\na\n', 'fails with ', '__', '~~~\n', '\n    ', '\n    - ', '\n\t1.', '> > ', 'panicked at ', 'panicked at .rs',
    'Error', 'AError', 'AErrorx ', 'Exception', 'exception ', 'exception is ', 'throws ', 'throws an ', 'get an ', 'java.lang.', 'goroutine 1 ', 'TS1', 'npm ', '[as ', 'at a [as ', '\u200b'];
  const texte = stuecke.map((s) => s.repeat(Math.ceil(200_000 / s.length)));
  texte.push('at a (' + ':1'.repeat(100_000), 'throws' + ' '.repeat(200_000), '```\n' + ' '.repeat(200_000), Array.from({ length: 620 }, (_, i) => '`'.repeat(i + 3) + ' ').join(''));
  for (const t of texte) {
    for (const fn of [hatCode, hatFehlertext]) {
      const start = performance.now();
      fn(t);
      const ms = performance.now() - start;
      assert.ok(ms < 1000, `${fn.name} brauchte ${Math.round(ms)} ms für ${JSON.stringify(t.slice(0, 20))}…`);
    }
  }
});
