// server/bridge/ytdlp-runner.js
// yt-dlp-Anbindung. Start immer mit spawn und Argumentliste, nie über eine Shell.
// Die Argumente entsprechen dem bisher getesteten Python-Prototypen.
const { spawn, spawnSync } = require('child_process');
const readline = require('readline');

const RE_DESTINATION = /\[download\] Destination: /;
const RE_MERGER = /\[Merger\] Merging formats into/;
const RE_PERCENT = /\[download\]\s+([\d.]+)%/;
const RE_SPEED = /\sat\s+([\d.]+\s*\S+?\/s)/;
const RE_ETA = /ETA\s+(\S+)/;

function buildArgs({ url, referer, outBase, formatSelector, cookiesBrowser }) {
    // yt-dlp deutet % im Ausgabepfad als Feld, daher wird ein literales % verdoppelt
    const template = outBase.replace(/%/g, '%%') + '.%(ext)s';
    const args = [
        '--newline', '--no-playlist', '--no-overwrites',
        '--merge-output-format', 'mp4',
        '-f', formatSelector,
        '-o', template
    ];
    if (referer) args.push('--referer', referer);
    if (cookiesBrowser) args.push('--cookies-from-browser', cookiesBrowser);
    args.push(url);
    return args;
}

// Wertet eine Ausgabezeile aus. state.destinations zählt die Ausgabedateien (1 = Video, 2 = Audio).
function parseLine(line, state) {
    const patch = {};
    if (RE_DESTINATION.test(line)) {
        state.destinations += 1;
        patch.phase = state.destinations >= 2 ? 'audio' : 'video';
    }
    if (RE_MERGER.test(line)) patch.phase = 'merge';
    const pct = RE_PERCENT.exec(line);
    if (pct) patch.percent = parseFloat(pct[1]);
    const speed = RE_SPEED.exec(line);
    if (speed) patch.speed = speed[1].replace(/\s+/g, '');
    const eta = RE_ETA.exec(line);
    if (eta) patch.eta = eta[1];
    return patch;
}

// Startet yt-dlp. Liefert { child, done }. done löst mit { code, forbidden } auf,
// wenn der Prozess endet, und wird mit einem Fehler abgelehnt, wenn er nicht startet (z. B. ENOENT).
function startYtDlp({ ytDlpPath, args, onLine }) {
    const child = spawn(ytDlpPath, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
    });

    const done = new Promise((resolve, reject) => {
        let forbidden = false;
        const handle = (line) => {
            const text = line.trim();
            if (!text) return;
            if (text.includes('HTTP Error 403')) forbidden = true;
            onLine(text);
        };
        for (const stream of [child.stdout, child.stderr]) {
            stream.setEncoding('utf8');
            readline.createInterface({ input: stream }).on('line', handle);
        }
        child.once('error', reject);
        child.once('close', code => resolve({ code, forbidden }));
    });

    return { child, done };
}

// Beendet einen Prozessbaum. Unter Windows über taskkill /T, damit auch ffmpeg-Kindprozesse enden.
function killTree(pid, { sync = false } = {}) {
    if (!pid) return;
    if (process.platform === 'win32') {
        const args = ['/T', '/F', '/PID', String(pid)];
        const opts = { windowsHide: true, stdio: 'ignore' };
        if (sync) {
            spawnSync('taskkill', args, opts);
        } else {
            const killer = spawn('taskkill', args, opts);
            killer.on('error', () => {});
        }
    } else {
        try {
            process.kill(pid, 'SIGTERM');
        } catch {
            // Prozess existiert nicht mehr
        }
    }
}

// Prüft, ob ein Werkzeug startet. Liefert die erste Zeile der Versionsausgabe oder null.
function probeTool(toolPath) {
    const r = spawnSync(toolPath, ['--version'], { windowsHide: true, encoding: 'utf8', timeout: 15000 });
    if (r.error || r.status !== 0) return null;
    return (r.stdout || '').trim().split(/\r?\n/)[0] || 'ok';
}

module.exports = { buildArgs, parseLine, startYtDlp, killTree, probeTool };
