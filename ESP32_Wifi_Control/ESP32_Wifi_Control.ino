/*
 * ESP32_Wifi_Control.ino
 * Pod Wi-Fi pentru mașinuța mecanum: pagină web cu joystick + imaginea camerei (telefon cu IP Webcam).
 * Merge din orice browser: telefon (touch) sau laptop (mouse sau tastatură).
 *
 * Legături (vezi și Schema_legaturi.txt):
 *   ESP32 GPIO17 (TX2)  -> UNO RX (D0)              (direct, 3,3 V e citit corect de UNO)
 *   UNO TX (D1)         -> divizor 1k/2k -> ESP32 GPIO16 (RX2)
 *   GND comun, ESP32 VIN/5V <- 5V de pe shield
 *
 * Rețea:
 *   1) Încearcă să se conecteze la Wi-Fi-ul tău (WIFI_SSID / WIFI_PASS mai jos).
 *   2) Dacă nu reușește în 15 s, își face propriul hotspot: "Masina-Mecanum", parola "masina123",
 *      adresa paginii http://192.168.4.1
 *   Adresa în rețeaua ta apare în Serial Monitor (115200) și merge și http://masina.local
 *
 * Nu are nevoie de biblioteci externe (doar core-ul ESP32 pentru Arduino).
 */

#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>

// ======== COMPLETEAZĂ AICI ========
const char* WIFI_SSID = "NUMELE_WIFI";
const char* WIFI_PASS = "PAROLA_WIFI";
// ==================================

const char* AP_SSID = "Masina-Mecanum";
const char* AP_PASS = "PAROLA_HOTSPOT_MASINA";     // minim 8 caractere
const char* HOSTNAME = "masina";

#define UNO_RX_PIN 16   // ESP32 primește de la UNO
#define UNO_TX_PIN 17   // ESP32 trimite la UNO

WebServer server(80);
Preferences prefs;

String camUrl;
String guideUrl;
String unoLine;
int unoPs2 = -1, unoSpeed = 0;
unsigned long lastUnoMsg = 0, lastCmd = 0;
bool apMode = false;

#include "page.h"   // pagina HTML e în page.h

// ---------- handlers ----------
void sendToUno(const String& s) { Serial2.print(s); Serial2.print('\n'); }

int argInt(const char* name, int def, int lo, int hi) {
  if (!server.hasArg(name)) return def;
  int v = server.arg(name).toInt();
  return v < lo ? lo : (v > hi ? hi : v);
}

void handleCmd() {
  int vy = argInt("vy", 0, -100, 100);
  int vx = argInt("vx", 0, -100, 100);
  int w  = argInt("w",  0, -100, 100);
  int s  = argInt("s", 60, 0, 100);
  sendToUno("M " + String(vy) + " " + String(vx) + " " + String(w) + " " + String(s));
  lastCmd = millis();
  server.send(204);
}

void handleStop() { sendToUno("S"); server.send(204); }

void handleStatus() {
  bool unoOk = millis() - lastUnoMsg < 2000;
  String j = "{\"uno\":" + String(unoOk ? "true" : "false") +
             ",\"ps2\":" + String(unoPs2) +
             ",\"speed\":" + String(unoSpeed) +
             ",\"ap\":" + String(apMode ? "true" : "false") +
             ",\"cam\":\"" + camUrl + "\"" +
             ",\"guide\":\"" + guideUrl + "\"}";
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", j);
}

void handleSetGuide() {
  guideUrl = server.arg("url");
  guideUrl.replace("\"", "");
  prefs.putString("guide", guideUrl);
  server.send(204);
}

void handleSetCam() {
  camUrl = server.arg("url");
  camUrl.replace("\"", "");            // ca să nu strice JSON-ul
  prefs.putString("cam", camUrl);
  server.send(204);
}

// ---------- mesaje de la UNO ----------
void readUno() {
  while (Serial2.available()) {
    char c = Serial2.read();
    if (c == '\n') {
      unoLine.trim();
      if (unoLine.startsWith("T ")) {            // "T <ps2> <viteza>"
        int sp = unoLine.indexOf(' ', 2);
        unoPs2 = unoLine.substring(2, sp).toInt();
        unoSpeed = unoLine.substring(sp + 1).toInt();
        lastUnoMsg = millis();
      } else if (unoLine.length()) {
        Serial.print("UNO: "); Serial.println(unoLine);
        lastUnoMsg = millis();
      }
      unoLine = "";
    } else if (c != '\r' && unoLine.length() < 60) {
      unoLine += c;
    }
  }
}

// ---------- setup / loop ----------
void setup() {
  Serial.begin(115200);
  Serial2.begin(115200, SERIAL_8N1, UNO_RX_PIN, UNO_TX_PIN);
  prefs.begin("masina", false);
  camUrl = prefs.getString("cam", "");
  guideUrl = prefs.getString("guide", "");

  WiFi.mode(WIFI_STA);
  WiFi.setHostname(HOSTNAME);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Conectare la "); Serial.print(WIFI_SSID);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) { delay(300); Serial.print('.'); }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    WiFi.setSleep(false);                   // latență mai mică
    Serial.print("Conectat! Pagina: http://"); Serial.println(WiFi.localIP());
  } else {
    apMode = true;
    WiFi.mode(WIFI_AP);
    WiFi.softAP(AP_SSID, AP_PASS);
    Serial.print("Hotspot propriu \""); Serial.print(AP_SSID);
    Serial.print("\". Pagina: http://"); Serial.println(WiFi.softAPIP());
  }
  if (MDNS.begin(HOSTNAME)) Serial.println("Merge si http://masina.local");

  server.on("/", []() { server.send_P(200, "text/html", PAGE); });
  server.on("/cmd", handleCmd);
  server.on("/stop", handleStop);
  server.on("/status", handleStatus);
  server.on("/setcam", handleSetCam);
  server.on("/setguide", handleSetGuide);
  server.begin();
}

void loop() {
  server.handleClient();
  readUno();

  // dacă pică Wi-Fi-ul de acasă, reîncercăm (UNO oprește oricum motoarele după 400 ms fără comenzi)
  static unsigned long lastWifiCheck = 0;
  if (!apMode && millis() - lastWifiCheck > 5000) {
    lastWifiCheck = millis();
    if (WiFi.status() != WL_CONNECTED) WiFi.reconnect();
  }
}
