/*
 * Patrimony Car - ESP Wi-Fi Bridge (ESP32 / ESP8266)
 *
 * Connects to your Wi-Fi network (or creates an AP "PatrimonyCar" as fallback)
 * and exposes an HTTP REST API on port 80:
 *   GET /cmd?c=F        -> sends "F\n" over Serial to Arduino UNO
 *   GET /cmd?c=LINE:1   -> enables line following on UNO
 *   GET /status         -> returns JSON status & IP
 *
 * Wiring to QGPMaker MotorShield V5.3 (WIFI/BT 4-pin header):
 *   ESP32 Serial2 (GPIO 16 = RX2, GPIO 17 = TX2) -> Shield TX / RX
 *   (Use a 1k/2k voltage divider on Shield TX -> ESP RX if Shield TX is 5V)
 *   ESP8266 uses hardware Serial (GPIO 1 TX, GPIO 3 RX) at 9600 baud.
 */

#ifdef ESP32
  #include <WiFi.h>
  #include <WebServer.h>
  WebServer server(80);
  #define UNO_SERIAL Serial2
  #define UNO_RX_PIN 16
  #define UNO_TX_PIN 17
#elif defined(ESP8266)
  #include <ESP8266WiFi.h>
  #include <ESP8266WebServer.h>
  ESP8266WebServer server(80);
  #define UNO_SERIAL Serial
#else
  #error "Please select an ESP32 or ESP8266 board!"
#endif

// --- Wi-Fi Credentials (update to match your router / phone hotspot) ---
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";

// Fallback Access Point if Wi-Fi fails
const char* AP_SSID = "PatrimonyCar";
const char* AP_PASS = "12345678";

void sendCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

void handleOptions() {
  sendCorsHeaders();
  server.send(204);
}

void handleCmd() {
  sendCorsHeaders();
  if (!server.hasArg("c")) {
    server.send(400, "application/json", "{\"error\":\"Missing ?c= parameter\"}");
    return;
  }

  String cmd = server.arg("c");
  cmd.trim();
  UNO_SERIAL.println(cmd);

  // Wait briefly for UNO response
  String reply = "";
  unsigned long t0 = millis();
  while (millis() - t0 < 80) {
    if (UNO_SERIAL.available()) {
      reply += (char)UNO_SERIAL.read();
    }
  }
  reply.trim();

  String json = "{\"sent\":\"" + cmd + "\",\"reply\":\"" + reply + "\"}";
  server.send(200, "application/json", json);
}

void handleStatus() {
  sendCorsHeaders();
  String ip = (WiFi.status() == WL_CONNECTED) ? WiFi.localIP().toString() : WiFi.softAPIP().toString();
  String json = "{\"ok\":true,\"ip\":\"" + ip + "\"}";
  server.send(200, "application/json", json);
}

void setup() {
  #ifdef ESP32
    Serial.begin(115200);
    UNO_SERIAL.begin(9600, SERIAL_8N1, UNO_RX_PIN, UNO_TX_PIN);
  #else
    UNO_SERIAL.begin(9600);
  #endif

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 10000) {
    delay(250);
  }

  if (WiFi.status() != WL_CONNECTED) {
    WiFi.mode(WIFI_AP);
    WiFi.softAP(AP_SSID, AP_PASS);
    #ifdef ESP32
      Serial.print("AP Mode IP: ");
      Serial.println(WiFi.softAPIP());
    #endif
  } else {
    #ifdef ESP32
      Serial.print("Connected! IP: ");
      Serial.println(WiFi.localIP());
    #endif
  }

  server.on("/cmd", HTTP_GET, handleCmd);
  server.on("/cmd", HTTP_OPTIONS, handleOptions);
  server.on("/status", HTTP_GET, handleStatus);
  server.on("/status", HTTP_OPTIONS, handleOptions);
  server.begin();
}

void loop() {
  server.handleClient();
}
