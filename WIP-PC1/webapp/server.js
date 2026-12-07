const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");
const express = require("express");
const { WebSocketServer } = require("ws");
const QRCode = require("qrcode");

const PORT = process.env.PORT || 3000;
let espBaseUrl = process.env.ESP_URL || "http://192.168.4.1"; // Default ESP AP IP

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.get("/vendor/jsQR.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules", "jsqr", "dist", "jsQR.js"));
});

// Load patrimony database
function loadDb() {
  const dbPath = path.join(__dirname, "patrimony_db.json");
  return JSON.parse(fs.readFileSync(dbPath, "utf8"));
}

// Look up a scanned UUID in patrimony_db.json
app.get("/api/patrimony/:uuid", (req, res) => {
  const uuid = req.params.uuid.trim();
  const db = loadDb();
  if (db[uuid]) {
    return res.json({ found: true, item: db[uuid] });
  }
  return res.json({
    found: false,
    item: {
      uuid,
      title: "Unregistered Heritage Artifact",
      era: "Unknown Era",
      location: "Patrimony Zone",
      description: `Scanned raw UUID: ${uuid}. Add this UUID to patrimony_db.json to customize its AR story and 3D model.`,
      modelUrl: "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
      audioText: `Scanned unregistered artifact with ID ${uuid}.`
    }
  });
});

// Generate a real scannable QR code PNG for any raw UUID
app.get("/api/qr/:uuid", async (req, res) => {
  try {
    const uuid = req.params.uuid.trim();
    const buf = await QRCode.toBuffer(uuid, { width: 256, margin: 2, errorCorrectionLevel: "M" });
    res.setHeader("Content-Type", "image/png");
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Run headless algorithm benchmark and return visual trial traces
app.get("/api/benchmark", (_req, res) => {
  try {
    const { runBenchmark } = require("./benchmark.js");
    res.json(runBenchmark(10, 75));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Configure ESP IP dynamically from User Phone UI
app.post("/api/esp/config", (req, res) => {
  if (req.body && req.body.espUrl) {
    espBaseUrl = req.body.espUrl.replace(/\/+$/, "");
  }
  res.json({ espBaseUrl });
});

app.get("/api/esp/config", (_req, res) => {
  res.json({ espBaseUrl });
});

// Proxy car commands to the ESP (avoids HTTPS -> HTTP mixed-content blocks on mobile)
app.get("/api/car/cmd", (req, res) => {
  const cmd = req.query.c;
  if (!cmd) return res.status(400).json({ error: "Missing ?c=" });

  const targetUrl = `${espBaseUrl}/cmd?c=${encodeURIComponent(cmd)}`;
  http
    .get(targetUrl, { timeout: 1500 }, (espRes) => {
      let data = "";
      espRes.on("data", (chunk) => (data += chunk));
      espRes.on("end", () => res.status(espRes.statusCode).send(data));
    })
    .on("error", (err) => {
      res.status(502).json({ error: "ESP unreachable", details: err.message, targetUrl });
    });
});

// Use HTTPS if certs exist (required by mobile browsers for camera/WebXR on LAN IPs)
const keyPath = path.join(__dirname, "certs", "key.pem");
const certPath = path.join(__dirname, "certs", "cert.pem");
let server;
let protocol = "http";

if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  server = https.createServer(
    { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
    app
  );
  protocol = "https";
} else {
  server = http.createServer(app);
}

// WebSocket server for real-time Car Phone -> User Phone events
const wss = new WebSocketServer({ server });

wss.on("connection", (ws) => {
  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    // Broadcast QR scans, sensor telemetry, and camera snapshots to all connected clients
    const payload = JSON.stringify(msg);
    wss.clients.forEach((client) => {
      if (client !== ws && client.readyState === 1) {
        client.send(payload);
      }
    });
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Patrimony Car server running on ${protocol}://0.0.0.0:${PORT}`);
  console.log(`  Car Phone (QR + Sensors): ${protocol}://<YOUR_PC_IP>:${PORT}/car.html`);
  console.log(`  User Phone (Remote + AR): ${protocol}://<YOUR_PC_IP>:${PORT}/user.html`);
  console.log(`  ESP target URL: ${espBaseUrl}`);
});
