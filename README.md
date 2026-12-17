# Pear Tracker 🍐

Persönliche Trainings-Tracking-App fürs iPhone, als **Progressive Web App (PWA)**.
Läuft komplett eigenständig im Browser: keine Anmeldung, kein Server, keine KI.
Alle Daten bleiben auf dem Gerät (IndexedDB) und die App funktioniert auch offline.

## Bereiche

| Bereich  | Eingabe                                   | Automatisch berechnet            |
|----------|-------------------------------------------|----------------------------------|
| Gym      | Eigene 17 Übungen, Gewicht, Wdh., Sätze   | Volumen, geschätztes 1RM, Bestleistungen |
| Fahrrad  | Stufe, Dauer, Strecke                     | Ø Geschwindigkeit                |
| Laufband | Steigung, Geschwindigkeit, Dauer, Strecke | Strecke (falls leer), Pace       |
| Joggen   | Strecke, Dauer                            | Pace, Ø Geschwindigkeit          |
| Gewicht  | Körpergewicht                             | Veränderung, Min/Max, Verlauf    |
| Dart     | 301/501-Zähler mit Ziffernblock (Double/Triple, Rückgängig) | Rest, Bust, Double-Out, 3-Dart-Average |
| Liegestütze | Anzahl von Hand oder per Kamera-Zähler | Gesamtzahl, Meilensteine (100 bis 10.000), Charakter-Stufe |

### Liegestütze

Die kleine Birne „Pear“ wird mit jeder Liegestütze stärker: Pro Meilenstein
(100, 500, 1.000, 2.500, 5.000, 10.000) gibt es eine neue Stufe mit eigenem Aussehen,
dazwischen wachsen die Arme mit. Der Kamera-Zähler erkennt die Körperhaltung direkt auf dem
iPhone (MediaPipe Pose, liegt in `vendor/mediapipe/`, Apache-2.0) und zählt über den
Ellbogenwinkel. Kein Kamerabild verlässt das Gerät.

Dazu: Übersicht (Woche, Serie, Kacheln je Sportart), Verlauf mit Bearbeiten/Löschen,
Statistik mit Diagrammen und Zeitraumfilter, Ein-Tipp-Sicherung als JSON-Datei in iCloud Drive
(mit Erinnerung nach 7 Tagen) und Wiederherstellung auf einem neuen Handy.

## Aufs iPhone bringen

1. Die App-Adresse (GitHub Pages) in **Safari** öffnen.
2. **Teilen** → **„Zum Home-Bildschirm“**.
3. Ab jetzt über das Birnen-Symbol starten.

## Technik

Reines HTML/CSS/JavaScript ohne Build-Schritt:
`index.html`, `styles.css`, `app.js` (Oberfläche & Statistik), `db.js` (Speicher),
`buddy.js` (Liegestütz-Charakter), `pushcam.js` (Kamera-Zähler),
`sw.js` (Offline-Cache), `manifest.webmanifest` (App-Name & Symbol).
Einzige fremde Bibliothek ist die Bilderkennung in `vendor/mediapipe/` (wird nur für den
Kamera-Zähler geladen).

Lokal testen: `python3 -m http.server` im Ordner starten und `http://localhost:8000` öffnen.
