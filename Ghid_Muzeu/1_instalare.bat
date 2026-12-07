@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Ghid muzeu: instalare ===
set PY=
where py >nul 2>nul
if not errorlevel 1 set PY=py
if "%PY%"=="" (
  where python >nul 2>nul
  if not errorlevel 1 set PY=python
)
if "%PY%"=="" (
  echo Python nu e instalat. Instaleaza-l de pe https://www.python.org/downloads/
  echo La instalare bifeaza "Add python.exe to PATH", apoi ruleaza din nou acest fisier.
  pause
  exit /b 1
)
if not exist venv %PY% -m venv venv
call venv\Scripts\activate.bat
python -m pip install --upgrade pip
pip install -r requirements.txt
echo.
echo === Descarc modelul LLM in Ollama: gemma3:4b (~3.3 GB) ===
where ollama >nul 2>nul
if errorlevel 1 (
  echo Ollama nu e in PATH. Porneste aplicatia Ollama si ruleaza intr-un terminal: ollama pull gemma3:4b
) else (
  ollama pull gemma3:4b
)
echo.
echo Gata. Urmatorul pas: 2_construieste_baza.bat
pause
