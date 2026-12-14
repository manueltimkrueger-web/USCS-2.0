# USCS 2.0 – Universal Stream Catcher

Lokale Download-Zentrale für Video-Streams unter Windows 11.

Ein Userscript erkennt HLS-Master-Playlists und MP4-Links auf Webseiten und sendet sie an einen lokalen Server. Der Server analysiert die Quelle, fragt nach Ordner und Dateiname und lädt mit yt-dlp herunter. Das Ergebnis ist immer eine MP4 mit Bild und Ton. Eine Weboberfläche zeigt die Aufträge und steuert sie.

> **Status:** In Entwicklung. Der Schnittstellenvertrag steht in Version 1.1 fest (`docs/VERTRAG-1.1.md`). Der Umbau läuft in Meilensteinen.

## Funktionen

- Erkennung von Master-Playlists und MP4-Links im Browser
- Warteschlange mit parallelen Downloads
- Auswahl von Ordner und Dateiname über einen nativen Windows-Dialog oder die Weboberfläche
- Prüfung der fertigen Datei mit ffprobe (Bild- und Tonspur)
- Keine Überschreibung vorhandener Dateien
- Nur lokal erreichbar, mit Token und Herkunftsprüfung

## Voraussetzungen

- Windows 11
- Node.js LTS: `winget install OpenJS.NodeJS.LTS`
- yt-dlp: `winget install yt-dlp.yt-dlp`
- FFmpeg (enthält ffmpeg und ffprobe): `winget install Gyan.FFmpeg`
- Violentmonkey oder Tampermonkey im Browser
- Für den Build des Dialogs: .NET 8 SDK, `winget install Microsoft.DotNet.SDK.8`

Nach der Installation von yt-dlp und FFmpeg das Terminal neu starten, damit der PATH aktualisiert wird. Prüfen mit `yt-dlp --version` und `ffprobe -version`.

## Installation

1. Repository klonen:

   ```
   git clone <REPOSITORY-URL>
   cd uscs-2.0
   ```

2. Abhängigkeiten installieren:

   ```
   npm install
   ```

3. Konfiguration anlegen. Die Vorlage kopieren und die Pfade anpassen:

   ```
   copy server\config\config.example.json server\config\config.json
   ```

   In `config.json` `<Benutzer>` durch den eigenen Windows-Benutzernamen ersetzen. `allowedRoots` bestimmt, wohin überhaupt gespeichert werden darf.

4. Server starten:

   ```
   npm start
   ```

   Beim ersten Start wird ein Token erzeugt. Er steht in `config.json` und wird einmal auf der Konsole ausgegeben.

5. Userscript installieren: Die Datei `userscript/hls-analyzer.user.js` in Violentmonkey als neues Skript anlegen. Im Konfigurationsbereich des Skripts den Token eintragen.

6. Weboberfläche öffnen: `http://127.0.0.1:8081`

## Ordnerstruktur

```
docs/          Schnittstellenvertrag
server/        Node.js-Backend, Konfigurationsvorlage, FileDialog (.NET)
public/        Weboberfläche
userscript/    Violentmonkey-Skript
```

Laufzeitdaten (Jobliste, Logs, gespeicherte Ordner) liegen in `data/` und gehören nicht ins Repository.

## Sicherheit

- Der Server nimmt nur Verbindungen von `127.0.0.1` an.
- Downloads sind nur in Ordnern erlaubt, die in `allowedRoots` stehen.
- Die URL-Prüfung blockiert lokale und private Adressen.
- Tokens, Cookies und Konfigurationsdateien mit persönlichen Pfaden gehören nicht ins Repository. Die `.gitignore` schließt sie aus.

Details stehen in `docs/VERTRAG-1.1.md`, Abschnitt 4.

## Entwicklung

- Vor jedem Commit `git status` prüfen.
- Änderungen an Schnittstellen zuerst im Vertrag festhalten.
- Die Fixtures unter `public/fixtures/` enthalten Beispieldaten für alle Zustände und können ohne laufenden Server genutzt werden.

## Lizenz

Noch offen.
