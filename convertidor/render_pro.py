"""Escena de fotografía de producto. Blender trabaja sobre una copia temporal."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

base = Path(sys.argv[-1])
cfg = json.loads((base/'vista.json').read_text('utf8'))
w, h, muestras = (int(cfg[k]) for k in ('w','h','muestras'))
if not (16 <= w <= 4096 and 16 <= h <= 4096 and muestras in (32,250,800,2000,4000)):
    raise ValueError('Calidad inválida')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(base/'modelo.glb'),merge_vertices=True)
escena = bpy.context.scene
r = escena.render
r.engine = 'CYCLES'
r.resolution_x, r.resolution_y, r.resolution_percentage = w,h,100
r.image_settings.file_format = 'PNG'
r.image_settings.color_mode = 'RGBA'
r.film_transparent = True
r.filepath = str(base/'foto.png')
cy = escena.cycles
cy.samples = muestras
cy.use_denoising = True
cy.use_adaptive_sampling = True
cy.adaptive_threshold = {32:.09,250:.035,800:.018,2000:.009,4000:.005}[muestras]
cy.max_bounces = 12
cy.transmission_bounces = 8
cy.glossy_bounces = 5
cy.sample_clamp_indirect = 5
cy.caustics_reflective = cy.caustics_refractive = False
prefs = bpy.context.preferences.addons['cycles'].preferences
for backend in ('CUDA','OPTIX','HIP','ONEAPI'):
    try:
        prefs.compute_device_type = backend
        prefs.refresh_devices()
        if any(d.type==backend for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type==backend
            cy.device = 'GPU'
            print('Render Pro',backend,flush=True)
            break
    except (TypeError,RuntimeError):
        continue

escena.view_settings.view_transform = 'AgX'
escena.view_settings.look = 'AgX - Medium High Contrast'
escena.view_settings.exposure = float(cfg['expo'])-.35

def vector(p):
    return Vector((p[0],-p[2],p[1]))

def apuntar(obj,objetivo):
    obj.rotation_euler = (objetivo-obj.location).to_track_quat('-Z','Y').to_euler()

centro = Vector((0,0,cfg['alto']/2))
escala = max(.15,cfg['lado'])
bpy.ops.object.camera_add(location=vector(cfg['p']))
cam = escena.camera = bpy.context.object
cam.rotation_euler = vector(cfg['dir']).to_track_quat('-Z','Y').to_euler()
cam.data.sensor_fit = 'VERTICAL'
cam.data.sensor_height = 36 * h/w
cam.data.lens = cam.data.sensor_height/(2*math.tan(math.radians(cfg['fov'])/2))
cam.data.clip_start = .001
cam.data.clip_end = 1000
cam.data.dof.use_dof = bool(cfg['dof'])
cam.data.dof.focus_distance = cfg['foco']
cam.data.dof.aperture_fstop = cfg['apertura']

# Bisel de sombreado sin modificar la silueta ni las medidas de la pieza.
for mat in list(bpy.data.materials):
    if not mat.node_tree:
        continue
    nodos = mat.node_tree.nodes
    conectar = mat.node_tree.links.new
    for bs in [n for n in nodos if n.type=='BSDF_PRINCIPLED']:
        normal = bs.inputs['Normal']
        vidrio = bs.inputs['Transmission Weight'].default_value > .2
        if vidrio:
            bs.inputs['IOR'].default_value = 1.52
            bs.inputs['Roughness'].default_value = .035
            salida = next((n for n in nodos if n.type=='OUTPUT_MATERIAL'),None)
            if salida and not salida.inputs['Volume'].is_linked:
                absorcion = nodos.new('ShaderNodeVolumeAbsorption')
                absorcion.inputs['Color'].default_value = (.44,.89,.79,1)
                absorcion.inputs['Density'].default_value = 2.6
                conectar(absorcion.outputs[0],salida.inputs['Volume'])
        if not normal.is_linked and not vidrio and bs.inputs['Base Color'].is_linked:
            color = bs.inputs['Base Color'].links[0].from_socket
            relieve = nodos.new('ShaderNodeBump')
            relieve.inputs['Strength'].default_value = .19
            relieve.inputs['Distance'].default_value = .00035
            conectar(color,relieve.inputs['Height'])
            conectar(relieve.outputs[0],normal)
            if not bs.inputs['Roughness'].is_linked:
                brillo = nodos.new('ShaderNodeMapRange')
                rug = bs.inputs['Roughness'].default_value
                brillo.inputs['To Min'].default_value = min(1,rug+.04)
                brillo.inputs['To Max'].default_value = max(.02,rug-.08)
                conectar(color,brillo.inputs[0])
                conectar(brillo.outputs[0],bs.inputs['Roughness'])
        if cfg['bisel']:
            borde = nodos.new('ShaderNodeBevel')
            borde.samples = 3
            borde.inputs['Radius'].default_value = min(.001,escala*.0007)
            if normal.is_linked:
                conectar(normal.links[0].from_socket,borde.inputs['Normal'])
            conectar(borde.outputs[0],normal)

ambiente = cfg['ambiente']
giro = math.radians(cfg['giro'])
potencia = cfg['intensidad']/100
oscuro = ambiente=='oscuro'
oficina = ambiente=='oficina'
mundo = escena.world = bpy.data.worlds.new('Entorno')
if not mundo.node_tree:
    mundo.use_nodes = True
nodos = mundo.node_tree.nodes
fondo = nodos.get('Background')
fondo.inputs[0].default_value = (.85,.9,1,1)
fondo.inputs[1].default_value = (.07 if oscuro else .39)*potencia
if ambiente=='hdr':
    entorno = nodos.new('ShaderNodeTexEnvironment')
    entorno.image = bpy.data.images.load(str(base/'luz.hdr'))
    coord = nodos.new('ShaderNodeTexCoord')
    mapping = nodos.new('ShaderNodeMapping')
    mapping.inputs['Rotation'].default_value[2] = giro
    link = mundo.node_tree.links.new
    link(coord.outputs['Generated'],mapping.inputs[0])
    link(mapping.outputs[0],entorno.inputs[0])
    link(entorno.outputs[0],fondo.inputs[0])
    fondo.inputs[1].default_value = potencia

def panel(x,y,z,ancho,alto,watts,color=(1,1,1)):
    a,b = math.cos(giro),math.sin(giro)
    bpy.ops.object.light_add(type='AREA',location=centro+escala*Vector((x*a-y*b,x*b+y*a,z)))
    luz = bpy.context.object
    luz.data.shape='RECTANGLE'
    luz.data.size=ancho*escala
    luz.data.size_y=alto*escala
    luz.data.energy=watts*escala**2*potencia
    luz.data.color=color
    apuntar(luz,centro)

if ambiente=='ventana' or oficina:
    for i in range(3):
        panel(-1.15,(i-1)*.49,.8,.46,1.65,47,(1,.92,.81))
    panel(1,.7,1.1,1.4,1,38,(.77,.87,1))
elif oscuro:
    panel(-1.35,.25,1.2,.65,1.65,95)
    panel(1,-.6,1.25,.55,1.4,80,(.78,.88,1))
    panel(.25,-1.55,.55,1.6,.9,29,(1,.93,.84))
elif ambiente!='hdr':
    panel(-.85,-1,1.5,1.15,1.45,145,(1,.95,.9))
    panel(1.3,-.45,.85,1.1,1.25,72,(.87,.94,1))
    panel(.1,1.1,1.3,1.6,.38,110 if ambiente=='estudio' else 60)
    if ambiente=='catalogo':
        panel(0,-1.6,.4,2,1.4,55)

# Banderas de estudio que dibujan franjas oscuras en el cromo.
if ambiente in ('estudio','catalogo','ventana'):
    for x,y in [(-1.3,.3),(.6,1.35),(1.35,-.8)]:
        a,b=math.cos(giro),math.sin(giro)
        bpy.ops.mesh.primitive_plane_add(size=1,location=centro+escala*Vector((x*a-y*b,x*b+y*a,.42)))
        tarjeta=bpy.context.object
        tarjeta.rotation_euler=(centro-tarjeta.location).to_track_quat('Z','Y').to_euler()
        tarjeta.scale=(escala*.45,escala*1.15,1)
        tarjeta.visible_camera=tarjeta.visible_shadow=tarjeta.visible_diffuse=False
        tarjeta.visible_transmission=False
        negro=bpy.data.materials.new('Bandera')
        negro.diffuse_color=(.005,.006,.009,1)
        tarjeta.data.materials.append(negro)

def superficie(nombre,color,rug):
    mat=bpy.data.materials.new(nombre)
    if not mat.node_tree:
        mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*color,1)
    shader.inputs['Roughness'].default_value=rug
    bpy.context.object.data.materials.append(mat)
    return mat

if cfg['piso']!='ninguno':
    bpy.ops.mesh.primitive_plane_add(size=escala*100,location=(0,0,-.0003))
    piso=bpy.context.object
    if cfg['piso']=='sombra' and not oficina and not oscuro:
        piso.is_shadow_catcher=True
    else:
        superficie('Piso',(.035,.041,.052) if oscuro else (.48,.45,.4),
                   .2 if cfg['piso']=='brillante' else .58)
if oficina:
    # Fondo neutro detrás del mueble, orientado según la cámara.
    frente=Vector((cam.location.x,cam.location.y,0)).normalized()
    if frente.length:
        bpy.ops.mesh.primitive_plane_add(size=escala*16,location=centro-frente*escala*1.65)
        pared=bpy.context.object
        pared.rotation_euler=frente.to_track_quat('Z','Y').to_euler()
        superficie('Pared',(.72,.69,.63),.86)
try:
    bpy.ops.render.render(write_still=True)
except RuntimeError:
    if cy.device!='GPU':
        raise
    cy.device='CPU'
    bpy.ops.render.render(write_still=True)
