import {test} from 'node:test';
import {transformarVeta} from '../edicion.js';
test('La veta gira sin reflejarse y permite mover el origen sin alterar el tamaño',()=>{
  const uv=[];
  transformarVeta({angulo:90})(uv,0,2,3,2,3);
  assert.ok(Math.abs(uv[0]+1.5)<1e-9&&Math.abs(uv[1]-2/3)<1e-9);
  transformarVeta({moverX:50,moverY:-25})(uv,0,1,-.75,2,3);
  assert.deepEqual(uv,[0,0]);
  transformarVeta({angulo:0},1)(uv,0,2,3,2,3);
  assert.deepEqual(uv,[1,1]);
});
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Historial,identificarSilla,grupoSilla,afectados,materialActual,estadoPieza,unidadInicial} from '../edicion.js';
import {dimensiones,encaje,enlaceQR} from '../exportacion.js';
import {empaquetar,validarProyecto,abrirMateriales,escribirRevision} from '../proyectos.js';
import {limitarCache,RitmoVista} from '../recursos.js';

test('El QR admite enlaces HTTPS completos y descarta entradas ambiguas',()=>{
  assert.ok(enlaceQR('https://muebles.example/aldana?color=andino'));
  for(const url of ['https://sin-dominio/archivo.html','https://.ejemplo','https://uno.dos con espacio','http://sitio.example','https://user@sitio.example'])assert.equal(enlaceQR(url),false);
});
test('El tiempo entre cuadros excluye el reposo y limita la ventana a 60 intervalos',()=>{
  const r=new RitmoVista();
  r.registrar(10,true);r.registrar(30,true);r.registrar(40,false);
  r.registrar(1000,true);r.registrar(1010,true);
  assert.equal(r.promedio,15);
  for(let i=1;i<=60;i++)r.registrar(1010+i*12,true);
  assert.equal(r.promedio,12);
  r.reiniciar();assert.equal(r.promedio,null);
});

function aldana(){
  const bytes=readFileSync(new URL('../aldana con silla - estudio.glb',import.meta.url));
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  return json.nodes.filter(n=>Number.isInteger(n.mesh)).map(n=>({
    name:n.name,layer:json.materials[json.meshes[n.mesh].primitives[0].material].name
  }));
}
test('Aldana separa las 20 piezas del escritorio de la silla',()=>{
  const piezas=aldana();
  assert.equal(piezas.length,30);
  assert.ok(identificarSilla(piezas,'Aldana con silla'));
  const tap=grupoSilla(piezas,true),est=grupoSilla(piezas,false);
  assert.equal(tap.length,2);
  assert.equal(est.length,8);
  assert.ok(est.every(p=>['Silla plástico negro','Silla cromado'].includes(p.layer)));
  assert.ok(tap.every(p=>p.layer==='Silla tela'));
  assert.equal(piezas.filter(p=>!p.chair).length,20);
});
test('Un nombre ambiguo no convierte la mesa en estructura de silla',()=>{
  const piezas=[{name:'Mesa',layer:'Madera'},{name:'Asiento',layer:'Tela'}];
  identificarSilla(piezas,'Mesa con silla');
  assert.deepEqual(grupoSilla(piezas,false),[]);
});
test('Una pieza puede tener su propio brillo sin mutar la muestra',()=>{
  const base={id:'s1',rough:.3};
  const a={mat:'s1',ajustes:{rough:.82}},b={mat:'s1',ajustes:{}},c={mat:'s2'};
  assert.deepEqual(afectados([a,b,c],new Set([a,c]),'s1','selection'),[a]);
  assert.deepEqual(afectados([a,b,c],new Set([a]),'s1','all'),[a,b]);
  assert.equal(materialActual(a,base).rough,.82);
  assert.equal(materialActual(b,base).rough,.3);
});
test('Deshacer y rehacer conservan brillo, tamaño y giro por valor',()=>{
  const h=new Historial(2);
  const pieza={mat:'s1',rot:0,ajustes:{rough:.85,ancho:80}};
  h.guardar(estadoPieza(pieza));
  pieza.ajustes.rough=.12;pieza.ajustes.ancho=40;pieza.rot=1;
  const anterior=h.mover(estadoPieza(pieza));
  assert.equal(anterior.ajustes.rough,.85);
  assert.deepEqual(h.mover(anterior,true),estadoPieza(pieza));
  h.mover(estadoPieza(pieza));
  h.guardar(anterior);
  assert.equal(h.mover(anterior,true),null);
  h.guardar(2);h.guardar(3);
  assert.deepEqual(h.antes,[2,3]);
  h.limpiar();assert.equal(h.mover(4),null);
});
test('GLB y DWG convertido no vuelven a escalarse al superar 8 metros',()=>{
  for(const ext of ['glb','gltf','dwg'])assert.equal(unidadInicial(ext,10),'m');
  assert.equal(unidadInicial('obj',1600),'mm');
});
test('El lienzo coincide con las proporciones ofrecidas por el HTML',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const ratios=[...html.match(/id="eratio">(.+?)<\/select>/)[1].matchAll(/value="([^"]+)"/g)].map(m=>+m[1]);
  assert.deepEqual(ratios,[1,4/3,16/9,4/5]);
  assert.deepEqual(ratios.map(r=>dimensiones(1080,r)),[{W:1080,H:1080},{W:1080,H:810},{W:1080,H:608},{W:864,H:1080}]);
  for(const S of [1080,2048,4096])for(const r of ratios){
    const {W,H}=dimensiones(S,r),pad=Math.round(S*.03);
    for(const rect of [{w:900,h:280},{w:227,h:885}]){
      const t=encaje(W,H,rect,pad,false);
      assert.equal(t.ancho,W);assert.equal(t.alto,H);
      assert.ok(t.dx>=pad&&t.dy>=pad&&t.dx+t.dw<=W-pad&&t.dy+t.dh<=H-pad);
    }
  }
});
test('El recorte libre queda separado del tamaño fijo',()=>{
  const {ancho,alto}=encaje(1080,1080,{w:938,h:654},32,true);
  assert.deepEqual([ancho,alto],[1002,718]);
  assert.equal(encaje(1080,1080,null,32,true),null);
});
const camara={p:[1,1,1],t:[0,0,0],mm:50};
const estado={nombre:'Prueba',unidad:'m',camara,vistas:[camara],
  escena:{bgMode:'blanco',bgColor:'#ffffff',floorMode:'sombra',envI:'100',envR:'0',lens:'50',expo:'0'},
  edicion:{piezas:[{key:'pieza',mat:'l_1',rot:1,ajustes:{rough:.45}}],seleccion:['pieza']}};
test('El proyecto contiene modelo original, HDRI y mapas de material locales',async()=>{
  const file=new File(['modelo'],'Prueba.glb'),hdr=new File(['luz'],'luz.hdr');
  const src='data:image/png;base64,YWJj';
  const datos=await empaquetar(estado,file,hdr,[{nombre:'Tela',id:'l_1',src,maps:{normal:src}}]);
  assert.equal(await datos.recursos.modelo.text(),'modelo');assert.equal(await datos.recursos.luz.text(),'luz');
  const {materiales,urls}=abrirMateriales(datos,[]);
  assert.equal(await (await fetch(materiales[0].maps.normal)).text(),'abc');
  urls.forEach(u=>URL.revokeObjectURL(u));
});
test('Se rechazan proyectos sin material, con versión incompatible o cámara inválida',()=>{
  const m={...estado,version:1,ejemplo:'silla',materiales:[]};
  assert.throws(()=>validarProyecto(m));
  m.materiales=[{id:'l_1',nombre:'Tela',canales:[]}];
  assert.equal(validarProyecto(m),m);
  assert.throws(()=>validarProyecto({...m,version:2}));
  assert.throws(()=>validarProyecto({...m,camara:{...camara,mm:'texto'}}));
});
test('La iluminación HDR requiere su archivo antes de cambiar la escena',()=>{
  const m={...estado,version:1,ejemplo:'silla',escena:{...estado.escena,env:'hdr'},
    materiales:[{id:'l_1',nombre:'Tela',canales:[]}]};
  assert.throws(()=>validarProyecto(m));
  assert.throws(()=>validarProyecto({...m,hdr:'luz.png'}));
  m.hdr='luz.hdr';
  assert.equal(validarProyecto(m),m);
});
test('Una pestaña desactualizada no sobrescribe el borrador más reciente',async()=>{
  const datos=new Map();
  const store={
    get(key){
      const req={result:datos.get(key)};
      queueMicrotask(()=>req.onsuccess());
      return req;
    },
    put(valor,key){datos.set(key,valor)}
  };
  const a=escribirRevision(store,{nombre:'A'},null,'uno');
  await Promise.resolve();
  assert.equal(a.result,'uno');
  const b=escribirRevision(store,{nombre:'B'},null,'dos');
  await Promise.resolve();
  assert.equal(b.result,null);
  assert.deepEqual(datos.get('actual'),{nombre:'A',revisionID:'uno'});
  const c=escribirRevision(store,{nombre:'C'},'uno','tres');
  await Promise.resolve();
  assert.equal(c.result,'tres');
  assert.equal(datos.get('actual').nombre,'C');
});
test('La caché libera recursos antiguos y conserva los mapas en uso',()=>{
  let total=0;
  const tex=()=>({userData:{},dispose:()=>total++});
  const cache={activo:tex(),'activo:normal':tex(),viejo:tex(),nuevo:tex()};
  limitarCache(cache,[{mat:'activo'}],3);
  assert.equal(total,1);assert.equal(cache.viejo,undefined);
  assert.ok(cache['activo:normal']);
});
