# USCS 2.0 – Vertrag Version 1.1

**Status:** final, abgestimmt zwischen Koordination, Backend und Frontend.
**Geltungsbereich:** Backend (Node.js), Frontend (Browser, ES-Module), Userscript (Violentmonkey), FileDialog (.NET 8).
**Änderungen:** Ab Version 1.2 nur schriftlich abgestimmt. Der Verlauf steht in Abschnitt 18.

## Inhalt

0. Zweck
1. Rollen
2. Ordnerstruktur
3. Konfiguration
4. Sicherheit
5. Job-Modell
6. Zustände und Übergänge
7. Warteschlangen
8. Speicherung und Wiederherstellung
9. Ablauf eines Jobs
10. REST-Routen
11. WebSocket
12. Fehler
13. FileDialog-Vertrag
14. Userscript
15. Alte Routen und Ereignisse
16. Fixtures für das Frontend
17. Offene Punkte und Restrisiken
18. Änderungsverlauf
19. Testpflicht vor der Freigabe

---

## 0. Zweck

Lokale Download-Zentrale unter Windows 11 für HLS-Master-Playlists und MP4-Links. Ein Userscript erkennt die Links auf Webseiten und sendet sie an den Server. Der Server analysiert die Quelle, fragt über einen nativen Windows-Dialog oder die Weboberfläche nach Ordner und Dateiname und lädt mit yt-dlp herunter. Das Ergebnis ist immer eine MP4 mit Bild und Ton. Die Weboberfläche zeigt die Jobs an und steuert sie.

Der Server ist für einen einzelnen Benutzer auf dem eigenen Rechner gedacht und nur lokal erreichbar.

## 1. Rollen

- **Koordination:** Entscheidungen, Tests, Abnahme der Meilensteine, Pflege des Repositorys und Build des FileDialog.
- **Backend:** Node.js-Server, yt-dlp- und ffprobe-Anbindung, Warteschlangen, Sicherheit, Speicherung, Anbindung des FileDialog.
- **Frontend:** Browser-Oberfläche mit nativen ES-Modulen (ohne Build-System), Views, Controller, Statusmatrix. jQuery nur dort, wo bestehende Module es noch brauchen. Neue Module verwenden es nicht.
- **Userscript:** Erkennt Links auf Webseiten und sendet sie. Analysiert nichts.

Der Vertrag ist die Grundlage. Wer einen Punkt anders braucht, beschreibt die Änderung konkret mit Begründung. Umgesetzt wird sie erst als neue Vertragsversion.

## 2. Ordnerstruktur

Repository:

```
.gitignore
README.md
docs/
  VERTRAG-1.1.md
package.json
package-lock.json
server/
  server.js                Start
  app.js                   Express, Middleware (Host-Prüfung, Auth, Größenlimit)
  routes/                  healthRoutes.js, statsRoutes.js, jobRoutes.js, pathRoutes.js
  services/                JobQueue.js, DialogQueue.js, JobService.js, YtDlpService.js,
                           ProbeService.js, FileDialogService.js, PathService.js,
                           SocketHub.js, UrlGuard.js, ProcessGuard.js
  stores/                  JobStore.js, PathStore.js, LogStore.js
  utils/                   sanitize.js, progressParser.js, pathGuard.js, atomicWrite.js
  models/                  Job.js
  config/                  config.example.json (im Repository), config.json (lokal, nicht im Repository)
  FileDialog/              .NET 8 WinForms (Quellcode, ohne bin/ und obj/)
public/                    Frontend (ES-Module), Fixtures unter public/fixtures/
userscript/                hls-analyzer.user.js (Violentmonkey)
```

Laufzeitdaten, nicht im Repository:

```
data/
  jobs.json                Jobliste
  paths.json               gespeicherte Zielordner
  logs/<id>.log            Log je Job
  backups/                 gesicherte, beschädigte Dateien
```

## 3. Konfiguration

Datei: `server/config/config.json`. Vorlage: `server/config/config.example.json`. Die lokale Datei enthält den Token und wird nie ins Repository übernommen.

```json
{
  "contract": "1.1",
  "server": { "host": "127.0.0.1", "port": 8081 },
  "security": {
    "apiToken": "WIRD-BEIM-ERSTEN-START-ERZEUGT",
    "allowedOrigins": ["http://127.0.0.1:8081", "http://localhost:8081"],
    "allowedRoots": ["C:\\Users\\<Benutzer>\\Videos"],
    "allowPrivateNetworks": false,
    "allowCustomPorts": false
  },
  "downloads": {
    "maxConcurrent": 2,
    "defaultFolder": "C:\\Users\\<Benutzer>\\Videos\\HLS",
    "formatSelector": "bv*+ba[language~='^(de|deu|ger)']/bv*+ba/b",
    "cookiesBrowser": "",
    "ytDlpPath": "yt-dlp",
    "ffmpegPath": "ffmpeg",
    "ffprobePath": "ffprobe",
    "analysisTimeoutSec": 120,
    "ffprobeTimeoutSec": 30
  },
  "dialog": {
    "exePath": "server/FileDialog/bin/Release/net8.0-windows/FileDialog.exe",
    "timeoutSec": 300
  }
}
```

Regeln:

- Ist `apiToken` der Platzhalter, erzeugt der Server beim ersten Start einen Token, schreibt ihn in die Konfiguration und gibt ihn einmal auf der Konsole aus.
- `defaultFolder` muss innerhalb von `allowedRoots` liegen. Sonst bricht der Start ab.
- `ytDlpPath`, `ffmpegPath` und `ffprobePath` können Namen aus dem PATH oder absolute Pfade sein. Beim Start wird der absolute Pfad ermittelt und für die Prozessprüfung (4.6) gespeichert.
- `analysisTimeoutSec` und `ffprobeTimeoutSec` begrenzen die Laufzeit der Prozesse (Abschnitt 6).

**Migration vom bisherigen Stand:** Der bisherige Node-Prototyp liest `server/config.json`. Der neue Server liest nur `server/config/config.json`. Es gibt keinen automatischen Import, weil die alte Datei Zugangsdaten enthalten kann. Die Werte werden von Hand übernommen, danach wird die alte Datei gelöscht oder außerhalb des Repositorys abgelegt. Findet der neue Server nur die alte Datei, bricht er beim Start mit einem Hinweis auf diesen Abschnitt ab. Fehlende Schlüssel werden mit Standardwerten ergänzt. Unbekannte Schlüssel erzeugen eine Warnung im Log.

## 4. Sicherheit

### 4.1 Netzwerk

Der Server bindet nur an `127.0.0.1`. Der Host-Header muss `127.0.0.1:<Port>` oder `localhost:<Port>` sein, sonst 403. Es gibt kein CORS-Middleware. JSON-Bodies sind auf 16 KB begrenzt.

### 4.2 Authentifizierung

Alle Routen unter `/api` außer `/api/health` brauchen eines von zwei Verfahren:

- **Token:** Header `X-Token`. Das Userscript nutzt es.
- **Same-Origin:** Ist `Origin` gesetzt, muss er in `allowedOrigins` stehen. Fehlt `Origin`, muss `Sec-Fetch-Site` den Wert `same-origin` oder `none` haben. Das Web-Frontend nutzt dieses Verfahren.

Fehlt beides: 401. Ist die Herkunft fremd: 403.

Der WebSocket `/ws` prüft `Origin` beim Verbindungsaufbau und lehnt fehlende oder fremde Herkunft ab.

### 4.3 URL-Sicherheit

Gilt für Aufträge aus dem Userscript und aus dem Web gleichermaßen.

- **a) Schema und Format:** Nur `http://` und `https://`. Keine Zugangsdaten (`user:pass@`). Maximal 4096 Zeichen, keine Steuerzeichen. Verstoß: `invalid_url`.
- **b) Ports:** 80 und 443. Andere nur mit `security.allowCustomPorts`. Verstoß: `url_not_allowed`.
- **c) Zieladresse:** Der Hostname wird per DNS aufgelöst, und alle gefundenen Adressen werden geprüft. Blockiert sind Loopback (127.0.0.0/8, ::1), private Netze (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10), Link-Local (169.254.0.0/16, fe80::/10, damit auch Cloud-Metadaten), Multicast, Unspecified (0.0.0.0, ::), ULA (fc00::/7) und IPv4-abgebildete IPv6-Adressen, deren IPv4-Teil blockiert ist. IP-Literale werden genauso geprüft. Ausnahme nur mit `security.allowPrivateNetworks`. Standard `false`. Verstoß: `url_not_allowed`.
- **d) Weiterleitungen:** Node folgt ihnen selbst, höchstens 5 Schritte. Jeder Schritt wird nach a) und c) geprüft. yt-dlp erhält die Endadresse.
- **e) Varianten:** Die Adressen der Varianten aus dem Manifest werden nach denselben Regeln geprüft. Die Segmente in Medienplaylists prüft yt-dlp selbst. Das ist ein bekanntes Restrisiko (Abschnitt 17).
- **f) Referer:** Optional. Er unterliegt denselben Regeln a) und c).

### 4.4 Pfadsicherheit

- Der Zielordner ist absolut und normalisiert und liegt innerhalb eines Eintrags aus `allowedRoots`. Groß- und Kleinschreibung spielen keine Rolle. Die Grenze liegt am Pfadtrenner.
- Der nächste existierende Vorfahr wird mit `fs.realpath.native` aufgelöst und gegen die aufgelösten Wurzeln geprüft. Jede Ebene zwischen Vorfahr und Ziel wird mit `lstat` geprüft. Ist eine Ebene ein Symlink (`isSymbolicLink()`), wird der Pfad abgelehnt. Ob Junctions auf diese Weise erkannt werden, ist zu testen (Abschnitt 17).
- UNC-Pfade (`\\server\freigabe`) sind nur erlaubt, wenn sie ausdrücklich in `allowedRoots` stehen.
- Nach dem Anlegen des Ordners wird die Prüfung wiederholt.
- Eingaben aus dem Dialog und aus dem Web laufen durch dieselbe Prüfung.
- Verstoß: `path_not_allowed` (403).

### 4.5 Dateinamen und Kollisionen

- Verbotene Zeichen `<>:"/\|?*` und Steuerzeichen werden durch `_` ersetzt. Umlaute und Leerzeichen bleiben erhalten. Eine angehängte Endung `.mp4` wird unabhängig von der Schreibweise entfernt und danach wieder angehängt. Maximal 120 Zeichen. Reservierte Windows-Namen (CON, PRN, AUX, NUL, COM1–COM9, LPT1–LPT9) erhalten ein vorangestelltes `_`. Ein leerer Name wird zu `film-<Zeitstempel>`.
- Ein Name ist belegt, wenn `Name.mp4`, `Name.mp4.part` oder `Name.f*.mp4` existiert, oder wenn ein anderer Job denselben Zielpfad hält. Eigene Teildateien desselben Jobs zählen nicht.
- Ohne `overwrite` wird automatisch `Name (2).mp4`, dann `(3)` usw. gewählt. Der Job erhält den tatsächlichen Namen, und eine Notice `name_changed` nennt ihn.
- Mit `overwrite: true` (nur bei der Web-Eingabe) wird die vorhandene Datei vorher in `Name (alt JJJJ-MM-TT HHMM).mp4` umbenannt. Nichts wird gelöscht.
- yt-dlp erhält zusätzlich `--no-overwrites`.

### 4.6 Prozesse

Der Server beendet nur Prozesse, die er selbst gestartet hat. Das gilt auch nach einem Neustart, und nur dann, wenn ihre Identität eindeutig geprüft ist.

**Erlaubte Programme:**

| Programm | Zweck | Gestartet von | Nach Neustart beenden |
|---|---|---|---|
| `yt-dlp` | Analyse (`-J`) und Download | Server | ja, nach Identitätsprüfung |
| `ffmpeg` | Zusammenführen der Spuren | yt-dlp (Kindprozess) | ja, nach Identitätsprüfung |
| `ffprobe` | Validierung | Server | ja, nach Identitätsprüfung |
| `FileDialog.exe` | nativer Dialog | Server | nein |
| `explorer.exe` | Ordner anzeigen | Server | nein, nie beendet |

Andere Programme beendet der Server nicht. Hilfsprogramme (PowerShell, `taskkill`) starten nur mit festen Argumentlisten.

**Während der Sitzung:** Der Server beendet Prozesse über das Child-Objekt, das er beim Start hält. Solange dieses Objekt lebt, also bis zum Ereignis `exit`, ist die PID dem Server sicher zugeordnet. Eine zusätzliche Prüfung ist dann nicht nötig. Beendet wird der Prozessbaum mit `taskkill /T /F /PID <pid>`.

Während eines Downloads ermittelt der Server die Kindprozesse von yt-dlp über `ParentProcessId` und trägt `ffmpeg` in die Prozessliste des Jobs ein.

**Nach einem Neustart:** Der Server prüft jeden gespeicherten Prozess des Jobs. Alle drei Bedingungen müssen zutreffen:

1. **Programm:** `ExecutablePath` entspricht dem aufgelösten Pfad des Programms aus der Konfiguration. Für `ffmpeg` und `ffprobe` gilt der jeweils eigene Pfad, nicht der von yt-dlp. Der Vergleich erfolgt ohne Groß-/Kleinschreibung nach `fs.realpath.native`.
2. **Startzeit:** `CreationDate` liegt im Bereich von ±2 Sekunden um den Wert `startedAt`, der beim Start des Prozesses in `processes` gespeichert wurde. Eine wiederverwendete PID hat eine andere Startzeit.
3. **Marker in der Kommandozeile:** `CommandLine` enthält den jobeigenen Marker.
   - Analyse: die Job-URL.
   - Download und `ffmpeg`: den Zielpfad des Jobs (`folder` und `filename`), so wie er in `-o` und in den Zwischendateien vorkommt.
   - `ffprobe`: den Pfad der zu prüfenden Datei.

   Da Dateinamen nicht doppelt vergeben werden (4.5), gehört ein Zielpfad zu genau einem Job.

Die Abfrage erfolgt über `Get-CimInstance Win32_Process -Filter "ProcessId=<pid>"` mit den Feldern `ProcessId`, `ExecutablePath`, `CommandLine` und `CreationDate`. Die PID wird vor der Abfrage als Zahl geprüft und nie als Text in eine Kommandozeile übernommen.

**Ausschlüsse:** Der Server beendet nie den eigenen Prozess, nie `explorer.exe` und nie `FileDialog.exe`. Dialogprozesse aus einer früheren Sitzung haben keine Marker in der Kommandozeile und bleiben deshalb bestehen. Ihr Ergebnis wird verworfen. Ob das Dialogprogramm ein eigenes Zeitlimit braucht, ist ein Testpunkt (Abschnitt 19).

**Ergebnis:** Erfüllt ein Prozess nicht alle drei Bedingungen, bleibt er unberührt. Der Server schreibt die Notice `pid_skipped` mit Programmname und Grund, etwa `Startzeit abweichend` oder `Marker fehlt`. Ist der Prozess nicht mehr vorhanden, gilt das als erledigt und ist kein Fehler.

**Intern am Job:** `processes` ist eine Liste aus `name`, `pid`, `startedAt`, `exe` und `cmdline`. Sie enthält nur Prozesse, die noch laufen könnten.

### 4.7 Löschen von Teildateien

Standard: Beim Entfernen eines Jobs bleiben alle Dateien erhalten (`deleteFiles=false`). Gelöscht wird nur auf ausdrücklichen Wunsch des Benutzers.

- Der Server führt pro Job die interne Liste `ownedFiles`. Sie wird nicht ausgeliefert. Eingetragen werden nur Dateien, die yt-dlp für diesen Job angelegt hat. Erkannt werden sie an den Ausgabezeilen `[download] Destination: …` und `[Merger] Merging formats into "…"` sowie an den Begleitdateien `.part` und `.ytdl`.
- Gelöscht werden nur Einträge aus `ownedFiles`, die noch existieren.
- Nie gelöscht werden die fertige MP4 (`outputPath`) und Dateien, die vor dem Job existierten.
- Pfad und Zugehörigkeit werden unmittelbar vor dem Löschen erneut nach 4.4 und 4.6 geprüft.
- Ist eine Datei nicht eindeutig zuzuordnen, bleibt sie erhalten. Dazu gibt es die Notice `files_skipped` mit der Anzahl.

## 5. Job-Modell

```json
{
  "id": "a1b2c3d4",
  "state": "awaiting_path",
  "dialog": "idle",
  "type": "hls",
  "source": "userscript",
  "url": "https://…/master.m3u8?…",
  "referer": "https://seite.de/video/xyz",
  "pageTitle": "Serie S03E05",
  "filename": null,
  "folder": null,
  "outputPath": null,
  "audioLanguage": null,
  "options": { "askPath": true, "overwrite": false },
  "analysis": null,
  "progress": { "percent": null, "phase": null, "speed": null, "eta": null },
  "attempts": 0,
  "error": null,
  "createdAt": "2026-12-13T18:00:00.000Z",
  "startedAt": null,
  "finishedAt": null,
  "updatedAt": "2026-12-13T18:00:00.000Z"
}
```

Felder:

- `state`: siehe Abschnitt 6.
- `dialog`: `idle`, `queued` oder `open`.
- `type`: `hls`, `mp4` oder `unknown`, bis yt-dlp es feststellt.
- `source`: `userscript` oder `web`. Der Server setzt das Feld anhand der Authentifizierung. Der Client sendet es nicht.
- `error`: `{ "code": "…", "message": "…" }` oder `null`.
- `progress.phase`: `video`, `audio`, `merge`, `validate` oder `null`.
- `analysis`:

```json
{
  "durationSec": 2640,
  "variants": [
    { "id": "979", "resolution": "1280x720", "height": 720, "bandwidthKbps": 979, "videoCodec": "avc1.64001f", "audioGroup": "audio0" }
  ],
  "audioTracks": [
    { "id": "audio0-Deutsch", "language": "de", "name": "Deutsch", "default": true }
  ],
  "analyzedAt": "2026-12-13T18:00:05.000Z"
}
```

Intern, nicht ausgeliefert: `processes` (Prozesse dieses Jobs, siehe 4.6) und `ownedFiles` (siehe 4.7).

Die Log-Zeilen stehen nicht im Job. Sie liegen in `data/logs/<id>.log` und kommen über die Log-Route (Abschnitt 10).

## 6. Zustände und Übergänge

| Zustand | Bedeutung | Abbrechen | Retry | Weitere Aktionen |
|---|---|---|---|---|
| `analyzing` | `yt-dlp -J` läuft | ja | nein | – |
| `awaiting_path` | Ordner oder Name fehlt | ja | nein | Dialog öffnen, Pfad setzen |
| `queued` | Ordner und Name da, wartet auf freien Slot | ja | nein | – |
| `downloading` | yt-dlp lädt | ja | nein | – |
| `validating` | ffprobe prüft die Datei | nein | nein | – |
| `completed` | fertig | nein | nein | Ordner öffnen, Export, Entfernen |
| `error` | fehlgeschlagen | nein | ja | Export, Entfernen |
| `cancelled` | vom Benutzer abgebrochen | nein | ja | Export, Entfernen |

Aktive Zustände: `analyzing`, `awaiting_path`, `queued`, `downloading`.

**Übergänge:**

- `analyzing` → `awaiting_path`: Analyse erfolgreich, `askPath` ist `true`.
- `analyzing` → `queued`: Analyse erfolgreich, `askPath` ist `false`. Standardordner und Name aus dem Seitentitel werden übernommen.
- `analyzing` → `error`: `analysis_failed` (auch bei Zeitüberschreitung, `analysisTimeoutSec`) oder `url_not_allowed`.
- `awaiting_path` → `queued`: Pfad gesetzt, über Dialog oder Web.
- `queued` → `downloading`: freier Slot.
- `downloading` → `validating`: yt-dlp beendet mit Exit-Code 0.
- `downloading` → `error`: `download_failed`.
- `validating` → `completed`: Prüfung bestanden.
- `validating` → `error`: `validation_failed`. Die Datei bleibt liegen.
- `validating` → `error`: `validation_timeout` nach `ffprobeTimeoutSec`. Die Datei bleibt liegen.
- Aktiver Zustand → `error` mit `interrupted`: beim Serverstart (Abschnitt 8).
- Aktiver Zustand → `cancelled`: durch Abbrechen. Teildateien bleiben erhalten.

Abbrechen ist in `validating` nicht möglich. Die Prüfung ist durch `ffprobeTimeoutSec` begrenzt.

**Retry-Regel.** Der Zielzustand richtet sich nach den vorhandenen Daten:

| Vorhanden | Zielzustand |
|---|---|
| `analysis` ist `null` | `analyzing` |
| `analysis` gesetzt, `folder` oder `filename` fehlt | `awaiting_path` |
| `folder` und `filename` gesetzt | `queued` |

Beim Retry wird `attempts` um 1 erhöht und `error` auf `null` gesetzt. Teildateien bleiben erhalten. yt-dlp setzt den Download fort, wenn der Name gleich bleibt. Eigene `.part`-Dateien zählen dabei nicht als Kollision. Nach `validation_failed` oder `validation_timeout` wird neu geladen. Die Kollisionsregel vergibt dann einen neuen Namen mit `(2)`.

## 7. Warteschlangen

- **Download-Slots:** `downloads.maxConcurrent` (Standard 2), FIFO.
- **Dialog-Slot:** genau einer, FIFO. `dialog` ist `queued`, solange der Job wartet, und `open`, solange sein Dialog läuft.
- Wird im Web ein Pfad gesetzt, während der Dialog für denselben Job offen ist, beendet Node den Dialogprozess mit seinem Prozessbaum und gibt den Slot frei. Der Web-Pfad gilt.
- **Dialog-Timeout** (`dialog.timeoutSec`): Prozess beenden, Job bleibt `awaiting_path`, Notice `dialog_timeout`.
- **Dialog-Fehler** (Absturz, ungültige Ausgabe): Job bleibt `awaiting_path`, Notice `dialog_failed`. Es gibt keinen Wechsel nach `error`.
- **Abbruch im Dialog:** Job bleibt `awaiting_path`, `dialog` wird `idle`.

## 8. Speicherung und Wiederherstellung

- **JobStore** (`data/jobs.json`): atomar schreiben. Temp-Datei im selben Ordner, `fsync`, danach `rename`. Bei `EPERM` bis zu 5 Versuche mit kurzer Pause. Schreibvorgänge laufen seriell. Gespeichert werden Zustandswechsel, Fortschritt nie.
- **PathStore** (`data/paths.json`): gleiches Verfahren. Maximal 30 Einträge.
- **LogStore** (`data/logs/<id>.log`): eine Zeile pro Ausgabe. Wird beim Entfernen des Jobs gelöscht, außer die Teildateien bleiben und `deleteFiles=false` ist gesetzt. In dem Fall bleibt das Log erhalten, damit der Verlauf nachvollziehbar ist.

**Beim Serverstart:**

- `analyzing`, `downloading`, `validating` → `error` mit `interrupted`. Bei `downloading` bleiben `.part`-Dateien erhalten.
- `queued` bleibt `queued` und wird wieder eingereiht.
- `awaiting_path` bleibt. Beim Start öffnet sich kein Dialog automatisch.
- `completed`, `error`, `cancelled` bleiben unverändert.
- Prozesse aus der vorherigen Sitzung werden nach 4.6 geprüft.
- Notice `server_restarted` mit der Anzahl der betroffenen Jobs.

Ist `jobs.json` beschädigt, wird sie nach `data/backups/jobs.corrupt-<Zeitstempel>.json` gesichert. Der Server startet mit leerer Liste und einer Notice.

## 9. Ablauf eines Jobs

1. **Anlage:** `POST /api/jobs`. Die URL-Prüfung (4.3) läuft. Der Job startet in `analyzing`.
2. **Analyse:** `yt-dlp -J --no-playlist` mit Referer und optional Cookies. Zeitgrenze `analysisTimeoutSec`. Das Ergebnis wird in `analysis` übernommen. Die Varianten-URLs werden nach 4.3 geprüft. Tonspuren aus den Audiogruppen werden übernommen.
3. **Pfad und Name:** nach den Übergängen in Abschnitt 6.
4. **Download:** yt-dlp mit
   - `-f <formatSelector>`
   - `--merge-output-format mp4`
   - `--no-overwrites`
   - `--newline`
   - `--no-playlist`
   - `-o <Ordner>\<Name>.%(ext)s`, wobei `%` im Pfad verdoppelt wird
   - optional `--referer` und `--cookies-from-browser`

   Bei HTTP 403 mit gesetztem Referer wird einmal ohne Referer wiederholt. Das steht im Log.
5. **Fortschritt:** aus Zeilen wie `[download] 45.3% of … at … ETA …`. Die Phase ergibt sich aus dem Kontext: `video`, `audio` oder `merge`.
6. **Validierung** mit `ffprobe -v error -show_streams -show_format -of json`. Zeitgrenze `ffprobeTimeoutSec`.
   - Ein Videostream zählt nur, wenn `codec_type` gleich `video` ist und `disposition.attached_pic` gleich 0 ist. Eingebettete Cover zählen nicht. Genau ein solcher Stream muss vorhanden sein.
   - Mindestens ein Audiostream.
   - `format.duration` größer als 0.
   - Die Sprache aus dem Tag `language` wird in `audioLanguage` übernommen. Fehlt sie, ist das kein Fehler.
   - Scheitert die Prüfung: `error` mit `validation_failed`. Überschreitet sie die Zeitgrenze: `error` mit `validation_timeout`. Die Datei bleibt in beiden Fällen liegen.
7. **Ergebnis:** `completed` mit `outputPath`.

## 10. REST-Routen

Alle Routen unter `/api` außer `/api/health` brauchen Token oder Same-Origin (4.2). Das Fehlerformat steht in Abschnitt 12.

| Methode | Pfad | Zweck | Erfolg |
|---|---|---|---|
| GET | `/api/health` | Status, ohne Auth | 200 `{ ok, version, contract, tools }` |
| GET | `/api/stats` | Zähler | 200 `{ version, contract, uptimeSec, jobs: { total, byState }, slots: { downloading, max }, dialog }` |
| GET | `/api/jobs` | alle Jobs, neueste zuerst | 200 `{ jobs: [...] }` |
| GET | `/api/jobs/:id` | ein Job | 200 Job |
| POST | `/api/jobs` | Auftrag anlegen (Userscript und Web) | 202 `{ id, state }` |
| POST | `/api/jobs/:id/path` | Ordner und Name setzen (nur `awaiting_path`) | 200 Job |
| POST | `/api/jobs/:id/dialog` | nativen Dialog öffnen (nur `awaiting_path`) | 202 `{ id, state, dialog }` |
| POST | `/api/jobs/:id/cancel` | abbrechen (aktive Zustände außer `validating`) | 200 Job |
| POST | `/api/jobs/:id/retry` | erneut versuchen (`error`, `cancelled`) | 202 Job |
| POST | `/api/jobs/:id/reveal` | Ordner im Explorer öffnen, Datei markiert | 204 |
| GET | `/api/jobs/:id/log?lines=200` | Log-Zeilen | 200 `{ id, total, lines }` |
| GET | `/api/jobs/:id/export` | Job und Log als JSON-Datei | 200, `Content-Disposition: attachment` |
| DELETE | `/api/jobs/:id?deleteFiles=false` | Eintrag entfernen. Mit `deleteFiles=true` zusätzlich die eigenen Teildateien (4.7) | 204 |
| GET | `/api/paths` | gespeicherte Ordner | 200 `{ paths, lastUsed }` |
| POST | `/api/paths` | Ordner hinzufügen (wird geprüft) | 201 `{ paths, lastUsed }` |
| POST | `/api/paths/select` | als zuletzt benutzt markieren | 200 `{ paths, lastUsed }` |
| DELETE | `/api/paths` | Ordner aus der Liste entfernen | 200 `{ paths, lastUsed }` |

**Anfrage `POST /api/jobs`** (Userscript mit `X-Token`, Web mit Same-Origin, gleicher Body):

```json
{
  "url": "https://…/master.m3u8?…",
  "referer": "https://seite.de/video/xyz",
  "pageTitle": "Serie S03E05",
  "filename": null,
  "options": { "askPath": true }
}
```

Das Feld `source` setzt der Server. Der Client sendet es nicht.

**Anfrage `POST /api/jobs/:id/path`:**

```json
{ "path": "C:\\Users\\<Benutzer>\\Videos", "filename": "Serie S03E05", "overwrite": false }
```

`overwrite` ist optional. Standard ist `false`.

**Anfrage `POST /api/jobs/:id/dialog`:** kein Body.

**Anfrage `POST /api/paths`:**

```json
{ "path": "D:\\VIDEOS" }
```

**Anfrage `DELETE /api/paths`:**

```json
{ "path": "D:\\VIDEOS" }
```

## 11. WebSocket (`/ws`)

Der Server sendet JSON-Nachrichten in der Form `{ "type": "…", "data": { … } }`. Der Client sendet nichts außer Pong. Befehle laufen über REST.

- `hello`: `{ version, contract }` direkt nach dem Verbindungsaufbau
- `job.created`: vollständiger Job
- `job.updated`: vollständiger Job bei jeder Zustandsänderung
- `job.progress`: `{ id, percent, phase, speed, eta }`, höchstens 4 Nachrichten pro Sekunde und Job
- `job.removed`: `{ id }`
- `paths.updated`: `{ paths, lastUsed }`
- `notice`: `{ level: "info" | "error", code, message, jobId? }`

Ping alle 30 Sekunden. Beim Verbinden holt sich das Frontend einmal `GET /api/jobs` und `GET /api/paths`. Danach kommen nur noch Ereignisse.

## 12. Fehler

Format:

```json
{ "error": { "code": "path_not_allowed", "message": "Der Ordner liegt außerhalb der erlaubten Bereiche." } }
```

Die Meldungen sind deutsch und dürfen direkt angezeigt werden.

| Code | HTTP | Bedeutung |
|---|---|---|
| `invalid_request` | 400 | Body fehlt oder ist ungültig |
| `invalid_url` | 400 | URL verletzt 4.3 a) |
| `unauthorized` | 401 | weder Token noch Same-Origin |
| `forbidden` | 403 | Host oder Origin nicht erlaubt |
| `url_not_allowed` | 403 | URL verletzt 4.3 b) bis f) |
| `path_not_allowed` | 403 | Pfad verletzt 4.4 |
| `not_found` | 404 | Job oder Pfad unbekannt |
| `bad_state` | 409 | Aktion im aktuellen Zustand nicht erlaubt |
| `payload_too_large` | 413 | Body über 16 KB |
| `tool_missing` | 503 | yt-dlp, ffmpeg, ffprobe oder Dialog nicht gefunden |
| `internal` | 500 | unerwarteter Fehler |

**Job-Fehlercodes** (in `error.code`):

- `analysis_failed` (auch nach Zeitüberschreitung)
- `url_not_allowed`
- `download_failed`
- `validation_failed`
- `validation_timeout`
- `interrupted`
- `tool_missing`

**Notice-Codes** (ohne Zustandswechsel):

- `dialog_timeout`
- `dialog_failed`
- `name_changed`
- `pid_skipped`
- `server_restarted`
- `files_skipped`

## 13. FileDialog-Vertrag

`FileDialog.exe` wird per `spawn` gestartet. Node schreibt die Eingabe als JSON auf stdin und schließt stdin. Das Ergebnis steht in der letzten nichtleeren Zeile von stdout.

Eingabe:

```json
{
  "suggestedName": "Serie S03E05.mp4",
  "type": "downloads",
  "lastPaths": ["D:/Video/Downloads"],
  "allowedRoots": ["C:/Users/<Benutzer>/Videos"],
  "locale": "de",
  "options": { "allowNewPath": true, "showCreateFolder": true }
}
```

Ausgabe bei Auswahl:

```json
{ "ok": true, "path": "C:\\Users\\<Benutzer>\\Videos", "filename": "Serie S03E05.mp4", "fullPath": "C:\\Users\\<Benutzer>\\Videos\\Serie S03E05.mp4", "msg": null }
```

Ausgabe bei Abbruch:

```json
{ "ok": false, "msg": "cancel" }
```

Node prüft das Ergebnis erneut nach 4.4 und 4.5 und erzwingt `.mp4`. Ungültige Ausgabe oder ein Absturz führen zu `dialog_failed` (Abschnitt 7). Das Projekt baut als Release für `net8.0-windows`.

## 14. Userscript (Violentmonkey)

Datei: `userscript/hls-analyzer.user.js`.

- **Konfiguration:** `SERVER_URL` (Standard `http://127.0.0.1:8081`) und `SERVER_TOKEN`.
- **Erkennung:** Master-Playlists (Text beginnt mit `#EXTM3U` und enthält `#EXT-X-STREAM-INF`) und MP4-Links.
- **Senden:** `POST /api/jobs` mit Header `X-Token`. Body: `url`, `referer` (Adresse der Seite), `pageTitle`, optional `filename` aus dem Feld im Panel, `options.askPath: true`.
- **Antworten:**
  - 202: Hinweis „In der Warteschlange“
  - 401: Token prüfen
  - 403 mit `url_not_allowed`: Hinweis mit der Meldung
  - Netzwerkfehler: URL wird in die Zwischenablage kopiert
- Keine Analyse im Userscript und keine Varianten-Buttons. Die Auswahl erfolgt in der Weboberfläche.

## 15. Alte Routen und Ereignisse

Die Tabelle beschreibt den Umbau vom Vorgängerstand (Node-Prototyp) auf Version 1.1. Bis die Umstellung abgeschlossen ist, gelten die alten Routen als entfernt.

| Alt | Verwendet in | Neu |
|---|---|---|
| `GET /stats` | StatsManager | `GET /api/stats` |
| `GET /list` (CSV) | WebSocketManager | `GET /api/jobs` |
| `POST /download` | DownloadManager | `POST /api/jobs` (Web) |
| `GET/POST/DELETE /api/savepaths`, `POST /api/savepaths/select` | FileDialogManager, PathStorage | `/api/paths`, `/api/paths/select` |
| `POST /api/downloads/:id/<aktion>` mit Body `{jobId}` | Statusmatrix | `POST /api/jobs/:id/<aktion>` ohne Body |
| `POST /send_url` | Altes Userscript | `POST /api/jobs` |

Aktionen der Statusmatrix:

- `start` → `POST /api/jobs/:id/dialog` in `awaiting_path`
- `cancel` → `POST /api/jobs/:id/cancel`
- `retry` → `POST /api/jobs/:id/retry`
- `delete` → `DELETE /api/jobs/:id`, mit `deleteFiles` nach Wahl des Benutzers
- `open_folder` → `POST /api/jobs/:id/reveal`
- `show_log` → `GET /api/jobs/:id/log` (Anzeige)
- `download_log` → `GET /api/jobs/:id/export` (JSON-Datei)
- `inspect_segments` → Anzeige von `analysis`
- `new_url` → Schaltfläche „Neuer Auftrag“ mit `POST /api/jobs`
- `pause`, `resume`, `force_resume` entfallen

WebSocket alt → neu: `connected` → `hello`, `new_url` → `job.created`, `url_updated` und `download_progress` → `job.updated` und `job.progress`.

## 16. Fixtures für das Frontend

Das Frontend wird gegen Fixtures entwickelt, bevor das Backend fertig ist. Sie liegen unter `public/fixtures/` und sind Teil des Vertrags.

Pflichtdateien:

- `jobs-all-states.json`: je Zustand (`analyzing`, `awaiting_path`, `queued`, `downloading`, `validating`, `completed`, `error`, `cancelled`) mindestens ein Job. Die Jobs decken alle drei Werte von `dialog` ab (`idle`, `queued`, `open`).
- `jobs-errors.json`: je ein Job mit jedem Job-Fehlercode aus Abschnitt 12.
- `paths.json`: Liste mit zwei bis drei Ordnern und `lastUsed`.
- `stats.json`: Beispielantwort von `GET /api/stats`.
- `notices.json`: je ein Beispiel für jeden Notice-Code.
- `progress-sequence.json`: Fortschrittsereignisse mit den Phasen `video`, `audio`, `merge` und `validate`.
- `log-sample.json`: Beispielantwort von `GET /api/jobs/:id/log`.

## 17. Offene Punkte und Restrisiken

Diese Punkte sind bekannt und akzeptiert, sofern nichts anderes beschlossen wird.

- **DNS-Rebinding:** Die Adresse kann zwischen Prüfung und Download wechseln. Das Risiko wird für einen Einzelbenutzer auf dem eigenen Rechner akzeptiert.
- **Segment-URLs:** Die Segmente in Medienplaylists prüft yt-dlp, nicht Node.
- **Junctions:** Ob `lstat` Junctions als Symlink meldet, ist unter Windows zu testen. Bis dahin gilt die Prüfung als unvollständig.
- **PID-Prüfung:** Die Abfrage über `Get-CimInstance` ist zu testen, insbesondere die Ermittlung von `ExecutablePath` und `CreationDate` bei Prozessen ohne Berechtigung.
- **FileDialog:** Testen, ob das Fenster im Vordergrund erscheint, wenn der Server im Hintergrund läuft, und ob die Ausgabe bei umgeleitetem stdout vollständig ankommt.
- **Umlaute:** Testen, ob die Ausgabe des FileDialog bei Umlauten im Pfad korrekt ankommt.
- **Analyse mit Cookies:** Der Browser-Cookie-Export ist für geschützte Quellen vorgesehen. Die Zuverlässigkeit hängt vom Browser ab und wird nicht garantiert.
- **Prozessidentität und Pfadprüfung:** Die Regeln in 4.4 und 4.6 sind Spezifikation. Ob sie unter Windows wirken, zeigen erst die Tests in Abschnitt 19.

## 18. Änderungsverlauf

**Version 1.0 → 1.1**

- Zustand `validating` mit Übergängen.
- `logTail` entfällt. Logs liegen in `data/logs/<id>.log` und sind über `GET /api/jobs/:id/log` abrufbar.
- `GET /api/jobs/:id/export` für den JSON-Export. `show_log` und `download_log` sind getrennt.
- `DELETE /api/jobs/:id?deleteFiles=…` mit den Regeln aus 4.7.
- `POST /api/jobs` ist auch für das Web-Frontend erreichbar (Same-Origin).
- Authentifizierung: Token oder Same-Origin für alle `/api`-Routen außer Health.
- URL-Sicherheit (4.3) mit DNS-Prüfung, Weiterleitungsprüfung und Ports.
- Prozessprüfung über Programmdatei, Startzeit und Kommandozeile (4.6).
- Konfiguration: `allowPrivateNetworks`, `allowCustomPorts`, `ffprobePath`.
- `error` im Job ist `{ code, message }` oder `null`.
- `source` setzt der Server.
- Retry-Regel nach Vorhandensein von Analyse, Ordner und Name (6).
- Dialog-Queue mit einem Slot und klarer Behandlung von Timeout, Fehler und Abbruch (7).

**Ergänzungen vor der Freigabe (ebenfalls 1.1)**

- Zeitgrenzen: `analysisTimeoutSec` und `ffprobeTimeoutSec`, neuer Job-Fehlercode `validation_timeout`.
- `attached_pic` wird bei der Videoprüfung ausgeschlossen (9).
- Löschen von Teildateien nur bei ausdrücklicher Entscheidung, nur für eindeutig zugeordnete Dateien, nie für die fertige MP4, mit erneuter Prüfung vor dem Löschen (4.7).
- Notice `files_skipped` ist als informativer Code hinzugekommen.
- Die Frontend-Fixtures sind als Pflichtbestandteil in Abschnitt 16 festgehalten.

**Korrekturen vor der Freigabe (bleiben in 1.1)**

- Prozessregeln präzisiert (4.6): Tabelle der erlaubten Programme, Beendigung während der Sitzung über das Child-Objekt, Prüfung nach Neustart über Programmpfad, Startzeit (±2 s) und jobeigenen Marker. Ausschlüsse für `explorer.exe` und `FileDialog.exe`.
- Migration der Konfiguration von `server/config.json` nach `server/config/config.json` festgelegt (3).
- UNC-Pfade nur mit ausdrücklichem Eintrag in `allowedRoots` (4.4).
- Testpflicht vor der Freigabe ergänzt (19).

## 19. Testpflicht vor der Freigabe

Der Vertrag beschreibt das Sollverhalten. Ob es unter Windows 11 gilt, zeigen Tests. Jeder Bereich gilt erst als freigegeben, wenn seine Testfälle bestanden sind. Die Testfälle sind Teil der Abnahme der Meilensteine. Die konkreten Testfälle legen wir in Meilenstein M1 an.

- **URL-Prüfung (4.3):** Loopback, private und Link-Local-Adressen über IPv4 und IPv6, IPv4-abgebildete IPv6-Adressen, DNS-Namen mit privaten Zieladressen, Weiterleitungen auf interne Adressen, mehr als fünf Weiterleitungen, Ports 80, 443 und andere, Zugangsdaten in der URL, Steuerzeichen, übergroße URLs.
- **Pfadprüfung (4.4):** Umlaute, Leerzeichen, Groß-/Kleinschreibung, `..`, 8.3-Kurzformen, Symlinks, Junctions, Laufwerksbuchstaben, UNC-Pfade, nicht vorhandene Unterordner, ein Ordner, der während der Prüfung ersetzt wird.
- **Dateinamen (4.5):** reservierte Namen, Steuerzeichen, Länge, nur Leerzeichen, Kollision mit `.part`-Dateien und Zwischenständen, Namenswahl bei zwei Jobs mit gleichem Ziel.
- **Prozesse (4.6):** Neustart mit noch laufendem yt-dlp und ffmpeg, PID mit anderer Startzeit, fremder Prozess mit gleicher PID nach Neustart, Abbruch während ffmpeg, Dialogprozess nach Neustart.
- **Warteschlangen (7):** zwei Aufträge gleichzeitig für den Dialog, Pfad über das Web während des offenen Dialogs, Dialog-Timeout, Dialog-Absturz.
- **Speicherung (8):** Absturz während des Schreibens, beschädigte `jobs.json`, gesperrte Datei (`EPERM`), fehlende alte Konfiguration bei Migration.
- **Löschen (4.7):** Versuch, die fertige MP4 oder eine fremde Datei zu löschen. Löschen nach Verschieben der Datei durch den Benutzer.
- **Validierung (9):** Datei mit eingebettetem Cover, Datei ohne Tonspur, Datei mit fehlerhafter Dauer, ffprobe, das nicht antwortet.

