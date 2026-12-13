# Servidor local del Estudio de materiales 3D (reemplaza a Live Server).
# Sirve la carpeta REDER 3D en http://127.0.0.1:5510 y, además, convierte DWG:
# el botón "Cargar modelo 3D" envía el DWG a /api/dwg, aquí se corre convertir-dwg.ps1
# (AutoCAD + Blender) y se devuelve el GLB. Solo escucha en este computador.
import glob
import io
import zipfile
import time
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.parse
import webbrowser

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
PS1 = os.path.join(AQUI, 'convertir-dwg.ps1')
FOTOS = os.path.join(RAIZ, 'Fotos')
# sitio de realidad aumentada: una subcarpeta por mueble, publicada entera en el proyecto lince-ar de Vercel
PUBLICADO = os.path.join(RAIZ, 'Publicado AR')
SITIO_AR = 'https://lince-ar.vercel.app'
ARCHIVOS_AR = {'index.html': 2 << 20, 'modelo.glb': 60 << 20, 'modelo.usdz': 60 << 20}
publicando = threading.Lock()
PUERTO = 5510
MAX = 300 * 1024 * 1024
candado = threading.Lock()
render_activo = threading.Lock()
cancelaciones = {}
ORIGEN_LOCAL = re.compile(r'http://(?:127\.0\.0\.1|localhost):\d+')


def dwg_disponible():
    return bool(
        shutil.which('powershell')
        and all(os.path.isfile(os.path.join(AQUI, p)) for p in
                ('convertir-dwg.ps1', 'exportar.lsp', 'armar-glb.py'))
        and glob.glob(r'C:\Program Files\Autodesk\AutoCAD *\accoreconsole.exe')
        and glob.glob(r'C:\Program Files\Blender Foundation\*\blender.exe')
    )


def nombre_foto(valor):
    # Descartar carpetas antes de normalizar, incluso si se prueba fuera de Windows.
    nombre = urllib.parse.unquote(valor or 'foto.jpg').replace('\\', '/').split('/')[-1]
    nombre = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', nombre).strip(' .')
    base, ext = os.path.splitext(nombre)
    if not base or ext.lower() not in ('.jpg', '.jpeg', '.png'):
        raise ValueError('Solo se guardan fotos JPG o PNG')
    if re.fullmatch(r'CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]', base.split('.')[0].strip(), re.I):
        base = '_' + base
    return base[:160].rstrip(' .') + ext


def recibir(entrada, destino, longitud):
    pendiente = longitud
    while pendiente:
        bloque = entrada.read(min(pendiente, 1 << 20))
        if not bloque:
            raise ValueError('Transferencia incompleta. Vuelve a enviar el archivo.')
        destino.write(bloque)
        pendiente -= len(bloque)
    destino.flush()
    if destino.tell() != longitud:
        raise OSError('No se guardaron todos los bytes')


def comprobar_foto(archivo, nombre):
    # Comprobación de contenedor, sin decodificar la foto ni instalar dependencias.
    if nombre.lower().endswith('.png'):
        inicio, fin = b'\x89PNG\r\n\x1a\n', b'\x00\x00\x00\x00IEND\xaeB\x60\x82'
    else:
        inicio, fin = b'\xff\xd8\xff', b'\xff\xd9'
    if archivo.tell() >= len(inicio) + len(fin):
        archivo.seek(0)
        cabecera = archivo.read(len(inicio))
        archivo.seek(-len(fin), os.SEEK_END)
        if cabecera == inicio and archivo.read() == fin:
            return
    raise ValueError('La foto está incompleta o no corresponde a su extensión.')


def publicar_foto(temporal, nombre):
    # En Windows rename falla si ya existe el destino. En POSIX usar un enlace
    # exclusivo en el mismo volumen para evitar que rename reemplace el original.
    base, ext = os.path.splitext(nombre)
    k = 1
    while True:
        candidato = nombre if k == 1 else f'{base} ({k}){ext}'
        try:
            publicar = os.rename if os.name == 'nt' else os.link
            publicar(temporal, os.path.join(FOTOS, candidato))
            return candidato
        except FileExistsError:
            k += 1


class Manejador(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript', '.mjs': 'text/javascript',
        '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary',
    }
    timeout = 60

    def __init__(self, *a, **k):
        super().__init__(*a, directory=RAIZ, **k)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        # deja convertir DWG también desde el estudio abierto con Live Server (puerto 5500)
        origen = self.headers.get('Origin') or ''
        if ORIGEN_LOCAL.fullmatch(origen):
            self.send_header('Access-Control-Allow-Origin', origen)
            self.send_header('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'X-Nombre, Content-Type')
            self.send_header('Access-Control-Expose-Headers', 'X-Resumen')
        super().end_headers()

    def do_OPTIONS(self):
        if not self.origen_valido():
            return
        self.send_response(204)
        self.send_header('Content-Length', '0')
        self.end_headers()

    def log_message(self, fmt, *args):
        pass

    def responder(self, codigo, cuerpo, tipo='text/plain; charset=utf-8', extra=None):
        datos = cuerpo.encode('utf-8') if isinstance(cuerpo, str) else cuerpo
        self.send_response(codigo)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(datos)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(datos)

    def origen_valido(self):
        origen = self.headers.get('Origin')
        if origen and not ORIGEN_LOCAL.fullmatch(origen):
            self.responder(403, 'El estudio solo admite solicitudes locales.')
            return False
        return True

    def send_head(self):
        # Tanto GET como HEAD pasan por aquí. No exponer listados, fotos de
        # clientes, configuración del proyecto ni scripts del convertidor.
        ruta = self.path.split('?', 1)[0]
        if ruta == '/api/estado':
            if self.origen_valido():
                self.responder(200, json.dumps({
                    'estudio': True, 'fotos': True, 'dwg': dwg_disponible(),
                }), 'application/json; charset=utf-8')
            return None
        if ruta == '/':
            self.path = '/index.html'
        archivo = os.path.realpath(self.translate_path(self.path))
        raiz = os.path.realpath(RAIZ)
        if archivo.startswith(raiz + os.sep) and os.path.isfile(archivo):
            relativo = os.path.relpath(archivo, raiz).replace(os.sep, '/')
            if (re.fullmatch(r'[^./][^/]*\.(?:html|css|js|mjs|glb)', relativo, re.I)
                    or relativo == 'texturas/catalogo.json'
                    or re.fullmatch(r'texturas/.+\.(?:jpe?g|png|webp)', relativo, re.I)):
                return super().send_head()
        self.send_error(404, 'No existe')
        return None

    def longitud(self):
        valores = self.headers.get_all('Content-Length', [])
        if self.headers.get('Transfer-Encoding') or len(valores) != 1:
            raise ValueError('Se requiere una única longitud de archivo.')
        if not re.fullmatch(r'[0-9]{1,15}', valores[0]):
            raise ValueError('Longitud de archivo inválida.')
        return int(valores[0])

    def guardar(self, longitud):
        nombre = nombre_foto(self.headers.get('X-Nombre'))
        os.makedirs(FOTOS, exist_ok=True)
        temporal = tempfile.NamedTemporaryFile(dir=FOTOS, suffix='.tmp', delete=False)
        try:
            with temporal:
                recibir(self.rfile, temporal, longitud)
                comprobar_foto(temporal, nombre)
            guardado = publicar_foto(temporal.name, nombre)
        finally:
            # En Windows la publicación exitosa ya movió el archivo.
            try:
                os.unlink(temporal.name)
            except FileNotFoundError:
                pass
        return self.responder(200, json.dumps({'nombre': guardado}), 'application/json; charset=utf-8')

    def do_POST(self):
        if not self.origen_valido():
            return
        ruta = self.path.split('?', 1)[0]
        try:
            if ruta == '/api/abrir-fotos':
                os.makedirs(FOTOS, exist_ok=True)
                os.startfile(FOTOS)
                return self.responder(200, 'ok')
            if ruta == '/api/cancelar-pro':
                evento = cancelaciones.get(self.headers.get('X-Nombre'))
                if evento:
                    evento.set()
                return self.responder(200,'ok')
            if ruta not in ('/api/guardar', '/api/dwg', '/api/ar-movil','/api/render-pro','/api/publicar-ar'):
                return self.responder(404, 'No existe')
            longitud = self.longitud()
            if not 0 < longitud <= MAX:
                return self.responder(413, 'El archivo está vacío o pesa más de 300 MB.')
            if ruta == '/api/guardar':
                return self.guardar(longitud)
            if ruta == '/api/ar-movil':
                return self.responder(*self.ar_movil(longitud))
            if ruta == '/api/render-pro':
                return self.responder(*self.render_pro(longitud))
            if ruta == '/api/publicar-ar':
                return self.responder(*self.publicar_ar(longitud))
            # El temporal se retira antes de emitir la respuesta.
            return self.responder(*self.convertir(longitud))
        except ValueError as error:
            return self.responder(400, str(error))
        except subprocess.TimeoutExpired:
            return self.responder(504, 'La conversión tardó demasiado y se detuvo.')
        except TimeoutError:
            return self.responder(408, 'La transferencia tardó demasiado.')
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self.close_connection = True
        except OSError as error:
            print('Error del estudio:', error, file=sys.stderr)
            return self.responder(500, 'No se pudo completar la operación. Revisa el espacio y los permisos.')

    def render_pro(self, longitud):
        clave = self.headers.get('X-Nombre','')
        if not re.fullmatch('[a-f0-9-]{36}',clave):
            return 400,'Identificador de render inválido.'
        if not render_activo.acquire(False):
            return 409,'Ya hay un render Pro en curso.'
        evento = cancelaciones[clave] = threading.Event()
        try:
            with tempfile.TemporaryDirectory(prefix='lince-pro-') as tmp:
                paquete = os.path.join(tmp,'datos.zip')
                with open(paquete,'wb') as f:
                    recibir(self.rfile,f,longitud)
                with zipfile.ZipFile(paquete) as z:
                    if not {'modelo.glb','vista.json'} <= set(z.namelist()):
                        return 400,'Faltan el modelo o la cámara.'
                    for nombre,limite in [('vista.json',8192),('modelo.glb',MAX),('luz.hdr',80000000)]:
                        if nombre not in z.namelist():
                            continue
                        info=z.getinfo(nombre)
                        if info.file_size>limite or info.compress_type!=zipfile.ZIP_STORED:
                            return 400,'Paquete de render inválido.'
                        with open(os.path.join(tmp,nombre),'wb') as f:
                            f.write(z.read(nombre))
                with open(os.path.join(tmp,'modelo.glb'),'rb') as f:
                    cab=f.read(20)
                    if cab[:8]!=b'glTF\x02\0\0\0' or cab[16:]!=b'JSON':
                        return 400,'Modelo inválido.'
                    doc=json.loads(f.read(min(int.from_bytes(cab[12:16],'little'),MAX)))
                    if not isinstance(doc,dict) or any(not isinstance(doc.get(k,[]),list) or
                            any(not isinstance(v,dict) or 'uri' in v for v in doc.get(k,[]))
                            for k in ('images','buffers')):
                        return 400,'El GLB debe contener todas sus texturas.'
                instalaciones=sorted(glob.glob(r'C:\Program Files\Blender Foundation\*\blender.exe'))
                if not instalaciones:
                    return 503,'Instala Blender para usar Render Pro.'
                cmd=[instalaciones[-1],'-b','--factory-startup','--disable-autoexec',
                     '--python-exit-code','1','--python',os.path.join(AQUI,'render_pro.py'),'--',tmp]
                inicio=time.monotonic()
                with open(os.path.join(tmp,'render.log'),'w+b') as log:
                    with subprocess.Popen(cmd,cwd=tmp,stdout=log,stderr=subprocess.STDOUT,
                            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)) as proceso:
                        while proceso.poll() is None:
                            if evento.wait(.25) or time.monotonic()-inicio>7200:
                                proceso.kill()
                                return (409,'cancelado') if evento.is_set() else (504,'Render demasiado largo.')
                        if proceso.returncode:
                            log.seek(max(0,log.tell()-1200))
                            print(log.read().decode('utf8','replace'),file=sys.stderr)
                            return 500,'Cycles no pudo generar la foto. Prueba una resolución menor o revisa el modelo.'
                with open(os.path.join(tmp,'foto.png'),'rb') as f:
                    return 200,f.read(),'image/png'
        except zipfile.BadZipFile:
            return 400,'Paquete de render dañado.'
        finally:
            cancelaciones.pop(clave,None)
            render_activo.release()

    def ar_movil(self, longitud):
        instalaciones = sorted(glob.glob(r'C:\Program Files\Blender Foundation\*\blender.exe'))
        if not instalaciones:
            return 503, 'La exportación móvil requiere Blender.'
        with tempfile.TemporaryDirectory(prefix='lince-ar-') as tmp:
            ruta = os.path.join(tmp, 'entrada.glb')
            with open(ruta, 'wb') as archivo:
                recibir(self.rfile, archivo, longitud)
            with open(ruta, 'rb') as archivo:
                cab = archivo.read(20)
                tam = int.from_bytes(cab[12:16], 'little')
                if (cab[:8] != b'glTF\x02\0\0\0' or cab[16:] != b'JSON'
                        or tam > longitud-20 or int.from_bytes(cab[8:12],'little') != longitud):
                    return 400, 'Modelo GLB inválido.'
                datos = json.loads(archivo.read(tam))
                if not isinstance(datos, dict) or any(
                    not isinstance(datos.get(k, []), list) or
                    any(not isinstance(r, dict) or 'uri' in r for r in datos.get(k, []))
                    for k in ('buffers','images')):
                    return 400, 'El modelo debe incluir sus texturas y geometrías.'
            with candado:
                resultado = subprocess.run([instalaciones[-1], '-b', '-t', '4', '--factory-startup',
                    '--disable-autoexec', '--python-exit-code', '1', '--python',
                    os.path.join(AQUI, 'compactar_ar.py'), '--', tmp], cwd=tmp,
                    capture_output=True, timeout=240, creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            if resultado.returncode:
                return 500, 'Blender no pudo compactar este modelo. Prueba el ZIP ligero.'
            salida = io.BytesIO()
            with zipfile.ZipFile(salida,'w') as z:
                for nombre in ('modelo.glb','modelo.usdz'):
                    z.write(os.path.join(tmp,nombre),nombre)
            return 200, salida.getvalue(), 'application/zip'

    def publicar_ar(self, longitud):
        # Recibe un ZIP con index.html, modelo.glb y modelo.usdz, lo deja en Publicado AR/<nombre>/
        # y despliega toda la carpeta en Vercel. Los muebles publicados antes siguen en línea.
        nombre = self.headers.get('X-Nombre', '')
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', nombre) or len(nombre) > 80:
            return 400, 'Nombre de mueble inválido.'
        vercel = shutil.which('vercel')
        if not vercel or not os.path.isfile(os.path.join(PUBLICADO, '.vercel', 'project.json')):
            return 503, 'Falta Vercel en este equipo o la carpeta Publicado AR no está vinculada al proyecto lince-ar.'
        datos = io.BytesIO()
        recibir(self.rfile, datos, longitud)
        try:
            with zipfile.ZipFile(datos) as z:
                nombres = set(z.namelist())
                if not {'index.html', 'modelo.glb'} <= nombres or not nombres <= set(ARCHIVOS_AR):
                    return 400, 'El paquete debe traer solo index.html, modelo.glb y modelo.usdz.'
                archivos = {}
                for n in nombres:
                    if z.getinfo(n).file_size > ARCHIVOS_AR[n]:
                        return 413, f'{n} es demasiado grande para publicar.'
                    archivos[n] = z.read(n)
        except zipfile.BadZipFile:
            return 400, 'Paquete dañado.'
        if archivos['modelo.glb'][:8] != b'glTF\x02\0\0\0':
            return 400, 'Modelo GLB inválido.'
        with publicando:
            destino = os.path.join(PUBLICADO, nombre)
            nuevo = destino + '.nuevo'
            shutil.rmtree(nuevo, ignore_errors=True)
            os.makedirs(nuevo)
            for n, b in archivos.items():
                with open(os.path.join(nuevo, n), 'wb') as f:
                    f.write(b)
            viejo = destino + '.viejo'
            shutil.rmtree(viejo, ignore_errors=True)
            if os.path.isdir(destino):
                os.rename(destino, viejo)
            os.rename(nuevo, destino)
            shutil.rmtree(viejo, ignore_errors=True)
            r = subprocess.run([vercel, 'deploy', '--prod', '--yes'], cwd=PUBLICADO, capture_output=True,
                               timeout=600, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        texto = (r.stdout + r.stderr).decode('utf-8', 'replace')
        if r.returncode:
            print(texto[-1500:], file=sys.stderr)
            if re.search(r'not logged|login|credentials', texto, re.I):
                return 401, 'Vercel pide iniciar sesión: abre una terminal y ejecuta vercel login.'
            return 502, 'Vercel no pudo publicar. Revisa la conexión e intenta de nuevo.'
        sitio = SITIO_AR
        try:
            sitio = json.loads(r.stdout.decode('utf-8', 'replace'))['deployment']['productionUrl'].rstrip('/') or SITIO_AR
        except (ValueError, KeyError, TypeError, AttributeError):
            pass
        return 200, json.dumps({'url': f'{sitio}/{nombre}/'}), 'application/json; charset=utf-8'

    def convertir(self, longitud):
        # Usar un nombre fijo dentro de un directorio único. El nombre original
        # queda en el navegador y nunca forma parte del comando de PowerShell.
        with tempfile.TemporaryDirectory(prefix='estudio-dwg-') as tmp:
            ruta = os.path.join(tmp, 'modelo.dwg')
            with open(ruta, 'wb') as archivo:
                recibir(self.rfile, archivo, longitud)
            if not dwg_disponible():
                return 503, 'La conversión de DWG requiere AutoCAD, Blender y PowerShell.'
            q = lambda s: "'" + s.replace("'", "''") + "'"
            cmd = f"[Console]::OutputEncoding=[Text.Encoding]::UTF8; & {q(PS1)} {q(ruta)}"
            with candado:
                r = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd],
                                   capture_output=True, timeout=1500, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            lineas = [l.strip() for l in r.stdout.decode('utf-8', 'replace').splitlines()]
            glb = os.path.join(tmp, 'modelo - convertido.glb')
            if r.returncode or not os.path.isfile(glb):
                err = [l for l in lineas if l.startswith('Error') or 'no tiene' in l or 'No encontr' in l]
                return 500, (err[-1] if err else 'No se pudo convertir el DWG.').replace('Error: ', '')
            resumen = [l for l in lineas if 'piezas en' in l or l.startswith('medidas') or l.startswith('Atención')]
            with open(glb, 'rb') as archivo:
                datos = archivo.read()
            if (len(datos) < 20 or datos[:8] != b'glTF\x02\x00\x00\x00'
                    or int.from_bytes(datos[8:12], 'little') != len(datos)):
                return 500, 'El convertidor generó un GLB incompleto o inválido.'
            return 200, datos, 'model/gltf-binary', {
                'X-Resumen': urllib.parse.quote(' · '.join(resumen)[:1000]),
            }


class Servidor(http.server.ThreadingHTTPServer):
    daemon_threads = True
    # En Windows SO_REUSEADDR permite dos estudios atendiendo el mismo puerto.
    allow_reuse_address = os.name != 'nt'
    # La biblioteca solicita varias miniaturas mientras se guardan fotos.
    request_queue_size = 48


if __name__ == '__main__':
    url = f'http://127.0.0.1:{PUERTO}/index.html'
    try:
        srv = Servidor(('127.0.0.1', PUERTO), Manejador)
    except OSError:
        print('El estudio ya estaba abierto; abro el navegador.')
        webbrowser.open(url)
        sys.exit(0)
    print(f'Estudio de materiales 3D en {url}')
    print('Deja esta ventana abierta mientras trabajas. Para cerrar el estudio, cierra esta ventana.')
    if '--sin-navegador' not in sys.argv:
        webbrowser.open(url)
    srv.serve_forever()
