@echo off
rem Agente MikroTik de NetStock. Doble clic para iniciar (clic derecho > Ejecutar como administrador
rem si los equipos traen IP de otra red). Argumentos extra se pasan al agente, ej: iniciar.bat --excel
cd /d "%~dp0"
if not exist config.yaml (
  echo No existe config.yaml. Copia config.example.yaml como config.yaml y llenalo.
  pause
  exit /b 1
)
python -m pip install --quiet --disable-pip-version-check -r requirements.txt
python -m netstock_agent %*
pause
