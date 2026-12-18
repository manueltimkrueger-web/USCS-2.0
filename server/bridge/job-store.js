// server/bridge/job-store.js
// Speichert Jobs in data/jobs.json (atomar) und Logs in data/logs/<id>.log (Vertrag 1.1, Abschnitt 8).
const fs = require('fs');
const path = require('path');

function sleep(ms) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Temp-Datei schreiben, fsync, dann umbenennen. Unter Windows bis zu 5 Versuche bei gesperrter Datei.
function writeAtomic(file, content) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    try {
        fs.writeSync(fd, content);
        fs.fsyncSync(fd);
    } finally {
        fs.closeSync(fd);
    }
    for (let attempt = 1; ; attempt++) {
        try {
            fs.renameSync(tmp, file);
            return;
        } catch (err) {
            if (attempt >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
            sleep(100);
        }
    }
}

class JobStore {
    constructor(dataDir) {
        this.file = path.join(dataDir, 'jobs.json');
        this.logDir = path.join(dataDir, 'logs');
        this.backupDir = path.join(dataDir, 'backups');
        this.jobs = new Map();
    }

    load() {
        if (!fs.existsSync(this.file)) return;
        try {
            const list = JSON.parse(fs.readFileSync(this.file, 'utf8'));
            for (const job of list) this.jobs.set(job.id, job);
        } catch {
            fs.mkdirSync(this.backupDir, { recursive: true });
            const backup = path.join(this.backupDir, `jobs.corrupt-${Date.now()}.json`);
            fs.renameSync(this.file, backup);
            console.error(`[Brücke] jobs.json war beschädigt, gesichert unter ${backup}`);
        }
    }

    save() {
        writeAtomic(this.file, JSON.stringify([...this.jobs.values()], null, 2));
    }

    get(id) {
        return this.jobs.get(id) || null;
    }

    list() {
        return [...this.jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    add(job) {
        this.jobs.set(job.id, job);
        this.save();
        return job;
    }

    update(id, patch, { persist = true } = {}) {
        const job = this.jobs.get(id);
        if (!job) return null;
        Object.assign(job, patch, { updatedAt: new Date().toISOString() });
        if (persist) this.save();
        return job;
    }

    remove(id) {
        this.jobs.delete(id);
        this.save();
        const log = path.join(this.logDir, `${id}.log`);
        if (fs.existsSync(log)) fs.unlinkSync(log);
    }

    appendLog(id, line) {
        fs.mkdirSync(this.logDir, { recursive: true });
        const stamp = new Date().toISOString().slice(11, 19);
        fs.appendFileSync(path.join(this.logDir, `${id}.log`), `${stamp} ${line}\n`, 'utf8');
    }

    readLog(id, maxLines = 200) {
        const file = path.join(this.logDir, `${id}.log`);
        if (!fs.existsSync(file)) return { total: 0, lines: [] };
        const all = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
        return { total: all.length, lines: all.slice(-maxLines) };
    }
}

module.exports = { JobStore, writeAtomic };
