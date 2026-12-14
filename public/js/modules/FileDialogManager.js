/**
 * FileDialogManager - Client-seitige Pfadauswahl
 * @class FileDialogManager
 */

class FileDialogManager {
  /**
   * @param {Object} opts - Konfigurationsoptionen
   */
  constructor(opts = {}) {
    this.opts = Object.assign({
      loadUrl: '/api/savepaths',
      addUrl: '/api/savepaths',
      selectUrl: '/api/savepaths/select',
      deleteUrl: '/api/savepaths',
      storageKey: 'uscs.savepaths',
      modalId: 'uscs-filedialog',
      maxItems: 30
    }, opts);

    if (!window.jQuery) {
      console.error('FileDialogManager requires jQuery');
      return;
    }
    
    this.$ = window.jQuery;
    this.paths = [];
    this.onSelectCallback = null;
    this._buildModal();
  }

  /**
   * Lädt Pfade vom Server oder localStorage
   * @returns {Promise<string[]>}
   */
  async loadPaths() {
    try {
      const res = await this.$.ajax({ 
        url: this.opts.loadUrl, 
        method: 'GET', 
        dataType: 'json', 
        timeout: 8000 
      });
      
      if (res && Array.isArray(res.paths)) {
        this.paths = res.paths;
        this._renderList();
        return this.paths;
      }
    } catch (e) {
      // Fallback: localStorage
      const raw = localStorage.getItem(this.opts.storageKey);
      if (raw) {
        try { 
          this.paths = JSON.parse(raw); 
          this._renderList(); 
          return this.paths; 
        } catch(e) {
          console.error('Fehler beim Parsen der localStorage Daten:', e);
        }
      }
    }
    
    this.paths = [];
    this._renderList();
    return this.paths;
  }

  /**
   * Fügt neuen Pfad hinzu
   * @param {string} p - Pfad
   * @returns {Promise<void>}
   */
  async addPath(p) {
    p = (''+p).trim();
    if (!p) return;
    
    try {
      const res = await this.$.ajax({ 
        url: this.opts.addUrl, 
        method: 'POST', 
        contentType: 'application/json', 
        data: JSON.stringify({ path: p }), 
        dataType: 'json' 
      });
      
      if (res && res.paths) { 
        this.paths = res.paths; 
        this._renderList(); 
        return; 
      }
    } catch(e) {
      // Fallback: localStorage
      this.paths = this.paths.filter(x => x !== p);
      this.paths.unshift(p);
      if (this.paths.length > this.opts.maxItems) {
        this.paths.length = this.opts.maxItems;
      }
      localStorage.setItem(this.opts.storageKey, JSON.stringify(this.paths));
      this._renderList();
    }
  }

  /**
   * Wählt Pfad aus und markiert als zuletzt verwendet
   * @param {string} p - Pfad
   * @returns {Promise<void>}
   */
  async selectPath(p) {
    try {
      await this.$.ajax({ 
        url: this.opts.selectUrl, 
        method: 'POST', 
        contentType: 'application/json', 
        data: JSON.stringify({ path: p }), 
        dataType: 'json' 
      });
      
      // Lokal nach oben schieben
      this.paths = this.paths.filter(x => x !== p);
      this.paths.unshift(p);
      localStorage.setItem(this.opts.storageKey, JSON.stringify(this.paths));
      this._renderList();
    } catch(e) {
      // Best Effort: lokal nach oben schieben
      this.paths = this.paths.filter(x => x !== p);
      this.paths.unshift(p);
      localStorage.setItem(this.opts.storageKey, JSON.stringify(this.paths));
      this._renderList();
    }
    
    if (typeof this.onSelectCallback === 'function') {
      this.onSelectCallback(p);
    }
  }

  /**
   * Entfernt Pfad
   * @param {string} p - Pfad
   * @returns {Promise<void>}
   */
  async removePath(p) {
    try {
      await this.$.ajax({ 
        url: this.opts.deleteUrl, 
        method: 'DELETE', 
        contentType: 'application/json', 
        data: JSON.stringify({ path: p }), 
        dataType: 'json' 
      });
      
      this.paths = this.paths.filter(x => x !== p);
      this._renderList();
    } catch(e) {
      // Local fallback
      this.paths = this.paths.filter(x => x !== p);
      localStorage.setItem(this.opts.storageKey, JSON.stringify(this.paths));
      this._renderList();
    }
  }

  /**
   * Zeigt Dialog an
   * @param {function(string):void} callback - Callback mit gewähltem Pfad
   */
  async showDialog(callback) {
    this.onSelectCallback = callback;
    await this.loadPaths();
    this.$(`#${this.opts.modalId}`).show();
  }

  /**
   * Versteckt Dialog
   */
  hideDialog() {
    this.$(`#${this.opts.modalId}`).hide();
  }

  /**
   * Baut Modal-Dialog auf
   * @private
   */
  _buildModal() {
    const html = `
      <div id="${this.opts.modalId}" style="display:none; position:fixed; right:20px; top:120px; width:450px; z-index:10000;">
        <div style="background:#1a1a1a;color:#fff;padding:15px;border-radius:8px;box-shadow:0 8px 25px rgba(0,0,0,0.7);font-family:monospace;border:2px solid #6cf;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <strong style="color:#6cf;font-size:14px;">📁 Speicherort wählen</strong>
            <button id="${this.opts.modalId}-close" style="background:none;border:0;color:#6cf;cursor:pointer;font-size:18px;padding:0 5px;">✕</button>
          </div>
          <div style="margin-top:8px;">
            <input id="${this.opts.modalId}-input" 
                   placeholder="Neuen Pfad eingeben (Enter zum Speichern)" 
                   style="width:100%;padding:8px;margin-bottom:10px;border-radius:4px;border:1px solid #444;background:#222;color:#fff;font-size:12px;" />
            <div id="${this.opts.modalId}-list" style="max-height:300px;overflow-y:auto;background:#222;border-radius:4px;padding:5px;"></div>
          </div>
        </div>
      </div>
    `;
    
    this.$('body').append(html);

    const self = this;
    this.$(`#${this.opts.modalId}-close`).on('click', () => this.hideDialog());
    
    this.$(`#${this.opts.modalId}-input`).on('keypress', function(e){
      if (e.key === 'Enter') {
        const v = self.$(this).val();
        if (v.trim()) {
          self.addPath(v);
          self.$(this).val('');
        }
      }
    });
  }

  /**
   * Rendert die Pfad-Liste
   * @private
   */
  _renderList() {
    const $list = this.$(`#${this.opts.modalId}-list`);
    $list.empty();
    
    if (!this.paths || this.paths.length === 0) {
      $list.append('<div style="padding:10px;text-align:center;opacity:0.7;font-size:12px;">Keine gespeicherten Pfade</div>');
      return;
    }
    
    for (const p of this.paths) {
      const $row = this.$(`<div style="display:flex;justify-content:space-between;align-items:center;padding:8px;border-radius:4px;margin-bottom:5px;background:#2a2a2a;border:1px solid #333;">
        <div style="flex:1;cursor:pointer;color:#9ff;font-size:11px;word-break:break-all;" title="${p}">${p}</div>
        <div style="margin-left:8px;display:flex;gap:4px;">
          <button class="uscs-select" style="background:#28a745;color:white;border:none;padding:4px 8px;border-radius:3px;font-size:11px;cursor:pointer;">Wählen</button>
          <button class="uscs-delete" style="background:#dc3545;color:white;border:none;padding:4px 8px;border-radius:3px;font-size:11px;cursor:pointer;">Löschen</button>
        </div>
      </div>`);
      
      $row.find('div').first().on('click', () => this.selectPath(p));
      $row.find('.uscs-select').on('click', () => this.selectPath(p));
      $row.find('.uscs-delete').on('click', () => this.removePath(p));
      
      $list.append($row);
    }
  }
}