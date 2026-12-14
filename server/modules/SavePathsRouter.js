/**
 * SavePathsRouter - Express Router für Pfadverwaltung
 */

const express = require('express');
const path = require('path');
// const FilePathStore = require('../models/FilePathStore');

const FilePathStore = require('./FilePathStore'); // wenn FilePathStore.js im selben Ordner liegt


const router = express.Router();

// FilePathStore initialisieren
const store = new FilePathStore({
  storeFile: path.join(__dirname, '../data/savePaths.json'),
  allowedRoots: [
    path.resolve(__dirname, '../downloads'),
    path.resolve(process.cwd(), 'downloads')
  ]
});

// Store beim Start laden
store.load().catch(err => {
  console.error('❌ Fehler beim Laden der SavePaths:', err);
});

// GET /api/savepaths -> { paths: [...] }
router.get('/', async (req, res) => {
  try {
    res.json({ paths: store.getPaths() });
  } catch (error) {
    console.error('Fehler in GET /api/savepaths:', error);
    res.status(500).json({ ok: false, msg: 'internal_error' });
  }
});

// POST /api/savepaths -> { path } add path
router.post('/', async (req, res) => {
  try {
    const p = req.body && req.body.path;
    if (!p) return res.status(400).json({ ok: false, msg: 'missing_path' });
    
    const result = await store.addPath(p);
    if (!result.ok) return res.status(400).json(result);
    
    return res.json(result);
  } catch (error) {
    console.error('Fehler in POST /api/savepaths:', error);
    res.status(500).json({ ok: false, msg: 'internal_error' });
  }
});

// POST /api/savepaths/select -> { path } set last used
router.post('/select', async (req, res) => {
  try {
    const p = req.body && req.body.path;
    if (!p) return res.status(400).json({ ok: false, msg: 'missing_path' });
    
    const result = await store.setLastUsed(p);
    if (!result.ok) return res.status(400).json(result);
    
    return res.json(result);
  } catch (error) {
    console.error('Fehler in POST /api/savepaths/select:', error);
    res.status(500).json({ ok: false, msg: 'internal_error' });
  }
});

// DELETE /api/savepaths -> { path } remove
router.delete('/', async (req, res) => {
  try {
    const p = req.body && req.body.path;
    if (!p) return res.status(400).json({ ok: false, msg: 'missing_path' });
    
    const result = await store.removePath(p);
    return res.json(result);
  } catch (error) {
    console.error('Fehler in DELETE /api/savepaths:', error);
    res.status(500).json({ ok: false, msg: 'internal_error' });
  }
});

module.exports = router;