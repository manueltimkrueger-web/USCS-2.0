class NotificationManager {
    constructor() {
        this.colors = {
            success: '#28a745',
            error: '#dc3545', 
            info: '#17a2b8'
        };
    }

    show(message, type = 'info') {
        const notification = $('<div>')
            .addClass('notification')
            .text(message)
            .css({
                'position': 'fixed',
                'top': '20px',
                'right': '20px',
                'background': this.colors[type] || this.colors.info,
                'color': 'white',
                'padding': '12px 20px',
                'border-radius': '5px',
                'z-index': '1000',
                'font-weight': 'bold',
                'box-shadow': '0 4px 12px rgba(0,0,0,0.3)',
                'max-width': '400px'
            })
            .appendTo('body');
            
        setTimeout(() => {
            notification.fadeOut(() => notification.remove());
        }, 4000);

        return notification;
    }

    showSuccess(message) {
        return this.show(message, 'success');
    }

    showError(message) {
        return this.show(message, 'error');
    }

    showInfo(message) {
        return this.show(message, 'info');
    }
}