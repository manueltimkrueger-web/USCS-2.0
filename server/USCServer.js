// USCServer.js
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const { mountBridge } = require('./bridge/bridge');

const ConfigManager = require('./modules/ConfigManager');
const CSVManager = require('./modules/CSVManager');
const WebSocketManager = require('./modules/WebSocketManager');
const RouteManager = require('./modules/RouteManager');
const DownloadManager = require('./modules/DownloadManager'); // <- DIESE ZEILE EINFÜGEN

const SavePathsRouter = require('./modules/SavePathsRouter'); // 👈 NEU HINZUFÜGEN

class USCServer {
    constructor() {
        this.config = new ConfigManager();
        this.csvManager = new CSVManager(this.config.dataPath);
        this.app = express();
        this.server = null;
        this.webSocketManager = null;
        this.routeManager = null;
        
        this.setupExpress();
    }

 setupExpress() {
    if (this.config.get('security.cors')) {
        this.app.use(cors());
    }
    
    this.app.use(bodyParser.json());
    this.app.use(express.static(this.config.publicPath));
    mountBridge(this.app, this.config);

    // 👇 DIESE ZEILE EINFÜGEN (nach bodyParser, vor Error Handling):
    // this.app.use('/api/savepaths', SavePathsRouter);

    // Error Handling Middleware
    this.app.use((error, req, res, next) => {
        console.error('Server Error:', error);
        res.status(500).json({ 
            status: 'error', 
            message: 'Interner Server Fehler' 
        });
    });
}

    async start() {
        try {
            // Server starten
            this.server = this.app.listen(this.config.port, this.config.host, () => {
                console.log(`✅ USC-Server läuft auf http://${this.config.host}:${this.config.port}`);
            });

            // WebSocket Manager initialisieren
            this.webSocketManager = new WebSocketManager(this.server);

            // DownloadManager initialisieren
            this.downloadManager = new DownloadManager(this.webSocketManager, this.config);

            // Route Manager initialisieren
            this.routeManager = new RouteManager(this.csvManager, this.webSocketManager, this.downloadManager);

            this.app.use('/', this.routeManager.getRouter());

            console.log(`✅ WebSocket Server bereit auf ws://${this.config.host}:${this.config.port}`);
            console.log(`✅ Datenverzeichnis: ${path.resolve(this.config.dataPath)}`);
            console.log(`✅ Download Manager initialisiert`);

            this.setupGracefulShutdown();
            
            return this;

        } catch (error) {
            console.error('❌ Fehler beim Starten des Servers:', error);
            throw error;
        }
    }

    setupGracefulShutdown() {
        const gracefulShutdown = (signal) => {
            console.log(`\n${signal} empfangen, fahre Server herunter...`);
            if (this.server) {
                this.server.close(() => {
                    console.log('✅ Server erfolgreig heruntergefahren');
                    process.exit(0);
                });
            }
        };

        process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
        process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    }

    stop() {
        if (this.server) {
            this.server.close();
            console.log('🔌 Server gestoppt');
        }
    }

    // Getter für Status-Informationen
    getStatus() {
        return {
            running: !!this.server,
            port: this.config.port,
            host: this.config.host,
            connectedClients: this.webSocketManager ? this.webSocketManager.getClientCount() : 0,
            totalUrls: this.csvManager.getAllVideoUrls().length
        };
    }
}

module.exports = USCServer;
