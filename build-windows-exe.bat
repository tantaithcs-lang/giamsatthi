@echo off
chcp 65001 >nul
echo ============================================================
echo   DONG GOI UNG DUNG DESKTOP: GIAM SAT THI CU AI (WINDOWS)
echo ============================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [LOI] May tinh chua cai Node.js.
  echo Vui long tai va cai Node.js LTS tai: https://nodejs.org
  pause
  exit /b 1
)

echo [1/3] Dang cai dat thu vien (npm install)...
call npm install
if %errorlevel% neq 0 (
  echo [LOI] Khong the cai dat thu vien npm.
  pause
  exit /b 1
)

echo.
echo [2/3] Dang bien dich giao dien React va dong goi file .exe...
call npm run dist:win
if %errorlevel% neq 0 (
  echo [LOI] Qua trinh dong goi .exe gap su co.
  pause
  exit /b 1
)

echo.
echo [3/3] HOAN TAT!
echo File cai dat (.exe) va ban chay thang (Portable .exe) nam trong thu muc: release\
explorer release
pause
