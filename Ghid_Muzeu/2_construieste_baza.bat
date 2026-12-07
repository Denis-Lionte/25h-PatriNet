@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo Descarc exponatele (The Met + Art Institute of Chicago + exponate_proprii) si calculez embedding-urile.
echo Dureaza 20-40 de minute prima data. Poti opri cu Ctrl+C si relua oricand.
python build_db.py %*
pause
