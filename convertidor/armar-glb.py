# Convertidor DWG -> GLB, parte de Blender (corre en segundo plano: blender -b --python armar-glb.py -- <trabajo> <salida.glb> [unidad]).
# Arma las piezas que dejo exportar.lsp: escala a metros, centra sobre el piso, un material por capa de AutoCAD.
import bpy, bmesh, sys, os, re, math, warnings
warnings.filterwarnings('ignore', category=DeprecationWarning)
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:]
work, out = args[0], args[1]
unidad = (args[2] if len(args) > 2 else 'auto').lower()

def leer(nombre):
    p = os.path.join(work, nombre)
    if not os.path.exists(p):
        return []
    with open(p, encoding='utf-8-sig', errors='replace') as f:
        return [l.rstrip('\r\n') for l in f if l.strip()]

info = dict(l.split(' ', 1) for l in leer('info.txt') if ' ' in l)
bpy.ops.wm.read_homefile(use_empty=True)

piezas = []  # (objeto, capa)
for l in leer('solidos.txt'):
    fn, capa = l.split('|', 1)
    antes = set(bpy.data.objects)
    bpy.ops.wm.stl_import(filepath=os.path.join(work, fn))
    for o in set(bpy.data.objects) - antes:
        piezas.append((o, capa))

capas_obj = dict(l.split('|', 1) for l in leer('capas.txt'))
obj = os.path.join(work, 'caras.obj')
if os.path.exists(obj) and os.path.getsize(obj) > 0 and capas_obj:
    antes = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=obj, forward_axis='Y', up_axis='Z')
    grupos = {}
    for o in set(bpy.data.objects) - antes:
        grupos.setdefault(o.name.split('.')[0], []).append(o)
    for k, L in grupos.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in L:
            o.select_set(True)
        bpy.context.view_layer.objects.active = L[0]
        if len(L) > 1:
            bpy.ops.object.join()
        piezas.append((L[0], capas_obj.get(k[1:], k)))

if not piezas:
    print('RESUMEN: el dibujo no tiene solidos 3D ni caras 3D en capas visibles; no hay nada que convertir.')
    sys.exit(2)

def caja():
    pts = [o.matrix_world @ Vector(b) for o, _ in piezas for b in o.bound_box]
    mn = Vector([min(p[i] for p in pts) for i in range(3)])
    mx = Vector([max(p[i] for p in pts) for i in range(3)])
    return mn, mx

# --- unidades ---
UNI = {'mm': .001, 'cm': .01, 'm': 1.0, 'in': .0254, 'pulg': .0254, 'ft': .3048}
INS = {1: .0254, 2: .3048, 4: .001, 5: .01, 6: 1.0, 14: .1}
mn, mx = caja()
S = max(mx - mn)
if unidad in UNI:
    f, como = UNI[unidad], 'indicada por ti (' + unidad + ')'
else:
    fi = INS.get(int(info.get('INSUNITS', '0') or 0))
    if fi and 0.05 <= S * fi <= 20:
        f, como = fi, 'las del dibujo'
    elif S >= 400:
        f, como = .001, 'deducidas: milímetros'
    elif S >= 15:
        f, como = .01, 'deducidas: centímetros'
    else:
        f, como = 1.0, 'deducidas: metros'

for o, _ in piezas:
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
    o.data.transform(Matrix.Scale(f, 4))
mn, mx = caja()
centro = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
for o, _ in piezas:
    o.data.transform(Matrix.Translation(-centro))

# --- limpieza de mallas ---
for o, _ in piezas:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00005)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()

# --- nombres y materiales por capa ---
def nombre_capa(c):
    c = c.strip()
    return 'Capa 0' if c in ('', '0') else c

REGLAS = [
    (r'vidrio|glass|cristal', (0.85, 0.95, 0.92, 1), 0.05, 0, True),
    (r'cromo|chrome', (0.9, 0.9, 0.9, 1), 0.08, 1, False),
    (r'acero|metal|alumin|steel|hierro|tubo|perfil', (0.6, 0.61, 0.63, 1), 0.35, 1, False),
    (r'tela|fabric|tapiz|coj[ií]n|espuma|vinil|cuero', (0.25, 0.25, 0.27, 1), 0.9, 0, False),
    (r'pl[aá]stic|abs|rueda|caster|tire|goma', (0.04, 0.04, 0.04, 1), 0.5, 0, False),
    (r'madera|melamin|mdf|mdp|aglomer|wood|tablero|costado|frente|tapa|entrepa|puerta|caj[oó]n|fondo', (0.62, 0.47, 0.32, 1), 0.6, 0, False),
]
mats = {}
def material(capa):
    if capa in mats:
        return mats[capa]
    color, rough, metal, vidrio = (0.7, 0.7, 0.7, 1), 0.6, 0, False
    for rx, c, r, m, v in REGLAS:
        if re.search(rx, capa, re.I):
            color, rough, metal, vidrio = c, r, m, v
            break
    mt = bpy.data.materials.new(capa)
    mt.use_nodes = True
    b = next(n for n in mt.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = color
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if vidrio:
        for nm in ('Transmission Weight', 'Transmission'):
            if nm in b.inputs:
                b.inputs[nm].default_value = 1
                break
    mt.diffuse_color = color
    mats[capa] = mt
    return mt

# Sillas de catálogo dibujadas con capas SEAT-... (en inglés): nombre de pieza en español y
# capa del estudio por tipo de material, para que solo las telas queden como tapizado.
SILLA = {
    'FABRIC': ('Silla tela asiento', 'Silla tela'),
    'BACKFABRIC': ('Silla tela respaldo', 'Silla tela'),
    'SEATFABRIC': ('Silla tela asiento', 'Silla tela'),
    'BACK': ('Silla marco del respaldo', 'Silla plástico negro'),
    'FRAME': ('Silla estructura', 'Silla cromado'),
    'FABRICTRIM': ('Silla ribete cromado', 'Silla cromado'),
    'BASE': ('Silla base estrella', 'Silla cromado'),
    'SHAFT': ('Silla pistón', 'Silla cromado'),
    'CASTER': ('Silla ruedas', 'Silla plástico negro'),
    'KNOBS': ('Silla perillas', 'Silla plástico negro'),
    'ARMPAD': ('Silla apoyabrazos', 'Silla plástico negro'),
    'ARM': ('Silla brazos', 'Silla plástico negro'),
}
def pieza_info(c):
    m = re.match(r'^\s*(?:SEAT|CHAIR)[-_ ]+(.+)$', c, re.I)
    if m:
        k = re.sub(r'[-_ ]', '', m.group(1)).upper()
        if k in SILLA:
            return SILLA[k]
        return ('Silla ' + m.group(1).replace('-', ' ').replace('_', ' ').lower(), 'Silla otras piezas')
    nc = nombre_capa(c)
    return (nc, nc)

info_p = [(o, *pieza_info(c)) for o, c in piezas]
total, capas_estudio = {}, {}
for _, nb, g in info_p:
    total[nb] = total.get(nb, 0) + 1
    capas_estudio[g] = capas_estudio.get(g, 0) + 1
cuenta = {}
for o, nb, g in info_p:
    cuenta[nb] = cuenta.get(nb, 0) + 1
    o.name = nb if total[nb] == 1 else f'{nb} {cuenta[nb]}'
    o.data.materials.clear()
    o.data.materials.append(material(g))

bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = piezas[0][0]
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(30))

bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True)

mn, mx = caja()
d = (mx - mn) * 100
print(f'RESUMEN: {len(piezas)} piezas en {len(capas_estudio)} capas: ' + ', '.join(f'{k} ({v})' for k, v in sorted(capas_estudio.items())))
print(f'RESUMEN: medidas {d.x:.0f} x {d.y:.0f} x {d.z:.0f} cm (ancho x fondo x alto); unidades {como}')
