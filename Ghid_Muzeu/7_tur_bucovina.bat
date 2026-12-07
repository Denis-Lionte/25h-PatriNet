@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Tur Bucovina: biserici, manastiri pictate, muzee si statui din judetul Suceava ===
echo Instalez decuparea statuilor (rembg)...
pip install "rembg[cpu]"
echo.
python build_db.py --doar-bucovina
echo.
echo Gata. Reporneste 3_porneste_ghid.bat, apoi in pagina: Galerie AR - "Tur Bucovina (cu statui)".
pause
