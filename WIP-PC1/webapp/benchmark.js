const {
  car,
  resetCar,
  clearLearnedMap,
  handleUnoCommand,
  handleVisualQr,
  stepSimulation,
  TRACK_BRANCHES
} = require("./sim.js");

// Sample all track points every 20px for coverage measurement
const TRACK_SAMPLES = [];
for (const branch of TRACK_BRANCHES) {
  for (let i = 0; i < branch.length - 1; i++) {
    const a = branch[i], b = branch[i + 1];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.floor(dist / 20));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      TRACK_SAMPLES.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
}

// 3D Kiosk QR Plaque faces matching sim.html (converted back to 2D arena coords: x2 = x3*25 + 400, y2 = z3*25 + 250)
// Each pedestal has a track-facing face AND an approaching-side (-X) face
const QR_PLAQUE_FACES = [
  // QR #1: Roman Amphora at (-2.4, -7.3) -> (340, 67.5)
  { uuid: "550e8400-e29b-41d4-a716-446655440001", x: 340, y: 85, nx: 0, ny: 1 },   // track-facing (+Y)
  { uuid: "550e8400-e29b-41d4-a716-446655440001", x: 322, y: 67, nx: -1, ny: 0 }, // approaching-side (-X)
  // QR #2: Bronze Astrolabe at (-2.4, 7.3) -> (340, 432.5)
  { uuid: "550e8400-e29b-41d4-a716-446655440002", x: 340, y: 415, nx: 0, ny: -1 }, // track-facing (-Y)
  { uuid: "550e8400-e29b-41d4-a716-446655440002", x: 322, y: 432, nx: -1, ny: 0 }, // approaching-side (-X)
  // QR #3: Byzantine Mosaic at (9.6, -7.3) -> (640, 67.5)
  { uuid: "550e8400-e29b-41d4-a716-446655440003", x: 640, y: 85, nx: 0, ny: 1 },   // track-facing (+Y)
  { uuid: "550e8400-e29b-41d4-a716-446655440003", x: 622, y: 67, nx: -1, ny: 0 }   // approaching-side (-X)
];

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Simulates the Car Phone POV camera + jsQR visibility check
function simulatePovQrCamera(now) {
  const camX = car.x + Math.cos(car.angle) * 9.5;
  const camY = car.y + Math.sin(car.angle) * 9.5;
  const halfFovRad = (47 * Math.PI) / 180; // ~94 deg horizontal FOV

  for (const face of QR_PLAQUE_FACES) {
    const dx = face.x - camX;
    const dy = face.y - camY;
    const distPx = Math.hypot(dx, dy);
    // Visible range: 15px (0.6m) to 95px (3.8m)
    if (distPx < 15 || distPx > 95) continue;

    // Must be in front of the plaque (dot product with plaque normal < 0)
    const dirX = dx / distPx;
    const dirY = dy / distPx;
    const facingDot = -(dirX * face.nx + dirY * face.ny);
    if (facingDot < 0.35) continue; // > ~70 deg oblique angle -> jsQR can't decode

    // Must be inside Car POV horizontal FOV
    const angleToFace = Math.atan2(dy, dx);
    const relAngle = normAngle(angleToFace - car.angle);
    if (Math.abs(relAngle) > halfFovRad) continue;

    const offsetX = relAngle / (2 * halfFovRad); // -0.5 .. +0.5
    const widthRatio = Math.min(0.6, (23.75 / distPx) * facingDot * 0.55);
    if (widthRatio >= 0.1) {
      handleVisualQr({ type: "qr_visual", uuid: face.uuid, offsetX, widthRatio }, now);
      return;
    }
  }
}

function runSingleTrial(simSeconds = 60) {
  clearLearnedMap();

  let t = 1000000;
  handleUnoCommand("AUTO:1", t);

  const covered = new Set();
  let offLineTicks = 0;
  let maxOffLineStreak = 0;
  let speedSum = 0;
  let totalRegionSteps = 0;
  let lastReg = "";

  const ticks = simSeconds * 20;
  for (let i = 0; i < ticks; i++) {
    t += 50;
    if (i % 3 === 0) simulatePovQrCamera(t); // ~6.6 Hz jsQR scan rate
    stepSimulation(0.05, t);
    speedSum += car.activeSpeed;

    const reg = `${Math.floor(car.x / 40)},${Math.floor(car.y / 40)}`;
    if (reg !== lastReg) {
      totalRegionSteps++;
      lastReg = reg;
    }

    if (!car.sensors.L && !car.sensors.C && !car.sensors.R && car.lineState === "TRACKING") {
      offLineTicks++;
      if (offLineTicks > maxOffLineStreak) maxOffLineStreak = offLineTicks;
    } else {
      offLineTicks = 0;
    }

    TRACK_SAMPLES.forEach((pt, idx) => {
      if (Math.hypot(car.x - pt.x, car.y - pt.y) < 28) covered.add(idx);
    });
  }

  const uniqueRegions = Object.keys(car.visitedRegions).length;
  return {
    coveragePct: (covered.size / TRACK_SAMPLES.length) * 100,
    qrsDetected: car.discoveredQrs.length,
    qrsList: car.discoveredQrs.map((q) => q.uuid.slice(-4)).sort().join(","),
    deadEndsFound: car.discoveredDeadEnds.length,
    uniqueRegions,
    overlapRatio: totalRegionSteps / Math.max(1, uniqueRegions),
    avgSpeed: speedSum / ticks,
    stuck: maxOffLineStreak > 100,
    mappedPath: car.mappedPath,
    discoveredQrs: car.discoveredQrs,
    discoveredDeadEnds: car.discoveredDeadEnds
  };
}

function runBenchmark(trials = 10, simSeconds = 75) {
  const results = [];
  for (let i = 0; i < trials; i++) {
    results.push(runSingleTrial(simSeconds));
  }
  const avg = (fn) => results.reduce((s, r) => s + fn(r), 0) / results.length;
  const zeroQrRuns = results.filter((r) => r.qrsDetected === 0).length;
  const fullQrRuns = results.filter((r) => r.qrsDetected === 3).length;
  const stuckRuns = results.filter((r) => r.stuck).length;
  return {
    trials,
    simSeconds,
    avgCoveragePct: avg((r) => r.coveragePct),
    avgQrsDetected: avg((r) => r.qrsDetected),
    fullQrRuns,
    zeroQrRuns,
    avgOverlapRatio: avg((r) => r.overlapRatio),
    avgSpeed: avg((r) => r.avgSpeed),
    stuckRuns,
    passed: zeroQrRuns === 0 && stuckRuns === 0,
    trackBranches: TRACK_BRANCHES,
    results
  };
}

if (require.main === module) {
  console.log("=== PATRIMONY CAR ALGORITHM + QR DETECTION BENCHMARK (10 Trials x 75s) ===");
  const b = runBenchmark(10, 75);
  console.log(`Avg Track Coverage : ${b.avgCoveragePct.toFixed(1)}%`);
  console.log(`Avg QRs Detected   : ${b.avgQrsDetected.toFixed(2)} / 3 (${b.fullQrRuns}/${b.trials} detected all 3)`);
  console.log(`Zero-QR Failures   : ${b.zeroQrRuns}/${b.trials}`);
  console.log(`Avg Overlap Ratio  : ${b.avgOverlapRatio.toFixed(2)}x`);
  console.log(`Avg Driving Speed  : ${b.avgSpeed.toFixed(1)} PWM`);
  console.log(`Stuck Off-Line     : ${b.stuckRuns}/${b.trials}`);
  console.log("\nPer-trial breakdown:");
  b.results.forEach((r, i) => {
    console.log(`  Trial ${i + 1}: Cov=${r.coveragePct.toFixed(1)}% | QRsDetected=${r.qrsDetected}/3 (${r.qrsList || "NONE"}) | Overlap=${r.overlapRatio.toFixed(2)}x | Stuck=${r.stuck}`);
  });
  if (!b.passed) {
    console.error(`\nBENCHMARK FAILED: ${b.zeroQrRuns} trial(s) detected 0 QR codes, ${b.stuckRuns} trial(s) got stuck!`);
    process.exit(1);
  }
  console.log("\nBENCHMARK PASSED!");
}

module.exports = { runBenchmark, runSingleTrial };
