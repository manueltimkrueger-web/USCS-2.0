const Stream = require('../models/Stream');
const https = require('https');
const http = require('http');
const { URL } = require('url');

/**
 * VideoStreamAnalyzer - Analysiert mp4/m3u8 und liefert Stream-Obj
 * @class VideoStreamAnalyzer
 */
class VideoStreamAnalyzer {
  /**
   * @param {Object} options - Konfigurationsoptionen
   * @param {number} options.timeout - Timeout in ms
   * @param {number} options.concurrency - Parallelität für HEAD Requests
   * @param {number} options.sampleSegmentHeads - Anzahl der Segmente für Größen-Schätzung
   */
  constructor(options = {}) {
    this.timeout = options.timeout || 15000;
    this.concurrency = options.concurrency || 3;
    this.sampleSegmentHeads = options.sampleSegmentHeads || 1;
  }

  /* =========================
     Low-level HTTP helpers (Node.js)
     ========================= */

  _httpGetText(url) {
    return new Promise((resolve, reject) => {
      const protocol = url.startsWith('https') ? https : http;
      const req = protocol.get(url, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => resolve(data));
      });
      
      req.on('error', reject);
      req.setTimeout(this.timeout, () => {
        req.destroy();
        reject(new Error('timeout'));
      });
    });
  }

  _httpHead(url) {
    return new Promise((resolve) => {
      const protocol = url.startsWith('https') ? https : http;
      const req = protocol.request(url, { method: 'HEAD' }, (res) => {
        resolve({
          contentLength: res.headers['content-length'] ? parseInt(res.headers['content-length']) : null,
          contentType: res.headers['content-type'] || null
        });
      });
      
      req.on('error', () => resolve({ contentLength: null, contentType: null }));
      req.setTimeout(this.timeout, () => {
        req.destroy();
        resolve({ contentLength: null, contentType: null });
      });
      req.end();
    });
  }

  _resolveUrl(base, rel) {
    try {
      return new URL(rel, base).href;
    } catch(e) {
      return rel;
    }
  }

  _parseAttributeLine(attrLine) {
    const out = {};
    let buf = '', inQ = false;
    const parts = [];
    for (let ch of attrLine) {
      if (ch === '"') { inQ = !inQ; buf += ch; continue; }
      if (ch === ',' && !inQ) { parts.push(buf); buf = ''; continue; }
      buf += ch;
    }
    if (buf) parts.push(buf);
    parts.forEach(p => {
      const i = p.indexOf('=');
      if (i>0) {
        const k = p.slice(0,i).trim();
        let v = p.slice(i+1).trim();
        if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1,-1);
        out[k] = v;
      }
    });
    return out;
  }

  /* =========================
     M3U8 (HLS) helpers
     ========================= */

  async _analyzeVariantPlaylist(variantUrl) {
    const text = await this._httpGetText(variantUrl);
    const lines = text.split(/\r?\n/).map(l=>l.trim());
    const segments = [];
    let totalDuration = 0;
    
    for (let ln of lines) {
      if (!ln) continue;
      if (ln.startsWith('#EXTINF:')) {
        const m = ln.match(/#EXTINF:([0-9.]+)/);
        if (m) totalDuration += parseFloat(m[1]);
      } else if (!ln.startsWith('#')) {
        const absolute = this._resolveUrl(variantUrl, ln);
        segments.push(absolute);
      }
    }

    let estimatedBytes = null;
    if (segments.length > 0) {
      try {
        const sampleCount = Math.min(this.sampleSegmentHeads, segments.length);
        let sampleBytes = 0, got = 0;
        for (let i=0;i<sampleCount;i++){
          try {
            const h = await this._httpHead(segments[i]);
            if (h && h.contentLength) { sampleBytes += h.contentLength; got++; }
          } catch(e){}
        }
        if (got>0) estimatedBytes = Math.round((sampleBytes / got) * segments.length);
      } catch(e){}
    }
    
    return { 
      duration: totalDuration||null, 
      sizeBytes: estimatedBytes, 
      segmentsCount: segments.length, 
      segmentUris: segments 
    };
  }

  async _populateVariantStats(streams, masterUrl) {
    const concurrency = Math.max(1, this.concurrency);
    let idx = 0;
    const self = this;
    
    async function worker() {
      while (idx < streams.length) {
        const i = idx++;
        const s = streams[i];
        try {
          const stats = await self._analyzeVariantPlaylist(s.uri);
          s.duration = stats.duration;
          s.estimatedBytes = stats.sizeBytes;
          s.segmentsCount = stats.segmentsCount;
          s._segmentUris = stats.segmentUris;
        } catch(e) {
          // ignore variant failure
        }
      }
    }
    
    const workers = [];
    for (let w=0; w<concurrency; w++) workers.push(worker());
    await Promise.all(workers);
  }

  /* =========================
     MP4 analysis
     ========================= */

  async _analyzeMp4(url, stream) {
    stream.type = 'mp4';
    stream.container = 'MP4';
    const head = await this._httpHead(url);
    stream.sizeBytes = head.contentLength || null;
    stream.metadataRaw.head = head;
    
    const name = (url.split('/').pop() || 'video.mp4').split('?')[0];
    stream.segments = [{
      index: 0, 
      uri: url, 
      name, 
      sizeBytes: stream.sizeBytes || null, 
      downloaded: false, 
      downloadedAt: null
    }];
    
    return stream;
  }

  /* =========================
     Main M3U8 analysis
     ========================= */

  async _analyzeM3u8(masterUrl, stream) {
    stream.type = 'm3u8';
    stream.container = 'M3U8';
    stream.metadataRaw.masterUrl = masterUrl;
    
    const masterText = await this._httpGetText(masterUrl);
    const lines = masterText.split(/\r?\n/).map(l=>l.trim());
    const variants = [];
    const extMedia = [];
    
    for (let i=0;i<lines.length;i++){
      const ln = lines[i];
      if (!ln) continue;
      
      if (ln.startsWith('#EXT-X-MEDIA:')) {
        const attrs = this._parseAttributeLine(ln.replace('#EXT-X-MEDIA:','').trim());
        extMedia.push(attrs);
      }
      
      if (ln.startsWith('#EXT-X-STREAM-INF')) {
        const attrs = this._parseAttributeLine(ln.replace('#EXT-X-STREAM-INF:','').trim());
        let j = i+1; 
        while (j<lines.length && lines[j].startsWith('#')) j++;
        const rel = lines[j] || null;
        const uri = rel ? this._resolveUrl(masterUrl, rel) : null;
        variants.push({
          uri,
          resolution: attrs.RESOLUTION || null,
          bandwidth: attrs.BANDWIDTH ? parseInt(attrs.BANDWIDTH) : null,
          codecs: attrs.CODECS || null,
          duration: null,
          estimatedBytes: null
        });
      }
    }

    // Audio/Subtitles extrahieren
    extMedia.forEach(a => {
      const type = (a.TYPE||'').toLowerCase();
      if (type === 'audio') stream.audioTracks.push({ 
        language: a.LANGUAGE||a.NAME||null, 
        uri: a.URI ? this._resolveUrl(masterUrl,a.URI) : null, 
        name: a.NAME||null 
      });
      if (type === 'subtitles' || type === 'subtitle') stream.subtitles.push({ 
        language: a.LANGUAGE||a.NAME||null, 
        uri: a.URI ? this._resolveUrl(masterUrl,a.URI) : null, 
        name: a.NAME||null 
      });
    });

    if (variants.length === 0) {
      // Single variant (media playlist)
      const variantStats = await this._analyzeVariantPlaylist(masterUrl);
      const segs = (variantStats.segmentUris || []).map((u,i) => ({
        index: i, 
        uri: u, 
        name: this._makeSegmentName(u,i), 
        sizeBytes: null, 
        downloaded:false, 
        downloadedAt:null
      }));
      
      stream.variants = [{ 
        uri: masterUrl, 
        resolution: null, 
        bandwidth: null, 
        codecs: null, 
        duration: variantStats.duration, 
        estimatedBytes: variantStats.sizeBytes 
      }];
      stream.segments = segs;
      stream.duration = variantStats.duration;
      stream.estimatedBytes = variantStats.sizeBytes;
      return stream;
    }

    await this._populateVariantStats(variants, masterUrl);

    stream.variants = variants.map(v => ({
      uri: v.uri, 
      resolution: v.resolution, 
      bandwidth: v.bandwidth, 
      codecs: v.codecs, 
      duration: v.duration, 
      estimatedBytes: v.estimatedBytes
    }));

    // Beste Variante auswählen
    let best = variants[0];
    for (let v of variants) {
      const scoreV = v.resolution ? parseInt((v.resolution.split('x')[1]||0)) : (v.bandwidth||0);
      const scoreB = best.resolution ? parseInt((best.resolution.split('x')[1]||0)) : (best.bandwidth||0);
      if (scoreV > scoreB) best = v;
    }

    const segUris = best._segmentUris || [];
    stream.segments = segUris.map((u,i) => ({ 
      index: i, 
      uri: u, 
      name: this._makeSegmentName(u,i), 
      sizeBytes: null, 
      downloaded:false, 
      downloadedAt:null 
    }));
    
    stream.duration = best.duration || null;
    stream.estimatedBytes = best.estimatedBytes || null;
    
    if (best.codecs) {
      const parts = best.codecs.split(',');
      stream.videoCodec = parts[0] || null;
      stream.audioCodec = parts[1] || null;
    }

    return stream;
  }

  _makeSegmentName(uri, index) {
    try {
      const base = uri.split('/').pop().split('?')[0] || `seg${index}`;
      const idx = String(index).padStart(5,'0');
      return `${idx}_${base}`;
    } catch(e) {
      return `segment-${index}`;
    }
  }

  /**
   * Hauptmethode: analysiere eine URL und gib Stream zurück
   * @param {string} url
   * @returns {Promise<Stream>}
   */
  async analyze(url) {
    const s = new Stream(url, 'unknown');
    s.metadataRaw = {};
    const low = (''+url).toLowerCase();
    
    if (low.includes('.m3u8')) {
      return this._analyzeM3u8(url, s);
    }
    
    try {
      const head = await this._httpHead(url);
      s.metadataRaw.head = head;
      const ct = (head.contentType || '').toLowerCase();
      
      if (ct.includes('mpegurl') || ct.includes('x-mpegurl') || low.includes('.m3u8')) {
        return this._analyzeM3u8(url, s);
      }
      
      return this._analyzeMp4(url, s);
    } catch(e) {
      // Fallback heuristics
      if (low.includes('.mp4')) return this._analyzeMp4(url, s);
      try {
        const txt = await this._httpGetText(url);
        if (txt && txt.includes('#EXTM3U')) return this._analyzeM3u8(url, s);
      } catch(e2){}
      return this._analyzeMp4(url, s);
    }
  }
}

module.exports = VideoStreamAnalyzer;