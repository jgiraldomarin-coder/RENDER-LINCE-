@echo off
chcp 65001 >nul
title Estudio de materiales 3D
set "PY="
for /d %%D in ("C:\Program Files\Blender Foundation\Blender*") do for /d %%V in ("%%D\*") do if exist "%%V\python\bin\python.exe" set "PY=%%V\python\bin\python.exe"
if not defined PY (
  echo No encontre Blender instalado; necesito su Python para abrir el estudio.
  pause
  exit /b 1
)
"%PY%" -I "%~dp0convertidor\servidor.py"
pause
