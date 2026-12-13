# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Estudio de materiales 3D": a browser-based, KeyShot-like render studio for Espacios Lince office furniture. You load a model (GLB/OBJ/FBX, or KeyShot `.ksp`/`.bip`), apply melamine/fabric/metal/glass materials per piece or layer, light it with HDRI, and export photos (with Photoshop pass layers), a 360° spin, GLB, and AR pages. The user speaks Spanish. All UI text, comments and identifiers are in Spanish, so keep new UI strings and comments in Spanish.

The folder also holds `blender-mcp-addon/addon.py`. This is the third-party "MCP for Blender" add-on (v2.3), installed in Blender so Claude can drive it. It is not part of the web app.

## Running

There is no build, package manager, linter or test suite. `index.html` is the whole program: HTML, CSS and one `<script type="module">`.

- Preferred: `iniciar-estudio.bat`, which runs `convertidor/servidor.py` with Blender's bundled Python. It serves the folder at `http://127.0.0.1:5510` (no-store cache) and adds `POST /api/dwg`: the body is the DWG bytes, the `X-Nombre` header carries the URI-encoded filename, and it responds with the GLB plus an `X-Resumen` header. This is what lets "Cargar modelo 3D" accept `.dwg`. Conversions are serialized with a lock.
- The server also has `POST /api/guardar`: JPG/PNG bytes plus an `X-Nombre` header are written to `REDER 3D\Fotos`, never overwriting (it appends " (2)"). `POST /api/abrir-fotos` opens that folder in Explorer.
- The Exportar tab's main action is "Guardar foto" (`#ePhoto` → `exportPhotos(null, files)` → `guardarFotos`). It saves loose files named `<producto> <YYYY-MM-DD HH-MM-SS>.jpg`. Giro 360, GLB and AR stay in the "Más exportaciones" `<details>` and still produce a ZIP via `#eRun`.
- `local(path, opts)` tries the same origin first and then `127.0.0.1:5510`, so it also works from Live Server.
- VS Code Live Server (`http://127.0.0.1:5500`, see `.vscode/settings.json`) also works, but DWG loading then shows a message pointing to `iniciar-estudio.bat`. Opening the file as a `file://` URL breaks module, CDN and catalog loading.
- It needs internet. three.js 0.169.0, three-mesh-bvh, three-gpu-pathtracer 0.0.23 (through an importmap on jsdelivr), JSZip and qrcode-generator (cdnjs) all load at runtime. The AR page loads model-viewer from Google's CDN.
- Use Chrome or Edge. Realistic mode needs WebGL 2.

## DWG → GLB converter

`convertir-dwg.bat` (drag DWGs onto it, or double-click it for a file picker) runs `convertidor/convertir-dwg.ps1`:
1. It copies the DWG to `%TEMP%\convertir-dwg\<guid>`.
2. It runs AutoCAD 2026 `accoreconsole` with a generated `.scr` that inlines `convertidor/exportar.lsp`. The code is inlined because SECURELOAD blocks `(load)` from untrusted folders; don't lower SECURELOAD. The script does four things:
   - explodes blocks and meshes;
   - THICKENs surfaces;
   - STLOUTs each 3DSOLID (moving everything into the +XYZ octant first);
   - writes 3DFACEs to an OBJ per layer.
3. It runs headless Blender with `convertidor/armar-glb.py`, which scales to metres (INSUNITS if plausible, else guessed from size; `-Unidad mm|cm|m|in` overrides), centres on the floor, names pieces `<layer> N`, adds one material per layer, and exports `<name> - convertido.glb` next to the DWG.

In accoreconsole, use command-line variants (`-LAYER`), because dialog commands hang it. Only visible layers in model space are exported.

## Architecture (index.html)

The script is split into sections by `/* ---------- name ---------- */` banners. Search for these to find your way: escena, trazado de rayos, iluminación HDRI, fondo/piso, cámara, materiales, modelo y piezas, biblioteca, pestañas y escena guardada, exportar, carga de archivos (including the KeyShot parser), ejemplo, mi carpeta, capacidades.

Key ideas that span several sections:

- **Two renderers, one scene.** The quick view is a plain `WebGLRenderer`. The realistic view uses `WebGLPathTracer` from three-gpu-pathtracer, with `live`/`ptDirty`/`LIVE_MAX` samples. Anything that changes the scene must call `dirty()`, or the path tracer won't reset. Camera layers separate the floors: `floor` (ShadowMaterial, layer 2, quick view only) and `floorPT` (layer 3, path tracer only). Glass edge strips (`edgeMeshes`, `userData.glassEdge`) are a quick-view-only trick. They are hidden while path tracing and removed by `cleanClone()` before GLB export.
- **GPU.** The renderer requests `powerPreference:'high-performance'`. `GPU`, `GPU_NAME` and `GPU_STRONG` come from `WEBGL_debug_renderer_info`; the result shows in `#gpuInfo` (Escena tab) and in the Realista chip.
  - With a strong GPU, live path tracing adapts samples per frame (`spf`, up to `SPF_MAX`) from the rAF frame time, and `renderPT` uses fewer tiles (`/2400` instead of `/1100`).
  - The user's PC is hybrid (Intel iGPU + RTX 4070 Ti). Edge and Chrome are set to `GpuPreference=2` in `HKCU\Software\Microsoft\DirectX\UserGpuPreferences`.
- **No-stall rules (measured with a real-time headless harness).**
  - Photo textures load through `loadTex()`: `ImageBitmapLoader` with `imageOrientation:'flipY'` and `t.flipY=false`, so decoding happens off the main thread, plus `renderer.initTexture` as soon as the image arrives. Don't go back to `TextureLoader`.
  - `prewarm()` runs about 1.2 s after `setModel` and `compileAsync`es dummy meshes for the color, texture, texture+normal, chrome and glass material variants.
  - `renderer.debug.checkShaderErrors=false`. With it on, ANGLE/D3D11 blocked the main thread for about 8.8 s when Realista compiled the path-tracing shader.
- **Final render = composite.** `renderPT` traces the image, then `composeFinal`/`softShadow`/`shadowPass` add a soft area shadow under it. `makePasses` produces material-ID, mask and shadow passes for Photoshop.
- **Pieces model.** `setModel` turns the loaded object into `root` and `pieces[]`, each piece holding `{mesh, name, layer, mat, rot, tapiz, …}`. `sel` is the selection. `byLayer` switches between per-piece and per-layer assignment. `hist` stores undo snapshots of `{mat, rot}` only. `applyUnits` and `UNIT` handle model scale, and `applyUV` sets box-mapped UVs so textures are 1 m per repeat.
- **Materials.** `allMats()` = `userMats` (shared DB) + `localMats` (session) + `SAMPLES` (built-in, procedurally drawn on canvas with `grain`/`wood`). A material record is `{id, cat, nombre, acabado, ancho, alto, maps:{color,normal,rough,metal,ao,alpha}, …}`, and `makeMat` turns it into a `MeshStandardMaterial`, or into a transmissive `MeshPhysicalMaterial` when `acabado==='vidrio'`. `FIN` maps finishes to roughness/metalness. IDs starting with `u_` are shared-DB materials. `mapKind`/`groupMaps` detect PBR map types from file names, the way KeyShot does when you drop textures.
- **Melamine catalog.** `texturas/actualizar-catalogo.ps1` copies the user's swatch photos from `OneDrive\Muestras Maderas\{PRIMADERA,DURATEX}` into `texturas/melaminas/` and writes `texturas/catalogo.json`. It de-duplicates by cleaned name and computes `alto` from the image aspect at 60 cm width. On load the page fetches that JSON into `catMats` (ids `c_<marca>-<nombre>`, `catalogo:true`, cannot be deleted). Per-swatch size and gloss tweaks persist in localStorage `lince-catalogo-ajustes`. Run the script with `powershell -ExecutionPolicy Bypass -File texturas\actualizar-catalogo.ps1`.
- **Drag-to-apply.** The `dnd` state uses pointer events and works with the mouse only; touch keeps tap-to-assign.
  - Dragging a `.sw` swatch raycasts the canvas, or hit-tests the `#pieces` list with `elementFromPoint`, and previews the material on the target group: the whole layer when `byLayer`, otherwise the single piece.
  - The preview temporarily swaps `p.mesh.material`, `p.mat` and the `uv` attribute, keeping the originals in `dnd.saved`. `dndRestore()` puts them back.
  - On drop, `setPiece` is applied once after `pushHist()`. Escape or window blur cancels the drag.
  - Textures preload on `pointerover`, so the preview isn't black.
- **Chair detection.** The `SILLA`/`TAPIZ` regexes on product and piece names enable the upholstery (tapiz) controls.
- **Persistence.** `localStorage` keys are prefixed `lince-` (`lince-estudio-escena`, `lince-estudio-camaras`, `lince-carpeta`). Materials do not persist outside Claude. Users export and re-import a ZIP material package instead (`exportMats`/`importPackage`).
- **Claude artifact runtime (optional).** The page is also published as a Claude artifact, and the manifest at the top asks for `full-access`. At the bottom, `window.claude.use(...)` provides `db` (the shared `materiales` collection, through `onSnapshot`), `assets`, `downloads` and `desktop`. `desktop.fs` drives the "Carpeta" tab (`FS`, `FOLD`, `ZMAP`, `zipToFolder`), which saves into `~/Documents/Estudio Lince/{Renders, Giro 360, …}`. It can also copy assets from `C:/Users/Public/Documents/KeyShot Studio`. Every one of these calls must degrade gracefully when `window.claude` is missing, which is the Live Server case: exports then fall back to ZIP downloads through `save()`.
- **Generated pages.** `visor360()` and `arPage()` return standalone HTML strings that are written into export ZIPs. Their inner `<\/script>` tags must stay escaped.

## Code style

The code is dense: helpers are often written on one line, with short names (`$`, `esc`, `slug`, `toast`, `busy`, `lsGet`/`lsSet`, `V3`, `D2R`). Match this style instead of reformatting. Escape user-provided text with `esc()` before putting it into `innerHTML`.
