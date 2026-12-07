/*
 * Patrimony Car Simulator
 * Runs:
 *  1) Virtual ESP8266/ESP32 HTTP server on http://127.0.0.1:8081 (/cmd, /status)
 *  2) Virtual Arduino UNO R3 state machine (manual commands, 1s watchdog, 3-IR line following,
 *     rear ultrasonic backup, junction choice L/F/R, QR exhibit stop/resume, encoders)
 *  3) Virtual Car-Mounted Phone (locates QR UUID plaques, stops car at exhibit, streams telemetry)
 *  4) The real Relay Server (server.js) on port 3000 pointed at the Virtual ESP
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const { WebSocket } = require("ws");

const LEARNED_MAP_PATH = path.join(__dirname, "learned_map.json");

const VIRTUAL_ESP_PORT = 8081;
process.env.ESP_URL = `http://127.0.0.1:${VIRTUAL_ESP_PORT}`;

// Start the real relay server on port 3000 only when run directly
if (require.main === module) {
  require("./server.js");
}

// --- Complex Multi-Junction Museum Track (800 x 500) ---
const TRACK_BRANCHES = [
  // Main gallery spine (Entry -> J1 -> J2 -> J3 -> Dead End #2)
  [
    { x: 110, y: 250 },
    { x: 710, y: 250 }
  ],
  // North Wing Loop (J1 -> QR #1 Roman Amphora -> J2)
  [
    { x: 240, y: 250 },
    { x: 240, y: 100 },
    { x: 440, y: 100 },
    { x: 440, y: 250 }
  ],
  // South Wing Loop (J1 -> QR #2 Bronze Astrolabe -> J2)
  [
    { x: 240, y: 250 },
    { x: 240, y: 400 },
    { x: 440, y: 400 },
    { x: 440, y: 250 }
  ],
  // East Alcove Spur (J3 -> QR #3 Byzantine Mosaic -> Dead End #1)
  [
    { x: 580, y: 250 },
    { x: 580, y: 100 },
    { x: 700, y: 100 }
  ],
  // South-East Connector (J3 -> J4)
  [
    { x: 580, y: 250 },
    { x: 580, y: 400 },
    { x: 440, y: 400 }
  ]
];

const JUNCTIONS = [
  { id: "J1 (Main Hall)", x: 240, y: 250, dirs: [0, -Math.PI / 2, Math.PI / 2, Math.PI] },
  { id: "J2 (Central Hub)", x: 440, y: 250, dirs: [0, -Math.PI / 2, Math.PI / 2, Math.PI] },
  { id: "J3 (East Wing)", x: 580, y: 250, dirs: [0, -Math.PI / 2, Math.PI / 2, Math.PI] },
  { id: "J4 (South Corner)", x: 440, y: 400, dirs: [-Math.PI / 2, Math.PI, 0] }
];

const DEAD_ENDS = [
  { x: 700, y: 100, label: "DEAD END 1" },
  { x: 710, y: 250, label: "DEAD END 2" }
];

// Note: sim.js has NO prior knowledge of QR code locations!
// QR codes are discovered purely by the Car Phone POV camera (jsQR) sending `qr_visual` events.

// --- Virtual UNO State ---
const car = {
  x: 130,
  y: 250,
  angle: 0, // Facing right toward J1 (240, 250)
  motorSpeed: 160,
  activeSpeed: 160,
  lineFollowMode: false,
  autoExploreMode: false,
  lineState: "TRACKING", // TRACKING | REVERSING | SEEKING | WAIT_CHOICE | QR_ROTATING | QR_POSITIONING | QR_PAUSED | QR_RETURNING
  lineLostSince: 0,
  recoveryStartTime: 0,
  qrPausedAt: 0,
  seekLeft: true,
  junctionCooldownUntil: 0,
  currentAction: "S",
  lastCmdTime: Date.now(),
  lastCmd: "NONE",
  lastReply: "UNO_CAR_READY",
  encoders: [0, 0, 0, 0],
  sensors: { L: false, C: false, R: false },
  rearDistCm: 200,
  mappedPath: [],
  discoveredDeadEnds: [],
  discoveredQrs: [],
  visitedRegions: {}, // "gx,gy" -> visit count
  junctionExits: {},  // "J1:L" -> times taken
  deadEndExits: {},   // "J3:F" -> true if led directly to dead end
  lastJunctionTaken: null,
  lastRegionKey: "",
  regionStatus: "MANUAL",
  activeJunction: null,
  activeQr: null,
  preQrAngle: 0,
  preQrX: 130,
  preQrY: 250,
  visualQr: null,
  pendingQrUuid: null
};

const lastPlaqueScan = new Map();

function loadLearnedMap() {
  try {
    if (fs.existsSync(LEARNED_MAP_PATH)) {
      return JSON.parse(fs.readFileSync(LEARNED_MAP_PATH, "utf8"));
    }
  } catch {}
  return { deepSearchDone: false, qrs: [], deadEnds: [], visitedRegions: {} };
}

function saveLearnedMap(data) {
  try {
    fs.writeFileSync(LEARNED_MAP_PATH, JSON.stringify(data, null, 2));
  } catch {}
}

let savedMap = loadLearnedMap();

function resetCar() {
  savedMap = loadLearnedMap();
  const hasSaved = savedMap.qrs && savedMap.qrs.length > 0;

  car.x = 130;
  car.y = 250;
  car.angle = 0;
  car.motorSpeed = 160;
  car.activeSpeed = 160;
  car.lineFollowMode = false;
  car.autoExploreMode = false;
  car.deepSearchMode = !hasSaved;
  car.lineState = "TRACKING";
  car.lineLostSince = 0;
  car.recoveryStartTime = 0;
  car.qrPausedAt = 0;
  car.seekLeft = true;
  car.junctionCooldownUntil = 0;
  car.currentAction = "S";
  car.lastCmdTime = Date.now();
  car.lastCmd = "RESET";
  car.lastReply = "UNO_CAR_READY";
  car.encoders = [0, 0, 0, 0];
  car.rearDistCm = 200;
  car.mappedPath = [{ x: 130, y: 250 }];
  car.discoveredDeadEnds = hasSaved ? [...savedMap.deadEnds] : [];
  car.discoveredQrs = hasSaved ? [...savedMap.qrs] : [];
  car.visitedRegions = hasSaved ? { ...savedMap.visitedRegions } : { "3,6": 1 };
  car.junctionExits = {};
  car.deadEndExits = hasSaved && savedMap.deadEndExits ? { ...savedMap.deadEndExits } : {};
  car.lastJunctionTaken = null;
  car.lastRegionKey = "3,6";
  car.regionStatus = hasSaved ? "SAVED MAP" : "DEEP SEARCH";
  car.activeJunction = null;
  car.activeQr = null;
  car.preQrAngle = 0;
  car.preQrX = 130;
  car.preQrY = 250;
  car.visualQr = null;
  car.pendingQrUuid = null;
  car.targetSavedQr = null;
  lastPlaqueScan.clear();
}
resetCar();

function persistCurrentMap(markDone = false) {
  const existing = loadLearnedMap();
  saveLearnedMap({
    deepSearchDone: markDone || existing.deepSearchDone || car.discoveredQrs.length > 0,
    qrs: car.discoveredQrs,
    deadEnds: car.discoveredDeadEnds,
    deadEndExits: car.deadEndExits,
    visitedRegions: car.visitedRegions
  });
}

function clearLearnedMap() {
  try {
    if (fs.existsSync(LEARNED_MAP_PATH)) fs.unlinkSync(LEARNED_MAP_PATH);
  } catch {}
  resetCar();
}

function getRegionKey(px, py) {
  return `${Math.floor(px / 40)},${Math.floor(py / 40)}`;
}

function updateRegionLearning() {
  const key = getRegionKey(car.x, car.y);
  if (key !== car.lastRegionKey) {
    car.lastRegionKey = key;
    car.visitedRegions[key] = (car.visitedRegions[key] || 0) + 1;
  }
  const visits = car.visitedRegions[key] || 1;
  if (car.autoExploreMode) {
    if (visits <= 1) {
      car.activeSpeed = 140;
      car.regionStatus = "NEW (Slow 140)";
    } else {
      car.activeSpeed = 215;
      car.regionStatus = `SEEN x${visits} (Fast 215)`;
    }
  } else {
    car.activeSpeed = car.lineFollowMode ? Math.min(car.motorSpeed, 150) : car.motorSpeed;
    car.regionStatus = visits <= 1 ? "NEW" : `SEEN x${visits}`;
  }
}

function toCardinal(angleRad) {
  const a = ((angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.round(a / (Math.PI / 2)) % 4; // 0=East, 1=South, 2=West, 3=North
}

function chooseAutonomousDirection(j, options) {
  const dirOffset = { L: -Math.PI / 2, F: 0, R: Math.PI / 2 };
  const incomingCardinal = toCardinal(car.angle + Math.PI); // Direction we just came from
  // Record that we already traversed the incoming edge into this junction
  const inKey = `${j.id}:${incomingCardinal}`;
  car.junctionExits[inKey] = (car.junctionExits[inKey] || 0) + 1;

  let bestOpt = options[0];
  let bestScore = Infinity;
  let bestWorldKey = `${j.id}:${toCardinal(car.angle)}`;

  for (const opt of options) {
    const testAngle = normAngle(car.angle + dirOffset[opt]);
    const outCardinal = toCardinal(testAngle);
    const worldKey = `${j.id}:${outCardinal}`;
    let score = 0;

    // 1. Never re-enter a world-cardinal branch that led to a dead end
    if (car.deadEndExits[worldKey]) {
      score += 10000;
    }

    // 2. Strongly prefer untried world-cardinal exits from this junction
    score += (car.junctionExits[worldKey] || 0) * 120;

    // 3. Avoid immediately U-turning back the way we came unless no other choice
    if (outCardinal === incomingCardinal) {
      score += 80;
    }

    // 4. Multi-step lookahead (45px, 90px, 135px, 180px) for region familiarity & dead-end proximity
    for (const stepDist of [45, 90, 135, 180]) {
      const lx = j.x + Math.cos(testAngle) * stepDist;
      const ly = j.y + Math.sin(testAngle) * stepDist;
      const key = getRegionKey(lx, ly);
      score += (car.visitedRegions[key] || 0) * 10;
      for (const de of car.discoveredDeadEnds) {
        if (Math.hypot(lx - de.x, ly - de.y) < 50) score += 2000;
      }
    }

    score += Math.random() * 0.2;
    if (score < bestScore) {
      bestScore = score;
      bestOpt = opt;
      bestWorldKey = worldKey;
    }
  }

  car.junctionExits[bestWorldKey] = (car.junctionExits[bestWorldKey] || 0) + 1;
  car.lastJunctionTaken = bestWorldKey;
  return bestOpt;
}

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function getAvailableOptions(j) {
  const opts = [];
  const checkDir = (targetAngle, code) => {
    if (j.dirs.some((d) => Math.abs(normAngle(d - targetAngle)) < 0.6)) {
      opts.push(code);
    }
  };
  checkDir(normAngle(car.angle - Math.PI / 2), "L");
  checkDir(normAngle(car.angle), "F");
  checkDir(normAngle(car.angle + Math.PI / 2), "R");
  return opts;
}

// Rear ultrasonic raycast (returns distance in cm behind the car, 1px = 4cm)
function readRearUltrasonicCm() {
  const backCos = -Math.cos(car.angle);
  const backSin = -Math.sin(car.angle);
  const maxPx = 75;
  for (let d = 2; d <= maxPx; d += 2) {
    const px = car.x + backCos * (18 + d);
    const py = car.y + backSin * (18 + d);
    if (px <= 25 || px >= 775 || py <= 25 || py >= 475) {
      return Math.round(d * 4);
    }
    for (const de of DEAD_ENDS) {
      if (Math.hypot(px - (de.x + 36), py - de.y) < 10) {
        return Math.round(d * 4);
      }
    }
  }
  return 300;
}

// Distance from point (px, py) to any branch segment
function isOnLine(px, py) {
  const lineHalfWidth = 12;
  for (const branch of TRACK_BRANCHES) {
    for (let i = 0; i < branch.length - 1; i++) {
      const a = branch[i];
      const b = branch[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      let t = ((px - a.x) * dx + (py - a.y) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const projX = a.x + t * dx;
      const projY = a.y + t * dy;
      if (Math.hypot(px - projX, py - projY) <= lineHalfWidth) return true;
    }
  }
  return false;
}

function sampleSensors() {
  const forwardOffset = 22;
  const sideOffset = 18;
  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);

  const cx = car.x + cos * forwardOffset;
  const cy = car.y + sin * forwardOffset;

  const lx = cx + sin * sideOffset;
  const ly = cy - cos * sideOffset;
  const rx = cx - sin * sideOffset;
  const ry = cy + cos * sideOffset;

  car.sensors.L = isOnLine(lx, ly);
  car.sensors.C = isOnLine(cx, cy);
  car.sensors.R = isOnLine(rx, ry);
}

function handleUnoCommand(cmd, now = Date.now()) {
  cmd = (cmd || "").trim();
  if (!cmd) return "";
  car.lastCmdTime = now;
  car.lastCmd = cmd;

  if (cmd === "PING") {
    car.lastReply = "PONG";
    return car.lastReply;
  }
  if (cmd.startsWith("SPD:")) {
    const spd = parseInt(cmd.slice(4), 10);
    if (!Number.isNaN(spd)) car.motorSpeed = Math.max(0, Math.min(255, spd));
    car.lastReply = `OK:SPD=${car.motorSpeed}`;
    return car.lastReply;
  }
  if (cmd === "LINE:1") {
    car.lineFollowMode = true;
    car.autoExploreMode = false;
    car.lineState = "TRACKING";
    car.lineLostSince = 0;
    car.activeJunction = null;
    car.activeQr = null;
    car.lastReply = "OK:LINE=1";
    return car.lastReply;
  }
  if (cmd === "LINE:0") {
    car.lineFollowMode = false;
    car.autoExploreMode = false;
    car.currentAction = "S";
    car.activeJunction = null;
    car.activeQr = null;
    car.lastReply = "OK:LINE=0";
    return car.lastReply;
  }
  if (cmd === "AUTO:1") {
    car.lineFollowMode = true;
    car.autoExploreMode = true;
    car.lineState = "TRACKING";
    car.lineLostSince = 0;
    car.activeJunction = null;
    car.activeQr = null;
    car.lastReply = "OK:AUTO=1";
    return car.lastReply;
  }
  if (cmd === "AUTO:0") {
    car.autoExploreMode = false;
    car.lineFollowMode = false;
    car.currentAction = "S";
    car.activeJunction = null;
    car.activeQr = null;
    car.lastReply = "OK:AUTO=0";
    return car.lastReply;
  }
  if (cmd === "RESUME") {
    if (car.pendingQrUuid) {
      lastPlaqueScan.set(car.pendingQrUuid, now);
    }
    car.lineFollowMode = true;
    car.lineState = (car.lineState === "QR_PAUSED" || car.lineState === "QR_VISUAL_ALIGN" || car.lineState === "QR_SAVED_APPROACH")
      ? "QR_RETURNING"
      : "TRACKING";
    car.activeQr = null;
    car.activeJunction = null;
    car.visualQr = null;
    car.junctionCooldownUntil = now + 1400;
    car.lastReply = "OK:RESUME";
    return car.lastReply;
  }
  if (cmd.startsWith("CHOICE:")) {
    const dir = cmd.slice(7).toUpperCase();
    car.activeJunction = null;
    car.junctionCooldownUntil = now + 1800;
    if (dir === "L") {
      car.seekLeft = true;
      car.lineState = "SEEKING";
      car.recoveryStartTime = now;
    } else if (dir === "R") {
      car.seekLeft = false;
      car.lineState = "SEEKING";
      car.recoveryStartTime = now;
    } else {
      car.lineState = "TRACKING";
    }
    car.lastReply = `OK:CHOICE=${dir}`;
    return car.lastReply;
  }

  car.lineFollowMode = false;
  car.activeJunction = null;
  car.activeQr = null;
  if (["F", "B", "L", "R", "SL", "SR", "S"].includes(cmd)) {
    car.currentAction = cmd;
    car.lastReply = `OK:${cmd}`;
  } else if (cmd === "ENC") {
    car.lastReply = `ENC:${car.encoders.map((v) => Math.round(v)).join(",")}`;
  } else {
    car.lastReply = `ERR:${cmd}`;
  }
  return car.lastReply;
}

// --- Virtual ESP HTTP Server ---
const espServer = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url, `http://127.0.0.1:${VIRTUAL_ESP_PORT}`);
  if (url.pathname === "/cmd") {
    const c = url.searchParams.get("c");
    if (!c) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "Missing ?c= parameter" }));
    }
    const reply = handleUnoCommand(c);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ sent: c, reply }));
  }

  if (url.pathname === "/status") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, ip: `127.0.0.1:${VIRTUAL_ESP_PORT}`, sim: true }));
  }

  res.writeHead(404);
  res.end("Not found");
});

if (require.main === module) {
  espServer.listen(VIRTUAL_ESP_PORT, "127.0.0.1", () => {
    console.log(`Virtual ESP + UNO running at http://127.0.0.1:${VIRTUAL_ESP_PORT}`);
    console.log(`Open 3D Simulator Dashboard: http://localhost:${process.env.PORT || 3000}/sim.html`);
  });
}

// --- WebSocket Client to Relay Server ---
let ws;
function handleVisualQr(msg, now = Date.now()) {
  if (!msg || !msg.uuid) return;
  const prev = lastPlaqueScan.get(msg.uuid) || 0;
  if (car.lineFollowMode && car.lineState === "TRACKING" && (now - prev > 12000)) {
    car.preQrX = car.x;
    car.preQrY = car.y;
    car.preQrAngle = car.angle;
    car.pendingQrUuid = msg.uuid;
    car.visualQr = { ...msg, lastSeenAt: now };
    car.lineState = "QR_VISUAL_ALIGN";
  } else if (car.lineState === "QR_VISUAL_ALIGN" && msg.uuid === car.pendingQrUuid) {
    car.visualQr = { ...msg, lastSeenAt: now };
  }
}

function connectRelay() {
  const port = process.env.PORT || 3000;
  ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "sim_reset") resetCar();
      if (msg.type === "sim_clear_map") clearLearnedMap();
      if (msg.type === "sim_resume") handleUnoCommand("RESUME");
      if (msg.type === "qr_visual" && msg.uuid) {
        handleVisualQr(msg, Date.now());
      }
    } catch {}
  });
  ws.on("close", () => setTimeout(connectRelay, 1000));
  ws.on("error", () => {});
}
if (require.main === module) {
  setTimeout(connectRelay, 400);
}

function sendRelay(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

// --- Line-Following State Machine ---
const REAR_SAFE_CM = 25;

function computeLineAction(now) {
  if (car.lineState === "WAIT_CHOICE") {
    return "S";
  }

  if (car.lineState === "QR_PAUSED") {
    if (car.autoExploreMode && (now - car.qrPausedAt > 1200)) {
      handleUnoCommand("RESUME", now);
    }
    return "S";
  }

  if (car.lineState === "QR_VISUAL_ALIGN") {
    const v = car.visualQr;
    if (!v || (now - v.lastSeenAt > 1400)) {
      // Lost sight of QR during alignment -> return to line
      car.lineState = "QR_RETURNING";
      return "S";
    }
    // 1. Center QR horizontally in Car Phone POV
    if (Math.abs(v.offsetX) > 0.08) {
      return v.offsetX < 0 ? "L" : "R";
    }
    // 2. Adjust distance (step forward if too small, or back up guarded by Rear US if too close)
    if (v.widthRatio < 0.19) {
      return "F";
    }
    if (v.widthRatio > 0.38 && car.rearDistCm > REAR_SAFE_CM) {
      return "B";
    }
    // Centered & full QR code framed -> pause, save location to learned_map.json, & emit qr_scanned!
    car.lineState = "QR_PAUSED";
    car.qrPausedAt = now;
    car.activeQr = v.uuid;
    lastPlaqueScan.set(v.uuid, now);
    const existingIdx = car.discoveredQrs.findIndex((q) => q.uuid === v.uuid);
    const qrEntry = {
      uuid: v.uuid,
      x: Math.round(car.x),
      y: Math.round(car.y),
      angle: Number(car.angle.toFixed(3)),
      preQrX: Math.round(car.preQrX),
      preQrY: Math.round(car.preQrY),
      preQrAngle: Number(car.preQrAngle.toFixed(3))
    };
    if (existingIdx >= 0) car.discoveredQrs[existingIdx] = qrEntry;
    else car.discoveredQrs.push(qrEntry);
    persistCurrentMap(true);

    sendRelay({
      type: "qr_scanned",
      uuid: v.uuid,
      label: `QR (${v.uuid.slice(-4)})`,
      paused: !car.autoExploreMode,
      timestamp: now,
      simulated: true
    });
    return "S";
  }

  if (car.lineState === "QR_SAVED_APPROACH") {
    // Using saved location from previous Deep Search! Move directly to saved pose (x, y, angle)
    const q = car.targetSavedQr;
    if (!q) {
      car.lineState = "TRACKING";
      return "S";
    }
    const dist = Math.hypot(q.x - car.x, q.y - car.y);
    if (dist > 7) {
      const toSavedAngle = Math.atan2(q.y - car.y, q.x - car.x);
      const diff = normAngle(toSavedAngle - car.angle);
      if (Math.abs(diff) > 0.14) return diff < 0 ? "L" : "R";
      return "F";
    }
    const angDiff = normAngle(q.angle - car.angle);
    if (Math.abs(angDiff) > 0.08) {
      return angDiff < 0 ? "L" : "R";
    }
    car.x = q.x;
    car.y = q.y;
    car.angle = q.angle;
    car.lineState = "QR_PAUSED";
    car.qrPausedAt = now;
    car.activeQr = q.uuid;
    car.pendingQrUuid = q.uuid;
    lastPlaqueScan.set(q.uuid, now);
    sendRelay({
      type: "qr_scanned",
      uuid: q.uuid,
      label: `Saved QR (${q.uuid.slice(-4)})`,
      paused: !car.autoExploreMode,
      timestamp: now,
      simulated: true
    });
    return "S";
  }

  if (car.lineState === "QR_RETURNING") {
    // Return from outside the black line back to preQrX, preQrY, then restore preQrAngle
    const distBack = Math.hypot(car.preQrX - car.x, car.preQrY - car.y);
    if (distBack > 8) {
      const toLineAngle = Math.atan2(car.preQrY - car.y, car.preQrX - car.x);
      const diff = normAngle(toLineAngle - car.angle);
      if (Math.abs(diff) > 0.14) {
        return diff < 0 ? "L" : "R";
      }
      return "F";
    }
    car.x = car.preQrX;
    car.y = car.preQrY;
    const angDiff = normAngle(car.preQrAngle - car.angle);
    if (Math.abs(angDiff) > 0.1) {
      return angDiff < 0 ? "L" : "R";
    }
    if (car.pendingQrUuid) {
      lastPlaqueScan.set(car.pendingQrUuid, now);
    }
    car.angle = car.preQrAngle;
    car.lineState = "TRACKING";
    car.pendingQrUuid = null;
    car.visualQr = null;
    return "F";
  }

  const { L, C, R } = car.sensors;

  if (car.lineState === "REVERSING") {
    const clearBehind = car.rearDistCm > REAR_SAFE_CM;
    const sawAnotherPath = (now - car.recoveryStartTime > 450) && (L || R);
    if (clearBehind && !sawAnotherPath && (now - car.recoveryStartTime < 3500)) {
      return "B";
    }
    // Check if we backed onto a junction
    for (const j of JUNCTIONS) {
      if (Math.hypot(car.x - j.x, car.y - j.y) < 28) {
        const options = getAvailableOptions(j);
        if (car.autoExploreMode) {
          const picked = chooseAutonomousDirection(j, options);
          handleUnoCommand(`CHOICE:${picked}`, now);
          return picked === "F" ? "F" : picked;
        }
        car.lineState = "WAIT_CHOICE";
        car.activeJunction = { id: j.id, options };
        sendRelay({ type: "junction_choice", junction: j.id, options });
        return "S";
      }
    }
    car.lineState = "SEEKING";
    car.recoveryStartTime = now;
    return car.seekLeft ? "L" : "R";
  }

  if (car.lineState === "SEEKING") {
    if (C && now - car.recoveryStartTime > 750) {
      car.lineState = "TRACKING";
      car.lineLostSince = 0;
    } else if (now - car.recoveryStartTime < 2200) {
      return car.seekLeft ? "L" : "R";
    } else {
      car.lineState = "TRACKING";
      car.lineLostSince = 0;
    }
  }

  // Check if car arrived at a multi-path junction
  if (now > car.junctionCooldownUntil) {
    for (const j of JUNCTIONS) {
      if (Math.hypot(car.x - j.x, car.y - j.y) < 14) {
        const options = getAvailableOptions(j);
        if (options.length >= 2) {
          if (car.autoExploreMode) {
            const picked = chooseAutonomousDirection(j, options);
            handleUnoCommand(`CHOICE:${picked}`, now);
            return picked === "F" ? "F" : picked;
          }
          car.lineState = "WAIT_CHOICE";
          car.activeJunction = { id: j.id, options };
          sendRelay({ type: "junction_choice", junction: j.id, options });
          return "S";
        }
      }
    }
  }

  if (!L && !C && !R) {
    if (car.lineLostSince === 0) car.lineLostSince = now;
    if (now - car.lineLostSince > 250) {
      car.lineState = "REVERSING";
      car.recoveryStartTime = now;
      if (car.lastJunctionTaken) {
        car.deadEndExits[car.lastJunctionTaken] = true;
      }
      const already = car.discoveredDeadEnds.some((d) => Math.hypot(d.x - car.x, d.y - car.y) < 45);
      if (!already) {
        car.discoveredDeadEnds.push({ x: Math.round(car.x), y: Math.round(car.y) });
        persistCurrentMap(false);
      }
      return "B";
    }
    return "F";
  }

  car.lineLostSince = 0;
  if (C && !L && !R) return "F";
  if (L && !R) return "L";
  if (R && !L) return "R";
  if (C && L) return "L";
  if (C && R) return "R";
  return "F";
}

// --- Physics Loop (20 Hz) ---
let tickCount = 0;

function stepSimulation(dt = 0.05, now = Date.now()) {
  sampleSensors();
  car.rearDistCm = readRearUltrasonicCm();
  updateRegionLearning();

  let action = car.currentAction;
  let activeSpeed = car.activeSpeed;

  if (car.lineFollowMode) {
    action = computeLineAction(now);
    activeSpeed = car.activeSpeed;
  } else if (now - car.lastCmdTime > 1000) {
    car.currentAction = "S";
    action = "S";
  }

  const pxPerSec = (activeSpeed / 255) * 140;
  const radPerSec = (activeSpeed / 255) * 2.4;

  if (action === "F") {
    car.x += Math.cos(car.angle) * pxPerSec * dt;
    car.y += Math.sin(car.angle) * pxPerSec * dt;
    car.encoders = car.encoders.map((e) => e + 12);
  } else if (action === "B") {
    car.x -= Math.cos(car.angle) * pxPerSec * dt;
    car.y -= Math.sin(car.angle) * pxPerSec * dt;
    car.encoders = car.encoders.map((e) => e - 12);
  } else if (action === "L") {
    car.angle -= radPerSec * dt;
    if (car.lineFollowMode && car.lineState === "TRACKING") {
      car.x += Math.cos(car.angle) * (pxPerSec * 0.45) * dt;
      car.y += Math.sin(car.angle) * (pxPerSec * 0.45) * dt;
    }
    car.encoders[0] -= 8; car.encoders[1] -= 8; car.encoders[2] += 8; car.encoders[3] += 8;
  } else if (action === "R") {
    car.angle += radPerSec * dt;
    if (car.lineFollowMode && car.lineState === "TRACKING") {
      car.x += Math.cos(car.angle) * (pxPerSec * 0.45) * dt;
      car.y += Math.sin(car.angle) * (pxPerSec * 0.45) * dt;
    }
    car.encoders[0] += 8; car.encoders[1] += 8; car.encoders[2] -= 8; car.encoders[3] -= 8;
  } else if (action === "SL") {
    car.x += Math.sin(car.angle) * pxPerSec * dt;
    car.y -= Math.cos(car.angle) * pxPerSec * dt;
  } else if (action === "SR") {
    car.x -= Math.sin(car.angle) * pxPerSec * dt;
    car.y += Math.cos(car.angle) * pxPerSec * dt;
  }

  car.x = Math.max(30, Math.min(770, car.x));
  car.y = Math.max(30, Math.min(470, car.y));

  // If using a saved map from a previous Deep Search, navigate straight to known QR locations when passing them!
  if (car.lineFollowMode && car.lineState === "TRACKING" && !car.deepSearchMode) {
    for (const q of car.discoveredQrs) {
      const triggerX = q.preQrX ?? q.x;
      const triggerY = q.preQrY ?? q.y;
      if (Math.hypot(car.x - triggerX, car.y - triggerY) < 22) {
        const prev = lastPlaqueScan.get(q.uuid) || 0;
        if (now - prev > 12000) {
          lastPlaqueScan.set(q.uuid, now);
          car.preQrX = car.x;
          car.preQrY = car.y;
          car.preQrAngle = car.angle;
          car.targetSavedQr = q;
          car.pendingQrUuid = q.uuid;
          car.lineState = "QR_SAVED_APPROACH";
          break;
        }
      }
    }
  }

  // Record mapped path breadcrumb every 8px
  const lastPt = car.mappedPath[car.mappedPath.length - 1];
  if (!lastPt || Math.hypot(car.x - lastPt.x, car.y - lastPt.y) >= 8) {
    car.mappedPath.push({ x: Math.round(car.x), y: Math.round(car.y) });
    if (car.mappedPath.length > 600) car.mappedPath.shift();
  }

  tickCount++;
  if (tickCount % 4 === 0) {
    const heading = (((car.angle * 180) / Math.PI) % 360 + 360) % 360;
    sendRelay({ type: "telemetry", heading: Number(heading.toFixed(1)), pitch: 0, roll: 0 });
  }

  sendRelay({
    type: "sim_state",
    car: {
      x: car.x,
      y: car.y,
      angle: car.angle,
      motorSpeed: car.activeSpeed,
      lineFollowMode: car.lineFollowMode,
      autoExploreMode: car.autoExploreMode,
      deepSearchMode: car.deepSearchMode,
      lineState: car.lineState,
      regionStatus: car.regionStatus,
      visitedRegions: car.visitedRegions,
      action,
      sensors: car.sensors,
      rearDistCm: car.rearDistCm,
      lastCmd: car.lastCmd,
      lastReply: car.lastReply,
      encoders: car.encoders,
      mappedPath: car.mappedPath,
      discoveredDeadEnds: car.discoveredDeadEnds,
      discoveredQrs: car.discoveredQrs,
      activeJunction: car.activeJunction,
      activeQr: car.activeQr
    },
    trackBranches: TRACK_BRANCHES,
    deadEnds: DEAD_ENDS
  });
  return action;
}

if (require.main === module) {
  setInterval(() => stepSimulation(0.05, Date.now()), 50);
}

module.exports = {
  car,
  resetCar,
  clearLearnedMap,
  handleUnoCommand,
  handleVisualQr,
  stepSimulation,
  TRACK_BRANCHES,
  JUNCTIONS,
  DEAD_ENDS
};
