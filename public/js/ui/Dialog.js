/* Dialog.js - Basis-Dialog auf jQuery-Basis */
(function(global){
  const $ = window.jQuery;

  class Dialog {
    constructor(opts = {}){
      this.title = opts.title || 'Dialog';
      this.content = opts.content || '';
      this.modalId = opts.modalId || `usc-dialog-${Math.random().toString(36).slice(2,9)}`;
      this.width = opts.width || 480;
      this.onOpen = opts.onOpen || null;
      this.onClose = opts.onClose || null;
      this.$el = null;
    }

    render(){
      if (this.$el) return this.$el; // already rendered

      const html = `
        <div id="${this.modalId}" class="usc-modal-overlay">
          <div class="usc-modal" role="dialog" aria-modal="true" aria-labelledby="${this.modalId}-title" style="width:${this.width}px">
            <div class="usc-modal-header">
              <div id="${this.modalId}-title" class="usc-modal-title">${this.title}</div>
              <button class="usc-modal-close" title="Schließen">✖</button>
            </div>
            <div class="usc-modal-body">${this.content}</div>
            <div class="usc-modal-footer"></div>
          </div>
        </div>
      `;

      this.$el = $(html).appendTo('body').hide();
      this._bindBaseEvents();
      return this.$el;
    }

    _bindBaseEvents(){
      const self = this;
      this.$el.on('click', function(e){
        if (e.target === this) self.close();
      });
      this.$el.find('.usc-modal-close').on('click', ()=> this.close());

      // ESC to close
      $(document).on('keydown.' + this.modalId, function(e){
        if (e.key === 'Escape') self.close();
      });
    }

    open(){
      this.render();
      this.$el.fadeIn(120);
      if (typeof this.onOpen === 'function') this.onOpen();
    }

    close(){
      if (!this.$el) return;
      this.$el.fadeOut(80, ()=>{
        this.$el.remove();
        this.$el = null;
        $(document).off('keydown.' + this.modalId);
        if (typeof this.onClose === 'function') this.onClose();
      });
    }

    setContent(html){
      this.content = html;
      if (this.$el) this.$el.find('.usc-modal-body').html(html);
    }

    setFooter(html){
      if (!this.$el) this.render();
      this.$el.find('.usc-modal-footer').html(html);
    }
  }

  global.USC = global.USC || {};
  global.USC.Dialog = Dialog;
})(window);
