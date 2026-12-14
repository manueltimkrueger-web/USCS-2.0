/* FileDialogController - MVC controller for opening dialog from UI */
(function(global){
  const $ = window.jQuery;
  const DialogManager = global.USC && global.USC.DialogManager;
  const FileDialog = global.USC && global.USC.FileDialog;

  class FileDialogController {
    constructor(opts = {}){
      this.type = opts.type || 'downloads';
    }

    open(options = {}){
      const dlg = new FileDialog({ title: options.title || 'Speicherort wählen', type: options.type || this.type, suggestedName: options.suggestedName || '', onSelect: options.onSelect || function(){} });
      DialogManager.open(dlg);
      return dlg;
    }
  }

  window.USC = window.USC || {};
  window.USC.FileDialogController = new FileDialogController();
})(window);
