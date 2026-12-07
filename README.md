# Mașina Mecanum – ghid de muzeu

Robot cu roți mecanum (Arduino UNO + motor shield, manetă PS2) care face pe ghidul de muzeu.

- `Masina_Mecanum/` – firmware-ul principal pentru Arduino UNO
- `Test_Motoare/` – test simplu pentru motoare
- `ESP32_Wifi_Control/` – control prin Wi-Fi de pe telefon sau laptop (pagina web e în `page.h`)
- `Ghid_Muzeu/` – serverul de pe PC (Python + Ollama): recunoaște exponatele prin cameră și povestește despre ele

## Configurare
În `ESP32_Wifi_Control.ino` pune-ți datele de Wi-Fi în locul `NUMELE_WIFI` / `PAROLA_WIFI` / `PAROLA_HOTSPOT_MASINA`.
Pentru serverul ghidului, vezi `Ghid_Muzeu/CITESTE.txt`.
