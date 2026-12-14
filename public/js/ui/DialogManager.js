/* DialogManager: singleton to manage modals stack */
(function(global){
  const $ = window.jQuery;

  class DialogManager {
    constructor(){
      this.stack = [];
    }

    open(dialog){
      // close existing if necessary or just stack
      this.stack.push(dialog);
      dialog.open();
      return dialog;
    }

    closeTop(){
      const d = this.stack.pop();
      if (d) d.close();
    }

    closeAll(){
      while(this.stack.length) this.closeTop();
    }

    top(){ return this.stack.length ? this.stack[this.stack.length-1] : null; }
  }

  window.USC = window.USC || {};
  window.USC.DialogManager = new DialogManager();
})(window);
