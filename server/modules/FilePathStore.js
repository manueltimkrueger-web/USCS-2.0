// server/modules/FilePathStore.js
const fs = require('fs').promises;
const path = require('path');

class FilePathStore {
  constructor(opts = {}) {
    this.file = opts.file || path.resolve(process.cwd(), 'public', 'js', 'ui', 'data', 'paths.json');
    this.max = opts.max || 200;
    this.data = {};
  }

  async load() {
    try {
      const raw = await fs.readFile(this.file, 'utf8');
      this.data = JSON.parse(raw) || {};
    } catch (e) {
      this.data = {};
    }
  }

  get(type = 'default') {
    return Array.isArray(this.data[type]) ? this.data[type] : [];
  }

  async set(type = 'default', list = []) {
    list = Array.isArray(list) ? list.slice(0, this.max) : [];
    this.data = this.data || {};
    this.data[type] = list;
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(this.data, null, 2), 'utf8');
  }

  async push(type = 'default', singlePath) {
    if (!singlePath) return;
    const cur = this.get(type);
    const filtered = cur.filter(x => x !== singlePath);
    filtered.unshift(singlePath);
    await this.set(type, filtered);
  }

  async remove(type = 'default', pathToRemove) {
    const cur = this.get(type);
    const filtered = cur.filter(x => x !== pathToRemove);
    await this.set(type, filtered);
  }
}

module.exports = FilePathStore;
