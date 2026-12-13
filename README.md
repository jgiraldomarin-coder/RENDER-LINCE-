# Estudio de materiales 3D

Programa de render para muebles de Espacios Lince: materiales, render realista con trazado de rayos, giro 360, realidad aumentada, lectura de escenas de KeyShot y apertura directa de planos DWG de AutoCAD.

## Cómo abrirlo

1. Doble clic en **`iniciar-estudio.bat`**. Se abre una ventana negra y el estudio aparece en el navegador (`http://127.0.0.1:5510`).
2. Deja la ventana negra abierta mientras trabajas; al cerrarla se cierra el estudio.

Necesita Blender instalado (se usa su Python para el servidor local) y conexión a internet (three.js y el trazado de rayos se cargan desde cdn.jsdelivr.net y cdnjs.cloudflare.com). Usa Chrome o Edge actualizados; el modo Realista usa la tarjeta de video (WebGL 2).

También funciona con Live Server de VS Code (`http://127.0.0.1:5500`), pero para abrir DWG y guardar fotos en la carpeta `Fotos` tiene que estar corriendo `iniciar-estudio.bat`.

## Qué hace

- **Cargar modelo 3D:** GLB, OBJ, FBX, escenas de KeyShot (.ksp/.bip) y **DWG de AutoCAD**. Los DWG se convierten en este computador con AutoCAD 2026 y Blender (ver `convertidor/`).
- **Biblioteca:** melaminas PRIMADERA y DURATEX con foto real, metales, vidrios, plásticos y telas. Arrastra una muestra sobre una capa del mueble para ver cómo queda y suéltala para aplicarla.
- **Escena:** fondos rápidos (blanco, gris perla, gris elegante, oxford, grafito, negro) o cualquier color, iluminación HDRI, cámara.
- **Guardar foto:** genera la foto (rápida o fotorrealista) y la guarda directo en la carpeta `Fotos`.
- **Más exportaciones:** giro 360, modelo GLB con materiales y realidad aumentada (ZIP).

## Agregar colores de melamina

1. Pon la foto del color en `OneDrive\Muestras Maderas\PRIMADERA` o `DURATEX`.
2. Clic derecho sobre `texturas\actualizar-catalogo.ps1` → **Ejecutar con PowerShell**.
3. Recarga el estudio.

## Convertir DWG sin abrir el estudio

Arrastra uno o varios `.dwg` sobre `convertir-dwg.bat`. Sale `<nombre> - convertido.glb` junto a cada plano. Cada capa de AutoCAD se vuelve una capa del estudio; las capas apagadas no se incluyen.

## Archivos

- `index.html`: todo el programa (HTML, estilos y código en un solo archivo).
- `iniciar-estudio.bat` y `convertidor/servidor.py`: servidor local (estudio, conversión de DWG, guardar fotos).
- `convertir-dwg.bat` y `convertidor/`: conversión DWG → GLB (AutoCAD + Blender).
- `texturas/`: catálogo de melaminas (`catalogo.json`) y sus fotos.
- `ALDANA CON SILLA.dwg` y `aldana con silla - estudio.glb`: ejemplo real.
