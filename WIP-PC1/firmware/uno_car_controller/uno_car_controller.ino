/*
 * Patrimony Car - Arduino UNO R3 Controller
 * Hardware: Arduino UNO R3 + QGPMaker MotorShield V5.3
 *
 * Motor connections (from Mecanum4WD.ino & Motor-Shield-V5.3SCH.pdf):
 *   M1, M2 -> Left side motors  (M1 = Front-Left, M2 = Rear-Left)
 *   M3, M4 -> Right side motors (M3 = Rear-Right, M4 = Front-Right)
 *   VIN    -> 11.1V / 12V battery (+ on right, -/GND on left)
 *
 * ESP Wi-Fi Bridge connection:
 *   Shield WIFI/BT header (VCC, GND, RX, TX) -> UNO D0 (RX) / D1 (TX)
 *   NOTE: Unplug the WIFI/BT header when uploading this sketch via USB!
 *
 * IR Line-Following Sensor Array (3-channel):
 *   Left Sensor   -> A0
 *   Center Sensor -> A1
 *   Right Sensor  -> D10 (A2/A3 are reserved for the shield's Ultrasonic header)
 *
 * Rear Ultrasonic Sensor (QGPMaker MotorShield V5.3 Ultrasonic header):
 *   TRIG -> A2
 *   ECHO -> A3
 */

#include <Wire.h>
#include "QGPMaker_MotorShield.h"
#include "QGPMaker_Encoder.h"

QGPMaker_MotorShield AFMS = QGPMaker_MotorShield();

QGPMaker_DCMotor *DCMotor_1 = AFMS.getMotor(1);
QGPMaker_DCMotor *DCMotor_2 = AFMS.getMotor(2);
QGPMaker_DCMotor *DCMotor_3 = AFMS.getMotor(3);
QGPMaker_DCMotor *DCMotor_4 = AFMS.getMotor(4);

QGPMaker_Encoder Encoder1(1);
QGPMaker_Encoder Encoder2(2);
QGPMaker_Encoder Encoder3(3);
QGPMaker_Encoder Encoder4(4);

// --- Line Sensor Configuration ---
#define LINE_LEFT_PIN   A0
#define LINE_CENTER_PIN A1
#define LINE_RIGHT_PIN  10
// Most IR line modules output LOW (0) on a black line, or HIGH (1) depending on module.
#define LINE_DETECTED_STATE LOW

// --- Rear Ultrasonic Configuration (Shield Ultrasonic Header) ---
#define REAR_TRIG_PIN   A2
#define REAR_ECHO_PIN   A3
#define REAR_SAFE_CM    20

// --- Odometry / Path Mapping State ---
float mapX = 0.0;
float mapY = 0.0;
float mapHeadingRad = 0.0;
long prevEncL = 0;
long prevEncR = 0;
const float CM_PER_TICK = 0.005; // Calibrate for your wheel diameter (4320 ticks/rev)

// --- State ---
uint8_t motorSpeed = 160;       // 0 - 255
bool lineFollowMode = false;
bool autoExploreMode = false;
unsigned long lastCmdTime = 0;
const unsigned long CMD_TIMEOUT_MS = 1000; // Safety stop if no manual command for 1s
String serialBuffer = "";

// Simple learned region grid (8x8 cells, 40cm per cell) for speed adaptation
uint8_t regionVisits[8][8] = {0};
uint8_t getCurrentRegionVisits() {
  int gx = constrain((int)(mapX / 40.0) + 4, 0, 7);
  int gy = constrain((int)(mapY / 40.0) + 4, 0, 7);
  uint8_t v = regionVisits[gx][gy];
  if (v < 255) regionVisits[gx][gy] = v + 1;
  return v;
}

// --- Movement Helpers ---
void setAllMotors(uint8_t s1, uint8_t d1, uint8_t s2, uint8_t d2,
                  uint8_t s3, uint8_t d3, uint8_t s4, uint8_t d4) {
  DCMotor_1->setSpeed(s1); DCMotor_1->run(d1);
  DCMotor_2->setSpeed(s2); DCMotor_2->run(d2);
  DCMotor_3->setSpeed(s3); DCMotor_3->run(d3);
  DCMotor_4->setSpeed(s4); DCMotor_4->run(d4);
}

void forward(uint8_t spd) {
  setAllMotors(spd, FORWARD, spd, FORWARD, spd, FORWARD, spd, FORWARD);
}

void backward(uint8_t spd) {
  setAllMotors(spd, BACKWARD, spd, BACKWARD, spd, BACKWARD, spd, BACKWARD);
}

void turnLeft(uint8_t spd) {
  setAllMotors(spd, BACKWARD, spd, BACKWARD, spd, FORWARD, spd, FORWARD);
}

void turnRight(uint8_t spd) {
  setAllMotors(spd, FORWARD, spd, FORWARD, spd, BACKWARD, spd, BACKWARD);
}

void strafeLeft(uint8_t spd) {
  setAllMotors(spd, BACKWARD, spd, FORWARD, spd, BACKWARD, spd, FORWARD);
}

void strafeRight(uint8_t spd) {
  setAllMotors(spd, FORWARD, spd, BACKWARD, spd, FORWARD, spd, BACKWARD);
}

void stopMoving() {
  setAllMotors(0, RELEASE, 0, RELEASE, 0, RELEASE, 0, RELEASE);
}

// --- Rear Ultrasonic & Odometry Helpers ---
long readRearUltrasonicCm() {
  digitalWrite(REAR_TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(REAR_TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(REAR_TRIG_PIN, LOW);
  long duration = pulseIn(REAR_ECHO_PIN, HIGH, 20000); // 20ms timeout (~3.4m)
  if (duration == 0) return 999; // Nothing detected in range
  return (duration * 0.0343) / 2;
}

void updateOdometry() {
  long encL = (Encoder1.read() + Encoder2.read()) / 2;
  long encR = (Encoder3.read() + Encoder4.read()) / 2;
  float dL = (encL - prevEncL) * CM_PER_TICK;
  float dR = (encR - prevEncR) * CM_PER_TICK;
  prevEncL = encL;
  prevEncR = encR;

  float dCenter = (dL + dR) * 0.5;
  float dTheta = (dR - dL) / 18.0; // ~18cm track width
  mapHeadingRad += dTheta;
  mapX += dCenter * cos(mapHeadingRad);
  mapY += dCenter * sin(mapHeadingRad);
}

// --- Line Following with Rear Ultrasonic Backup, QR Positioning & Junction Choice ---
enum LineState { LINE_TRACKING, LINE_REVERSING, LINE_SEEKING, LINE_WAIT_CHOICE, LINE_QR_PAUSED, LINE_QR_RETURNING };
LineState lineState = LINE_TRACKING;
unsigned long lineLostSince = 0;
unsigned long recoveryStartTime = 0;
bool seekRightNext = true;
bool qrLookedLeft = true;

void updateLineFollowing() {
  if (lineState == LINE_WAIT_CHOICE || lineState == LINE_QR_PAUSED) {
    stopMoving();
    return;
  }

  bool L = (digitalRead(LINE_LEFT_PIN) == LINE_DETECTED_STATE);
  bool C = (digitalRead(LINE_CENTER_PIN) == LINE_DETECTED_STATE);
  bool R = (digitalRead(LINE_RIGHT_PIN) == LINE_DETECTED_STATE);

  uint8_t baseSpd = autoExploreMode ? (getCurrentRegionVisits() == 0 ? 125 : 210) : motorSpeed;
  uint8_t followSpeed = min((int)baseSpd, 210);
  uint8_t turnSpeed = min((int)baseSpd + 20, 210);
  unsigned long now = millis();

  if (lineState == LINE_QR_RETURNING) {
    // Drive forward until any IR sensor re-acquires the black line, then turn back onto it
    if (!L && !C && !R && (now - recoveryStartTime < 1500)) {
      forward(followSpeed);
      return;
    }
    seekRightNext = qrLookedLeft; // Turn opposite direction to re-align with track
    lineState = LINE_SEEKING;
    recoveryStartTime = now;
    return;
  }

  if (lineState == LINE_REVERSING) {
    long rearCm = readRearUltrasonicCm();
    bool clearBehind = (rearCm > REAR_SAFE_CM);
    bool sawAnotherPath = (now - recoveryStartTime > 300) && (L || R);

    // Back up as long as nothing is behind us and we haven't found another path yet (max 3s)
    if (clearBehind && !sawAnotherPath && (now - recoveryStartTime < 3000)) {
      backward(followSpeed);
      return;
    }
    lineState = LINE_WAIT_CHOICE;
    stopMoving();
    Serial.println("JUNCTION:CHOICE");
    return;
  }

  if (lineState == LINE_SEEKING) {
    // Rotate past the dead-end line (>650ms) until center sensor locks onto the next path
    if (C && (now - recoveryStartTime > 650)) {
      lineState = LINE_TRACKING;
      lineLostSince = 0;
    } else if (now - recoveryStartTime < 1800) {
      if (seekRightNext) turnRight(turnSpeed);
      else turnLeft(turnSpeed);
      return;
    } else {
      lineState = LINE_TRACKING;
      lineLostSince = 0;
    }
  }

  // Normal LINE_TRACKING
  if (!L && !C && !R) {
    // Line lost: if lost for >250ms, treat as dead end -> reverse & try next path
    if (lineLostSince == 0) lineLostSince = now;
    if (now - lineLostSince > 250) {
      lineState = LINE_REVERSING;
      recoveryStartTime = now;
      backward(followSpeed);
    } else {
      forward(followSpeed);
    }
    return;
  }

  lineLostSince = 0;
  if (L && C && R) {
    if (autoExploreMode) {
      // Autonomous non-overlapping branch selection
      seekRightNext = !seekRightNext;
      lineState = LINE_SEEKING;
      recoveryStartTime = now;
    } else {
      // Multi-path junction detected -> pause and ask user (Left / Forward / Right)
      lineState = LINE_WAIT_CHOICE;
      stopMoving();
      Serial.println("JUNCTION:CHOICE");
    }
  } else if (C && !L && !R) {
    forward(followSpeed);
  } else if (L && !R) {
    turnLeft(turnSpeed);
  } else if (R && !L) {
    turnRight(turnSpeed);
  } else if (C && L) {
    turnLeft(followSpeed);
  } else if (C && R) {
    turnRight(followSpeed);
  }
}

// --- Command Parser ---
void handleCommand(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;

  lastCmdTime = millis();

  if (cmd == "PING") {
    Serial.println("PONG");
    return;
  }

  if (cmd.startsWith("SPD:")) {
    int spd = cmd.substring(4).toInt();
    motorSpeed = constrain(spd, 0, 255);
    Serial.print("OK:SPD=");
    Serial.println(motorSpeed);
    return;
  }

  if (cmd == "LINE:1") {
    lineFollowMode = true;
    autoExploreMode = false;
    lineState = LINE_TRACKING;
    Serial.println("OK:LINE=1");
    return;
  }

  if (cmd == "LINE:0") {
    lineFollowMode = false;
    autoExploreMode = false;
    stopMoving();
    Serial.println("OK:LINE=0");
    return;
  }

  if (cmd == "AUTO:1") {
    lineFollowMode = true;
    autoExploreMode = true;
    lineState = LINE_TRACKING;
    Serial.println("OK:AUTO=1");
    return;
  }

  if (cmd == "AUTO:0") {
    autoExploreMode = false;
    lineFollowMode = false;
    stopMoving();
    Serial.println("OK:AUTO=0");
    return;
  }

  if (cmd == "QR_STOP" || cmd == "QR_LOOK:L" || cmd == "QR_LOOK:R") {
    // Rotate toward side QR plaque and back up slightly (if rear ultrasonic is clear) to frame it
    if (cmd == "QR_LOOK:L" || cmd == "QR_LOOK:R") {
      qrLookedLeft = (cmd == "QR_LOOK:L");
      if (qrLookedLeft) turnLeft(150); else turnRight(150);
      delay(650);
      if (readRearUltrasonicCm() > REAR_SAFE_CM) {
        backward(130);
        delay(350);
      }
    }
    lineState = LINE_QR_PAUSED;
    stopMoving();
    Serial.println("OK:QR_STOP");
    return;
  }

  if (cmd == "RESUME") {
    if (lineFollowMode) {
      if (lineState == LINE_QR_PAUSED) {
        lineState = LINE_QR_RETURNING;
        recoveryStartTime = millis();
      } else {
        lineState = LINE_TRACKING;
      }
    }
    Serial.println("OK:RESUME");
    return;
  }

  if (cmd.startsWith("CHOICE:")) {
    char dir = cmd.charAt(7);
    if (dir == 'L') {
      seekRightNext = false;
      lineState = LINE_SEEKING;
      recoveryStartTime = millis();
    } else if (dir == 'R') {
      seekRightNext = true;
      lineState = LINE_SEEKING;
      recoveryStartTime = millis();
    } else {
      // Forward: nudge past junction and keep tracking
      forward(min((int)motorSpeed, 150));
      delay(300);
      lineState = LINE_TRACKING;
    }
    Serial.print("OK:CHOICE=");
    Serial.println(dir);
    return;
  }

  // Manual movement commands disable line-following
  lineFollowMode = false;

  if (cmd == "F") {
    forward(motorSpeed);
  } else if (cmd == "B") {
    backward(motorSpeed);
  } else if (cmd == "L") {
    turnLeft(motorSpeed);
  } else if (cmd == "R") {
    turnRight(motorSpeed);
  } else if (cmd == "SL") {
    strafeLeft(motorSpeed);
  } else if (cmd == "SR") {
    strafeRight(motorSpeed);
  } else if (cmd == "S") {
    stopMoving();
  } else if (cmd == "ENC") {
    Serial.print("ENC:");
    Serial.print(Encoder1.read()); Serial.print(",");
    Serial.print(Encoder2.read()); Serial.print(",");
    Serial.print(Encoder3.read()); Serial.print(",");
    Serial.println(Encoder4.read());
    return;
  } else if (cmd == "MAP") {
    Serial.print("MAP:");
    Serial.print(mapX, 1); Serial.print(",");
    Serial.print(mapY, 1); Serial.print(",");
    Serial.print(mapHeadingRad * 57.2958, 1); Serial.print(",");
    Serial.println(readRearUltrasonicCm());
    return;
  }

  Serial.print("OK:");
  Serial.println(cmd);
}

void setup() {
  Serial.begin(9600);
  AFMS.begin(50);

  pinMode(LINE_LEFT_PIN, INPUT);
  pinMode(LINE_CENTER_PIN, INPUT);
  pinMode(LINE_RIGHT_PIN, INPUT);
  pinMode(REAR_TRIG_PIN, OUTPUT);
  pinMode(REAR_ECHO_PIN, INPUT);

  stopMoving();
  Serial.println("UNO_CAR_READY");
}

void loop() {
  updateOdometry();
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (serialBuffer.length() > 0) {
        handleCommand(serialBuffer);
        serialBuffer = "";
      }
    } else {
      serialBuffer += c;
    }
  }

  if (lineFollowMode) {
    updateLineFollowing();
  } else {
    // Safety watchdog for manual driving
    if (millis() - lastCmdTime > CMD_TIMEOUT_MS) {
      stopMoving();
    }
  }
}
