# Copia las muestras de melamina a texturas\melaminas y arma texturas\catalogo.json,
# que el Estudio de materiales 3D carga solo al abrir.
# Vuelve a correrlo cuando agregues o quites colores en tu carpeta de muestras:
#   clic derecho sobre este archivo -> Ejecutar con PowerShell
param(
  [string]$Origen = "$env:USERPROFILE\OneDrive\Muestras Maderas",
  [string[]]$Marcas = @('PRIMADERA','DURATEX','REDUCCION PRIMADERA'),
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

$lista = @()
foreach ($marca in $Marcas) {
  $dir = Join-Path $Origen $marca
  if (-not (Test-Path $dir)) { throw "No se encontro $dir" }
  $porNombre = @{}
  Get-ChildItem $dir -File | Where-Object Extension -match '^\.(jpe?g|png|webp)$' | ForEach-Object {
    $nombre = Get-ColorName $_.BaseName
    $k = $nombre.ToLower()
    $porNombre[$k] = @($porNombre[$k]) + @($_)
  }
  $dst = Join-Path $destino $marca
  New-Item -ItemType Directory -Force $dst | Out-Null
  foreach ($k in ($porNombre.Keys | Sort-Object)) {
    $i = 0
    foreach ($f in ($porNombre[$k] | Where-Object { $_ } | Sort-Object Length -Descending)) {
      $i++
      $nombre = Get-ColorName $f.BaseName
      if ($i -gt 1) { $nombre += " (variante $i)" }
      Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $dst $f.Name)
      $img = [System.Drawing.Image]::FromFile($f.FullName)
      try { $alto = [math]::Round($AnchoCm * $img.Height / $img.Width) } finally { $img.Dispose() }
      $cat = if ($marca -eq 'REDUCCION PRIMADERA' -or $i -gt 1) {'variantes'} else {'madera'}
      $lista += [ordered]@{ nombre = $nombre; marca = $marca; archivo = "texturas/melaminas/$marca/$($f.Name)"; ancho = $AnchoCm; alto = $alto; acabado = $Acabado; cat = $cat }
    }
  }
}
$anterior = 'texturas/melaminas/PRIMADERA/PRIMACOR_Brooklyn Oak.jpg'
if ((Test-Path -LiteralPath (Join-Path (Split-Path $aqui) $anterior)) -and
    !($lista | Where-Object { $_.nombre -eq 'Brooklyn Oak' -and $_.marca -eq 'PRIMADERA' })) {
  $lista += [ordered]@{ nombre='Brooklyn Oak'; marca='PRIMADERA'; archivo=$anterior; ancho=60; alto=87; acabado=$Acabado; cat='madera' }
}
$logos = Join-Path $aqui 'logos'
New-Item -ItemType Directory -Force $logos | Out-Null
$nombres = @{
  'logo amarillo png'='Lince amarillo'
  'logo negro png'='Lince negro'
  'logo_lince_rojo_fondo_transparente'='Lince rojo'
  'logo_lince_rojo_fondo_transparente (Copiar)'='Lince rojo (80 px)'
  'fb7edb9a-9e7c-42cc-8e26-ffa75c963b9f'='Variante 1'
  'Gemini_Generated_Image_5e7faw5e7faw5e7f'='Variante 2'
}
foreach ($f in (Get-ChildItem -LiteralPath (Join-Path $Origen 'LOGOS') -File)) {
  if (!$nombres.ContainsKey($f.BaseName)) { continue }
  Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $logos $f.Name)
  $lista += [ordered]@{ nombre=$nombres[$f.BaseName]; archivo="texturas/logos/$($f.Name)"; cat='logo' }
}
$json = ConvertTo-Json @($lista) -Depth 3
[IO.File]::WriteAllText((Join-Path $aqui 'catalogo.json'), $json, (New-Object Text.UTF8Encoding $false))
Write-Host "$($lista.Count) muestras en el catalogo"
