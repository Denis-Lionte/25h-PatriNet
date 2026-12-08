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
const char* WIFI_SSID = "NumeleReteleiTale";
const char* WIFI_PASS = "ParolaReteleiTale";
// ==================================

const char* AP_SSID = "Masina-Mecanum";
const char* AP_PASS = "masina123";     // minim 8 caractere
const char* HOSTNAME = "masina";

#define UNO_RX_PIN 16   // ESP32 primește de la UNO
#define UNO_TX_PIN 17   // ESP32 trimite la UNO
#define US_TRIG 5       // senzor ultrasunete HC-SR04: Trig (direct)
#define US_ECHO 18      // Echo prin divizor 1k/2k (Echo dă 5 V, ESP32 suportă 3,3 V)

WebServer server(80);
WiFiServer fast(81);   // port rapid pentru comenzi: nu se blochează când browserul ține deschisă o conexiune pe portul 80
Preferences prefs;

String camUrl;
String guideUrl;
String unoLine;
int unoPs2 = -1, unoSpeed = 0, unoBlocat = 0;
unsigned long lastUnoMsg = 0, lastCmd = 0;
bool apMode = false;

#include "page.h"   // pagina HTML e în page.h

// ---------- senzor de distanță (ultrasunete), fără să blocheze bucla ----------
volatile unsigned long echoStart = 0, echoEnd = 0;
volatile bool echoGata = false;
void IRAM_ATTR echoISR() {
  if (digitalRead(US_ECHO)) echoStart = micros();
  else { echoEnd = micros(); echoGata = true; }
}
int distCm = -1, distBuf[3] = {-1, -1, -1}, distIdx = 0;
unsigned long lastPing = 0, lastEcho = 0, lastObstBlock = 0;
bool obstOn = true;           // oprire automată la obstacol
int obstCm = 25;              // sub această distanță nu mai merge înainte
void sendToUno(const String& s);
int median3(int a, int b, int c) { return max(min(a, b), min(max(a, b), c)); }
void ultrasunete() {
  unsigned long now = millis();
  if (echoGata) {
    echoGata = false;
    unsigned long d = echoEnd - echoStart;
    if (d > 100 && d < 25000) {                    // 2 cm .. ~4 m
      distBuf[distIdx] = d / 58; distIdx = (distIdx + 1) % 3; lastEcho = now;
      distCm = median3(distBuf[0], distBuf[1], distBuf[2]);
    }
  }
  if (now - lastEcho > 500) distCm = -1;           // senzor lipsă / nimic în față
  if (now - lastPing >= 60) {
    lastPing = now;
    digitalWrite(US_TRIG, LOW); delayMicroseconds(2);
    digitalWrite(US_TRIG, HIGH); delayMicroseconds(10); digitalWrite(US_TRIG, LOW);
  }
  // obstacol prea aproape: UNO blochează mersul înainte (aceeași comandă ca la paza persoanelor)
  if (obstOn && distCm > 0 && distCm < obstCm && now - lastObstBlock > 300) { lastObstBlock = now; sendToUno("B"); }
}
bool obstacolAproape() { return obstOn && distCm > 0 && distCm < obstCm; }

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

// pază persoane: PC-ul cere blocarea mersului înainte (on=1, reîmprospătat des) sau o ridică (on=0)
void handleBlock() {
  sendToUno(server.arg("on") == "1" ? "B" : "U");
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.send(204);
}

String statusJson() {
  bool unoOk = millis() - lastUnoMsg < 2000;
  String j = "{\"uno\":" + String(unoOk ? "true" : "false") +
             ",\"ps2\":" + String(unoPs2) +
             ",\"speed\":" + String(unoSpeed) +
             ",\"blocat\":" + String(unoBlocat) +
             ",\"dist\":" + String(distCm) +
             ",\"obst\":" + String(obstacolAproape() ? 1 : 0) +
             ",\"obstOn\":" + String(obstOn ? 1 : 0) +
             ",\"obstCm\":" + String(obstCm) +
             ",\"ap\":" + String(apMode ? "true" : "false") +
             ",\"cam\":\"" + camUrl + "\"" +
             ",\"guide\":\"" + guideUrl + "\"}";
  return j;
}

void handleStatus() {
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", statusJson());
}

// ---------- portul rapid (81): /cmd, /stop, /block, /status — fără așteptări ----------
struct FastCli { WiFiClient c; String req; unsigned long t0; };
FastCli fc[4];

int qInt(const String& q, const char* k, int def, int lo, int hi) {
  String key = String(k) + "=";
  int i = q.indexOf(key);
  if (i < 0 || (i > 0 && q[i - 1] != '&' && q[i - 1] != '?')) return def;
  int v = q.substring(i + key.length()).toInt();
  return v < lo ? lo : (v > hi ? hi : v);
}

void fastAnswer(WiFiClient& c, const String& line) {
  // line = "GET /cmd?vy=..&vx=.. HTTP/1.1"
  int a = line.indexOf(' '), b = line.indexOf(' ', a + 1);
  String url = (a > 0 && b > a) ? line.substring(a + 1, b) : "/";
  int qm = url.indexOf('?');
  String path = qm >= 0 ? url.substring(0, qm) : url, q = qm >= 0 ? url.substring(qm) : "";
  String body = "", type = "text/plain";
  int code = 204;
  if (path == "/cmd") {
    sendToUno("M " + String(qInt(q, "vy", 0, -100, 100)) + " " + String(qInt(q, "vx", 0, -100, 100)) + " " +
              String(qInt(q, "w", 0, -100, 100)) + " " + String(qInt(q, "s", 60, 0, 100)));
    lastCmd = millis();
  } else if (path == "/stop") {
    sendToUno("S");
  } else if (path == "/block") {
    sendToUno(qInt(q, "on", 0, 0, 1) ? "B" : "U");
  } else if (path == "/obst") {                       // setări oprire la obstacol
    obstOn = qInt(q, "on", obstOn ? 1 : 0, 0, 1);
    obstCm = qInt(q, "cm", obstCm, 8, 150);
    prefs.putBool("obstOn", obstOn); prefs.putInt("obstCm", obstCm);
  } else if (path == "/status") {
    code = 200; body = statusJson(); type = "application/json";
  } else { code = 404; body = "?"; }
  c.print(String("HTTP/1.1 ") + code + (code == 200 ? " OK" : code == 204 ? " No Content" : " Not Found") + "\r\n"
          "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Private-Network: true\r\nCache-Control: no-store\r\n"
          "Connection: close\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length() + "\r\n\r\n" + body);
  c.stop();
}

void fastLoop() {
  WiFiClient n = fast.available();
  if (n) {
    int k = -1;
    for (int i = 0; i < 4; i++) if (!fc[i].c || !fc[i].c.connected()) { k = i; break; }
    if (k < 0) { n.stop(); } else { fc[k].c = n; fc[k].req = ""; fc[k].t0 = millis(); fc[k].c.setNoDelay(true); }
  }
  for (int i = 0; i < 4; i++) {
    WiFiClient& c = fc[i].c;
    if (!c) continue;
    if (!c.connected()) { c.stop(); continue; }
    while (c.available()) {
      char ch = c.read();
      if (ch == '\n') { fastAnswer(c, fc[i].req); fc[i].req = ""; break; }
      if (ch != '\r' && fc[i].req.length() < 200) fc[i].req += ch;
    }
    if (c && millis() - fc[i].t0 > 1500) c.stop();     // conexiune deschisă fără cerere: o închidem repede
  }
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
      if (unoLine.startsWith("T ")) {            // "T <ps2> <viteza> [blocat]"
        int sp = unoLine.indexOf(' ', 2);
        int sp2 = unoLine.indexOf(' ', sp + 1);
        unoPs2 = unoLine.substring(2, sp).toInt();
        unoSpeed = unoLine.substring(sp + 1, sp2 > 0 ? sp2 : unoLine.length()).toInt();
        unoBlocat = sp2 > 0 ? unoLine.substring(sp2 + 1).toInt() : 0;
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
  obstOn = prefs.getBool("obstOn", true);
  obstCm = prefs.getInt("obstCm", 25);
  pinMode(US_TRIG, OUTPUT); digitalWrite(US_TRIG, LOW);
  pinMode(US_ECHO, INPUT_PULLDOWN);              // fără senzor: pinul nu „plutește” (fără citiri false)
  attachInterrupt(digitalPinToInterrupt(US_ECHO), echoISR, CHANGE);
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
  server.on("/block", handleBlock);
  server.on("/status", handleStatus);
  server.on("/setcam", handleSetCam);
  server.on("/setguide", handleSetGuide);
  server.begin();
  fast.begin();
  fast.setNoDelay(true);
}

void loop() {
  fastLoop();
  server.handleClient();
  fastLoop();
  readUno();
  ultrasunete();

  // dacă pică Wi-Fi-ul de acasă, reîncercăm (UNO oprește oricum motoarele după 400 ms fără comenzi)
  static unsigned long lastWifiCheck = 0;
  if (!apMode && millis() - lastWifiCheck > 5000) {
    lastWifiCheck = millis();
    if (WiFi.status() != WL_CONNECTED) WiFi.reconnect();
  }
}
