/**
 * Segment - Repräsentiert ein einzelnes Segment eines Streams
 * @class Segment
 */
class Segment {
  /**
   * @param {number} index - 0-basierter Index
   * @param {string} uri - absolute URL des Segments
   * @param {string} name - generierter Name
   * @param {number|null} sizeBytes - bekannte Größe
   */
  constructor(index, uri, name, sizeBytes = null) {
    this.index = index;
    this.uri = uri;
    this.name = name;
    this.sizeBytes = sizeBytes;
    this.downloaded = false;
    this.downloadedAt = null;
  }
}

module.exports = Segment;