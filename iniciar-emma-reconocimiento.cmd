@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title EMMA - Reconocimiento mejorado
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-ollama.ps1"
if errorlevel 1 (
  pause
  exit /b 1
)
if not exist "backend\package.json" (
 echo [ERROR] Coloca este archivo en la carpeta principal de EMMA.
 pause
 exit /b 1
)
set "CARPETA=%LOCALAPPDATA%\EMMA\whisper"
set "EMMA_FFMPEG_BIN=%LOCALAPPDATA%\Microsoft\WinGet\Links\ffmpeg.exe"
if not exist "%EMMA_FFMPEG_BIN%" set "EMMA_FFMPEG_BIN=ffmpeg"
if not exist "%CARPETA%\whisper-cli.exe" (
 echo [ERROR] No se encuentra whisper-cli.exe.
 pause
 exit /b 1
)
if not exist "%LOCALAPPDATA%\EMMA\piper\.venv\Scripts\python.exe" (
 echo [ERROR] Piper no se encuentra instalado.
 pause
 exit /b 1
)
:menu
cls
echo =================================================
echo EMMA - Reconocimiento en espanol / voz rapida
echo =================================================
echo.
echo 1 - Whisper Small + contexto rioplatense [RECOMENDADO]
echo 2 - Whisper Small + contexto + audio al 92%% [EXPERIMENTAL]
echo 3 - Whisper Base + contexto [COMPARACION]
echo 4 - Salir
echo.
echo Cierra antes las terminales antiguas de EMMA para evitar conflictos.
choice /C 1234 /N /M "Selecciona una opcion: "
if errorlevel 4 exit /b 0
if errorlevel 3 goto base
if errorlevel 2 goto small92
set "EMMA_WHISPER_MODEL=%CARPETA%\ggml-small-q5_1.bin"
set "EMMA_AUDIO_TEMPO=1"
set "EMMA_WHISPER_BEAM_SIZE=7"
goto start
:small92
set "EMMA_WHISPER_MODEL=%CARPETA%\ggml-small-q5_1.bin"
set "EMMA_AUDIO_TEMPO=0.92"
set "EMMA_WHISPER_BEAM_SIZE=7"
goto start
:base
set "EMMA_WHISPER_MODEL=%CARPETA%\ggml-base.bin"
set "EMMA_AUDIO_TEMPO=1"
set "EMMA_WHISPER_BEAM_SIZE=5"
goto start
:start
set "EMMA_DENOISE=off"
if not exist "%EMMA_WHISPER_MODEL%" (
 echo.
 echo [ERROR] No se encuentra el modelo: "%EMMA_WHISPER_MODEL%"
 echo Si elegiste Small, ejecuta descargar-whisper-small.cmd del Sprint 6B.
 pause
 goto menu
)
set "PIPER_HOME=%LOCALAPPDATA%\EMMA\piper"
echo.
echo Modelo: %EMMA_WHISPER_MODEL%
echo Velocidad del audio: %EMMA_AUDIO_TEMPO%
echo Beam search: %EMMA_WHISPER_BEAM_SIZE%
echo El filtro RNNoise queda desactivado para comparar voz natural.
echo.
pause
start "EMMA - Piper 5000" /D "%PIPER_HOME%" cmd /k ""%PIPER_HOME%\.venv\Scripts\python.exe" -m piper.http_server -m es_ES-davefx-medium --host 127.0.0.1 --port 5000"
start "EMMA - Backend 3002" /D "%~dp0backend" cmd /k "npm run dev"
start "EMMA - Frontend 5173" /D "%~dp0frontend" cmd /k "npm run dev"
echo.
echo Comprueba el modelo en http://localhost:3002/api/voice/transcribe/status
echo Abre EMMA desde Android a traves de tu URL HTTPS de Tailscale.
echo.
pause
endlocal
