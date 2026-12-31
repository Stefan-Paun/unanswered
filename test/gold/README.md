# Beispielsatz: Einstufung der Lösbarkeit

`funde.json` enthält erfundene Funde mit einer Stufe von 0 bis 3. Die Regel hier stand vor den Beispielen fest,
die Beispiele vor der ersten Rechnung. **Einstufungen werden nicht an das Ergebnis der Bewertung angepasst.**
Was die Zahlen aussagen und was nicht, steht in [`docs/goldsatz.md`](../../docs/goldsatz.md).

## Die Frage

Käme jemand, der die Technik kennt, aber weder das Projekt noch die fragende Person, allein mit diesem Text zu einer
Lösung? Es zählen nur Titel und Text. Alter, Labels, Stimmen, Sprache des Projekts und Sternezahl zählen nicht.

| Stufe | Bedeutung | Merkmale |
|---|---|---|
| 0 | Von außen nicht lösbar | Es gibt kein Problem (Ankündigung, Umfrage, Dank), **oder** es fehlt jede Angabe, was schiefgeht, **oder** nur Betreiber können handeln (Konto, Serverausfall, Freischaltung) |
| 1 | Problem erkennbar, kein Ansatz | Ein Symptom oder Wunsch ist genannt; es fehlen Meldung, Bedingung und Beispiel; ohne Rückfragen bleibt nur Raten |
| 2 | Ansatz vorhanden, Lücke bleibt | Fehler genau benannt; dazu mindestens ein Anhaltspunkt (Meldung im Wortlaut, Versionsgrenze, betroffene Funktion, klare Bedingung); das Beispiel fehlt oder ist unvollständig |
| 3 | Ursache aus dem Text eingrenzbar | Fehler genau benannt; Beispiel oder Schritte lassen sich ohne Rückfrage nachstellen; der Text grenzt die Stelle ein (ein Aufruf, eine Eingabe, eine Versionsgrenze) |

## Grenzfälle

- **Code zählt nur, wenn er den Fehler zeigt.** Eine Konfiguration oder ein Installationsbefehl ohne Bezug hebt nichts.
- **Kurz ist kein Mangel.** Ein Satz, der Aufruf, Ergebnis und Erwartung nennt, kann Stufe 3 sein.
- **Lang ist kein Vorzug.** Ein langer Text ohne Anhaltspunkt bleibt Stufe 1.
- **Wünsche** sind Stufe 1, solange die Gestaltung offen ist. Mit genauer Eingabe und gewünschter Ausgabe sind sie Stufe 2.
- **Vorlagen:** Es zählt nur, was jemand eingetragen hat. Überschriften und Anweisungen der Vorlage zählen nicht.
- **Anderssprachige Texte** werden nach dem Inhalt eingestuft, als wären sie übersetzt.
- **Reine Verständnisfragen** werden wie Fehler behandelt: Je genauer die Situation gezeigt ist, desto höher.
- Im Zweifel zwischen zwei Stufen gilt die niedrigere.

## Felder

Jeder Fund hat die Rohform, die `treffer()` in `lib/normalize.mjs` erwartet, dazu:

- `stufe`: 0 bis 3 nach der Tabelle
- `grund`: ein Satz, warum
- `schwierig` (nur bei schwierigen Fällen): was den Fall schwierig macht

Repos, Bibliotheken und Adressen sind erfunden; Adressen liegen nur auf Beispiel-Domains. Das Alter läuft nach einem
festen Muster über die Liste und hängt nicht von der Stufe ab.

## Neue Beispiele

Zuerst nach der Tabelle einstufen und `grund` schreiben, dann erst rechnen. Danach den Ausgangswert erneuern:
`node tools/messen.mjs --ausgangswert > test/gold/ausgangswert.json`
