@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Obstacole pentru Galeria AR: estimare adancime din camera (Depth Anything V2) ===
pip install "transformers>=4.45"
echo.
echo Descarc modelul de adancime (~100 MB)...
python -c "from transformers import AutoImageProcessor, AutoModelForDepthEstimation as M; m='depth-anything/Depth-Anything-V2-Metric-Indoor-Small-hf'; AutoImageProcessor.from_pretrained(m); M.from_pretrained(m); print('Model OK')"
echo.
echo Gata. Reporneste 3_porneste_ghid.bat, apoi in pagina: Ctrl+F5, Galerie AR, 📡 Scaneaza camera.
pause
