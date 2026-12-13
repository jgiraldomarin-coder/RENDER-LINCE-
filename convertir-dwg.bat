@echo off
chcp 65001 >nul
title Convertir DWG a GLB
echo Convertidor DWG a GLB para el Estudio de materiales 3D
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0convertidor\convertir-dwg.ps1" %*
echo.
pause
