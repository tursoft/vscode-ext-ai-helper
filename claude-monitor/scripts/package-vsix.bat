@echo off
setlocal

echo ================================
echo  Claude Monitor - Package VSIX
echo ================================

cd /d "%~dp0\.."

call npm install
if errorlevel 1 ( echo ERROR: npm install failed & pause & exit /b 1 )

call npm run build
if errorlevel 1 ( echo ERROR: Build failed & pause & exit /b 1 )

call npx vsce package --no-dependencies
if errorlevel 1 ( echo ERROR: Packaging failed & pause & exit /b 1 )

echo.
echo VSIX created successfully!
echo Install with: code --install-extension claude-monitor-*.vsix
pause
