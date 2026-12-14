const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const bodyParser = require("body-parser");
const WebSocket = require("ws");

const PORT = 8081;
const app = express();

const CSV_FILE = path.join(__dirname, "data", "urls.csv");

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, "public")));

// Route für Root-Pfad
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "uscf.html"));
});

// Init CSV if missing
if (!fs.existsSync(CSV_FILE)) {
  fs.mkdirSync(path.dirname(CSV_FILE), { recursive: true });
  fs.writeFileSync(CSV_FILE, "timestamp,url,info,page,source,status\n", "utf8");
}

// WebSocket Setup
const server = app.listen(PORT, () => {
  console.log(`✅ USC-Server läuft auf http://localhost:${PORT}`);
  console.log(`✅ WebSocket Server bereit auf ws://localhost:${PORT}`);
});

const wss = new WebSocket.Server({ 
  server,
  path: "/"
});

// WebSocket Broadcast
function broadcastToFrontends(data) {
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(data));
    }
  });
}

// Append to CSV
function appendCsv(data) {
  const line = [
    new Date().toISOString(),
    data.url,
    data.info || "",
    data.page || "",
    data.source || "",
    "open"
  ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(",") + "\n";

  fs.appendFileSync(CSV_FILE, line, "utf8");
}

// API routes
app.post("/send_url", (req, res) => {
  try {
    const data = req.body;
    if (!data.url) throw new Error("Missing url");
    appendCsv(data);
    
    // An alle Frontends senden
    broadcastToFrontends({
      type: "new_url",
      data: {
        timestamp: new Date().toISOString(),
        ...data,
        status: "open"
      }
    });
    
    res.json({ status: "ok", message: "USCS bestätigt" });
  } catch (err) {
    res.status(400).json({ status: "error", msg: err.message });
  }
});

app.get("/list", (req, res) => {
  try {
    const csv = fs.readFileSync(CSV_FILE, "utf8");
    res.type("text/csv").send(csv);
  } catch (err) {
    res.status(500).send("Error reading CSV");
  }
});

// WebSocket Connection mit erweitertem Logging
wss.on("connection", (ws, req) => {
  console.log(`✅ Frontend connected via WebSocket from ${req.socket.remoteAddress}`);
  
  ws.send(JSON.stringify({ 
    type: "connected", 
    message: "Mit USC-Server verbunden",
    timestamp: new Date().toISOString()
  }));
  
  ws.on("close", () => {
    console.log("🔌 Frontend WebSocket disconnected");
  });
  
  ws.on("error", (error) => {
    console.log("❌ WebSocket error:", error);
  });
});

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("SIGTERM received, shutting down gracefully");
  server.close(() => {
    console.log("Server closed");
    process.exit(0);
  });
});