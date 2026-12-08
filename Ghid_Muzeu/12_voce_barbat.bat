@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Voce de barbat pentru Mecu ===
echo 1) Emil - foarte naturala (Microsoft Edge, are nevoie de internet, gratuita)
pip install edge-tts
echo.
echo 2) Mihai (romana) si Ryan (engleza) - offline, folosite cand nu e internet
python -c "import ghid_server as g; g.voce_incarca('ro_m'); g.voce_incarca('en_m'); print('voci offline OK')"
echo.
echo Test: data\test_emil.mp3 si data\test_mihai.wav
python -c "import ghid_server as g; d,m=g.tts('Bună! Eu sunt Mecu, mașinuța-ghid a muzeului. Hai să facem un tur!','ro','emil'); open('data/test_emil.mp3' if m=='audio/mpeg' else 'data/test_emil.wav','wb').write(d); d,m=g.tts('Bună! Eu sunt Mecu, mașinuța-ghid a muzeului.','ro','mihai'); open('data/test_mihai.wav','wb').write(d); print('OK')"
echo.
echo Gata. Reporneste 3_porneste_ghid.bat. Vocea se alege din pagina: Setari - Ghid si voce - Vocea lui Mecu.
pause
