@echo off
setlocal
cd /d "%~dp0"
title EMMA - Iniciador de servicios
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-ollama.ps1"
if errorlevel 1 (
  pause
  exit /b 1
)

echo ========================================
echo  EMMA v1.0 - Inicio para demostracion
echo ========================================

if not exist "backend\package.json" (
  echo [ERROR] No se encontro backend\package.json.
  echo Coloca este archivo en la carpeta principal EMMA.
  pause
  exit /b 1
)
if not exist "frontend\package.json" (
  echo [ERROR] No se encontro frontend\package.json.
  pause
  exit /b 1
)
if not exist "%LOCALAPPDATA%\EMMA\piper\.venv\Scripts\python.exe" (
  echo [ERROR] No se encontro Piper en %%LOCALAPPDATA%%\EMMA\piper.
  echo Se cancela el inicio para no dejar EMMA sin voz.
  pause
  exit /b 1
)
if not exist "%LOCALAPPDATA%\EMMA\whisper\ggml-base.bin" (
  echo [ERROR] No se encontro el modelo Whisper Base.
  pause
  exit /b 1
)
if not exist "%LOCALAPPDATA%\EMMA\whisper\whisper-cli.exe" (
  echo [ERROR] No se encontro whisper-cli.exe.
  pause
  exit /b 1
)

set "EMMA_WHISPER_MODEL=%LOCALAPPDATA%\EMMA\whisper\ggml-base.bin"
set "EMMA_FFMPEG_BIN=%LOCALAPPDATA%\Microsoft\WinGet\Links\ffmpeg.exe"
if not exist "%EMMA_FFMPEG_BIN%" (
  echo [AVISO] FFmpeg no esta en la ruta esperada de WinGet.
  where ffmpeg >nul 2>nul
  if errorlevel 1 (
    echo [ERROR] FFmpeg no aparece instalado ni en el PATH.
    pause
    exit /b 1
  )
  set "EMMA_FFMPEG_BIN=ffmpeg"
)

set "PIPER_HOME=%LOCALAPPDATA%\EMMA\piper"
echo.
echo Cierra antes las ventanas anteriores de Piper, backend y frontend.
echo Se abriran tres ventanas nuevas. No cierres esas ventanas durante la demo.
echo.
pause

start "EMMA - Piper 5000" /D "%PIPER_HOME%" cmd /k ""%PIPER_HOME%\.venv\Scripts\python.exe" -m piper.http_server -m es_ES-davefx-medium --host 127.0.0.1 --port 5000"
start "EMMA - Backend 3002" /D "%~dp0backend" cmd /k "npm run dev"
start "EMMA - Frontend 5173" /D "%~dp0frontend" cmd /k "npm run dev"

echo.
echo Servicios lanzados. Revisalos con probar-emma.cmd.
echo EMMA PC: http://localhost:5173/
echo EMMA Android via Tailscale: https://emanuel.tailffb844.ts.net/
echo Si Tailscale Serve no esta activo, consulta la guia incluida.
echo.
endlocal
