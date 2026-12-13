"""Genera una copia para AR móvil desde un GLB autocontenido."""
import math
import sys
from pathlib import Path

import bpy
import bmesh

carpeta = Path(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(carpeta / 'entrada.glb'), merge_vertices=True)
objetos = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not objetos:
    raise ValueError('No hay mallas')

for obj in objetos:
    mesh = obj.data
    if mesh.users > 1:
        obj.data = mesh = mesh.copy()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.000001)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(2), verts=list(bm.verts),
                             edges=list(bm.edges), delimit={'MATERIAL','UV'})
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

def triangulos(o):
    return sum(len(p.vertices)-2 for p in o.data.polygons)

presupuesto = 2800
cuentas = [triangulos(o) for o in objetos]
base = sum(min(n, 32) for n in cuentas)
factor = max(0, presupuesto-base) / max(1, sum(cuentas)-base)
for obj, n in zip(objetos, cuentas):
    if n <= 32 or factor >= 1:
        continue
    mod = obj.modifiers.new('Detalle móvil', 'DECIMATE')
    mod.ratio = (32+(n-32)*factor)/n
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    if not triangulos(obj):
        raise ValueError('Una pieza perdió toda su geometría')

for imagen in list(bpy.data.images):
    if imagen.type != 'IMAGE':
        continue
    w,h = imagen.size
    limite = min(384, int(384 / math.sqrt(max(1,len(bpy.data.images)))))
    if max(w,h)>limite:
        imagen.scale(max(1,round(w*limite/max(w,h))),max(1,round(h*limite/max(w,h))))
    imagen.filepath_raw = str(carpeta / ('mapa-'+str(imagen.as_pointer())+'.png'))
    imagen.file_format = 'PNG'
    imagen.save()

print('Triángulos:',sum(triangulos(o) for o in objetos))
bpy.ops.export_scene.gltf(filepath=str(carpeta/'modelo.glb'), export_format='GLB',
                          export_image_format='JPEG', export_jpeg_quality=78,
                          export_animations=False, export_extras=False)
# Volver a leer la copia compacta evita que USD empaquete las imágenes originales.
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(carpeta/'modelo.glb'),merge_vertices=True)
bpy.ops.wm.usd_export(filepath=str(carpeta/'modelo.usdz'),convert_orientation=True,
                      export_global_forward_selection='NEGATIVE_Z',export_global_up_selection='Y',
                      export_animation=False, export_custom_properties=False,
                      generate_materialx_network=False, convert_world_material=False)
