@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Recunoastere mai buna: index DINOv2 pentru exponatele din baza ===
pip install timm
python build_db.py --doar-dino
echo.
echo Gata. Reporneste 3_porneste_ghid.bat (trebuie sa scrie "... vectori DINOv2").
pause
