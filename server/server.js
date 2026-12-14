// server/server.js
const USCServer = require('./USCServer');

// Server erstellen und starten
const server = new USCServer();

server.start().catch(error => {
    console.error('❌ USC-Server konnte nicht gestartet werden:', error);
    process.exit(1);
});

// Für Testing etc. exportieren
module.exports = server;