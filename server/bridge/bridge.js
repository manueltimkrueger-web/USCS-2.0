// server/bridge/bridge.js
// Brücke zwischen Userscript, Weboberfläche und yt-dlp. Bindet die Vertrag-1.1-Routen
// (Teilmenge) unter /api an den bestehenden Express-Server.
//
// Bewusst NICHT enthalten (Meilensteine M4/M5): Dialog, Pfadwahl, Analyse mit yt-dlp -J,
// ffprobe-Prüfung, Retry, Weiterleitungsprüfung, Löschen von Teildateien, WebSocket.
// Der Zielordner kommt aus der Konfiguration. options.askPath wird ignoriert.

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { ApiError, sendError } = require('./errors');
const { checkUrl } = require('./url-guard');
const { JobStore, writeAtomic } = require('./job-store');
const { buildArgs, parseLine, startYtDlp, killTree, probeTool } = require('./ytdlp-runner');

const VERSION = '2.0.0-bridge';
const CONTRACT = '1.1-bridge';
const PLACEHOLDER_TOKEN = 'WIRD-BEIM-ERSTEN-START-ERZEUGT';
const DEFAULT_FORMAT = "bv*+ba[language~='^(de|deu|ger)']/bv*+ba/b";
const MAX_BODY_BYTES = 16 * 1024;
const RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
const ACTIVE_STATES = new Set(['analyzing', 'awaiting_path', 'queued', 'downloading', 'validating']);
const TAKING_STATES = new Set(['downloading', 'validating']);

function nowIso() {
    return new Date().toISOString();
}

function stamp() {
    return nowIso().replace(/[:.]/g, '-').slice(0, 19);
}

function sanitizeFilename(input) {
    let name = String(input || '').trim();
    name = name.replace(/\.mp4$/i, '');
    name = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
    name = name.replace(/[. ]+$/g, '').trim().slice(0, 120).trim();
    if (!name) name = 'film-' + stamp();
    if (RESERVED_NAME.test(name)) name = '_' + name;
    return name;
}

function safeEqual(a, b) {
    const ba = Buffer.from(String(a));
    const bb = Buffer.from(String(b));
    return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

// Löst den nächsten existierenden Vorfahren auf und hängt den nicht existierenden Rest an.
function realPathOf(target) {
    let existing = path.resolve(target);
    const rest = [];
    while (!fs.existsSync(existing)) {
        rest.unshift(path.basename(existing));
        const parent = path.dirname(existing);
        if (parent === existing) break;
        existing = parent;
    }
    return path.join(fs.realpathSync.native(existing), ...rest);
}

function isInside(child, root) {
    const c = child.toLowerCase();
    const r = root.toLowerCase().replace(/[\\/]+$/, '');
    return c === r || c.startsWith(r + path.sep);
}

function checkFolderAllowed(folder, roots) {
    if (typeof folder !== 'string' || !path.isAbsolute(folder)) {
        throw new ApiError(403, 'path_not_allowed', 'Der Zielordner muss ein absoluter Pfad sein.');
    }
    const real = realPathOf(folder);
    const allowed = roots.some(root => isInside(real, realPathOf(root)));
    if (!allowed) {
        throw new ApiError(403, 'path_not_allowed', 'Der Ordner liegt außerhalb der erlaubten Bereiche.');
    }
    return real;
}

// Ordner prüfen, anlegen und nach dem Anlegen erneut prüfen (Abschnitt 4.4).
function ensureFolder(folder, roots) {
    checkFolderAllowed(folder, roots);
    fs.mkdirSync(folder, { recursive: true });
    return checkFolderAllowed(folder, roots);
}

function fileIsPresent(file) {
    try {
        return fs.statSync(file).size > 0;
    } catch {
        return false;
    }
}

// Liste aus der Konfiguration. Der ConfigManager verschmilzt Arrays mit Standardwerten zu Objekten
// mit Zahlenschlüsseln, deshalb wird das hier wieder in eine Liste zurückgeführt.
function toList(value) {
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') return Object.values(value);
    if (typeof value === 'string' && value) return [value];
    return [];
}

function readConfig(configManager) {
    const get = (key, fallback) => {
        const value = configManager.get(key);
        return value === undefined || value === null || value === '' ? fallback : value;
    };
    return {
        port: Number(get('server.port', 8081)),
        allowedRoots: toList(get('security.allowedRoots', [])).filter(Boolean),
        allowedOrigins: toList(get('security.allowedOrigins', [])).filter(o => o && o !== '*'),
        allowPrivateNetworks: Boolean(get('security.allowPrivateNetworks', false)),
        allowCustomPorts: Boolean(get('security.allowCustomPorts', false)),
        defaultFolder: get('downloads.defaultFolder', ''),
        formatSelector: get('downloads.formatSelector', DEFAULT_FORMAT),
        cookiesBrowser: get('downloads.cookiesBrowser', ''),
        ytDlpPath: get('downloads.ytDlpPath', 'yt-dlp'),
        maxConcurrent: Math.max(1, Number(get('downloads.maxConcurrent', 2)) || 2)
    };
}

// Erzeugt einen Token, falls keiner gesetzt ist, und schreibt ihn in config.json.
function ensureToken(configManager) {
    const current = configManager.get('security.apiToken');
    if (current && current !== PLACEHOLDER_TOKEN) return current;

    const token = crypto.randomBytes(24).toString('base64url');
    const file = configManager.configPath;
    const raw = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    raw.security = { ...(raw.security || {}), apiToken: token };
    writeAtomic(file, JSON.stringify(raw, null, 2));

    console.log('🔑 Neuer API-Token erzeugt. Im Userscript als SERVER_TOKEN eintragen:');
    console.log(`   ${token}`);
    return token;
}

// Startet die Brücke. Fehler bleiben hier, damit der übrige Server weiterläuft.
function mountBridge(app, configManager) {
    try {
        return startBridge(app, configManager);
    } catch (err) {
        console.error('[Brücke] Nicht gestartet, der übrige Server läuft weiter:', err.message);
        return null;
    }
}

function startBridge(app, configManager) {
    const cfg = readConfig(configManager);

    if (cfg.allowedRoots.length === 0 || !cfg.defaultFolder) {
        console.warn('[Brücke] Nicht gestartet: security.allowedRoots und downloads.defaultFolder fehlen in config.json.');
        return null;
    }

    cfg.token = ensureToken(configManager);

    const dataDir = path.resolve(configManager.dataPath || path.join(__dirname, '..', '..', 'data'));
    const store = new JobStore(dataDir);
    store.load();

    const queue = [];          // IDs wartender Jobs
    const running = new Set(); // IDs laufender Jobs
    const active = new Map();  // ID -> { child, cancelled }
    const startedAt = Date.now();
    const ytdlpVersion = probeTool(cfg.ytDlpPath);

    if (!ytdlpVersion) {
        console.warn(`[Brücke] yt-dlp nicht gefunden (${cfg.ytDlpPath}). Downloads schlagen fehl, bis es im PATH liegt.`);
    }

    // Aufträge aus der letzten Sitzung: laufende werden unterbrochen, wartende eingereiht
    for (const job of store.list()) {
        if (['analyzing', 'downloading', 'validating'].includes(job.state)) {
            store.update(job.id, {
                state: 'error',
                error: { code: 'interrupted', message: 'Der Server wurde während des Downloads beendet. Teildateien bleiben erhalten.' },
                finishedAt: nowIso()
            }, { persist: false });
        }
        if (job.state === 'queued') queue.push(job.id);
    }
    store.save();

    function newId() {
        let id;
        do {
            id = crypto.randomBytes(4).toString('hex');
        } while (store.get(id));
        return id;
    }

    // Prüft, ob ein Name auf der Festplatte oder bei einem laufenden Job belegt ist.
    function isNameTaken(folder, name, selfId) {
        const lower = name.toLowerCase();
        let entries = [];
        try {
            entries = fs.readdirSync(folder);
        } catch {
            entries = [];
        }
        const onDisk = entries.some(entry => {
            const l = entry.toLowerCase();
            return l === `${lower}.mp4` || l === `${lower}.mp4.part` || l.startsWith(`${lower}.f`);
        });
        if (onDisk) return true;
        return store.list().some(j => j.id !== selfId && TAKING_STATES.has(j.state) &&
            j.folder && j.folder.toLowerCase() === folder.toLowerCase() &&
            j.filename && j.filename.toLowerCase() === lower);
    }

    function resolveName(folder, base, selfId) {
        let candidate = base;
        let n = 1;
        while (isNameTaken(folder, candidate, selfId)) {
            n += 1;
            candidate = `${base} (${n})`;
        }
        return candidate;
    }

    function update(id, patch, opts) {
        return store.update(id, patch, opts);
    }

    function pump() {
        while (running.size < cfg.maxConcurrent && queue.length > 0) {
            const id = queue.shift();
            const job = store.get(id);
            if (!job || job.state !== 'queued') continue;
            running.add(id);
            runJob(id)
                .catch(err => console.error('[Brücke] Unerwarteter Fehler:', err))
                .finally(() => {
                    running.delete(id);
                    pump();
                });
        }
    }

    // Führt einen yt-dlp-Lauf aus und liefert Ergebnis und Flags.
    function attempt(id, referer) {
        const job = store.get(id);
        const args = buildArgs({
            url: job.url,
            referer,
            outBase: path.join(job.folder, job.filename),
            formatSelector: cfg.formatSelector,
            cookiesBrowser: cfg.cookiesBrowser
        });
        const state = { destinations: 0, lastError: '' };
        store.appendLog(id, `yt-dlp ${args.join(' ')}`);

        const handle = startYtDlp({
            ytDlpPath: cfg.ytDlpPath,
            args,
            onLine: (line) => {
                store.appendLog(id, line);
                if (line.includes('ERROR:')) state.lastError = line;
                const patch = parseLine(line, state);
                if (Object.keys(patch).length > 0) {
                    const current = store.get(id);
                    if (current) {
                        store.update(id, { progress: { ...current.progress, ...patch } }, { persist: false });
                    }
                }
            }
        });

        const entry = { child: handle.child, cancelled: false };
        active.set(id, entry);

        return handle.done.then(
            ({ code, forbidden }) => {
                active.delete(id);
                return { code, forbidden, cancelled: entry.cancelled, lastError: state.lastError };
            },
            (err) => {
                active.delete(id);
                throw err;
            }
        );
    }

    async function runJob(id) {
        const job = store.get(id);
        if (!job) return;
        try {
            const name = resolveName(job.folder, job.filename, id);
            if (name !== job.filename) {
                store.appendLog(id, `Name war belegt, gespeichert wird als "${name}".`);
            }
            update(id, {
                state: 'downloading',
                filename: name,
                outputPath: path.join(job.folder, `${name}.mp4`),
                startedAt: nowIso(),
                error: null,
                progress: { percent: null, phase: 'video', speed: null, eta: null }
            });

            let result = await attempt(id, job.referer);
            if (result.code !== 0 && result.forbidden && job.referer && !result.cancelled) {
                store.appendLog(id, '--- 403 mit Referer, zweiter Versuch ohne Referer ---');
                result = await attempt(id, null);
            }

            const finishedAt = nowIso();
            const current = store.get(id);
            if (result.cancelled) {
                update(id, { state: 'cancelled', finishedAt });
            } else if (result.code === 0 && fileIsPresent(current.outputPath)) {
                update(id, {
                    state: 'completed',
                    finishedAt,
                    progress: { percent: 100, phase: null, speed: null, eta: null }
                });
            } else {
                update(id, {
                    state: 'error',
                    finishedAt,
                    error: {
                        code: 'download_failed',
                        message: result.lastError || `yt-dlp beendet mit Code ${result.code}.`
                    }
                });
            }
        } catch (err) {
            const toolMissing = err && err.code === 'ENOENT';
            store.appendLog(id, `Fehler: ${err && err.message ? err.message : err}`);
            update(id, {
                state: 'error',
                finishedAt: nowIso(),
                error: toolMissing
                    ? { code: 'tool_missing', message: 'yt-dlp wurde nicht gefunden. Ist es im PATH?' }
                    : { code: 'download_failed', message: String(err && err.message ? err.message : err) }
            });
        }
    }

    function requireJob(id) {
        const job = store.get(id);
        if (!job) throw new ApiError(404, 'not_found', 'Der Auftrag existiert nicht.');
        return job;
    }

    function authorize(req) {
        const token = req.get('X-Token');
        if (token) {
            if (safeEqual(token, cfg.token)) return 'userscript';
            throw new ApiError(401, 'unauthorized', 'Token stimmt nicht.');
        }
        const origin = req.get('Origin');
        if (origin) {
            if (cfg.allowedOrigins.includes(origin)) return 'web';
            throw new ApiError(403, 'forbidden', 'Herkunft nicht erlaubt.');
        }
        const site = req.get('Sec-Fetch-Site');
        if (site === 'same-origin' || site === 'none') return 'web';
        throw new ApiError(401, 'unauthorized', 'Weder Token noch lokale Herkunft.');
    }

    async function createJob(req, res) {
        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new ApiError(400, 'invalid_request', 'Der Auftrag ist ungültig.');
        }

        const url = await checkUrl(body.url, cfg);

        if (body.referer !== undefined && body.referer !== null) {
            let ok = typeof body.referer === 'string' && body.referer.length <= MAX_BODY_BYTES;
            if (ok) {
                try {
                    const r = new URL(body.referer);
                    ok = r.protocol === 'http:' || r.protocol === 'https:';
                } catch {
                    ok = false;
                }
            }
            if (!ok) throw new ApiError(400, 'invalid_url', 'Der Referer ist ungültig.');
        }

        const pageTitle = typeof body.pageTitle === 'string'
            ? body.pageTitle.replace(/[\x00-\x1f]/g, '').slice(0, 300)
            : null;
        const filename = sanitizeFilename(body.filename || pageTitle || '');
        const folder = cfg.defaultFolder;
        ensureFolder(folder, cfg.allowedRoots);

        const id = newId();
        const source = req.source;
        const job = store.add({
            id,
            state: 'queued',
            dialog: 'idle',
            type: url.includes('.m3u8') ? 'hls' : 'mp4',
            source,
            url,
            referer: body.referer || null,
            pageTitle,
            filename,
            folder,
            outputPath: null,
            audioLanguage: null,
            options: { askPath: body.options?.askPath !== false, overwrite: false },
            analysis: null,
            progress: { percent: null, phase: null, speed: null, eta: null },
            attempts: 0,
            error: null,
            createdAt: nowIso(),
            startedAt: null,
            finishedAt: null,
            updatedAt: nowIso()
        });

        store.appendLog(id, `Auftrag angelegt (${source}). Ziel: ${path.join(folder, filename)}.mp4`);
        queue.push(id);
        pump();

        res.status(202).json({ id: job.id, state: store.get(id).state });
    }

    function cancelJob(id) {
        const job = requireJob(id);
        if (job.state === 'queued') {
            const index = queue.indexOf(id);
            if (index >= 0) queue.splice(index, 1);
            update(id, { state: 'cancelled', finishedAt: nowIso() });
        } else if (job.state === 'downloading') {
            const entry = active.get(id);
            if (entry) {
                entry.cancelled = true;
                killTree(entry.child.pid);
            }
        } else {
            throw new ApiError(409, 'bad_state', 'Dieser Auftrag lässt sich in seinem Zustand nicht abbrechen.');
        }
        return store.get(id);
    }

    const router = express.Router();
    const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

    // Host-Prüfung (Abschnitt 4.1)
    const allowedHosts = new Set([`127.0.0.1:${cfg.port}`, `localhost:${cfg.port}`]);
    router.use((req, res, next) => {
        if (!allowedHosts.has(req.headers.host)) {
            return sendError(res, 403, 'forbidden', 'Ungültiger Host.');
        }
        next();
    });

    // Größenlimit (Abschnitt 4.1)
    router.use((req, res, next) => {
        if (Number(req.headers['content-length'] || 0) > MAX_BODY_BYTES) {
            return sendError(res, 413, 'payload_too_large', 'Der Auftrag ist zu groß.');
        }
        next();
    });

    router.get('/health', (req, res) => {
        res.json({
            ok: true,
            version: VERSION,
            contract: CONTRACT,
            tools: { ytdlp: ytdlpVersion ? 'ok' : 'fehlt' }
        });
    });

    // Authentifizierung (Abschnitt 4.2)
    router.use((req, res, next) => {
        if (req.path === '/health') return next();
        try {
            req.source = authorize(req);
            next();
        } catch (err) {
            sendError(res, err.status || 401, err.code || 'unauthorized', err.message);
        }
    });

    router.get('/stats', (req, res) => {
        const list = store.list();
        const byState = {};
        for (const job of list) byState[job.state] = (byState[job.state] || 0) + 1;
        res.json({
            version: VERSION,
            contract: CONTRACT,
            uptimeSec: Math.round((Date.now() - startedAt) / 1000),
            jobs: { total: list.length, byState },
            slots: { downloading: running.size, max: cfg.maxConcurrent },
            dialog: { state: 'idle', queueLength: 0 }
        });
    });

    router.get('/jobs', (req, res) => {
        res.json({ jobs: store.list() });
    });

    router.get('/jobs/:id', (req, res) => {
        res.json(requireJob(req.params.id));
    });

    router.post('/jobs', wrap(createJob));

    router.post('/jobs/:id/cancel', (req, res) => {
        res.json(cancelJob(req.params.id));
    });

    router.get('/jobs/:id/log', (req, res) => {
        const job = requireJob(req.params.id);
        const lines = Math.min(Math.max(parseInt(req.query.lines, 10) || 200, 1), 2000);
        res.json({ id: job.id, ...store.readLog(job.id, lines) });
    });

    router.get('/jobs/:id/export', (req, res) => {
        const job = requireJob(req.params.id);
        res.setHeader('Content-Disposition', `attachment; filename="job-${job.id}.json"`);
        res.json({ job, log: store.readLog(job.id, 2000).lines });
    });

    router.delete('/jobs/:id', (req, res) => {
        const job = requireJob(req.params.id);
        if (req.query.deleteFiles === 'true') {
            throw new ApiError(400, 'invalid_request', 'Das Löschen von Dateien ist in der Brücke noch nicht verfügbar.');
        }
        if (ACTIVE_STATES.has(job.state)) {
            throw new ApiError(409, 'bad_state', 'Ein laufender Auftrag kann nicht entfernt werden.');
        }
        store.remove(job.id);
        res.status(204).end();
    });

    // Unbekannte Routen unter /api werden nicht abgefangen, damit bestehende Routen des alten Servers
    // (z. B. /api/savepaths) weiter funktionieren.

    router.use((err, req, res, next) => {
        if (err instanceof ApiError) return sendError(res, err.status, err.code, err.message);
        if (err && err.type === 'entity.too.large') {
            return sendError(res, 413, 'payload_too_large', 'Der Auftrag ist zu groß.');
        }
        console.error('[Brücke] Fehler:', err);
        return sendError(res, 500, 'internal', 'Interner Fehler.');
    });

    app.use('/api', router);

    // Laufende yt-dlp-Prozesse beim Beenden der Sitzung mit beenden
    process.once('exit', () => {
        for (const entry of active.values()) killTree(entry.child.pid, { sync: true });
    });

    console.log(`✅ Brücke aktiv unter /api (Vertrag ${CONTRACT}). Zielordner: ${cfg.defaultFolder}`);
    return { store, cfg };
}

module.exports = { mountBridge, sanitizeFilename };
