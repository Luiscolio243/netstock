@echo off
rem NetStock update: double-click (no administrator needed). Backs up the data, downloads the latest
rem version and rebuilds it. Works from C:\NetStock or from a USB drive.
rem Everything is inside one block: cmd reads a block before running it, so "git pull" can replace
rem this file while it runs.
(
  title Actualizar NetStock
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0actualizar-netstock.ps1"
  echo.
  pause
  exit /b
)
