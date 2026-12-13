# Convierte dibujos DWG de AutoCAD a GLB para el Estudio de materiales 3D.
# Uso: arrastra uno o varios DWG sobre convertir-dwg.bat (o dale doble clic y elígelos).
# Sale "<nombre> - convertido.glb" junto a cada DWG. El DWG original no se modifica: se trabaja sobre una copia.
# Unidades: se usan las del dibujo si son creíbles; si no, se deducen del tamaño.
# Para forzarlas: powershell -ExecutionPolicy Bypass -File convertir-dwg.ps1 -Unidad mm "C:\ruta\mueble.dwg"
[CmdletBinding(PositionalBinding = $false)]
param(
  [string]$Unidad = 'auto',
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Archivos
)
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path

function Write-Paso($t) { Write-Host "  $t" }

$acad = Get-ChildItem 'C:\Program Files\Autodesk\AutoCAD *\accoreconsole.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
$blender = Get-ChildItem 'C:\Program Files\Blender Foundation\*\blender.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $acad) { Write-Host 'No encontré AutoCAD instalado (accoreconsole.exe).'; exit 1 }
if (-not $blender) { Write-Host 'No encontré Blender instalado.'; exit 1 }

if (-not $Archivos) {
  Add-Type -AssemblyName System.Windows.Forms
  $dlg = New-Object System.Windows.Forms.OpenFileDialog
  $dlg.Title = 'Elige los DWG a convertir'
  $dlg.Filter = 'Dibujos de AutoCAD (*.dwg)|*.dwg'
  $dlg.Multiselect = $true
  if ($dlg.ShowDialog() -ne 'OK') { exit 0 }
  $Archivos = $dlg.FileNames
}

$lsp = (Join-Path $aqui 'exportar.lsp') -replace '\\', '/'
$py = Join-Path $aqui 'armar-glb.py'
$ok = 0
foreach ($a in $Archivos) {
  $f = Get-Item -LiteralPath $a -ErrorAction SilentlyContinue
  Write-Host ''
  Write-Host "== $($f.Name)"
  if (-not $f -or $f.Extension -ne '.dwg') { Write-Paso 'No es un archivo DWG; lo salto.'; continue }
  $work = Join-Path $env:TEMP ('convertir-dwg\' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force $work | Out-Null
  try {
    Copy-Item -LiteralPath $f.FullName (Join-Path $work 'entrada.dwg')
    $w = ($work -replace '\\', '/') + '/'
    # el código va dentro del guion: AutoCAD (SECURELOAD) no deja cargar .lsp de carpetas no confiables
    $codigo = (Get-Content -LiteralPath $lsp -Encoding UTF8 | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith(';') }) -join "`r`n"
    $scr = "$codigo`r`n(cv:exportar `"$w`")`r`nQUIT`r`nY`r`n"
    [IO.File]::WriteAllText((Join-Path $work 'exportar.scr'), $scr, (New-Object Text.UTF8Encoding $false))

    Write-Paso 'AutoCAD: convirtiendo sólidos y caras…'
    $p = Start-Process -FilePath $acad.FullName -ArgumentList "/i `"$work\entrada.dwg`" /s `"$work\exportar.scr`"" -NoNewWindow -PassThru -RedirectStandardOutput (Join-Path $work 'autocad.log')
    if (-not $p.WaitForExit(900000)) { $p.Kill(); throw 'AutoCAD tardó más de 15 minutos; lo detuve.' }
    $info = @{}
    $infoPath = Join-Path $work 'info.txt'
    if (Test-Path $infoPath) { Get-Content $infoPath -Encoding UTF8 | ForEach-Object { $k, $v = $_ -split ' ', 2; $info[$k] = $v } }
    if (-not $info['FIN']) { throw "AutoCAD no terminó la exportación. Revisa el registro: $work\autocad.log" }
    Write-Paso ("{0} sólidos, {1} caras 3D, {2} de {3} superficies convertidas" -f $info['SOLIDOS'], $info['CARAS'], $info['SUPERFICIES_OK'], $info['SUPERFICIES'])
    if ([int]$info['SOLIDOS_FALLIDOS'] -gt 0) { Write-Paso "Atención: $($info['SOLIDOS_FALLIDOS']) sólidos no se pudieron exportar." }
    if ([int]$info['SUPERFICIES'] -gt [int]$info['SUPERFICIES_OK']) { Write-Paso 'Atención: algunas superficies no se pudieron convertir y no saldrán en el GLB.' }
    if ([int]$info['CAPAS_OCULTAS'] -gt 0) { Write-Paso "$($info['CAPAS_OCULTAS']) capas apagadas o inutilizadas no se incluyen." }

    Write-Paso 'Blender: armando el GLB…'
    $out = Join-Path $f.DirectoryName ($f.BaseName + ' - convertido.glb')
    $log = & $blender.FullName -b --factory-startup --python $py -- $work $out $Unidad | Out-String
    $log -split "`r?`n" | Where-Object { $_ -like 'RESUMEN:*' } | ForEach-Object { Write-Paso ($_ -replace '^RESUMEN:\s*', '') }
    if (-not (Test-Path -LiteralPath $out) -or (Get-Item -LiteralPath $out).LastWriteTime -lt (Get-Date).AddMinutes(-2)) {
      $log | Out-File (Join-Path $work 'blender.log') -Encoding utf8
      throw "Blender no generó el GLB. Revisa el registro: $work\blender.log"
    }
    Write-Paso "Listo: $out"
    $ok++
    Remove-Item $work -Recurse -Force
  } catch {
    Write-Paso "Error: $($_.Exception.Message)"
    Write-Paso "Archivos de trabajo en: $work"
  }
}
Write-Host ''
Write-Host "$ok de $($Archivos.Count) archivos convertidos."
