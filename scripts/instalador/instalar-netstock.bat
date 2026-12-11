@echo off
rem NetStock local install: double-click. Asks for administrator, then runs instalar-netstock.ps1.
rem Running it again later updates NetStock to the latest version.
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
title Instalador de NetStock
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-netstock.ps1" %*
echo.
pause
