const assert = require("assert");
const {
  car,
  resetCar,
  clearLearnedMap,
  handleUnoCommand,
  handleVisualQr,
  stepSimulation
} = require("./sim.js");

function checkFinitePose(label) {
  assert.ok(Number.isFinite(car.x) && Number.isFinite(car.y) && Number.isFinite(car.angle),
    `${label}: NaN/Infinite pose (${car.x}, ${car.y}, ${car.angle})`);
  assert.ok(car.x >= 30 && car.x <= 770 && car.y >= 30 && car.y <= 470,
    `${label}: Car out of bounds (${car.x}, ${car.y})`);
}

console.log("=== ADVERSARIAL & CHAOS STRESS TEST SUITE ===");

// ---------------------------------------------------------------------------
// 1. Dynamic Rear Obstacle Test (Visitor walks behind car at Dead End)
// ---------------------------------------------------------------------------
{
  clearLearnedMap();
  let t = 100000;
  // Place car right at Dead End #2 (710, 250) facing right (0 rad)
  car.x = 710;
  car.y = 250;
  car.angle = 0;
  handleUnoCommand("AUTO:1", t);

  // Step until it loses the line and enters REVERSING
  let reversedTicks = 0;
  for (let i = 0; i < 20; i++) {
    t += 50;
    const act = stepSimulation(0.05, t);
    if (car.lineState === "REVERSING" && act === "B") reversedTicks++;
  }
  assert.ok(reversedTicks > 0, "Car should enter REVERSING at dead end");

  // Now simulate a visitor stepping 15cm behind the car by clamping rearDistCm <= 20
  // during REVERSING (override readRearUltrasonic effect by placing car near left wall)
  car.x = 36; // 18px + 18px from wall (x=25) -> rearDistCm <= 20cm!
  car.y = 250;
  car.angle = 0;
  car.lineState = "REVERSING";
  car.recoveryStartTime = t - 100;
  t += 50;
  const actWithObstacle = stepSimulation(0.05, t);
  assert.notStrictEqual(actWithObstacle, "B", "Car MUST NOT reverse when rear ultrasonic detects obstacle <= 25cm!");
  assert.strictEqual(car.lineState, "SEEKING", "Car should switch straight to SEEKING when blocked behind");
  console.log("PASS [1/5]: Rear Ultrasonic aborts reversing immediately when obstacle is <= 25cm behind");
}

// ---------------------------------------------------------------------------
// 2. QR Mid-Alignment Occlusion Recovery (Camera loses QR mid-servo)
// ---------------------------------------------------------------------------
{
  clearLearnedMap();
  let t = 200000;
  handleUnoCommand("LINE:1", t);
  // Car sees QR off-center, enters QR_VISUAL_ALIGN, then camera is occluded (>1.4s without qr_visual)
  handleVisualQr({ type: "qr_visual", uuid: "550e8400-e29b-41d4-a716-446655440001", offsetX: 0.25, widthRatio: 0.15 }, t);
  assert.strictEqual(car.lineState, "QR_VISUAL_ALIGN");

  for (let i = 0; i < 80; i++) {
    t += 50;
    stepSimulation(0.05, t);
  }
  assert.notStrictEqual(car.lineState, "QR_VISUAL_ALIGN", "Car should not freeze in QR_VISUAL_ALIGN when occluded");
  assert.strictEqual(car.lineState, "TRACKING", "Car should recover back to TRACKING after occlusion");
  console.log("PASS [2/5]: QR mid-alignment camera occlusion recovers cleanly to TRACKING");
}

// ---------------------------------------------------------------------------
// 3. Randomized Starting Poses & Headings (12 Drop-In Locations)
// ---------------------------------------------------------------------------
{
  const dropIns = [
    { x: 240, y: 150, angle: -Math.PI / 2 },
    { x: 340, y: 100, angle: 0 },
    { x: 440, y: 180, angle: Math.PI / 2 },
    { x: 440, y: 320, angle: Math.PI / 2 },
    { x: 340, y: 400, angle: Math.PI },
    { x: 240, y: 320, angle: -Math.PI / 2 },
    { x: 580, y: 180, angle: -Math.PI / 2 },
    { x: 640, y: 100, angle: 0 },
    { x: 580, y: 320, angle: Math.PI / 2 },
    { x: 500, y: 400, angle: Math.PI },
    { x: 340, y: 250, angle: Math.PI },
    { x: 500, y: 250, angle: 0 }
  ];

  let totalRegionsAcrossDrops = 0;
  dropIns.forEach((pose, idx) => {
    clearLearnedMap();
    car.x = pose.x;
    car.y = pose.y;
    car.angle = pose.angle;
    let t = 300000 + idx * 100000;
    handleUnoCommand("AUTO:1", t);

    for (let i = 0; i < 400; i++) { // 20s each
      t += 50;
      stepSimulation(0.05, t);
      checkFinitePose(`DropIn#${idx + 1}`);
    }
    const regions = Object.keys(car.visitedRegions).length;
    totalRegionsAcrossDrops += regions;
    assert.ok(regions >= 3, `DropIn#${idx + 1} should explore >=3 regions, got ${regions}`);
  });
  console.log(`PASS [3/5]: 12 randomized drop-in poses/headings explored avg ${(totalRegionsAcrossDrops / 12).toFixed(1)} regions with 0 NaNs/bounds errors`);
}

// ---------------------------------------------------------------------------
// 4. Rapid Command Fuzzing & Watchdog Timeout Verification
// ---------------------------------------------------------------------------
{
  resetCar();
  let t = 500000;
  const fuzzCmds = ["SPD:999", "SPD:-50", "F", "SL", "SR", "L", "R", "BAD_CMD", "LINE:1", "CHOICE:R", "AUTO:1", "RESUME", "ENC", "PING"];
  for (let i = 0; i < 200; i++) {
    const cmd = fuzzCmds[i % fuzzCmds.length];
    const reply = handleUnoCommand(cmd, t);
    assert.ok(typeof reply === "string" && reply.length > 0, "Every command must return a valid reply");
    assert.ok(car.motorSpeed >= 0 && car.motorSpeed <= 255, `Speed out of [0,255]: ${car.motorSpeed}`);
    t += 50;
    stepSimulation(0.05, t);
    checkFinitePose(`Fuzz#${i}`);
  }

  // Test 1000ms manual safety watchdog
  handleUnoCommand("F", t);
  assert.strictEqual(car.currentAction, "F");
  t += 1200;
  const actAfterTimeout = stepSimulation(0.05, t);
  assert.strictEqual(actAfterTimeout, "S", "Manual safety watchdog MUST stop car after >1000ms without commands");
  console.log("PASS [4/5]: 200-step command fuzzer + 1000ms manual safety watchdog verified");
}

// ---------------------------------------------------------------------------
// 5. Saved Map Replay Speedup (Run 2 vs Run 1)
// ---------------------------------------------------------------------------
{
  clearLearnedMap();
  let t = 700000;
  handleUnoCommand("AUTO:1", t);
  let speedRun1 = 0;
  for (let i = 0; i < 600; i++) {
    t += 50;
    stepSimulation(0.05, t);
    speedRun1 += car.activeSpeed;
  }
  const avgRun1 = speedRun1 / 600;
  // Ensure car is TRACKING when QR is visually detected & saved to learned_map.json
  while (car.lineState !== "TRACKING") { t += 50; stepSimulation(0.05, t); }
  handleVisualQr({ type: "qr_visual", uuid: "550e8400-e29b-41d4-a716-446655440001", offsetX: 0, widthRatio: 0.28 }, t);
  for (let i = 0; i < 10; i++) { t += 50; stepSimulation(0.05, t); }
  assert.ok(car.discoveredQrs.length >= 1, "QR should be saved to learned_map.json");

  // Run 2 (loads learned_map.json automatically on resetCar)
  resetCar();
  assert.strictEqual(car.deepSearchMode, false, "Run 2 should load SAVED MAP mode");
  handleUnoCommand("AUTO:1", t);
  let speedRun2 = 0;
  for (let i = 0; i < 600; i++) {
    t += 50;
    stepSimulation(0.05, t);
    speedRun2 += car.activeSpeed;
  }
  const avgRun2 = speedRun2 / 600;
  assert.ok(avgRun2 > avgRun1, `Run 2 (Saved Map) avg speed (${avgRun2.toFixed(1)}) should be faster than Run 1 (${avgRun1.toFixed(1)})`);
  console.log(`PASS [5/5]: Saved Map Run 2 drove faster (${avgRun2.toFixed(1)} PWM) than Deep Search Run 1 (${avgRun1.toFixed(1)} PWM)`);
}

console.log("\nALL 5 ADVERSARIAL STRESS TESTS PASSED!");
