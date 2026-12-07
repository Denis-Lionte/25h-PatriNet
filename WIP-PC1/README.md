# Patrimony Car — Remote Control, Line Following & Two-Phone AR

Complete starter codebase for your patrimony/heritage project using the **V2 Metal Car (`QGPMaker MotorShield V5.3` + Arduino UNO R3)**, an **ESP32/ESP8266** Wi-Fi bridge, a **Car-Mounted Phone** (QR UUID scanner + IMU + video preview), and a **User Phone** (remote controller + AR heritage viewer).

---

## Folder Structure

- `firmware/uno_car_controller/uno_car_controller.ino` — Arduino UNO sketch (4WD mecanum control, encoders, 3-channel IR line following, serial command protocol, 1s safety watchdog).
- `firmware/esp_wifi_bridge/esp_wifi_bridge.ino` — ESP32/ESP8266 Wi-Fi HTTP-to-Serial bridge.
- `webapp/server.js` — Node.js Express + WebSocket relay server & ESP command proxy.
- `webapp/patrimony_db.json` — Maps raw UUID strings to heritage metadata, audio text, and `.glb` 3D models.
- `webapp/public/car.html` — Car-mounted phone web app (camera QR UUID scanner, IMU telemetry, live preview).
- `webapp/public/user.html` — User phone web app (remote control pad, line-follow toggle, live video, `<model-viewer>` AR).

---

## 1. Hardware Wiring

1. **Motors & Battery (on `QGPMaker MotorShield V5.3`):**
   - `M1`, `M2`: Left-side motors (`M1` front-left, `M2` rear-left)
   - `M3`, `M4`: Right-side motors (`M3` rear-right, `M4` front-right)
   - `Encoder1`–`Encoder4`: Plug into matching 4-pin headers next to `M1`–`M4`.
   - `VIN` screw terminal (bottom-left): 11.1V / 12V battery (`+` on right, `-`/GND on left).
2. **ESP Wi-Fi Bridge (`WIFI/BT` 4-pin header on shield):**
   - `VCC` → ESP 5V/VIN (or 3.3V if using 3.3V regulator)
   - `GND` → ESP GND
   - Shield `TX` → ESP `RX` (use a 1kΩ / 2kΩ voltage divider if ESP RX is 3.3V only; on ESP32 `RX2 = GPIO 16`, `TX2 = GPIO 17`)
   - Shield `RX` → ESP `TX`
   - *Unplug the `WIFI/BT` header whenever uploading code to the UNO via USB.*
3. **3-Channel IR Line Sensor (for Line Following):**
   - Left sensor → `A0`
   - Center sensor → `A1`
   - Right sensor → `A2`
   - Power → `+5V` and `GND` on the shield.

---

## 2. Flashing the Firmware

1. **Arduino UNO (`uno_car_controller.ino`):**
   - Install/copy the `QGPMakerMotorShield_Lib_V5.2` library from `V2_metal_car.zip` (`UNO R3 Arduino code/QGPMakerMotorShield_V5.2.zip`) into your Arduino `libraries` folder (or copy its `.h`/`.cpp` files into `firmware/uno_car_controller/`).
   - Select **Arduino Uno** and upload.
2. **ESP32 / ESP8266 (`esp_wifi_bridge.ino`):**
   - Update `WIFI_SSID` and `WIFI_PASS` at the top of the sketch (or leave as-is to use the fallback `PatrimonyCar` AP at `192.168.4.1`).
   - Select your ESP board and upload.

---

## 3. Running the Two-Phone Web App

```bash
cd webapp
npm install
npm start
```

> **Important for Mobile Camera & AR (HTTPS):**
> Mobile browsers block camera access (`car.html`) and WebXR (`user.html`) on plain `http://192.168.x.x`.
> Either:
> - Place self-signed `key.pem` and `cert.pem` inside `webapp/certs/` (the server automatically enables HTTPS when those files exist), **or**
> - Tunnel port `3000` with `ngrok` / `cloudflared` (e.g., `ngrok http 3000`).

Open on each device:
- **Car-Mounted Phone:** `https://<YOUR_HOST>/car.html` → tap **Start Camera & Sensors**
- **User's Phone:** `https://<YOUR_HOST>/user.html` → set the ESP IP (if not `192.168.4.1`), drive the car, toggle **Line Follow**, and tap **View in AR** when a QR UUID is scanned!
