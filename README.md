# Estudio de materiales 3D

Programa de render para muebles de Espacios Lince: materiales, render realista con trazado de rayos, giro 360, realidad aumentada, lectura de escenas de KeyShot y apertura directa de planos DWG de AutoCAD.

## Cómo abrirlo

1. Doble clic en **`iniciar-estudio.bat`**. Se abre una ventana negra y el estudio aparece en el navegador (`http://127.0.0.1:5510`).
2. Deja la ventana negra abierta mientras trabajas; al cerrarla se cierra el estudio.

Necesita Blender instalado (se usa su Python para el servidor local) y conexión a internet (three.js y el trazado de rayos se cargan desde cdn.jsdelivr.net y cdnjs.cloudflare.com). Usa Chrome o Edge actualizados; el modo Realista usa la tarjeta de video (WebGL 2).

También funciona con Live Server de VS Code (`http://127.0.0.1:5500`). Para abrir DWG y guardar fotos en la carpeta `Fotos` tiene que estar corriendo `iniciar-estudio.bat`. Si el servidor local no está disponible, el estudio envía las fotos a las descargas del navegador. Revisa el destino que muestra **Exportar** antes de guardar. Cuando solicites varios archivos, el navegador puede pedir permiso para descargarlos.

## Render Pro con Blender Cycles

Abre **Preparar render → Render Pro**. El visor sigue usando el navegador para editar. Al pulsar **Guardar foto**, Blender procesa una copia temporal del modelo en este equipo. Incluye la cámara, los materiales aplicados, la intensidad y el giro de la luz, la exposición, el enfoque y el piso. El resultado puede diferir de la vista rápida porque Cycles utiliza otras luces y gestión de color AgX.

| Ambiente | Cuándo usarlo |
| --- | --- |
| Catálogo blanco | Fotos de producto con fondo blanco en JPG y sombra suave |
| Estudio profesional | Detalle de acabados y reflejos |
| Oficina moderna | Fondo sencillo de pared neutra y piso cálido |
| Estudio oscuro | Contraste en vidrio y metal |
| Luz de ventana | Luz lateral para destacar la veta |
| HDRI | Iluminación propia con un archivo .hdr cargado en Escena |

Prueba a 1080 px y 32 muestras. Para una entrega comercial usa 250 y para un catálogo detallado prueba 800. Ultra y Máxima llegan a 2000 y 4000. Son máximos adaptativos con reducción de ruido. El tiempo aumenta con el tamaño y la complejidad del mueble. Puedes cancelar desde el visor. El modo Pro está destinado a fotografías y vistas guardadas. El giro 360 y las capas auxiliares de Photoshop se calculan en el navegador.

Para un PNG transparente elige Estudio profesional y el piso de sombra o sin piso. La pared de Oficina moderna y los pisos visibles se conservan en el PNG. El modelo y la iluminación adjunta deben caber en 300 MB. El servidor procesa un trabajo Pro a la vez.

## Trabajar con proyectos

1. Abre **Cargar modelo 3D** o elige un ejemplo en **Modelo → Ejemplos y formatos admitidos**. El formato recomendado es un GLB con las texturas incluidas. Para un DWG, el estudio conserva el GLB convertido.
2. Selecciona una capa o una pieza. Puedes arrastrar una muestra sobre el modelo. Para cambiar brillo y veta, elige **Solo selección** o **Todas las piezas del material**. El alcance se limita al proyecto. El historial admite 40 pasos de edición de piezas, incluidos los ajustes de superficie.
3. En un conjunto de muebles, revisa el conteo del grupo de silla antes de aplicar un material. Si la detección por nombre queda incompleta, selecciona sus piezas y pulsa **Definir silla con selección**. Marca el tapizado por separado. El comando **Seleccionar estructura** excluye las piezas ajenas al grupo.
4. Usa **Guardar proyecto** para descargar una copia editable `.lince`. **Abrir proyecto** recupera el modelo, materiales, vistas guardadas, cámara, iluminación, escala y asignaciones. Los ejemplos se reconstruyen a partir de su identificador. Los medios externos de un glTF o FBX que no estén integrados en el archivo pueden no estar disponibles al cambiar de equipo.
5. **Preparar render** abre la salida de fotos. **Ajustar con margen** centra el mueble dentro del tamaño seleccionado. Solo **Recorte libre** cambia las dimensiones en función de la silueta. Con piso brillante se conserva el lienzo completo. Las capas usan la misma transformación.

El estudio mantiene un único borrador en IndexedDB. Espera a que diga **Borrador guardado** antes de cerrar. Se recupera al volver con el mismo navegador, perfil, dirección y puerto. Navegación privada, limpiar los datos del navegador o cambiar de puerto puede dejarte sin ese borrador. Guarda una copia `.lince` para cada versión que quieras conservar. Si otra pestaña ya guardó una revisión más reciente, el autoguardado se pausa en la pestaña desactualizada. Descarga tu copia con **Ctrl + S** antes de recargar.

| Atajo | Acción |
| --- | --- |
| Ctrl + S | Descargar proyecto |
| Ctrl + O | Abrir proyecto |
| Ctrl + Z | Deshacer edición |
| Ctrl + Y o Ctrl + Mayús + Z | Rehacer edición |
| Flechas | Recorrer muestras o pestañas con foco |
| Escape | Cancelar arrastre, cerrar el diálogo o salir de la vista ampliada |

En pantallas estrechas usa las pestañas para alternar entre materiales y propiedades. En escritorio puedes ocultar uno o ambos paneles con los botones laterales del visor.

## Qué hace

- **Cargar modelo 3D:** GLB, OBJ, FBX, escenas de KeyShot (.ksp/.bip) y **DWG de AutoCAD**. Los DWG se convierten en este computador con AutoCAD 2026 y Blender (ver `convertidor/`).
- **Biblioteca:** melaminas PRIMADERA y DURATEX con foto real, metales, vidrios, plásticos y telas. Arrastra una muestra sobre una capa del mueble para ver cómo queda y suéltala para aplicarla.
- **Escena:** fondos rápidos (blanco, gris perla, gris elegante, oxford, grafito, negro) o cualquier color, iluminación HDRI, cámara.
- **Guardar foto** genera la foto rápida o fotorrealista y la guarda en el destino indicado.
- **Más exportaciones:** giro 360, modelo GLB con materiales y realidad aumentada (ZIP).

## Agregar colores de melamina

1. Pon la foto del color en `OneDrive\Muestras Maderas\PRIMADERA` o `DURATEX`.
2. Clic derecho sobre `texturas\actualizar-catalogo.ps1` → **Ejecutar con PowerShell**.
3. Recarga el estudio.

## Convertir DWG sin abrir el estudio

Arrastra uno o varios `.dwg` sobre `convertir-dwg.bat`. Sale `<nombre> - convertido.glb` junto a cada plano. Cada capa de AutoCAD se vuelve una capa del estudio; las capas apagadas no se incluyen.

## Archivos

- `index.html`, `styles.css` y `ui.js` definen los paneles, la presentación y la navegación.
- `estudio.js` coordina la escena, el renderizado y las herramientas de edición.
- `edicion.js`, `proyectos.js` e `importacion.js` gestionan la selección, el historial, los borradores, los archivos .lince y los formatos de entrada.
- `exportacion.js`, `imagen.js` y `recursos.js` gestionan dimensiones, recorte, composición y recursos gráficos.
- `ejemplos.js`, `muestras.js` e `iluminacion.js` generan el contenido de partida.
- `iniciar-estudio.bat` y `convertidor/servidor.py`: servidor local (estudio, conversión de DWG, guardar fotos).
- `convertir-dwg.bat` y `convertidor/`: conversión DWG → GLB (AutoCAD + Blender).
- `texturas/`: catálogo de melaminas (`catalogo.json`) y sus fotos.
- `ALDANA CON SILLA.dwg` y `aldana con silla - estudio.glb`: ejemplo real.

## Verificación de cambios

Ejecuta los dos comandos desde la raíz con Node.js 24 y Python 3. Las pruebas no requieren instalar paquetes. Si usas el Python incluido en Blender, reemplaza `python` por su ruta.

```powershell
node --test tests/estudio.test.mjs
python -B -m unittest discover -s tests -v
```

Las pruebas del servidor usan directorios temporales y simulan AutoCAD y Blender. Para comprobar la integración real, abre el DWG incluido desde **Cargar modelo 3D** y revisa las medidas y las capas. El GLB de ejemplo y el DWG tienen distinto número de piezas. Verifica que **Seleccionar estructura** marque ocho piezas en ambos y que **Seleccionar tapizado** marque dos.

En **Escena → Diagnóstico de la vista 3D** puedes comparar geometrías y texturas después de varios cambios de modelo. Activa **Girar** en vista rápida para medir el promedio de los últimos 60 intervalos de dibujo consecutivos. Los contadores pertenecen a Three.js. El navegador y la pantalla influyen en los tiempos. Para conocer el consumo total de la tarjeta se requiere una medición independiente.

Consulta la [reevaluación de diseño, desarrollo y pruebas](VALIDACION.md) para conocer los resultados y las limitaciones de esta versión.

## Publicación en línea

El estudio está publicado en https://render-lince.vercel.app. Vercel está conectado a este repositorio de GitHub. Cada vez que se suben cambios a la rama `main`, la página se actualiza sola en uno o dos minutos. En la versión en línea no se pueden abrir DWG ni guardar fotos en la carpeta `Fotos`, porque eso necesita `iniciar-estudio.bat`.
