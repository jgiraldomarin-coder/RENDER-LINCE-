# Copia las muestras de melamina a texturas\melaminas y arma texturas\catalogo.json,
# que el Estudio de materiales 3D carga solo al abrir.
# Vuelve a correrlo cuando agregues o quites colores en tu carpeta de muestras:
#   clic derecho sobre este archivo -> Ejecutar con PowerShell
param(
  [string]$Origen = "$env:USERPROFILE\OneDrive\Muestras Maderas",
  [string[]]$Marcas = @('PRIMADERA','DURATEX'),
  [int]$AnchoCm = 60,
  [string]$Acabado = 'semi'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$destino = Join-Path $aqui 'melaminas'
$ti = (Get-Culture).TextInfo

function Get-ColorName([string]$base) {
  $n = $base -replace '^(?i)primacor[_\s-]*','' -replace '\s*\(\d+\)','' -replace '(?i)[_\s-]textura$','' -replace '[_\s-]0\d+$',''
  $n = $n -creplace '([a-z])([A-Z])','$1 $2'
  $n = ($n -replace '[_-]+',' ' -replace '\s+',' ').Trim()
  (($n -split ' ') | ForEach-Object {
    if ($_ -ceq $_.ToUpper() -or $_ -ceq $_.ToLower()) { $ti.ToTitleCase($_.ToLower()) } else { $_ }
  }) -join ' '
}

if (Test-Path $destino) { Remove-Item $destino -Recurse -Force }
$lista = @()
foreach ($marca in $Marcas) {
  $dir = Join-Path $Origen $marca
  if (-not (Test-Path $dir)) { Write-Host "No encontré $dir"; continue }
  $porNombre = @{}
  Get-ChildItem $dir -File | Where-Object Extension -match '^\.(jpe?g|png|webp)$' | ForEach-Object {
    $nombre = Get-ColorName $_.BaseName
    $k = $nombre.ToLower()
    # si el mismo color está dos veces (GLAZE y PRIMACOR_Glaze), se queda la foto más grande
    if (-not $porNombre[$k] -or $_.Length -gt $porNombre[$k].f.Length) { $porNombre[$k] = @{ n = $nombre; f = $_ } }
  }
  $dst = Join-Path $destino $marca
  New-Item -ItemType Directory -Force $dst | Out-Null
  foreach ($e in ($porNombre.Values | Sort-Object { $_.n })) {
    Copy-Item $e.f.FullName (Join-Path $dst $e.f.Name)
    $img = [System.Drawing.Image]::FromFile($e.f.FullName)
    $alto = [math]::Round($AnchoCm * $img.Height / $img.Width)
    $img.Dispose()
    $lista += [ordered]@{ nombre = $e.n; marca = $marca; archivo = "texturas/melaminas/$marca/$($e.f.Name)"; ancho = $AnchoCm; alto = $alto; acabado = $Acabado }
  }
}
$json = ConvertTo-Json @($lista) -Depth 3
[IO.File]::WriteAllText((Join-Path $aqui 'catalogo.json'), $json, (New-Object Text.UTF8Encoding $false))
Write-Host "$($lista.Count) colores en el catálogo"
