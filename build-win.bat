@echo off
REM ============================================
REM Tracer - Windows Build Script
REM ============================================

echo Building Tracer for Windows...

where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo Node.js is required. Install it from https://nodejs.org
    exit /b 1
)

echo Installing dependencies...
call npm install

echo Building Windows portable...
call npm run build:win:portable

echo.
echo Build complete!
echo Find your app in: ..\builds\win\