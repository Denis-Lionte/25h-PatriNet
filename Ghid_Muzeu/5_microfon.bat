@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Instalez recunoasterea vorbirii (faster-whisper, ruleaza local pe PC) ===
pip install faster-whisper
echo.
echo === Descarc modelul Whisper "small" (~480 MB) ===
python -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8'); print('OK - microfonul e gata')"
echo.
echo Gata. Reporneste 3_porneste_ghid.bat.
echo IMPORTANT: browserul da voie la microfon doar pe pagini sigure. Vezi CITESTE.txt, sectiunea Microfon.
pause
