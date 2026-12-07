@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Instalez vocea naturala (Piper TTS) ===
pip install piper-tts
echo.
echo === Descarc vocile: romana (Liana, foarte naturala) si engleza (Lessac), ~230 MB ===
python -c "import ghid_server as g; g.voce_incarca('ro'); g.voce_incarca('en'); open('data/test_voce.wav','wb').write(g.tts_wav('Bună ziua! Eu sunt ghidul muzeului.','ro')); print('OK - asculta data\\test_voce.wav')"
echo.
echo Gata. Reporneste 3_porneste_ghid.bat si alege in pagina: Voce PC.
pause
