const assert = require("assert");
const { spawn } = require("child_process");
const { WebSocket } = require("ws");

const BASE_URL = "http://127.0.0.1:3000";

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runTests() {
  console.log("Starting simulator for automated tests...");
  const simProc = spawn("node", ["sim.js"], {
    cwd: __dirname,
    stdio: ["ignore", "pipe", "pipe"]
  });

  await wait(3000);

  try {
    // 1. Check static pages
    for (const page of ["/sim.html", "/user.html", "/car.html"]) {
      const res = await fetch(`${BASE_URL}${page}`);
      assert.strictEqual(res.status, 200, `${page} should return 200`);
      console.log(`PASS: GET ${page} -> 200`);
    }

    // 2. Check patrimony API (registered & fallback)
    const reg = await (await fetch(`${BASE_URL}/api/patrimony/550e8400-e29b-41d4-a716-446655440001`)).json();
    assert.strictEqual(reg.found, true);
    assert.strictEqual(reg.item.title, "Roman Amphora (2nd Century AD)");
    console.log("PASS: Registered UUID lookup");

    const unreg = await (await fetch(`${BASE_URL}/api/patrimony/00000000-0000-0000-0000-000000000099`)).json();
    assert.strictEqual(unreg.found, false);
    assert.ok(unreg.item.uuid.includes("00000099"));
    console.log("PASS: Unregistered UUID fallback");

    const qrRes = await fetch(`${BASE_URL}/api/qr/550e8400-e29b-41d4-a716-446655440001`);
    assert.strictEqual(qrRes.status, 200);
    assert.ok(qrRes.headers.get("content-type").includes("image/png"));
    console.log("PASS: Real QR PNG generation (/api/qr/:uuid)");

    // 3. Check UNO/ESP commands
    for (const [cmd, expectedPrefix] of [
      ["PING", "PONG"],
      ["SPD:180", "OK:SPD=180"],
      ["F", "OK:F"],
      ["SL", "OK:SL"],
      ["SR", "OK:SR"],
      ["S", "OK:S"]
    ]) {
      const data = await (await fetch(`${BASE_URL}/api/car/cmd?c=${encodeURIComponent(cmd)}`)).json();
      assert.ok(data.reply.startsWith(expectedPrefix), `Expected ${expectedPrefix}, got ${data.reply}`);
    }
    console.log("PASS: All manual UNO/ESP commands");

    // 4. Test Deep Search (clear map -> visual QR detection -> saves learned_map.json -> Reset loads SAVED map)
    const result = await new Promise((resolve, reject) => {
      const ws = new WebSocket("ws://127.0.0.1:3000");
      let scanned = null;
      let checkedSaved = false;
      const timeout = setTimeout(() => {
        ws.close();
        reject(new Error("Timed out waiting for Deep Search + Saved Map verification"));
      }, 15000);

      ws.on("open", async () => {
        ws.send(JSON.stringify({ type: "sim_clear_map" }));
        await wait(200);
        await fetch(`${BASE_URL}/api/car/cmd?c=AUTO:1`);
        await wait(400);
        ws.send(JSON.stringify({
          type: "qr_visual",
          uuid: "550e8400-e29b-41d4-a716-446655440001",
          offsetX: 0.0,
          widthRatio: 0.28
        }));
      });

      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "junction_choice") {
          clearTimeout(timeout);
          ws.close();
          reject(new Error("junction_choice should NOT fire in AUTO:1 mode!"));
        } else if (msg.type === "qr_scanned" && msg.uuid && !scanned) {
          scanned = msg;
          // Trigger Reset Car to simulate next user session loading learned_map.json
          ws.send(JSON.stringify({ type: "sim_reset" }));
        } else if (msg.type === "sim_state" && scanned && !checkedSaved) {
          if (msg.car.deepSearchMode === false && msg.car.discoveredQrs.length >= 1) {
            checkedSaved = true;
            clearTimeout(timeout);
            ws.close();
            resolve(scanned);
          }
        }
      });
    });

    assert.strictEqual(result.uuid, "550e8400-e29b-41d4-a716-446655440001");
    console.log(`PASS: Deep Search saved QR & next session loaded SAVED MAP (${result.uuid})`);

    console.log("\nALL AUTOMATED TESTS PASSED!");
  } finally {
    simProc.kill("SIGKILL");
  }
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
