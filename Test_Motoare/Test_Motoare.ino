/*
 * Test_Motoare.ino - pornește pe rând fiecare motor înainte 1,5 s.
 * Ridică mașina de pe masă (roțile în aer) și deschide Serial Monitor la 115200.
 * Verifică: M1 = față-stânga, M2 = spate-stânga, M3 = spate-dreapta, M4 = față-dreapta,
 * și că fiecare roată se învârte în sensul de mers ÎNAINTE.
 * Dacă una merge invers: inversează-i firele sau pune -1 în MOTOR_DIR[] din Masina_Mecanum.
 */
#include <Wire.h>
#include "QGPMaker_MotorShield.h"

QGPMaker_MotorShield AFMS = QGPMaker_MotorShield();
const char* nume[4] = { "M1 fata-stanga", "M2 spate-stanga", "M3 spate-dreapta", "M4 fata-dreapta" };

void setup() {
  Serial.begin(115200);
  AFMS.begin(1000);
}

void loop() {
  for (uint8_t i = 1; i <= 4; i++) {
    QGPMaker_DCMotor *m = AFMS.getMotor(i);
    Serial.print(F("Acum merge: ")); Serial.println(nume[i - 1]);
    m->setSpeed(150);
    m->run(FORWARD);
    delay(1500);
    m->run(RELEASE);
    delay(800);
  }
  Serial.println(F("--- runda terminata ---"));
  delay(2000);
}
