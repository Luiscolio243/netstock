@echo off
rem Starts NetStock (Docker), refreshes the HTTPS certificate if the IP changed and opens it.
title NetStock
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0abrir-netstock.ps1"
echo.
pause
