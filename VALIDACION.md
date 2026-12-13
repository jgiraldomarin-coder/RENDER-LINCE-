# Estudio 3D de Espacios Lince

## Reevaluación del 13 de diciembre de 2026

La valoración para el uso diario subió de **56 a 80 sobre 100**. El promedio de las dos revisiones se redondea al entero más cercano. La nota expresa un criterio técnico sobre la calidad de la versión local. El [informe inicial](Informe-UX-y-desarrollo.html) conserva los fallos detectados antes de los cambios.

| UX e interfaz | Antes | Ahora | Máximo |
| --- | ---: | ---: | ---: |
| Jerarquía y legibilidad | 14 | 17 | 20 |
| Flujo de edición | 16 | 20 | 25 |
| Prevención y recuperación de errores | 8 | 16 | 20 |
| Pantallas pequeñas | 8 | 12 | 15 |
| Accesibilidad | 11 | 14 | 20 |
| **Total** | **57** | **79** | **100** |

| Desarrollo | Antes | Ahora | Máximo |
| --- | ---: | ---: | ---: |
| Funcionalidad | 22 | 23 | 25 |
| Integridad y recuperación | 8 | 20 | 25 |
| Rendimiento y recursos | 11 | 16 | 20 |
| Arquitectura | 9 | 11 | 15 |
| Pruebas y operación | 4 | 10 | 15 |
| **Total** | **54** | **80** | **100** |

## Qué se comprobó

| Prueba | Resultado |
| --- | --- |
| Aldana con silla | El GLB contiene 30 piezas y el DWG convertido con AutoCAD y Blender contiene 86. En ambos casos se aislaron 8 piezas de estructura y 2 de tapizado. Las 20 y 76 piezas restantes quedaron fuera de la silla. |
| Edición y teclado | Entrar sobre una muestra aplicó el acabado a 8 piezas. Deshacer una vez recuperó Cromo. También se verificaron brillo, rehacer y la sincronización del editor. |
| Proyectos | El archivo de ejemplo recuperó las 15 piezas con Andino y las 8 con Cromo. El borrador del DWG se recuperó al recargar. En dos pestañas, la segunda recibió el aviso de conflicto y la primera conservó su versión. |
| Fotos | Con el lado largo en 1080 px se verificaron 1080 × 1080, 1080 × 810, 1080 × 608 y 864 × 1080. Se revisaron JPG, PNG, máscara, sombra e identificación de materiales en modo rápido y con 250 muestras en modo realista para la salida cuadrada. |
| Exportación | Se verificó la integridad de los paquetes ZIP, incluidos 24 fotogramas de giro, visor, GLB, USDZ y página de realidad aumentada. Un enlace incompleto se rechazó. Editar el enlace deshabilitó la descarga del QR anterior. |
| Adaptación a pantalla | Se revisaron anchos desde 320 hasta 1920 px en navegador. A 1280 px el visor pasó de 620 a 700 px con ambos paneles abiertos. |
| Vista rápida | En una misma sesión, el escritorio de ejemplo registró 23 geometrías, 10 texturas y 4,2 ms de media entre cuadros antes y después de alternar 20 veces con la silla. Cada lectura usó 60 intervalos de giro. Es una medición local del navegador. La memoria total y el tiempo de GPU requieren mediciones adicionales. |
| Pruebas automáticas | Pasaron 14 pruebas de JavaScript y 12 de Python, incluidos el guardado parcial y las escrituras concurrentes. Los comandos están en la [guía](README.md#verificación-de-cambios). |

## Qué falta para subir la nota

1. **Probar con usuarios y dispositivos físicos.** Verificar el manejo táctil, la navegación con lector de pantalla y la comprensión del alcance de los cambios de material. En pantallas bajas la biblioteca y los ajustes todavía requieren desplazamiento.
2. **Ampliar la cobertura de archivos.** Probar escenas reales de KeyShot y modelos con mapas externos. Verificar la escala y las caras visibles en Android e iPhone. El exportador USDZ usa la cara frontal de las superficies de doble cara, por lo que algunas láminas pueden desaparecer al mirarlas desde atrás.
3. **Mejorar el historial.** El navegador conserva un borrador por dirección y perfil. El historial de 40 pasos cubre la edición de piezas. Para recuperar versiones de cámara e iluminación conviene guardar copias independientes en formato `.lince`.
4. **Reducir la dependencia de verificaciones manuales.** Automatizar los recorridos de navegador y las comparaciones visuales de renders. Separar más la coordinación de escena y las exportaciones que aún comparten `estudio.js`. El arranque sigue dependiendo de bibliotecas externas y conexión a internet.
