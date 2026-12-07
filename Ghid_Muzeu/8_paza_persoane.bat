@echo off
chcp 65001 >nul
cd /d "%~dp0"
call venv\Scripts\activate.bat
echo === Paza persoane: detectare persoane + mana ridicata (YOLOv8-pose) ===
pip install ultralytics
echo.
echo Descarc modelul yolov8n-pose.pt (~7 MB)...
python -c "from ultralytics import YOLO; YOLO('yolov8n-pose.pt'); print('Model OK')"
echo.
echo Gata. Reporneste 3_porneste_ghid.bat, apoi in pagina masinii bifeaza "Paza persoane".
pause
