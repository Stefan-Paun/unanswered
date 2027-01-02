# Issue-Vorlagen: Was zählt als Inhalt?

Viele Issues entstehen aus einer Vorlage oder einem Formular. Der Text enthält dann Überschriften, Anweisungen in
HTML-Kommentaren, `_No response_` und Ankreuzlisten, auch wenn niemand etwas ausgefüllt hat. `lib/vorlage.mjs` trennt
Ausgefülltes davon. Das gilt für `github`, `github-discussions` und `gitlab`; Fragen von Stack Overflow und aus Foren
bleiben unberührt.

## Beispiel (erfunden)

```md
### What happened?

The export button does nothing.

### Steps to reproduce

_No response_

### Version

2.1.0
```

Übrig bleiben „What happened?“ und „Version“. „Steps to reproduce“ ist leer, also gilt keine Reproduktion als
beschrieben. Im Dossier steht dafür die Zeile „nicht ausgefüllt: Schritte“.

## Abschnitte

- Eine Überschrift ist eine Zeile mit `#` bis `####` und Leerzeichen oder eine Zeile, die nur aus fettem Text besteht.
- Steht unter einer Überschrift gar nichts und ist sie nicht bloß ein Feldname, zählt der Titel selbst als Inhalt
  („# Crash in production environment“). Eine solche fette Zeile gilt als betonter Satz im Abschnitt davor.
- „### Version: 2.1.0“ ist eine Angabe: Der Abschnitt ist ausgefüllt, auch wenn darunter nichts steht.
- In Codeblöcken (Zäune, eingerückt, `<pre>`) gibt es weder Überschriften noch Kommentare. Aus ihnen wird nie etwas entfernt.
- Ein nicht geschlossener Codeblock reicht wie bei GitHub bis zum Textende.
- Ein nicht geschlossener Kommentar am Zeilenanfang ebenso. Steht `<!--` mitten im Satz und endet nicht im selben
  Absatz, bleibt es Text. Auch Liste, Überschrift, Zitat und Codeblock beenden den Absatz.
- Ein Unterabschnitt ohne eigene Art bekommt die Art des Abschnitts darüber („Environment“ → „Setup at work“).

## Zuordnung

Die erste passende Zeile gewinnt. Groß/Klein, Nummern, Emojis und Zusätze in Klammern zählen nicht. Die vollständigen
Muster stehen in `ARTEN`.

| Art | Englisch | Deutsch |
|---|---|---|
| `erwartet` | Expected behavior, What did you expect, What should happen | Erwartetes Verhalten, Erwartung, Soll-Verhalten |
| `tatsaechlich` | Actual result, Current behavior, What happened | Tatsächliches Verhalten, Ist-Zustand, Was passiert |
| `schritte` | Steps to reproduce, To reproduce, Reproduction, Minimal example | Schritte, Nachstellen, Reproduktion |
| `log` | Logs, Relevant log output, Stack trace, Error message | Fehlermeldung, Protokoll, Ausgabe |
| `umgebung` | Environment, Version, OS, Browser, System info, Desktop | Umgebung, Betriebssystem, Plattform, Gerät |
| `beschreibung` | Describe the bug, Description, Summary, Problem | Beschreibung, Fehlerbeschreibung, Zusammenfassung |
| `sonst` | alles andere, auch Fragen wie „Can you reproduce this on main?“ | |

## Leer

Ein Abschnitt ist leer, wenn ohne Kommentare nur noch Folgendes übrig ist:

- `_No response_`, `N/A`, „Keine Antwort“, „k. A.“, Striche oder Punkte
- Listenpunkte ohne Text („1.“, „2.“) und Angaben ohne Wert („OS:“, „OS: [e.g. iOS]“)
- Codeblöcke ohne Inhalt und leere Klappbereiche (`<details>`)
- Sätze der GitHub-Standardvorlage, die stehen geblieben sind („A clear and concise description of what the bug is.“)

Ist ein Unterabschnitt derselben Art ausgefüllt, gilt auch der Abschnitt darüber als ausgefüllt.

## Wirkung

- **Kerntext:** der Text ohne Kommentare, leere Abschnitte und Abschnitte, die nur aus Ankreuzfeldern bestehen.
  Angekreuzte Felder in der Umgebung bleiben, weil sie dort eine Angabe sind. Texte ohne Vorlage kommen unverändert heraus.
- **Code und Fehlertext** werden im Kerntext gesucht. `text` im gespeicherten Scan bleibt das Original.
- **Lösbarkeit:** Für die Länge zählt `vorlage.kernLaenge`. Eine leere Vorlage bekommt so den Abzug für zu kurzen Text.
  Die Gewichte sind dieselben.
- **Aufwand:** „Reproduktion beschrieben“ gilt bei ausgefüllten Schritten, ausgefüllter Erwartung oder ausgefülltem
  Ergebnis, oder wenn es im Fließtext steht. Überschriften allein reichen nicht.
  Die Länge der Frage zählt beim Aufwand weiterhin am ganzen Text, samt Vorlage.
- **Dossier:** zuerst Schritte, Erwartet / tatsächlich und Umgebung, danach der übrige Text. Zusammen höchstens 3000 Zeichen.

Scans, die vor dieser Änderung gespeichert wurden, haben kein Feld `vorlage`. Ihre Zahlen bleiben, bis der nächste Scan
sie neu berechnet.

## Grenzen

Titel in anderen Sprachen gelten als `sonst`. Ihre Felder gelten nur als leer, wenn ein Platzhalter oder Kommentar
darunter steht; dasselbe gilt für selbst erfundene Zwischentitel. Unveränderte Beispiele ohne Doppelpunkt mit mehreren
Wörtern davor („Node version [e.g. 18]“) gelten als ausgefüllt. Eigene Standardsätze eines
Projekts außerhalb von Kommentaren („Please describe …“) gelten als Inhalt.
