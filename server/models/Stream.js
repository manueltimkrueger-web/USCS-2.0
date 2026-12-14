/**
 * Stream - Repräsentiert einen Stream (mp4 oder m3u8) inkl. segment-list
 * @class Stream
 */

/**
 * @typedef {Object} Segment
 * @property {number} index - 0-basierter Index
 * @property {string} uri - absolute URL des Segments
 * @property {string} name - generierter Name (z.B. segment-0001.ts oder basename)
 * @property {number|null} sizeBytes - bekannte Größe (HEAD), sonst null
 * @property {boolean} downloaded - ob bereits vollständig geladen
 * @property {string|null} downloadedAt - ISO Timestamp wenn heruntergeladen
 */

class Stream {
  /**
   * @param {string} url - Ursprung URL (mp4 oder m3u8)
   * @param {'mp4'|'m3u8'|'unknown'} [type='unknown']
   */
  constructor(url, type = 'unknown') {
    this.url = url;
    this.type = type;
    this.container = null;
    this.duration = null;
    this.sizeBytes = null;
    this.estimatedBytes = null;
    this.videoCodec = null;
    this.audioCodec = null;
    this.videoBitrate = null;
    this.audioBitrate = null;
    this.resolution = null;
    this.subtitles = [];
    this.audioTracks = [];
    this.variants = [];
    /** @type {Segment[]} */
    this.segments = [];
    this.metadataRaw = {};
  }

  /**
   * Markiert Segment als heruntergeladen
   * @param {number} indexOrUri - index (Number) oder uri (String)
   * @param {number|null} sizeBytes - Größe, optional (wird gesetzt)
   */
  markSegmentDownloaded(indexOrUri, sizeBytes = null) {
    let seg;
    if (typeof indexOrUri === 'number') seg = this.segments[indexOrUri];
    else seg = this.segments.find(s => s.uri === indexOrUri);
    if (!seg) return false;
    seg.downloaded = true;
    if (typeof sizeBytes === 'number') seg.sizeBytes = sizeBytes;
    seg.downloadedAt = new Date().toISOString();
    this._recalcProgressAndSizes();
    return true;
  }

  /**
   * Gibt nächsten noch nicht geladenen Segment-Index zurück oder null
   * @returns {number|null}
   */
  getNextPendingSegmentIndex() {
    const idx = this.segments.findIndex(s => !s.downloaded);
    return idx === -1 ? null : idx;
  }

  /**
   * Fortschritt in Prozent (0-100)
   * @returns {number}
   */
  getDownloadProgressPercent() {
    if (!this.segments || this.segments.length === 0) return this.sizeBytes ? 100 : 0;
    const done = this.segments.filter(s => s.downloaded).length;
    return Math.round((done / this.segments.length) * 100);
  }

  _recalcProgressAndSizes() {
    const knownSizes = this.segments.map(s => s.sizeBytes || 0).reduce((a,b)=>a+b,0);
    this.estimatedBytes = knownSizes || this.estimatedBytes;
    this.sizeBytes = (this.sizeBytes || this.estimatedBytes);
  }

  /**
   * Serialisiert das Objekt (sicher zum Speichern)
   */
  toJSON() {
    return {
      url: this.url,
      type: this.type,
      container: this.container,
      duration: this.duration,
      sizeBytes: this.sizeBytes,
      estimatedBytes: this.estimatedBytes,
      videoCodec: this.videoCodec,
      audioCodec: this.audioCodec,
      videoBitrate: this.videoBitrate,
      audioBitrate: this.audioBitrate,
      resolution: this.resolution,
      subtitles: this.subtitles,
      audioTracks: this.audioTracks,
      variants: this.variants,
      segments: this.segments,
      metadataRaw: this.metadataRaw
    };
  }

  /**
   * Rekonstruiert ein Stream-Objekt aus JSON
   * @param {Object} json
   * @returns {Stream}
   */
  static fromJSON(json) {
    const s = new Stream(json.url, json.type || 'unknown');
    Object.assign(s, json);
    s.segments = json.segments || [];
    s.variants = json.variants || [];
    return s;
  }
}

module.exports = Stream;