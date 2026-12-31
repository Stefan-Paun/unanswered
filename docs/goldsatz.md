# Beispielsatz: Wie gut ordnet die Lösbarkeit?

`node tools/messen.mjs` (oder `npm run messen`) vergleicht `loesbarkeit` aus `lib/score.mjs` mit 64 erfundenen Funden,
die von Hand in Stufen von 0 bis 3 eingeteilt sind. Der Befehl liest nur Dateien aus dem Repo und braucht kein Netz.

## Was die Zahlen nicht sagen

- Die Beispiele sind erfunden und von derselben Seite eingestuft, die sie geschrieben hat. Diese Seite kannte beim
  Schreiben auch `lib/score.mjs`. Hohe Werte hießen nur: Die Faustregel ordnet diese Beispiele so wie die schriftliche
  Regel. Wie viele echte Funde lösbar sind, sagt der Satz nicht.
- Die schwierigen Fälle sind absichtlich ausgesucht und mit 23 von 64 stark vertreten. Bei echten Funden ist der Anteil unbekannt.
- Gemessen wird nur die Lösbarkeit. Wirkung, Gesamtzahl und die Ausschlüsse aus `ungeloest.config.json` (etwa
  „announcement“ im Titel) spielen nicht mit.
- Alter und Sprache kommen in der Einstufungsregel nicht vor, das Alter läuft nach einem festen Muster über die Liste.
  Ihre Zeilen in der Signal-Tabelle sagen deshalb nichts darüber, ob diese Signale im Alltag nützen: Wer nach zwei Jahren
  noch fragt, ist vielleicht längst weg, auch wenn der Text gut ist.
- Auch Labels und Stimmen zählen für die Einstufung nicht. Sie sind von Hand vergeben, und ihr Beitrag beruht auf nur fünf
  beziehungsweise sechs Funden.
- Foren-Beispiele stehen mit vollem Text da. Der Scan sieht dort heute nur einen kurzen Schnipsel.

Brauchbar ist der Satz als Netz gegen Rückschritte und zum Vergleich zweier Fassungen der Bewertung.

## Regel

Die Frage lautet: Käme jemand mit Kenntnis der Technik allein mit diesem Text zu einer Lösung?

| Stufe | Bedeutung |
|---|---|
| 0 | Von außen nicht lösbar: kein Problem, keine Angaben oder nur Betreiber können handeln |
| 1 | Problem erkennbar, aber kein Ansatz |
| 2 | Fehler genau benannt und ein Anhaltspunkt, aber eine Lücke bleibt |
| 3 | Nachstellbar, und der Text grenzt die Ursache ein |

Merkmale und Grenzfälle stehen in [`test/gold/README.md`](../test/gold/README.md). Regel und Einstufung
standen vor der ersten Rechnung fest; danach wurde keine Stufe geändert.

## Kennzahlen

- **Rangkorrelation (Spearman):** 1 heißt gleiche Reihenfolge, 0 kein Zusammenhang, −1 umgekehrt. Weil es nur vier Stufen
  gibt, ist 1 praktisch nicht erreichbar.
- **Richtig geordnete Paare:** Anteil der Paare verschiedener Stufen, bei denen die höhere Stufe mehr Punkte hat.
  Gleichstand zählt halb, Raten ergibt 0,5.
- **Stufe 2–3 unter den ersten 10 und 20:** Punktgleiche an der Grenze zählen anteilig. Raten ergibt hier ebenfalls 0,5,
  weil die Hälfte der Beispiele Stufe 2 oder 3 hat.

Für den Beitrag der Signale wird je ein Merkmal bei allen Funden auf den Wert gesetzt, der weder Punkte bringt noch kostet.
„Funde“ zählt, bei wie vielen Beispielen sich dadurch die Punktzahl ändert.

## Ergebnis vom 31.12.2026

```text
Die Beispiele sind erfunden und selbst eingestuft: Die Zahlen vergleichen zwei Fassungen der Bewertung, sie belegen keine Treffer bei echten Funden.

Kennzahlen der Lösbarkeit (64 Beispiele)
Kennzahl                        Wert
Rangkorrelation (Spearman)     0,231
richtig geordnete Paare        0,603
Stufe 2–3 unter den ersten 10  0,637
Stufe 2–3 unter den ersten 20  0,700

Einfache und schwierige Fälle getrennt
Fälle      Anzahl  Spearman  Paare
einfach        41     0,437  0,691
schwierig      23    −0,104  0,448

Punkte je Stufe
Stufe  Anzahl  Mittel  von  bis
0          16    44,7    0   95
1          16    47,2   10   80
2          16    55,3   20   95
3          16    57,2   15   95

Ohne dieses Signal ändert sich die Kennzahl um … (negativ: das Signal hilft)
Signal      Funde  Spearman   Paare  erste 10  erste 20
Code           18    −0,165  −0,076    −0,053    −0,177
Fehlertext      8    +0,020  +0,007    +0,003    −0,010
Sprache        61    +0,028  +0,012    +0,063    −0,025
Alter          63    +0,053  +0,020    +0,029    −0,025
Labels          5    −0,023  −0,011    −0,004    −0,029
Textlänge       4    −0,011  −0,006    +0,029     0,000
Stimmen         6    −0,012  −0,006    −0,017     0,000

Die 5 größten Fehlurteile (Abstand in Rängen)
+54,5  gh:beispiel-gh/projekt-2#2  „[Bug]:“
    Stufe 0, 95 Punkte, zu hoch (Code +25, Fehlertext +15, Sprache +15, Alter +10)
    Leere Vorlage: Niemand hat etwas eingetragen.
−49,5  gh:beispiel-gh/projekt-14#14  „parse("") returns undefined instead of []“
    Stufe 3, 15 Punkte, zu niedrig (Sprache +15, Alter −15, Textlänge −15)
    Aufruf, Ergebnis, Erwartung und Versionsgrenze in einem Satz.
−49,5  so:12  „Sorting numbers gives the wrong order“
    Stufe 3, 15 Punkte, zu niedrig (Sprache +15, Alter −15, Stimmen −15)
    Ein Aufruf mit Ergebnis und Erwartung.
+49,0  gd:beispiel-gd/projekt-2#2  „Show us what you built“
    Stufe 0, 80 Punkte, zu hoch (Code +25, Sprache +15, Alter +10)
    Aufruf zum Zeigen eigener Arbeiten; der Code läuft und hat kein Problem.
+49,0  gh:beispiel-gh/projekt-1#1  „Version 4.0 is out“
    Stufe 0, 80 Punkte, zu hoch (Code +25, Sprache +15, Alter +10)
    Ankündigung ohne Problem; der Codeblock ist nur der Installationsbefehl.
```

Die Lösbarkeit ordnet den Satz etwas besser als Raten, mehr nicht. Bei den einfachen Fällen passt die Reihenfolge deutlich
besser, bei den schwierigen ist sie nicht besser als Zufall. Code ist das einzige Signal mit klarem Beitrag.

## Was die Fehlurteile gemeinsam haben

- **Code zählt, egal was er zeigt.** Ein Installationsbefehl, ein Beispiel zum Vorzeigen und die leeren Codeblöcke einer
  Vorlage bekommen dieselben +25 wie ein Fehlerbeispiel.
- **Eine leere Vorlage ist die am höchsten bewertete Stufe 0.** Die Bewertung liest auch die Anweisungen im
  HTML-Kommentar, und die Überschriften machen den Text lang genug, um dem Abzug für kurze Texte zu entgehen.
- **Kurze, genaue Meldungen kommen zu schlecht weg.** Aufruf, Ergebnis und Erwartung in einem Satz bringen keine Punkte,
  unter 80 Zeichen kostet es sogar 15.
- **Das Alter drückt gute Texte.** Das ist gewollt, weil es etwas anderes misst als der Text, verschiebt hier aber die
  Reihenfolge. Minuspunkte bei Stimmen treffen einzelne gute Texte, helfen im Schnitt aber leicht.

## Netz im Test

`test/messen.test.mjs` schlägt fehl, wenn eine Kennzahl deutlich unter `test/gold/ausgangswert.json` fällt, und nennt die
Funde mit geänderten Punkten. Die Toleranz entspricht dem, was ein einzelner Fund mit 15 Punkten Unterschied höchstens
bewirkt.

Das Netz ist grob: Von den sieben Signalen fällt nur ein Ausfall von Code auf. Alle anderen lassen sich einzeln oder
zusammen entfernen, ohne dass der Test rot wird. Er gibt geänderte Punktzahlen aber immer als Info aus (`# so:8 …`). Die
Richtung der einzelnen Punkte prüft `test/score.test.mjs`.

Nach einer gewollten Änderung der Bewertung den Ausgangswert erneuern und die Zahlen oben ersetzen:

```sh
node tools/messen.mjs --ausgangswert > test/gold/ausgangswert.json
```
