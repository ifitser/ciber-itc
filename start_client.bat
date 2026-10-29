@echo off
title CIBER 2.0 - Cliente de Laboratorio por MAC
cd /d "%~dp0client"
echo ====================================================================
echo   INICIANDO CLIENTE CIBER 2.0 (DETECCION POR MAC FISICA)
echo ====================================================================
echo Opciones disponibles:
echo   --kiosk       Activa bloqueo estricto pantalla completa Kiosk
echo   --dev         Abre herramientas de depuracion (DevTools)
echo   --lab=X       Asigna el numero de laboratorio (1 a 6)
echo   --mac=XX:...  Sobrescribe manualmente la MAC para pruebas
echo ====================================================================
node node_modules/electron/cli.js . %*
pause
