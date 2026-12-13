"""Pruebas aisladas. Ejecutar desde la raíz con python -m unittest discover -s tests."""
import base64
import concurrent.futures
import http.client
import io
import json
from pathlib import Path
import socket
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch
import urllib.parse
import zipfile

from convertidor import servidor


PNG = base64.b64decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk'
    '+A8AAQUBAScY42YAAAAASUVORK5CYII=')
ORIGEN = 'http://127.0.0.1:5500'


class PruebasServidor(unittest.TestCase):
    def test_pro_rechaza_paquete_incompleto_y_libera_motor(self):
        cab={'X-Nombre':'a'*36,'Origin':ORIGEN}
        datos=io.BytesIO()
        with zipfile.ZipFile(datos,'w') as z:
            z.writestr('vista.json','{}')
        for paquete in (datos.getvalue(),b'incompleto'):
            self.assertEqual(self.pedir('/api/render-pro','POST',paquete,cab)[0],400)
            self.assertFalse(servidor.render_activo.locked())

    def test_pro_cancelar_solo_la_tarea_indicada(self):
        clave='b'*36
        evento=threading.Event()
        with patch.dict(servidor.cancelaciones,{clave:evento}):
            for identificador in ('c'*36,clave):
                cab={'X-Nombre':identificador,'Origin':ORIGEN}
                self.assertEqual(self.pedir('/api/cancelar-pro','POST',b'',cab)[0],200)
                self.assertEqual(evento.is_set(),identificador==clave)

    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.raiz = Path(temporal.name)
        self.fotos = self.raiz / 'Fotos'
        self.fotos.mkdir()
        self.parche(servidor, 'RAIZ', str(self.raiz))
        self.parche(servidor, 'FOTOS', str(self.fotos))
        self.parche(tempfile, 'tempdir', str(self.raiz))
        self.disponible = self.parche(servidor, 'dwg_disponible', return_value=False)
        self.convertir = self.parche(subprocess, 'run')
        self.abrir = self.parche(servidor.os, 'startfile', create=True)
        self.srv = servidor.Servidor(('127.0.0.1', 0), servidor.Manejador)
        hilo = threading.Thread(target=self.srv.serve_forever, args=(0.01,))
        hilo.start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(hilo.join)
        self.addCleanup(self.srv.shutdown)

    def parche(self, objeto, clave, *args, **kwargs):
        cambio = patch.object(objeto, clave, *args, **kwargs)
        resultado = cambio.start()
        self.addCleanup(cambio.stop)
        return resultado

    def pedir(self, ruta, metodo='GET', datos=None, cabeceras=None, cortar=False):
        cliente = http.client.HTTPConnection(*self.srv.server_address, timeout=5)
        try:
            cliente.request(metodo, ruta, datos, cabeceras or {})
            if cortar:
                cliente.sock.shutdown(socket.SHUT_WR)
            respuesta = cliente.getresponse()
            return respuesta.status, respuesta.headers, respuesta.read()
        finally:
            cliente.close()

    def guardar(self, nombre, datos=PNG):
        return self.pedir('/api/guardar', 'POST', datos, {
            'X-Nombre': urllib.parse.quote(nombre), 'Origin': ORIGEN,
        })

    def test_estado_live_server(self):
        for dwg in (False, True):
            self.disponible.return_value = dwg
            codigo, h, datos = self.pedir('/api/estado?t=1', cabeceras={'Origin': ORIGEN})
            self.assertEqual(codigo, 200)
            self.assertEqual(h['Access-Control-Allow-Origin'], ORIGEN)
            self.assertEqual(json.loads(datos), {'estudio': True, 'fotos': True, 'dwg': dwg})
        codigo, h, _ = self.pedir('/api/guardar', 'OPTIONS', cabeceras={'Origin': ORIGEN})
        self.assertEqual(codigo, 204)
        self.assertIn('X-Nombre', h['Access-Control-Allow-Headers'])
        self.assertIn('POST', h['Access-Control-Allow-Methods'])

    def test_rutas_y_mime(self):
        for ruta, mime in (('index.html', 'text/html'), ('estudio.js', 'text/javascript'),
                           ('edicion.mjs', 'text/javascript'), ('estilo.css', 'text/css'),
                           ('texturas/catalogo.json', 'application/json'),
                           ('texturas/melaminas/Roble 1.JPG', 'image/jpeg')):
            archivo = self.raiz / ruta
            archivo.parent.mkdir(parents=True, exist_ok=True)
            archivo.write_bytes(b'demo')
            codigo, h, cuerpo = self.pedir('/' + urllib.parse.quote(ruta) + '?v=1')
            self.assertEqual((codigo, h.get_content_type(), cuerpo), (200, mime, b'demo'))
        self.assertEqual(self.pedir('/')[2], b'demo')
        self.assertEqual(self.pedir('/estudio.js', 'HEAD')[2], b'')
        (self.fotos / 'foto.jpg').write_bytes(b'privado')
        (self.raiz / 'script.py').write_bytes(b'privado')
        for ruta in ('/Fotos/', '/Fotos/foto.jpg', '/script.py', '/api/desconocida'):
            self.assertEqual(self.pedir(ruta)[0], 404)

    def test_abrir_fotos_solo_local(self):
        codigo = self.pedir('/api/abrir-fotos', 'POST', cabeceras={'Origin': 'https://example.org'})[0]
        self.assertEqual(codigo, 403)
        self.abrir.assert_not_called()
        self.assertEqual(self.pedir('/api/abrir-fotos', 'POST', cabeceras={'Origin': ORIGEN})[0], 200)
        self.abrir.assert_called_once_with(str(self.fotos))

    def test_transferencia_incompleta(self):
        for ruta in ('/api/guardar', '/api/dwg'):
            codigo, _, cuerpo = self.pedir(ruta, 'POST', b'0123456789', {'Content-Length': '100'}, cortar=True)
            self.assertEqual(codigo, 400)
            self.assertIn(b'incompleta', cuerpo)
            self.assertEqual(list(self.fotos.iterdir()), [])
            self.assertEqual(list(self.raiz.glob('estudio-dwg-*')), [])
        self.convertir.assert_not_called()

    def test_longitud_invalida(self):
        for longitud, esperado in [('xyz', 400), ('-1', 400), ('0', 413), (str(servidor.MAX + 1), 413)]:
            codigo = self.pedir('/api/guardar', 'POST', b'', {'Content-Length': longitud})[0]
            self.assertEqual(codigo, esperado)
        self.assertEqual(list(self.fotos.iterdir()), [])

    def test_extension_y_contenido(self):
        for nombre, contenido in [('a.zip', PNG), ('a.jpg', PNG), ('a.png', PNG[:-2])]:
            self.assertEqual(self.guardar(nombre, contenido)[0], 400)
        self.assertEqual(list(self.fotos.iterdir()), [])

    def test_contenedor_jpeg_por_bloques(self):
        datos = b'\xff\xd8\xff' + bytes((1 << 20) + 10) + b'\xff\xd9'
        codigo, _, respuesta = self.guardar('frente.jpg', datos)
        self.assertEqual(codigo, 200)
        self.assertEqual(json.loads(respuesta)['nombre'], 'frente.jpg')
        self.assertEqual((self.fotos / 'frente.jpg').read_bytes(), datos)

    def test_nombre_seguro(self):
        for nombre, esperado in [(r'..\otra\cámara.png', 'cámara.png'), ('../NUL.png', '_NUL.png')]:
            codigo, _, datos = self.guardar(nombre)
            self.assertEqual(codigo, 200)
            self.assertEqual(json.loads(datos)['nombre'], esperado)
            self.assertEqual((self.fotos / esperado).read_bytes(), PNG)

    def test_guardado_simultaneo(self):
        original = self.fotos / 'mesa.png'
        original.write_bytes(b'anterior')
        n = 6
        barrera = threading.Barrier(n, timeout=5)

        def guardar(_):
            barrera.wait()
            return self.guardar('mesa.png')

        with concurrent.futures.ThreadPoolExecutor(max_workers=n) as grupo:
            respuestas = list(grupo.map(guardar, range(n)))
        nombres = set()
        for codigo, _, datos in respuestas:
            self.assertEqual(codigo, 200)
            nombre = json.loads(datos)['nombre']
            nombres.add(nombre)
            self.assertEqual((self.fotos / nombre).read_bytes(), PNG)
        self.assertEqual(nombres, {f'mesa ({i}).png' for i in range(2, n + 2)})
        self.assertEqual(original.read_bytes(), b'anterior')
        self.assertEqual(len(list(self.fotos.iterdir())), n + 1)

    def test_fallo_de_escritura_limpia_temporal(self):
        with patch.object(servidor, 'publicar_foto', side_effect=OSError('fallo simulado')), \
                patch('sys.stderr', new_callable=io.StringIO) as errores:
            self.assertEqual(self.guardar('mesa.png')[0], 500)
            self.assertIn('fallo simulado', errores.getvalue())
        self.assertEqual(list(self.fotos.iterdir()), [])

    def test_dwg_sin_programas_y_timeout(self):
        self.assertEqual(self.pedir('/api/dwg', 'POST', b'dibujo')[0], 503)
        self.convertir.assert_not_called()
        self.disponible.return_value = True
        self.convertir.side_effect = subprocess.TimeoutExpired('simulado', 1)
        self.assertEqual(self.pedir('/api/dwg', 'POST', b'dibujo')[0], 504)
        self.assertEqual(list(self.raiz.glob('estudio-dwg-*')), [])

    def test_conversion_simulada_y_glb_truncado(self):
        self.disponible.return_value = True
        glb = b'glTF\x02\x00\x00\x00\x18\x00\x00\x00\x04\x00\x00\x00JSON{}  '

        def simular(cmd, **kwargs):
            directorio, = self.raiz.glob('estudio-dwg-*')
            self.assertEqual((directorio / 'modelo.dwg').read_bytes(), b'dibujo')
            (directorio / 'modelo - convertido.glb').write_bytes(salida)
            return subprocess.CompletedProcess(cmd, 0, stdout=b'3 piezas en 2 capas')

        self.convertir.side_effect = simular
        for salida in (glb, glb[:-1]):
            codigo, h, datos = self.pedir('/api/dwg', 'POST', b'dibujo')
            self.assertEqual(list(self.raiz.glob('estudio-dwg-*')), [])
            if salida == glb:
                self.assertEqual((codigo, datos), (200, glb))
                self.assertEqual(urllib.parse.unquote(h['X-Resumen']), '3 piezas en 2 capas')
            else:
                self.assertEqual(codigo, 500)


if __name__ == '__main__':
    unittest.main()
