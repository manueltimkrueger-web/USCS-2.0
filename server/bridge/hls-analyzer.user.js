// ==UserScript==
// @name         M3U8 + MP4 Sniffer – HLS Analyzer (v2.3)
// @namespace    http://tampermonkey.net/
// @version      2.3
// @description  Erkennt Master-Playlists und MP4-Links und sendet sie an den USCS-Server (Vertrag 1.1).
// @author       M. + Grok
// @match        *://*/*
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @connect      localhost
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    // ---------- Konfiguration ----------
    const SERVER_URL = 'http://127.0.0.1:8081';
    const SERVER_TOKEN = 'Rf0lJpRz2X838kSXNlCkUgusM8DO22tC';  // identisch mit security.apiToken in config.json (ab Meilenstein M1)
    const CONTRACT = '1.1';

    const LAUNCHER_ID = 'hls-analyzer-launcher';
    const PANEL_ID = 'hls-analyzer-panel';
    const isTopFrame = (() => { try { return window.top === window.self; } catch { return false; } })();

    const masters = [];           // gefundene Master-Playlists
    const processed = new Set();  // bereits geprüfte URLs (ohne Query)

    // ---------- Helpers ----------
    function el(tag, styles, text) {
        const node = document.createElement(tag);
        if (styles) Object.assign(node.style, styles);
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function formatDuration(seconds) {
        if (!seconds && seconds !== 0) return '…';
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
        const s = Math.floor(seconds % 60).toString().padStart(2, '0');
        return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
    }

    function formatFileSize(bytes) {
        if (!bytes) return '';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        if (bytes < 1024 ** 3) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
        return (bytes / 1024 ** 3).toFixed(1) + ' GB';
    }

    function keyOf(url) {
        return url.split('#')[0].split('?')[0];
    }

    function hostOf(url) {
        try { return new URL(url).hostname; } catch { return url; }
    }

    function resolveUrl(uri, base) {
        try { return new URL(uri, base).href; } catch { return uri; }
    }

    function parseAttributes(line) {
        const attrs = {};
        const regex = /([A-Z0-9-]+)=("([^"]*)"|([^,]*))/gi;
        let match;
        while ((match = regex.exec(line)) !== null) {
            attrs[match[1].toUpperCase()] = match[3] !== undefined ? match[3] : match[4];
        }
        return attrs;
    }

    function suggestName(m) {
        const raw = (m.pageTitle || '').trim() || hostOf(m.url);
        return raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120) || 'film';
    }

    function copyText(text) {
        if (!text) return;
        if (typeof GM_setClipboard === 'function') {
            GM_setClipboard(text, 'text');
        } else if (navigator.clipboard) {
            navigator.clipboard.writeText(text).catch(() => {});
        }
    }

    function flash(btn, msg) {
        const old = btn.textContent;
        btn.textContent = '✔️ ' + msg;
        setTimeout(() => { btn.textContent = old; }, 1400);
    }

    function makeButton(text, bg, onClick) {
        const btn = el('button', {
            display: 'block', width: '100%', margin: '3px 0', padding: '6px 8px',
            textAlign: 'left', cursor: 'pointer', border: 'none', borderRadius: '5px',
            background: bg, color: '#fff', fontSize: '12px', fontFamily: 'inherit',
            boxSizing: 'border-box', wordBreak: 'break-all'
        }, text);
        btn.onclick = onClick;
        return btn;
    }

    function divider() {
        return el('hr', { border: 'none', borderTop: '1px solid #444', margin: '8px 0' });
    }

    // ---------- Server (Vertrag 1.1) ----------
    // Liefert { status, json }. Verbindungsfehler werden als Fehler mit offline = true geworfen.
    function serverRequest(method, path, body) {
        return new Promise((resolve, reject) => {
            const fail = (msg) => {
                const err = new Error(msg);
                err.offline = true;
                reject(err);
            };
            if (typeof GM_xmlhttpRequest !== 'function') return fail('GM_xmlhttpRequest fehlt');
            GM_xmlhttpRequest({
                method,
                url: SERVER_URL + path,
                headers: { 'Content-Type': 'application/json', 'X-Token': SERVER_TOKEN },
                data: body ? JSON.stringify(body) : undefined,
                timeout: 5000,
                onload: r => {
                    let json = null;
                    try { json = JSON.parse(r.responseText); } catch { /* keine JSON-Antwort */ }
                    resolve({ status: r.status, json });
                },
                ontimeout: () => fail('Server antwortet nicht'),
                onerror: () => fail('Server nicht erreichbar')
            });
        });
    }

    // Prüft Erreichbarkeit und Vertragsversion über GET /api/health.
    async function checkServer() {
        try {
            const r = await serverRequest('GET', '/api/health');
            if (r.status === 200 && r.json && r.json.ok) {
                return r.json.contract === CONTRACT
                    ? { state: 'online' }
                    : { state: 'mismatch', contract: r.json.contract };
            }
            return { state: 'no-contract' };   // Server läuft, kennt /api/health aber nicht
        } catch {
            return { state: 'offline' };
        }
    }

    // Legt einen Auftrag an: POST /api/jobs (Vertrag 1.1, Abschnitt 14).
    async function sendToServer(master, filename) {
        const r = await serverRequest('POST', '/api/jobs', {
            url: master.url,
            referer: master.pageUrl,
            pageTitle: master.pageTitle,
            filename: filename || null,
            options: { askPath: true }
        });
        if (r.status === 202 && r.json) return r.json;   // { id, state }

        const err = (r.json && r.json.error) || {};
        const e = new Error(err.message || ('Server-Fehler ' + r.status));
        e.status = r.status;
        e.code = err.code || null;
        throw e;
    }

    // ---------- Netzwerk ----------
    async function fetchText(url) {
        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return await res.text();
        } catch (err) {
            // Fallback über den Userscript-Manager (umgeht CORS-Probleme)
            if (typeof GM_xmlhttpRequest !== 'function') throw err;
            return new Promise((resolve, reject) => {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url,
                    onload: r => (r.status >= 200 && r.status < 300)
                        ? resolve(r.responseText)
                        : reject(new Error('HTTP ' + r.status)),
                    onerror: () => reject(err)
                });
            });
        }
    }

    // ---------- Erkennung über Performance-Einträge (ohne Hooks) ----------
    function isCandidate(entry) {
        if (/\.m3u8(\?|#|$)/i.test(entry.name)) return true;
        return /master|manifest/i.test(entry.name) &&
            ['xmlhttprequest', 'fetch', 'other'].includes(entry.initiatorType);
    }

    function isMasterText(text) {
        return text.trimStart().startsWith('#EXTM3U') && text.includes('#EXT-X-STREAM-INF');
    }

    function considerEntries(entries) {
        for (const entry of entries) {
            if (!isCandidate(entry)) continue;
            const key = keyOf(entry.name);
            if (processed.has(key)) continue;
            processed.add(key);
            checkManifest(entry.name, key);
        }
    }

    async function checkManifest(url, key) {
        try {
            const text = await fetchText(url);
            if (!isMasterText(text)) return;
            if (masters.some(m => keyOf(m.url) === key)) return;
            masters.push(await buildMaster(url, text));
            onMasterFound();
        } catch (err) {
            processed.delete(key); // beim nächsten "Erneut prüfen" nochmal versuchen
            console.warn('[HLS Analyzer] Prüfung fehlgeschlagen:', url, err);
        }
    }

    function startObserver() {
        if (typeof PerformanceObserver !== 'function') return;
        try {
            new PerformanceObserver(list => considerEntries(list.getEntries()))
                .observe({ type: 'resource', buffered: true });
        } catch (err) {
            console.warn('[HLS Analyzer] PerformanceObserver nicht verfügbar:', err);
        }
    }

    // ---------- Master- und Media-Playlists (Anzeige) ----------
    function parseMaster(text, baseUrl) {
        const lines = text.split(/\r?\n/).map(l => l.trim());
        const groups = {};
        const streams = [];

        lines.forEach((line, i) => {
            if (line.startsWith('#EXT-X-MEDIA:')) {
                const a = parseAttributes(line);
                if (!a['GROUP-ID']) return;
                (groups[a['GROUP-ID']] = groups[a['GROUP-ID']] || []).push({
                    type: (a.TYPE || '').toUpperCase(),
                    name: a.NAME || '',
                    language: a.LANGUAGE || '',
                    channels: a.CHANNELS || '',
                    isDefault: a.DEFAULT === 'YES',
                    uri: a.URI ? resolveUrl(a.URI, baseUrl) : null
                });
            } else if (line.startsWith('#EXT-X-STREAM-INF:')) {
                const uriLine = lines.slice(i + 1).find(l => l && !l.startsWith('#'));
                if (!uriLine) return;
                const a = parseAttributes(line);
                const height = parseInt((a.RESOLUTION || '').split('x')[1], 10) || 0;
                const codecs = (a.CODECS || '').toLowerCase().split(',').map(c => c.trim());
                streams.push({
                    resolution: a.RESOLUTION || 'n/a',
                    height,
                    bandwidth: parseInt(a.BANDWIDTH || '0', 10),
                    avgBandwidth: parseInt(a['AVERAGE-BANDWIDTH'] || '0', 10),
                    videoCodec: codecs.find(c => /^(avc|hvc|hev|dvh|vp0?9|av01)/.test(c)) || '',
                    audioCodec: codecs.find(c => /^(mp4a|ac-3|ec-3|opus|flac)/.test(c)) || '',
                    audioGroup: a.AUDIO || null,
                    uri: resolveUrl(uriLine, baseUrl),
                    audioRenditions: [],
                    duration: null,
                    estimatedSize: null,
                    isFmp4: null,
                    segmentExt: null
                });
            }
        });
        return { groups, streams };
    }

    async function analyzeMediaPlaylist(url) {
        processed.add(keyOf(url)); // der Scanner soll diese Playlist nicht selbst erneut prüfen
        try {
            const text = await fetchText(url);
            let duration = 0, hasMap = false, segmentExt = null;
            for (const raw of text.split(/\r?\n/)) {
                const line = raw.trim();
                if (line.startsWith('#EXTINF:')) {
                    const d = parseFloat(line.slice(8));
                    if (!isNaN(d)) duration += d;
                } else if (line.startsWith('#EXT-X-MAP:')) {
                    hasMap = true;
                } else if (line && !line.startsWith('#')) {
                    const ext = line.split('?')[0].split('.').pop().toLowerCase();
                    if (['m4s', 'mp4', 'ts', 'aac', 'm4a'].includes(ext)) segmentExt = ext;
                }
            }
            const isFmp4 = hasMap || segmentExt === 'm4s' || segmentExt === 'mp4';
            return { duration, isFmp4, segmentExt: segmentExt || (isFmp4 ? 'm4s' : 'ts') };
        } catch (err) {
            console.warn('[HLS Analyzer] Media-Playlist nicht lesbar:', url, err);
            return null;
        }
    }

    async function buildMaster(url, text) {
        const { groups, streams } = parseMaster(text, url);

        await Promise.all(streams.map(async s => {
            s.audioRenditions = s.audioGroup && groups[s.audioGroup]
                ? groups[s.audioGroup].filter(r => r.type === 'AUDIO')
                : [];
            const info = await analyzeMediaPlaylist(s.uri);
            if (!info) return;
            s.duration = info.duration;
            s.isFmp4 = info.isFmp4;
            s.segmentExt = info.segmentExt;
            const rate = s.avgBandwidth || s.bandwidth;
            if (rate && info.duration) s.estimatedSize = (rate / 8) * info.duration;
        }));

        const referenced = new Set(streams.map(s => s.audioGroup));
        const orphanAudios = Object.entries(groups)
            .filter(([gid]) => !referenced.has(gid))
            .flatMap(([gid, list]) => list
                .filter(r => r.type === 'AUDIO' && r.uri)
                .map(r => ({ ...r, groupId: gid })));

        streams.sort((a, b) => (b.height - a.height) || (b.bandwidth - a.bandwidth));
        return {
            url,
            pageUrl: location.href,   // Seite, auf der das Video läuft (Referer für den Server)
            pageTitle: document.title,
            streams,
            orphanAudios
        };
    }

    // ---------- UI ----------
    function ensureUI() {
        if (!document.body || document.getElementById(LAUNCHER_ID)) return;
        if (!isTopFrame && masters.length === 0) return; // in Iframes nur bei Fund anzeigen

        const launcher = el('button', {
            position: 'fixed', bottom: '16px', right: '16px', zIndex: '999999',
            padding: '8px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer',
            background: '#555', color: '#fff', fontSize: '13px', fontFamily: 'inherit',
            boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
        }, '🎞 HLS');
        launcher.id = LAUNCHER_ID;
        launcher.onclick = togglePanel;

        const panel = el('div', {
            display: 'none', position: 'fixed', top: '40px', left: '50%',
            transform: 'translateX(-50%)', width: 'min(420px, calc(100vw - 16px))',
            maxHeight: '85vh', overflowY: 'auto', boxSizing: 'border-box', padding: '12px',
            zIndex: '999998', background: '#1a1a1a', color: '#eee', borderRadius: '10px',
            border: '1px solid #333', boxShadow: '0 8px 32px rgba(0,0,0,0.6)', fontSize: '12px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        });
        panel.id = PANEL_ID;

        document.body.append(launcher, panel);
        updateLauncher();
    }

    function updateLauncher() {
        const launcher = document.getElementById(LAUNCHER_ID);
        if (!launcher) return;
        launcher.textContent = masters.length ? `🎞 HLS (${masters.length})` : '🎞 HLS';
        launcher.style.background = masters.length ? '#0a5' : '#555';
    }

    function togglePanel() {
        const panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        if (panel.style.display === 'block') {
            panel.style.display = 'none';
        } else {
            panel.style.display = 'block';
            renderPanel();
        }
    }

    function onMasterFound() {
        ensureUI();
        updateLauncher();
        const panel = document.getElementById(PANEL_ID);
        if (panel && masters.length === 1) panel.style.display = 'block';
        renderPanel();
    }

    function buildStreamBox(s, isBest) {
        const box = el('div', {
            margin: '8px 0', padding: '8px', borderRadius: '6px',
            background: isBest ? '#0a2a4a' : '#222',
            borderLeft: `3px solid ${isBest ? '#1e90ff' : '#555'}`
        });

        const titleParts = [s.resolution, `${Math.round(s.bandwidth / 1000)} kbps`];
        if (s.duration) titleParts.push(formatDuration(s.duration));
        if (s.estimatedSize) titleParts.push(`~${formatFileSize(s.estimatedSize)}`);
        box.appendChild(el('div', { fontWeight: 'bold', marginBottom: '4px' }, titleParts.join('  ·  ')));

        const infoParts = [];
        if (s.videoCodec) infoParts.push(`Video: ${s.videoCodec}`);
        if (s.audioCodec) infoParts.push(`Audio: ${s.audioCodec}`);
        if (s.isFmp4 !== null) infoParts.push(s.isFmp4 ? 'fMP4' : 'MPEG-TS');
        if (s.segmentExt) infoParts.push(`.${s.segmentExt}`);
        infoParts.push(s.audioRenditions.length ? 'Audio getrennt' : 'Audio multiplexed?');
        box.appendChild(el('div', { color: '#aaa', fontSize: '11px', marginBottom: '6px' }, infoParts.join('  ·  ')));

        const vBtn = makeButton('🎬 Video-Playlist kopieren', isBest ? '#1e90ff' : '#444', () => {
            copyText(s.uri);
            flash(vBtn, 'Video kopiert');
        });
        vBtn.title = s.uri;
        box.appendChild(vBtn);

        s.audioRenditions.forEach(ar => {
            const label = `🔊 Audio: ${ar.name || ar.language || 'default'}` +
                (ar.channels ? ` (${ar.channels}ch)` : '') +
                (ar.isDefault ? ' ★' : '');
            const aBtn = makeButton(label, '#555', () => {
                copyText(ar.uri);
                flash(aBtn, 'Audio kopiert');
            });
            aBtn.title = ar.uri || '(keine URI)';
            aBtn.disabled = !ar.uri;
            box.appendChild(aBtn);
        });
        return box;
    }

    function buildMasterSection(m, idx) {
        const wrap = el('div', { marginBottom: '6px' });
        wrap.appendChild(el('div', { fontWeight: 'bold', margin: '4px 0' },
            `Master ${idx + 1} · ${hostOf(m.url)}`));

        const nameInput = el('input', {
            width: '100%', boxSizing: 'border-box', padding: '6px', margin: '3px 0',
            background: '#222', color: '#eee', border: '1px solid #555', borderRadius: '5px',
            fontFamily: 'inherit', fontSize: '12px'
        });
        nameInput.type = 'text';
        nameInput.value = suggestName(m);
        nameInput.title = 'Dateiname ohne .mp4';
        wrap.appendChild(nameInput);

        const status = el('div', { color: '#aaa', fontSize: '11px', minHeight: '14px', margin: '2px 0 4px' });

        const dlBtn = makeButton('⬇ Im Server herunterladen', '#0a5', async () => {
            const name = nameInput.value.trim() || suggestName(m);
            dlBtn.disabled = true;
            status.textContent = 'Sende an Server…';
            try {
                const job = await sendToServer(m, name);
                status.textContent = job.state === 'awaiting_path'
                    ? `Auftrag ${job.id} wartet auf einen Ordner.`
                    : `Auftrag ${job.id}: ${job.state === 'queued' ? 'in der Warteschlange' : job.state}.`;
                flash(dlBtn, 'Gesendet');
            } catch (err) {
                if (err.offline) {
                    copyText(m.url); // Fallback: URL in die Zwischenablage
                    status.textContent = 'Server nicht erreichbar. Master-URL wurde kopiert.';
                } else if (err.status === 404) {
                    copyText(m.url);
                    status.textContent = 'Server kennt die Route noch nicht (Vertrag 1.1 fehlt). Master-URL wurde kopiert.';
                } else if (err.status === 401) {
                    status.textContent = 'Token stimmt nicht. SERVER_TOKEN im Skript prüfen.';
                } else {
                    status.textContent = 'Fehler: ' + err.message;
                }
            } finally {
                dlBtn.disabled = false;
            }
        });
        dlBtn.title = m.url;
        wrap.appendChild(dlBtn);

        const copyBtn = makeButton('📋 Master-Playlist kopieren', '#444', () => {
            copyText(m.url);
            flash(copyBtn, 'Master kopiert');
        });
        copyBtn.title = m.url;
        wrap.appendChild(copyBtn);
        wrap.appendChild(status);
        return wrap;
    }

    function renderMp4(panel) {
        const urls = [...new Set(
            [...document.querySelectorAll('.clDownloadVideo[title*=".mp4"]')]
                .map(d => d.getAttribute('title'))
        )];
        if (!urls.length) return;

        panel.appendChild(divider());
        panel.appendChild(el('div', { fontWeight: 'bold', margin: '4px 0' }, 'MP4 Downloads'));
        urls.forEach((url, i) => {
            const label = urls.length > 1 ? `MP4 Link ${i + 1}` : 'MP4 Link';
            const btn = makeButton(label, '#666', () => {
                copyText(url);
                flash(btn, 'MP4 kopiert');
            });
            btn.title = url;
            panel.appendChild(btn);
        });
    }

    function serverStatusText(st) {
        switch (st.state) {
            case 'online':       return ['● Server online · Vertrag ' + CONTRACT, '#0a5'];
            case 'no-contract':  return ['◐ Server läuft, Vertrag 1.1 noch nicht aktiv', '#d80'];
            case 'mismatch':     return [`◐ Vertrag ${st.contract || '?'} statt ${CONTRACT}`, '#d80'];
            default:             return ['○ Server offline', '#c33'];
        }
    }

    function renderPanel() {
        ensureUI();
        const panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        panel.textContent = '';

        const titleWrap = el('div', {});
        titleWrap.appendChild(el('b', { fontSize: '14px' }, 'HLS Analyzer v2.3'));
        const srvLabel = el('div', { fontSize: '11px', color: '#888' }, 'Server prüfen…');
        titleWrap.appendChild(srvLabel);
        checkServer().then(st => {
            const [text, color] = serverStatusText(st);
            srvLabel.textContent = text;
            srvLabel.style.color = color;
        });

        const closeBtn = el('button', {
            background: 'transparent', border: 'none', color: '#888', cursor: 'pointer', fontSize: '16px'
        }, '✕');
        closeBtn.onclick = () => { panel.style.display = 'none'; };

        const header = el('div', {
            display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '6px'
        });
        header.append(titleWrap, closeBtn);
        panel.appendChild(header);

        const rescanBtn = makeButton('🔄 Erneut prüfen', '#444', () => {
            considerEntries(performance.getEntriesByType('resource'));
            flash(rescanBtn, 'Prüfe…');
        });
        panel.appendChild(rescanBtn);

        if (!masters.length) {
            panel.appendChild(el('div', { color: '#aaa', margin: '10px 0' },
                'Noch keine Master-Playlist erkannt. Starte den Player, dann erscheint sie hier.'));
        }

        masters.forEach((m, idx) => {
            panel.appendChild(divider());
            panel.appendChild(buildMasterSection(m, idx));
            m.streams.forEach((s, i) => panel.appendChild(buildStreamBox(s, i === 0)));

            if (m.orphanAudios.length) {
                panel.appendChild(el('div', { fontWeight: 'bold', margin: '8px 0 4px' }, 'Weitere Audio-Spuren'));
                m.orphanAudios.forEach(ar => {
                    const b = makeButton(`🔊 ${ar.name || ar.language || ar.groupId}`, '#555', () => {
                        copyText(ar.uri);
                        flash(b, 'Audio kopiert');
                    });
                    b.title = ar.uri;
                    panel.appendChild(b);
                });
            }
        });

        renderMp4(panel);
    }

    function initUI() {
        ensureUI();
        if (masters.length) {
            const panel = document.getElementById(PANEL_ID);
            if (panel) panel.style.display = 'block';
            renderPanel();
        }
    }

    // ---------- Start ----------
    startObserver();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initUI);
    } else {
        initUI();
    }
    console.log('[HLS Analyzer v2.3] aktiv');
})();
