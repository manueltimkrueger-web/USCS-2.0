/**
 * FilePathStore - Persistente Speicherung von Pfaden in JSON
 * @class FilePathStore
 */

const fs = require('fs').promises;
const path = require('path');

class FilePathStore {
  /**
   * @param {Object} opts
   * @param {string} opts.storeFile - Pfad zur JSON-Datei
   * @param {string[]} [opts.allowedRoots] - Erlaubte Basis-Pfade
   */
  constructor(opts = {}) {
    this.storeFile = opts.storeFile || path.join(process.cwd(), 'data', 'savePaths.json');
    this.allowedRoots = Array.isArray(opts.allowedRoots) ? opts.allowedRoots.map(r => path.resolve(r)) : null;
    this.paths = []; // Most recent first
    this._writing = false;
  }

  /**
   * Lade die gespeicherte JSON Liste
   */
  async load() {
    try {
      const txt = await fs.readFile(this.storeFile, 'utf8');
      const obj = JSON.parse(txt);
      if (Array.isArray(obj)) this.paths = obj.map(p => path.resolve(p));
      else this.paths = [];
    } catch (e) {
      this.paths = [];
      await this._persist();
    }
  }

  /**
   * Persistiere die Liste atomar
   * @private
   */
  async _persist() {
    const tmp = this.storeFile + '.tmp';
    this._writing = true;
    try {
      await fs.mkdir(path.dirname(this.storeFile), { recursive: true });
      await fs.writeFile(tmp, JSON.stringify(this.paths, null, 2), 'utf8');
      await fs.rename(tmp, this.storeFile);
    } finally {
      this._writing = false;
    }
  }

  /**
   * Liefert aktuelle Liste (most recent first)
   * @returns {string[]}
   */
  getPaths() {
    return [...this.paths];
  }

  /**
   * Prüft, ob der Pfad zulässig ist
   * @param {string} p
   * @returns {Promise<boolean>}
   */
  async validatePath(p) {
    try {
      const abs = path.resolve(p);
      if (this.allowedRoots) {
        const ok = this.allowedRoots.some(root => abs.startsWith(root + path.sep) || abs === root);
        if (!ok) return false;
      }
      const st = await fs.stat(abs);
      return st.isDirectory();
    } catch (e) {
      return false;
    }
  }

  /**
   * Fügt Pfad oben in die Liste
   * @param {string} p
   * @returns {Promise<{ok:boolean, msg?:string, paths?:string[]}>}
   */
  async addPath(p) {
    const abs = path.resolve(p);
    const valid = await this.validatePath(abs);
    if (!valid) return { ok: false, msg: 'invalid_path' };
    
    this.paths = this.paths.filter(x => x !== abs);
    this.paths.unshift(abs);
    await this._persist();
    return { ok: true, paths: this.getPaths() };
  }

  /**
   * Entfernt Pfad aus Liste
   * @param {string} p
   * @returns {Promise<{ok:boolean, paths?:string[]}>}
   */
  async removePath(p) {
    const abs = path.resolve(p);
    this.paths = this.paths.filter(x => x !== abs);
    await this._persist();
    return { ok: true, paths: this.getPaths() };
  }

  /**
   * Markiert Pfad als "last used"
   * @param {string} p
   * @returns {Promise<{ok:boolean, paths?:string[]}>}
   */
  async setLastUsed(p) {
    const abs = path.resolve(p);
    const idx = this.paths.indexOf(abs);
    if (idx === -1) {
      const addRes = await this.addPath(abs);
      if (!addRes.ok) return addRes;
      return { ok: true, paths: this.getPaths() };
    }
    
    this.paths.splice(idx, 1);
    this.paths.unshift(abs);
    await this._persist();
    return { ok: true, paths: this.getPaths() };
  }
}

module.exports = FilePathStore;