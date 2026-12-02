@echo off
title CIBER 2.0 - Servidor PHP y Portal Web
cd /d "%~dp0"
echo ===================================================
echo   INICIANDO SERVIDOR PHP CIBER 2.0
echo ===================================================
powershell -NoProfile -File "%~dp0scripts\start-php.ps1"
pause
