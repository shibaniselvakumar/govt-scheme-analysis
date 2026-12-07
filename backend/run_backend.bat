@echo off
REM Always run from the backend folder so relative paths resolve.
cd /d "%~dp0"
REM ============================================================
REM BACKEND STARTUP SCRIPT
REM ============================================================
REM Starts the Flask backend server on http://localhost:5000
REM ============================================================

echo.
echo ============================================================
echo      CIP BACKEND SERVER STARTUP
echo ============================================================
echo.

REM Make sure MongoDB is reachable before Flask starts
echo [1/3] Checking MongoDB...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0ensure_mongodb.ps1"
if %errorlevel% neq 0 (
    echo WARNING: MongoDB is not reachable. Scheme search and evidence checks will fail.
)

REM Activate virtual environment
echo [2/3] Activating virtual environment...
call ..\venv\Scripts\activate.bat
echo ✓ Virtual environment activated

REM Start Flask server
echo [3/3] Starting Flask server...
echo.
echo Backend server starting on http://localhost:5000
echo Press Ctrl+C to stop
echo.

python app.py

if %errorlevel% neq 0 (
    echo.
    echo ERROR: Backend server failed to start
    echo Check that MongoDB and PostgreSQL are running
    pause
)
