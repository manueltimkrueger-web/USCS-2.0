// app.js - Korrigierte Initialisierung MIT DownloadManager
class USCApp {
    constructor() {
        // Warte bis DOM vollständig geladen ist
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.init());
        } else {
            this.init();
        }
    }

    init() {
        console.log('🚀 USC Frontend wird initialisiert...');
        
        // Manager erstellen - Reihenfolge ist wichtig!
        this.notificationManager = new NotificationManager();
        this.statsManager = new StatsManager();
        this.webSocketManager = new WebSocketManager(
            null, // TableManager wird später gesetzt
            this.notificationManager, 
            this.statsManager
        );
        
        // DownloadManager erstellen
        this.downloadManager = new DownloadManager(this.notificationManager, this.webSocketManager);
        
        // TableManager JETZT erstellen - mit DownloadManager!
        this.tableManager = new TableManager(this.notificationManager, this.downloadManager); // 👈 DownloadManager hinzufügen
        
        // WebSocketManager den TableManager setzen
        this.webSocketManager.tableManager = this.tableManager;

        console.log('✅ USC Frontend initialisiert - starte WebSocket Verbindung...');
        
        // WebSocket Verbindung starten
        setTimeout(() => {
            this.webSocketManager.connect();
        }, 100);
        
        // Autorefresh für Stats starten
        this.statsManager.startAutoRefresh();
        
        // Globale Referenz für Debugging
        window.app = this;
    }
}

// App starten
$(document).ready(() => {
    console.log('📄 DOM ist ready - starte USC App...');
    window.uscApp = new USCApp();
});