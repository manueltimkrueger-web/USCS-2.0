// modules/WebSocketManager.js
const WebSocket = require('ws');

class WebSocketManager {
    constructor(server) {
        this.wss = new WebSocket.Server({ server, path: "/" });
        this.clients = new Set();
        this.setupEventHandlers();
    }
    
    setupEventHandlers() {
        this.wss.on('connection', (ws, req) => {
            console.log(`✅ Frontend connected via WebSocket from ${req.socket.remoteAddress}`);
            console.log(`✅ Headers:`, req.headers);
            this.clients.add(ws);
            
            this.sendToClient(ws, {
                type: "connected",
                message: "Mit USC-Server verbunden",
                timestamp: new Date().toISOString()
            });
            
            ws.on('close', (code, reason) => {
                console.log(`🔌 Frontend WebSocket disconnected - Code: ${code}, Reason: ${reason}`);
                this.clients.delete(ws);
            });
            
            ws.on('error', (error) => {
                console.error(`❌ WebSocket error:`, error);
                this.clients.delete(ws);
            });
            
            // Ping/Pong zur Verbindungsüberwachung
            ws.isAlive = true;
            ws.on('pong', () => {
                ws.isAlive = true;
            });
        });
        
        // Herzschlag-Interval
        setInterval(() => {
            this.wss.clients.forEach((ws) => {
                if (ws.isAlive === false) {
                    console.log('💔 WebSocket connection terminated (no pong)');
                    return ws.terminate();
                }
                ws.isAlive = false;
                ws.ping();
            });
        }, 30000);
    }
    
 
 
 

 
 
 
 
 
 
 
 
    broadcast(data) {
        const message = JSON.stringify(data);
        this.clients.forEach(client => {
            if (client.readyState === WebSocket.OPEN) {
                client.send(message);
            }
        });
    }
    
    sendToClient(client, data) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(data));
        }
    }
    
    getClientCount() {
        return this.clients.size;
    }
}

module.exports = WebSocketManager;