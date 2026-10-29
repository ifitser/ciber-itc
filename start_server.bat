@echo off
title CIBER 2.0 - Servidor Central y Portal Web
cd /d "%~dp0server"
echo ===================================================
echo   INICIANDO SERVIDOR WEB Y WEBSOCKETS CIBER 2.0
echo ===================================================
call npm start
pause
