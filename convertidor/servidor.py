# Servidor local del Estudio de materiales 3D (reemplaza a Live Server).
# Sirve la carpeta REDER 3D en http://127.0.0.1:5510 y, además, convierte DWG:
# el botón "Cargar modelo 3D" envía el DWG a /api/dwg, aquí se corre convertir-dwg.ps1
# (AutoCAD + Blender) y se devuelve el GLB. Solo escucha en este computador.
import http.server, json, os, re, shutil, subprocess, sys, tempfile, threading, urllib.parse, webbrowser

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
PS1 = os.path.join(AQUI, 'convertir-dwg.ps1')
FOTOS = os.path.join(RAIZ, 'Fotos')
PUERTO = 5510
MAX = 300 * 1024 * 1024
candado = threading.Lock()


class Manejador(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=RAIZ, **k)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        # deja convertir DWG también desde el estudio abierto con Live Server (puerto 5500)
        origen = self.headers.get('Origin') or ''
        if re.fullmatch(r'http://(127\.0\.0\.1|localhost):\d+', origen):
            self.send_header('Access-Control-Allow-Origin', origen)
            self.send_header('Access-Control-Allow-Headers', 'X-Nombre, Content-Type')
            self.send_header('Access-Control-Expose-Headers', 'X-Resumen')
        super().end_headers()

    def do_OPTIONS(self):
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
        self.wfile.write(datos)

    def guardar(self):
        # guarda una foto en REDER 3D\Fotos (sin ZIP); nunca sobrescribe: agrega (2), (3)…
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > MAX:
            return self.responder(413, 'Archivo vacío o demasiado grande')
        nombre = os.path.basename(urllib.parse.unquote(self.headers.get('X-Nombre') or 'foto.jpg'))
        nombre = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', nombre).strip(' .') or 'foto.jpg'
        if not re.search(r'\.(jpe?g|png)$', nombre, re.I):
            return self.responder(400, 'Solo se guardan fotos JPG o PNG')
        os.makedirs(FOTOS, exist_ok=True)
        base, ext = os.path.splitext(nombre)
        ruta, k = os.path.join(FOTOS, nombre), 2
        while os.path.exists(ruta):
            ruta = os.path.join(FOTOS, f'{base} ({k}){ext}')
            k += 1
        with open(ruta, 'wb') as f:
            falta = n
            while falta > 0:
                b = self.rfile.read(min(falta, 1 << 20))
                if not b:
                    break
                f.write(b)
                falta -= len(b)
        print('Foto guardada:', ruta, flush=True)
        return self.responder(200, '{"nombre": %s}' % json.dumps(os.path.basename(ruta)), 'application/json; charset=utf-8')

    def do_POST(self):
        if self.path == '/api/guardar':
            return self.guardar()
        if self.path == '/api/abrir-fotos':
            os.makedirs(FOTOS, exist_ok=True)
            os.startfile(FOTOS)
            return self.responder(200, 'ok')
        if self.path != '/api/dwg':
            return self.responder(404, 'No existe')
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > MAX:
            return self.responder(413, 'El archivo está vacío o pesa más de 300 MB.')
        nombre = os.path.basename(urllib.parse.unquote(self.headers.get('X-Nombre') or 'modelo.dwg'))
        nombre = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', nombre).strip() or 'modelo.dwg'
        if not nombre.lower().endswith('.dwg'):
            nombre += '.dwg'
        tmp = tempfile.mkdtemp(prefix='estudio-dwg-')
        try:
            ruta = os.path.join(tmp, nombre)
            with open(ruta, 'wb') as f:
                falta = n
                while falta > 0:
                    bloque = self.rfile.read(min(falta, 1 << 20))
                    if not bloque:
                        break
                    f.write(bloque)
                    falta -= len(bloque)
            print(f'Convirtiendo {nombre}…', flush=True)
            q = lambda s: "'" + s.replace("'", "''") + "'"
            cmd = f"[Console]::OutputEncoding=[Text.Encoding]::UTF8; & {q(PS1)} {q(ruta)}"
            with candado:
                r = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd],
                                   capture_output=True, timeout=1500, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            salida = r.stdout.decode('utf-8', 'replace')
            print(salida, flush=True)
            glb = os.path.join(tmp, os.path.splitext(nombre)[0] + ' - convertido.glb')
            lineas = [l.strip() for l in salida.splitlines()]
            if not os.path.exists(glb):
                err = [l for l in lineas if l.startswith('Error') or 'no tiene' in l or 'No encontr' in l]
                return self.responder(500, (err[-1] if err else 'No se pudo convertir el DWG.').replace('Error: ', ''))
            resumen = [l for l in lineas if 'piezas en' in l or l.startswith('medidas') or l.startswith('Atención')]
            with open(glb, 'rb') as f:
                datos = f.read()
            return self.responder(200, datos, 'model/gltf-binary', {'X-Resumen': urllib.parse.quote(' · '.join(resumen))})
        except subprocess.TimeoutExpired:
            return self.responder(500, 'La conversión tardó demasiado y se detuvo.')
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class Servidor(http.server.ThreadingHTTPServer):
    daemon_threads = True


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
