/* PathStorage.js - LocalStorage + optional server sync for saved paths */
(function(global){
  const LS_KEY = 'usc_save_paths_v1';
  const $ = window.jQuery;

  class PathStorage {
    constructor(opts = {}){
      this.apiBase = opts.apiBase || '/api/savepaths';
      this.typeKey = opts.typeKey || 'default';
    }

    _readLocal(){
      try{
        const raw = localStorage.getItem(LS_KEY);
        return raw ? JSON.parse(raw) : {};
      }catch(e){ return {}; }
    }

    _writeLocal(obj){
      try{ localStorage.setItem(LS_KEY, JSON.stringify(obj)); }catch(e){}
    }

    getAll(){
      return this._readLocal();
    }

    get(type = 'default'){
      const all = this._readLocal();
      return all[type] || [];
    }

    /**
     * push a path to the front of the list (no dupes), keep max 20 entries
     */
    push(type = 'default', p){
      if (!p) return;
      const all = this._readLocal();
      all[type] = all[type] || [];
      // remove duplicates
      all[type] = all[type].filter(x => x !== p);
      // add to front
      all[type].unshift(p);
      // keep max 20
      all[type] = all[type].slice(0,20);
      this._writeLocal(all);
      // try server sync async but do not throw
      this._syncToServer(type, all[type]).catch(()=>{});
    }

    setAsLast(type='default', p){
      this.push(type, p);
    }

    remove(type='default', p){
      const all = this._readLocal();
      if (!all[type]) return;
      all[type] = all[type].filter(x => x !== p);
      this._writeLocal(all);
      // server delete optional
      this._deleteFromServer(type, p).catch(()=>{});
    }

    async _syncToServer(type, list){
      // optional: if server endpoint exists
      if (!this.apiBase) return;
      try{
        // Try sending a consolidated list first
        const res = await $.ajax({
          url: this.apiBase,
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ type, list }),
          timeout: 5000
        });
        if (res && res.ok === false) {
          console.warn('[PathStorage] Server save returned ok:false', res);
        }
      }catch(err){
        // fallback: try single-path push (best-effort)
        try{
          // when list is an array, try pushing first element only (best-effort)
          const single = Array.isArray(list) && list.length ? list[0] : null;
          if (single) {
            await $.ajax({
              url: this.apiBase,
              method: 'POST',
              contentType: 'application/json',
              data: JSON.stringify({ type, path: single }),
              timeout: 3000
            });
          }
        }catch(e2){
          console.warn('[PathStorage] _syncToServer failed (both attempts)', err && err.responseText ? err.responseText : err);
        }
      }
    }

    async _deleteFromServer(type, path){
      if (!this.apiBase) return;
      try{
        await $.ajax({ url: this.apiBase, method: 'DELETE', contentType: 'application/json', data: JSON.stringify({ type, path }), timeout: 4000 });
      }catch(e){}
    }
  }

  window.USC = window.USC || {};
  window.USC.PathStorage = new PathStorage();
})(window);
