@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Muzica clasica de fundal (Wikimedia Commons, licente libere) ===
python muzica.py
echo.
echo Poti pune si piesele tale (mp3/ogg) in folderul "muzica".
echo Comenzile vocale folosesc microfonul (5_microfon.bat trebuie rulat inainte).
echo Pentru mers singur la exponate cu ocolirea obstacolelor trebuie si 9_obstacole_ar.bat.
echo.
echo Gata. Reporneste 3_porneste_ghid.bat si da Ctrl+F5 pe pagina masinii.
pause
