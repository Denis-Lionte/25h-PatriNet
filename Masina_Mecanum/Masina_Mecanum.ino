/*
 * Masina_Mecanum.ino  (v2 - PS2 + Wi-Fi prin ESP32)
 * Mașinuță V2 metal cu 4 roți mecanum
 * Hardware: Arduino UNO + QGPMaker MotorShield (V5.x) + receptor PS2 + ESP32 pe conectorul WIFI/BT
 *
 * SURSE DE CONTROL
 *  1) Maneta PS2 (are prioritate: dacă miști ceva pe manetă, ea câștigă)
 *  2) Pagina web de pe ESP32 (telefon / laptop), comenzi primite pe Serial:
 *        "M vy vx w s\n"   vy,vx,w = -100..100, s = viteză 0..100 (%)
 *        "S\n"             stop
 *     Dacă nu mai vine nicio comandă web 400 ms -> stop automat.
 *
 * CONTROL PS2 (apasă MODE ca să se aprindă LED-ul roșu = mod analog):
 *   Joystick stânga  sus/jos      -> înainte / înapoi
 *   Joystick stânga  stânga/drept -> lateral
 *   Joystick dreapta stânga/drept -> rotire pe loc
 *   D-pad sus/jos / stânga/dreapta -> înainte/înapoi / rotire
 *   L1 / R1                       -> lateral stânga / dreapta
 *   L2 / R2 + D-pad sus/jos       -> diagonală
 *   TRIUNGHI / X                  -> viteză + / -
 *   PĂTRAT                        -> frână
 *
 * Motoare: M1 = față-stânga, M4 = față-dreapta, M2 = spate-stânga, M3 = spate-dreapta
 *
 * ATENȚIE: ESP32 e legat pe pinii D0/D1 (Serial). Când urci cod pe UNO prin USB,
 *          scoate firul care intră în RX-ul UNO-ului (de la ESP32), altfel upload-ul eșuează.
 */

#include <Wire.h>
#include "PS2X_lib.h"
#include "QGPMaker_MotorShield.h"

#define PS2_CLK  13
#define PS2_CMD  11
#define PS2_ATT  10
#define PS2_DAT  12

// ---------- Setări ----------
const int8_t  MOTOR_DIR[4]   = { 1, 1, 1, 1 };      // M1..M4: -1 la motorul care merge invers (vechi: { 1, -1, 1, -1 })
const bool    FATA_INVERSATA = false;               // true = fața mașinii e în partea opusă (unde e camera)
const bool    CORECTIE_90    = true;                // corectează direcțiile rotite cu 90° (W mergea dreapta, A înainte)
const uint8_t SPEED_LEVELS[] = { 120, 180, 255 };
const int     DEADZONE       = 20;
const int     RAMP_STEP      = 25;
const unsigned long PS2_TIMEOUT_MS = 300;
const unsigned long WEB_TIMEOUT_MS = 400;
const unsigned long LOOP_MS        = 20;

QGPMaker_MotorShield AFMS = QGPMaker_MotorShield();
QGPMaker_DCMotor *motors[4];
PS2X ps2x;

bool    ps2Ok      = false;
uint8_t speedIdx   = 1;
int     current[4] = { 0, 0, 0, 0 };
int     lastSent[4]= { 9999, 9999, 9999, 9999 };
unsigned long lastPs2Good = 0, lastLoop = 0, lastRetry = 0, lastStatus = 0;

// comandă web
float webVy = 0, webVx = 0, webW = 0;
uint8_t webMax = 180;
unsigned long lastWebCmd = 0;

// pază persoane: PC-ul trimite "B" (blochează mersul înainte) cât timp vede o persoană care a cerut stop
const unsigned long BLOCK_MS = 1200;      // blocarea expiră dacă nu e reîmprospătată
unsigned long blockUntil = 0, blockStart = 0;
char rxBuf[40];
uint8_t rxLen = 0;

// ---------- Motoare ----------
void sendMotor(uint8_t i, int value) {
  if (value == lastSent[i]) return;
  lastSent[i] = value;
  int v = value * MOTOR_DIR[i];
  if (v > 0)      { motors[i]->setSpeed(v);  motors[i]->run(FORWARD);  }
  else if (v < 0) { motors[i]->setSpeed(-v); motors[i]->run(BACKWARD); }
  else            { motors[i]->setSpeed(0);  motors[i]->run(RELEASE);  }
}

void driveMecanum(float vy, float vx, float w, uint8_t maxPwm) {
  if (CORECTIE_90) { float a = vy; vy = vx; vx = -a; }   // W->înainte, A->stânga, D->dreapta, S->înapoi
  if (FATA_INVERSATA) { vy = -vy; vx = -vx; }     // întoarsă cu 180°: înainte/lateral se inversează, rotirea rămâne
  float t[4];
  t[0] = vy + vx + w;   // M1 față-stânga
  t[1] = vy - vx + w;   // M2 spate-stânga
  t[2] = vy + vx - w;   // M3 spate-dreapta
  t[3] = vy - vx - w;   // M4 față-dreapta
  float m = 1.0;
  for (uint8_t i = 0; i < 4; i++) if (fabs(t[i]) > m) m = fabs(t[i]);
  for (uint8_t i = 0; i < 4; i++) {
    int target = (int)(t[i] / m * maxPwm);
    if (target > current[i] + RAMP_STEP)      current[i] += RAMP_STEP;
    else if (target < current[i] - RAMP_STEP) current[i] -= RAMP_STEP;
    else                                      current[i] = target;
    sendMotor(i, current[i]);
  }
}

float axis(byte raw, bool invert) {
  int v = (int)raw - 128;
  if (abs(v) < DEADZONE) return 0;
  float f = (v > 0) ? (float)(v - DEADZONE) / (127 - DEADZONE)
                    : (float)(v + DEADZONE) / (128 - DEADZONE);
  if (f > 1) f = 1;
  if (f < -1) f = -1;
  return invert ? -f : f;
}

// ---------- Serial (ESP32) ----------
float clampUnit(long v) {
  if (v > 100) v = 100;
  if (v < -100) v = -100;
  return v / 100.0;
}

void handleLine(char *line) {
  if (line[0] == 'S') { webVy = webVx = webW = 0; lastWebCmd = millis(); return; }
  if (line[0] == 'B') { if (millis() >= blockUntil) blockStart = millis(); blockUntil = millis() + BLOCK_MS; return; }
  if (line[0] == 'U') { blockUntil = 0; return; }
  if (line[0] != 'M') return;
  long vals[4] = { 0, 0, 0, 60 };
  uint8_t n = 0;
  char *tok = strtok(line + 1, " ");
  while (tok && n < 4) { vals[n++] = atol(tok); tok = strtok(NULL, " "); }
  if (n < 3) return;
  webVy = clampUnit(vals[0]);
  webVx = clampUnit(vals[1]);
  webW  = clampUnit(vals[2]);
  long s = vals[3]; if (s < 0) s = 0; if (s > 100) s = 100;
  webMax = (uint8_t)(s * 255 / 100);
  lastWebCmd = millis();
}

void readSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (rxLen > 0) { rxBuf[rxLen] = 0; handleLine(rxBuf); rxLen = 0; }
    } else if (rxLen < sizeof(rxBuf) - 1) {
      rxBuf[rxLen++] = c;
    } else {
      rxLen = 0;  // linie prea lungă, o aruncăm
    }
  }
}

bool initPS2() {
  return ps2x.config_gamepad(PS2_CLK, PS2_CMD, PS2_ATT, PS2_DAT, false, false) == 0;
}

// ---------- Setup ----------
void setup() {
  Serial.begin(115200);
  AFMS.begin(1000);
  for (uint8_t i = 0; i < 4; i++) { motors[i] = AFMS.getMotor(i + 1); sendMotor(i, 0); }
  delay(300);
  ps2Ok = initPS2();
  lastPs2Good = millis();
  Serial.println(F("I UNO pornit"));
}

// ---------- Loop ----------
void loop() {
  readSerial();

  unsigned long now = millis();
  if (now - lastLoop < LOOP_MS) return;
  lastLoop = now;

  bool webFresh = (now - lastWebCmd) < WEB_TIMEOUT_MS;

  // --- PS2 ---
  float pvy = 0, pvx = 0, pw = 0;
  bool ps2Link = false, brake = false;

  if (!ps2Ok) {
    // reîncercăm rar și doar dacă nu conduce nimeni de pe web (config durează puțin)
    if (!webFresh && now - lastRetry > 2000) { lastRetry = now; ps2Ok = initPS2(); lastPs2Good = now; }
  } else {
    bool ok = ps2x.read_gamepad(false, 0);
    byte lx = ps2x.Analog(PSS_LX), ly = ps2x.Analog(PSS_LY), rx = ps2x.Analog(PSS_RX);
    bool garbage = (lx == 255 && ly == 255 && rx == 255) || (lx == 0 && ly == 0 && rx == 0);
    if (ok && !garbage) lastPs2Good = now;
    ps2Link = (now - lastPs2Good) < PS2_TIMEOUT_MS;

    if (ps2Link) {
      if (ps2x.ButtonPressed(PSB_TRIANGLE) && speedIdx < 2) speedIdx++;
      if (ps2x.ButtonPressed(PSB_CROSS)    && speedIdx > 0) speedIdx--;
      brake = ps2x.Button(PSB_SQUARE);

      bool up = ps2x.Button(PSB_PAD_UP), down = ps2x.Button(PSB_PAD_DOWN);
      if (up || down) {
        pvy = up ? 1 : -1;
        if (ps2x.Button(PSB_L2)) pvx = -1;
        else if (ps2x.Button(PSB_R2)) pvx = 1;
      }
      if (ps2x.Button(PSB_PAD_LEFT))  pw = -1;
      if (ps2x.Button(PSB_PAD_RIGHT)) pw = 1;
      if (ps2x.Button(PSB_L1))        pvx = -1;
      if (ps2x.Button(PSB_R1))        pvx = 1;
      if (pvy == 0 && pvx == 0 && pw == 0) {
        pvy = axis(ly, true);
        pvx = axis(lx, false);
        pw  = axis(rx, false);
      }
    }
  }

  // --- status către ESP32, de 2 ori pe secundă ---
  if (now - lastStatus > 500) {
    lastStatus = now;
    Serial.print(F("T "));
    Serial.print(ps2Ok ? (ps2Link ? 2 : 1) : 0);   // 0 = fără receptor, 1 = receptor fără manetă, 2 = manetă ok
    Serial.print(' ');
    Serial.print(speedIdx + 1);
    Serial.print(' ');
    Serial.println(now < blockUntil ? 1 : 0);      // 1 = blocat de paza persoane
  }

  // --- pază persoane: nu lăsăm mașina să meargă înainte (nici din PS2, nici de pe site) ---
  bool blocat = now < blockUntil;
  if (blocat) {
    if (now - blockStart < 1000) {               // prima secundă: oprire completă
      pvy = pvx = pw = 0; webVy = webVx = webW = 0;
    } else {
      if (pvy > 0) pvy = 0;                       // după: doar înapoi, lateral și rotire
      if (webVy > 0) webVy = 0;
    }
  }

  if (brake) {
    for (uint8_t i = 0; i < 4; i++) { motors[i]->run(BRAKE); current[i] = 0; lastSent[i] = 9999; }
    return;
  }

  // --- alegem sursa: PS2 dacă e mișcată, altfel web, altfel stop ---
  if (pvy != 0 || pvx != 0 || pw != 0) {
    driveMecanum(pvy, pvx, pw, SPEED_LEVELS[speedIdx]);
  } else if (webFresh) {
    driveMecanum(webVy, webVx, webW, webMax);
  } else {
    driveMecanum(0, 0, 0, 0);
  }
}
