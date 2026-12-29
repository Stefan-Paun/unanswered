# Ergebnisseite

`ungeloest seite <pfad>` schreibt alle Treffer des letzten gespeicherten Scans in **eine** HTML-Datei. Sie läuft ohne
Netz direkt aus dem Dateisystem. Der Befehl fragt keine Quelle ab und ändert nichts in `data/`.

```sh
node bin/ungeloest.mjs seite treffer.html
```

Der Bericht aus `scan --html` bleibt, wie er ist: Top-Liste, ohne Script.

## Zum Ausprobieren ohne Scan

```sh
mkdir -p /tmp/ungeloest-demo
node bin/ungeloest.mjs scan --dry-run --alle --json /tmp/ungeloest-demo/letzter-scan.json   # Beispieldaten, kein Netz
UNGELOEST_DATEN=/tmp/ungeloest-demo node bin/ungeloest.mjs seite /tmp/ungeloest-demo/treffer.html
```

## Filter

| Filter | Regel | in der Adresse |
|---|---|---|
| Suche | jedes Wort muss in Titel, Ort, Tags, Labels oder Auszug stehen; Groß/Klein egal | `q=…` |
| Quelle | eine der gewählten | `quelle=gh` (auch `so`, `dc`, `gd`, `gl`; mehrfach möglich) |
| Sprache | eine der gewählten; `-` heißt „ohne Angabe“ | `sprache=python` |
| Aufwand | Klasse aus dem Digest | `aufwand=kurz`, `mittel`, `lang` |
| Alter | höchstens so viele Tage, gezählt am Tag des Scans | `alter=30` |
| Gesamt | mindestens dieser Wert (1–100) | `min=50` |
| nur mit Code | Codeblock oder Stacktrace erkannt | `code=1` |
| Sortierung | Gesamt, Lösbarkeit, Wirkung, Alter | `sort=alter`, `richtung=auf` |

Alle Filter gelten zusammen. Fehlt einem Treffer der gefragte Wert, etwa das Alter, fällt er bei diesem Filter heraus.
Beim Sortieren steht er hinten. Bei Gleichstand entscheidet die ID. Unbekannte Werte in der Adresse werden ignoriert.

Die Suche geht über den Auszug, also die ersten 600 Zeichen der Frage, nicht über den ganzen Text.

## Tasten

| Taste | Wirkung |
|---|---|
| `/` | in die Suche springen |
| `j` / `k`, `↓` / `↑` | nächster, voriger Treffer |
| `Enter` | gewählten Treffer öffnen |
| `o` | Details auf- und zuklappen |
| `Esc` | Hilfe schließen, sonst Suche leeren, sonst das Feld verlassen |
| `?` | Hilfe |

In Eingabefeldern wirken nur `Esc` und die Pfeile; Ankreuzfelder zählen nicht dazu. In Zahlenfeldern und Auswahllisten bleiben auch die Pfeile beim
Browser, weil man die Werte dort damit ändert.

## Sicherheit

- Titel, Texte und Labels sind Fremdtext. Sie stehen als JSON in der Datei (`<` maskiert) und kommen nur über
  `textContent` ins Dokument.
- Die Content-Security-Policy erlaubt genau ein Script, erkannt an seinem SHA-256-Hash. Nachladen und Senden sind verboten.
- Verlinkt wird nur `https:`, ohne Zugangsdaten in der Adresse.

## Aufbau

- `lib/seite/logik.mjs`: Filter, Sortierung, Tasten, Adresse; rein, ohne DOM
- `lib/seite/ansicht.mjs`: zeichnet die Liste, 200 Treffer je Block
- `lib/report/seite.mjs`: baut die Datei und bettet beide Module wörtlich ein (deshalb dort kein `import`)
