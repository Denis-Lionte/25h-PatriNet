# Mecu – mașina-ghid de muzeu

Robot cu roți mecanum care face ghidaj în muzeu. Recunoaște exponatele prin cameră și le povestește cu voce, răspunde la întrebări, merge singur printre oameni și obstacole și aduce exponate virtuale în realitate augmentată. Inteligența artificială rulează local, pe un laptop.

Proiectul echipei E07 la 25h@USV 2026.

📄 Lista completă de funcționalități: [`docs/Mecu_functionalitati_complet.pdf`](docs/Mecu_functionalitati_complet.pdf) (varianta scurtă: [`docs/Mecu_functionalitati_scurt.pdf`](docs/Mecu_functionalitati_scurt.pdf)).
Bibliografia apare în pagina mașinii, la fila **Despre**.

## Structura

| Folder | Ce conține |
|---|---|
| `Masina_Mecanum/` | Firmware-ul pentru Arduino UNO: motoare mecanum, maneta PS2, comenzi de la ESP32, blocarea mersului înainte la obstacol |
| `ESP32_Wifi_Control/` | Firmware-ul ESP32: punte Wi-Fi spre UNO, senzor ultrasonic HC-SR04, pagina web de control (în `page.h`) |
| `Ghid_Muzeu/` | Serverul de pe PC (Python): recunoaștere exponate, LLM, voce, microfon, hartă de adâncime, AR, profiluri, statistici |
| `Ghid_Muzeu/web/` | Modulele încărcate în pagina mașinii: AR, navigare, control din ochi, trasee, traducere, QR, statistici, fila Despre |
| `Test_Motoare/` | Test simplu pentru motoare |
| `docs/` | Funcționalitățile (PDF) și schema de legături |
| `WIP-PC1/` | Lucrul separat al unui coleg de echipă |

## Pornire rapidă

1. **UNO:** urcă `Masina_Mecanum/Masina_Mecanum.ino`. Scoate firul de pe D0 cât timp urci codul. În același folder trebuie să fie bibliotecile QGPMaker MotorShield și PS2X.
2. **ESP32:** în `ESP32_Wifi_Control.ino` completează `WIFI_SSID` / `WIFI_PASS`, apoi urcă-l (board „ESP32 Dev Module”). Legăturile sunt în `docs/Schema_legaturi.txt`. Senzorul ultrasonic: Trig pe D5, Echo pe D18 prin divizor 1 kΩ / 2 kΩ, VCC pe VIN.
3. **Telefonul de pe mașină:** pornește IP Webcam.
4. **PC** (Windows, Python, [Ollama](https://ollama.com) cu `gemma3:4b`): rulează în ordine fișierele `.bat` din `Ghid_Muzeu/`, de la `1_instalare` la `12_voce_barbat`, apoi `3_porneste_ghid.bat`. Detalii în `Ghid_Muzeu/CITESTE.txt`.
5. Deschide în browser adresa ESP32-ului și scrie la **Setări mașină** adresa camerei și pe cea a serverului ghid (`http://IP-PC:8000`).

## Funcționalități pe scurt

- Control web și cu maneta PS2, oprire automată la obstacole, paza de persoane (mână ridicată = stop)
- „Ce e asta?”: recunoaștere cu CLIP + DINOv2 și povestire de la un LLM local; întrebări libere, scrise sau vocale
- Voce naturală de bărbat, comenzi vocale („mergi la următorul exponat”), mod „mâini libere”, traducere live în 15 limbi
- Realitate augmentată: exponate 3D pe podeaua reală, un muzeu se poate face și acasă
- Mers autonom (A*, hartă de adâncime Depth Anything V2), trasee înregistrate și repetate
- Profiluri, recunoaștere facială, memoria conversației, quiz, tur personalizat, căutare vocală, comparații
- Control din ochi pentru persoane cu paralizie, mod copii, personalități ale ghidului
- Poză suvenir și coduri QR, claxon și vocea lui Mecu din telefonul de pe mașină
- Statistici pentru muzeu, mod offline complet, cheie API proprie opțională pentru răspunsuri mai rapide

## Date locale

Profilurile, amprentele fețelor, pozele suvenir, cheia API și modelele descărcate stau în `Ghid_Muzeu/data/` și **nu** se urcă pe GitHub (vezi `.gitignore`).
