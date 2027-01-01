@echo off
if not exist "%~dp0program\install.ps1" goto missing
if not exist "%~dp0program\common.ps1" goto missing
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0program\install.ps1"
exit /b %errorlevel%

:missing
echo Kur.cmd tek basina veya zip penceresinden kurulum yapamaz.
echo Zip dosyasina sag tikla, "Tumunu ayikla" de.
echo Sonra yeni klasordeki Kur.cmd dosyasina cift tikla.
pause
exit /b 1
