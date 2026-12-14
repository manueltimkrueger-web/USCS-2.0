// server/routes/savePaths.js
const express = require('express');
const path = require('path');
const FilePathStore = require('../modules/FilePathStore');

const router = express.Router();
const storeFile = path.resolve(process.cwd(), 'public', 'js', 'ui', 'data', 'paths.json');
const store = new FilePathStore({ file: storeFile });

(async () => {
  try { await store.load(); } catch (e) { console.warn('FilePathStore init failed', e); }
})();

// GET /api/savepaths?type=downloads
router.get('/', async (req, res) => {
  const type = req.query.type || 'default';
  try {
    const list = store.get(type);
    res.json({ ok: true, paths: list });
  } catch (e) {
    res.status(500).json({ ok: false, msg: e.message });
  }
});

// POST /api/savepaths
// Accepts body: { type, list }  OR  { type, path }
router.post('/', express.json(), async (req, res) => {
  const { type, list, path: singlePath } = req.body || {};
  if (!type) return res.status(400).json({ ok: false, msg: 'type missing' });

  try {
    if (Array.isArray(list)) {
      await store.set(type, list);
      return res.json({ ok: true });
    } else if (singlePath) {
      await store.push(type, singlePath);
      return res.json({ ok: true });
    } else {
      return res.status(400).json({ ok: false, msg: 'list or path required' });
    }
  } catch (e) {
    console.error('savepaths POST error', e);
    return res.status(500).json({ ok: false, msg: e.message });
  }
});

// DELETE /api/savepaths
// body: { type, path }
router.delete('/', express.json(), async (req, res) => {
  const { type, path: pathToRemove } = req.body || {};
  if (!type || !pathToRemove) return res.status(400).json({ ok: false, msg: 'type and path required' });
  try {
    await store.remove(type, pathToRemove);
    return res.json({ ok: true });
  } catch (e) {
    console.error('savepaths DELETE error', e);
    return res.status(500).json({ ok: false, msg: e.message });
  }
});

module.exports = router;
