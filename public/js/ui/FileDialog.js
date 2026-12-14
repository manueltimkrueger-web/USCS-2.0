/* FileDialog.js - specific dialog for selecting folder/path and file name
   Relies on USC.Dialog and USC.PathStorage
*/
(function(global){
  const $ = window.jQuery;
  const Dialog = global.USC && global.USC.Dialog;
  const PathStorage = global.USC && global.USC.PathStorage;

  if (!Dialog) throw new Error('USC.Dialog is required');
  if (!PathStorage) throw new Error('USC.PathStorage is required');

  class FileDialog extends Dialog {
    /**
     * opts: { title, type, suggestedName, onSelect(path, filename) }
     */
    constructor(opts = {}){
      super({ title: opts.title || 'Speicherort wählen', width: opts.width || 560 });
      this.type = opts.type || 'default';
      this.suggestedName = opts.suggestedName || '';
      this.onSelect = opts.onSelect || function(){ };
    }

    render(){
      const lastPaths = PathStorage.get(this.type) || [];
      const lastHtml = lastPaths.map(p => `<div class="usc-path-item" data-path="${p}">${p}</div>`).join('');

      this.content = `
        <div class="usc-file-dialog">
          <div class="usc-row">
            <label>Letzte Pfade</label>
            <div class="usc-last-paths">${ lastHtml || '<div class="usc-empty">Keine gespeicherten Pfade</div>'}</div>
          </div>

          <div class="usc-row">
            <label for="usc-file-path">Pfad</label>
            <input type="text" id="usc-file-path" class="usc-input" placeholder="Zielordner" />
            <button id="usc-browse-btn" class="usc-btn">Durchsuchen…</button>
          </div>

          <div class="usc-row">
            <label for="usc-file-name">Dateiname</label>
            <input type="text" id="usc-file-name" class="usc-input" value="${this.suggestedName}" />
          </div>

          <div class="usc-row note">Hinweis: Browser liefert keinen vollständigen lokalen Pfad. Prüfe Pfad/Dateiname bevor du speicherst.</div>
        </div>
      `;

      super.render();

      const self = this;
      const $el = this.$el;

      // fill last path input
      const first = lastPaths.length ? lastPaths[0] : '';
      $el.find('#usc-file-path').val(first);

      // click on last paths to select
      $el.find('.usc-path-item').on('click', function(){
        const p = $(this).data('path');
        $el.find('#usc-file-path').val(p);
      });

      // browse -> file input (only file, not folder) - for convenience
      let $fileInput = $el.find('#usc-native-file-input');
      if ($fileInput.length === 0) {
        // webkitdirectory / folder selection not uniformly supported; we use regular file input
        $fileInput = $('<input type="file" id="usc-native-file-input" style="display:none" />');
        $fileInput.appendTo($el);
      }

      $el.find('#usc-browse-btn').on('click', function(){
        $fileInput.trigger('click');
      });

      // === UPDATED: safer change handler that fills filename and a plausible full path ===
      $fileInput.on('change', function(e){
        const f = this.files && this.files[0];
        if (f) {
          const name = f.name || '';
          $el.find('#usc-file-name').val(name);

          // If path is empty, combine with last saved folder
          const currentPath = $el.find('#usc-file-path').val().trim();
          if (!currentPath) {
            const last = PathStorage.get(self.type) || [];
            const base = last.length ? last[0] : '';
            if (base) {
              // simple join, keep platform-agnostic separator handling minimal
              const sep = base.endsWith('/') || base.endsWith('\\') ? '' : '/';
              $el.find('#usc-file-path').val(base + sep + name);
            }
          }

          // Inform user (console + small annotation)
          console.info('[USC] Datei gewählt. Browser liefert keinen vollständigen Systempfad; überprüfe Pfad vor dem Speichern.');
        }
      });

      // footer buttons
      const footerHtml = `
        <button class="usc-btn usc-primary" id="usc-file-ok">Speichern</button>
        <button class="usc-btn" id="usc-file-cancel">Abbrechen</button>
      `;
      this.setFooter(footerHtml);

      $el.find('#usc-file-cancel').on('click', ()=> this.close());

      $el.find('#usc-file-ok').on('click', ()=>{
        const path = $el.find('#usc-file-path').val().trim();
        const filename = $el.find('#usc-file-name').val().trim();
        if (!path) { alert('Bitte Pfad angeben'); return; }
        if (!filename) { alert('Bitte Dateiname angeben'); return; }

        // persist the folder part (we store the folder, not the filename)
        // If user provided a full path like D:/foo/bar/file.mp4, extract folder
        const folder = (function(p){
          // naive extraction: if ends with a filename-like part (has dot), chop last segment
          const lastSep = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
          if (lastSep > 0) return p.substring(0, lastSep);
          return p;
        })(path);

        if (folder) {
          PathStorage.setAsLast(this.type, folder);
        }

        // callback: we pass fullPathCandidate and filename separately
        const fullPathCandidate = path.endsWith('/') || path.endsWith('\\') ? (path + filename) : path;
        try{ this.onSelect(fullPathCandidate, filename); }catch(e){ console.error(e); }
        this.close();
      });
    }
  }

  window.USC = window.USC || {};
  window.USC.FileDialog = FileDialog;
})(window);
