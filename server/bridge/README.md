# Brücke (Zwischenstufe bis Vertrag 1.1)

Diese Dateien binden die Vertrag-1.1-Routen für Userscript und Weboberfläche an den bestehenden Node-Server an. Sie ersetzen den alten Download-Weg nicht, sondern ergänzen ihn.

## Einbinden in den bestehenden Server

1. In `USCServer.js` oben ergänzen:

   ```js
   const { mountBridge } = require('./bridge/bridge');
   ```

2. In `setupExpress()` direkt nach `this.app.use(express.static(this.config.publicPath));` einfügen:

   ```js
   mountBridge(this.app, this.config);
   ```

3. `server/config.json` um diese Blöcke ergänzen. Bestehende Werte bleiben erhalten:

   ```json
   {
     "security": {
       "cors": false,
       "allowedOrigins": ["http://127.0.0.1:8081", "http://localhost:8081"],
       "allowedRoots": ["C:\\Users\\<Benutzer>\\Videos"],
       "allowPrivateNetworks": false,
       "allowCustomPorts": false
     },
     "downloads": {
       "defaultFolder": "C:\\Users\\<Benutzer>\\Videos\\HLS",
       "maxConcurrent": 2,
       "ytDlpPath": "yt-dlp",
       "formatSelector": "bv*+ba[language~='^(de|deu|ger)']/bv*+ba/b"
     }
   }
   ```

4. Server neu starten (`node server.js`). Beim ersten Start wird ein Token erzeugt, in `config.json` gespeichert und einmal auf der Konsole ausgegeben. Diesen Token im Userscript bei `SERVER_TOKEN` eintragen.

Ohne `allowedRoots` oder `defaultFolder` startet der Server weiter, ohne die Brücke. Der Hinweis erscheint auf der Konsole.

## Was die Brücke kann

- `GET /api/health`, `GET /api/stats`
- `POST /api/jobs` (Token oder gleiche Herkunft), `GET /api/jobs`, `GET /api/jobs/:id`
- `POST /api/jobs/:id/cancel`, `GET /api/jobs/:id/log`, `GET /api/jobs/:id/export`, `DELETE /api/jobs/:id`
- Download mit yt-dlp: Formatauswahl, Referer, Ausgabe als MP4, Wiederholung ohne Referer bei 403, Namenskollisionen als „Name (2)“
- Speicherung in `data/jobs.json` (atomar) und Logs in `data/logs/`

## Was die Brücke bewusst nicht kann

Diese Punkte folgen mit den Meilensteinen M4 und M5:

- Dialog und Pfadwahl. `options.askPath` wird ignoriert, der Zielordner kommt aus `downloads.defaultFolder`.
- Analyse mit `yt-dlp -J`. Der Job startet direkt im Zustand `queued`.
- Prüfung der fertigen Datei mit ffprobe. Der Job endet nach Exit-Code 0 und vorhandener Datei.
- Retry, Löschen von Teildateien, WebSocket.
- Weiterleitungsprüfung. yt-dlp folgt Weiterleitungen selbst.
- Bereinigung verwaister yt-dlp-Prozesse nach einem Absturz des Servers (Abschnitt 4.6). Nach einem Absturz im Task-Manager prüfen, ob noch `yt-dlp.exe` oder `ffmpeg.exe` läuft.

Der alte Download-Weg (`/download`, `/send_url`, `/list`) bleibt unverändert, die Brücke nutzt ihn nicht.
