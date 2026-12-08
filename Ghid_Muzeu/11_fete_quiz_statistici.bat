@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Recunoastere fete (OpenCV), quiz, tur personalizat, statistici, giroscop ===
pip install --upgrade "opencv-python>=4.8"
echo.
python fete_modele.py
echo.
echo GIROSCOP: pe telefonul de pe masina, in IP Webcam: Setari - "Data logging" / "Senzori" -> activeaza
echo (verifica in browser: adresa camerei + /sensors.json trebuie sa arate date).
echo.
echo Statistici: http://localhost:8000/stat  (sau butonul Statistici din pagina masinii)
echo.
echo Gata. Reporneste 3_porneste_ghid.bat si da Ctrl+F5 pe pagina masinii.
pause
