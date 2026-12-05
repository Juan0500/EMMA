@echo off
setlocal
cd /d "%~dp0"
title EMMA - Verificacion

echo [1/2] Pruebas de la implementacion 22...
pushd backend
call npm test
if errorlevel 1 goto error
popd

echo.
echo [2/2] Compilacion de la interfaz...
pushd frontend
call npm run build
if errorlevel 1 goto error
popd

echo.
echo [OK] EMMA 22 verificada.
pause
exit /b 0

:error
popd
echo.
echo [ERROR] La verificacion fallo. Revisa la salida anterior.
pause
exit /b 1
