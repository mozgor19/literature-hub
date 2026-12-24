@echo off
rem Installs, starts and updates Literature Hub on this computer. Needs only Docker.
chcp 65001 >nul
cd /d "%~dp0"

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker calismiyor. Docker Desktop'i kurup acin, sonra yeniden deneyin:
  echo https://docs.docker.com/get-started/get-docker/
  pause
  exit /b 1
)
if not exist .env docker run --rm -it -v "%cd%:/app" -w /app node:22-alpine node scripts/setup.mjs
if not exist .env (
  pause
  exit /b 1
)

echo Uygulama hazirlaniyor. Ilk seferde birkac dakika surer.
docker compose up -d --build --remove-orphans
if errorlevel 1 (
  pause
  exit /b 1
)
echo.
for /f "tokens=1,* delims==" %%a in (.env) do if "%%a"=="NEXTAUTH_URL" echo Hazir: %%b
echo Ilk giristen sonra sag ustteki menuden Kurulum durumu sayfasini acin ve ortak Drive'i baglayin.
pause
