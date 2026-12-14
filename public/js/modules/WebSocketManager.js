class WebSocketManager {
    constructor(tableManager, notificationManager, statsManager) {
        this.tableManager = tableManager;
        this.notificationManager = notificationManager;
        this.statsManager = statsManager;
        this.ws = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.statusElement = $('#status');
    }

    connect() {
        try {
            console.log('🔄 Versuche WebSocket-Verbindung zu ws://localhost:8081');
            this.ws = new WebSocket('ws://localhost:8081');
            
            this.ws.onopen = () => this.onOpen();
            this.ws.onmessage = (event) => this.onMessage(event);
            this.ws.onclose = (event) => this.onClose(event);
            this.ws.onerror = (error) => this.onError(error);
            
        } catch (error) {
            console.error('❌ Fehler beim Erstellen des WebSockets:', error);
            this.onError(error);
        }
    }

    // In WebSocketManager.js - onOpen Methode erweitern
    onOpen() {
        console.log('✅ WebSocket verbunden mit Server');
        this.statusElement.text('✅ Mit USC-Server verbunden').addClass('connected');
        this.reconnectAttempts = 0;
        
        // Warte kurz bevor Daten geladen werden
        setTimeout(() => {
            this.loadExistingUrls();
            this.statsManager.load();
        }, 500);
    }

    
    
    
    
    
    onMessage(event) {
        const message = JSON.parse(event.data);
        console.log('📨 WebSocket Nachricht:', message);
        
        if (message.type === 'new_url') {
            // 👇 NEUE URL ALS JOB BEHANDELN
            const jobData = {
                ...message.data,
                status: 'queued', // 👈 Status setzen
                id: message.data.timestamp || 'job_' + Date.now(),
                progress: { percent: 0 },
                canResume: true
            };
            console.log('🎯 Neue URL als Job:', jobData);
            this.tableManager.addRow(jobData);
            
        } else if (message.type === 'connected') {
            console.log('Server:', message.message);
            
        } else if (message.type === 'url_updated') {
            // Hier könnten wir URL-Updates behandeln
            console.log('URL aktualisiert:', message.data);
            
        } else if (message.type === 'download_progress') {
            // Download-Fortschritt behandeln
            console.log('Download Progress:', message.data);
        }
    }







    onClose(event) {
        console.log('🔌 WebSocket geschlossen - Code:', event.code, 'Reason:', event.reason);
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            const delay = Math.min(1000 * this.reconnectAttempts, 5000);
            this.statusElement.text(`❌ Verbindung verloren - Neuer Versuch in ${delay/1000}s... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`).removeClass('connected');
            setTimeout(() => this.connect(), delay);
        } else {
            this.statusElement.text('❌ Verbindung fehlgeschlagen - Bitte Seite neu laden').removeClass('connected');
        }
    }

    onError(error) {
        console.log('❌ WebSocket Fehler:', error);
        this.statusElement.text('❌ Verbindungsfehler').removeClass('connected');
    }

    async loadExistingUrls() {
        try {
            const csvData = await $.get('/list');
            const lines = csvData.split('\n').slice(1).filter(line => line.trim());
            console.log(`📊 Lade ${lines.length} vorhandene URLs`);
            
            lines.forEach(line => {
                const data = Parser.parseCSVLine(line);
                if (data && data.length >= 7) {
                    const urlData = {
                        timestamp: data[0],
                        url: data[1],
                        info: data[2],
                        page: data[3],
                        source: data[4],
                        status: data[5],
                        metadata: data[6]
                    };
                    this.tableManager.addRow(urlData);
                }
            });
        } catch (error) {
            console.log('Keine vorhandenen URLs gefunden oder Fehler:', error);
        }
    }

    send(data) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(data));
        } else {
            console.warn('WebSocket nicht verbunden');
        }
    }

    disconnect() {
        if (this.ws) {
            this.ws.close();
        }
    }
}