@echo off
setlocal
cd /d "%~dp0"
title TeleMusic

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found.
  echo Install Node.js LTS from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo npm.cmd was not found. Reinstall Node.js LTS with the PATH option enabled.
  pause
  exit /b 1
)

if not exist "backend\.env" (
  if exist "backend\.env.example" (
    copy /y "backend\.env.example" "backend\.env" >nul
  ) else (
    >"backend\.env" echo BOT_TOKEN=
  )
  echo.
  echo A configuration file was created: backend\.env
  echo Paste your Telegram bot token after BOT_TOKEN=, save the file, then close Notepad.
  start /wait notepad.exe "%CD%\backend\.env"
)

if not exist "node_modules" (
  echo Installing app dependencies. This may take a few minutes...
  call npm.cmd install
  if errorlevel 1 goto failed
)

if not exist "backend\node_modules" (
  echo Installing server dependencies. This may take a few minutes...
  call npm.cmd --prefix backend install
  if errorlevel 1 goto failed
)

echo Building TeleMusic...
call npm.cmd run build
if errorlevel 1 goto failed

echo Starting TeleMusic server...
start "TeleMusic Server" /D "%CD%" cmd.exe /k npm.cmd run server
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:3001"
echo.
echo TeleMusic should now be open in your browser.
echo Keep the server window open while using the app.
pause
exit /b 0

:failed
echo.
echo Startup failed. Read the error above. If you need help, send a screenshot.
pause
exit /b 1
