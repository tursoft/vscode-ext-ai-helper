@echo off
setlocal

echo ================================
echo  Claude Monitor - Build and Run
echo ================================

cd /d "%~dp0\.."

:: Check Node.js
where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js not found. Install from https://nodejs.org
  pause & exit /b 1
)

:: Install dependencies
echo.
echo [1/3] Installing dependencies...
call npm install
if errorlevel 1 (
  echo ERROR: npm install failed.
  pause & exit /b 1
)

:: Build
echo.
echo [2/3] Building extension...
call npm run build
if errorlevel 1 (
  echo ERROR: Build failed.
  pause & exit /b 1
)

:: Launch VS Code with extension
echo.
echo [3/3] Launching VS Code with extension...
code --extensionDevelopmentPath="%CD%"

echo.
echo Done! VS Code should open with Claude Monitor loaded.
echo Run "Claude Monitor: Open Dashboard" from the Command Palette (Ctrl+Shift+P).
pause
