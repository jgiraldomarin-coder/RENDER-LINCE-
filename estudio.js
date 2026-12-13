import {paginaAR,modeloLocal} from './realidad.js';
import {cropRect,onBg,encuadrarPro} from './imagen.js';
import {demo,demoChair,nameLayers} from './ejemplos.js';
import {PRESETS,makeEnv,keyDir,envPreview} from './iluminacion.js';
import {FIN,CATS,SAMPLES} from './muestras.js';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {USDZExporter} from 'three/addons/exporters/USDZExporter.js';
import {WebGLPathTracer,PhysicalCamera} from 'three-gpu-pathtracer';
import {liberarModelo,limitarCache,bloquearInterfaz,RitmoVista} from './recursos.js';
import {dimensiones,recortar,controlesFoto,enlaceQR} from './exportacion.js';
import {importarModelo} from './importacion.js';
import {empaquetar,archivoProyecto,leerArchivo,validarProyecto,abrirMateriales,crearSesion} from './proyectos.js';
import {initUI} from './ui.js';
import {identificarSilla,grupoSilla,unidadInicial,estadoPieza,materialActual,afectados,Historial,transformarVeta} from './edicion.js';

{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug=s=>(String(s||'mueble').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'mueble');
let ocupado=false,archivoHDR=null;
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,3600)}
function busy(m,o={}){const b=$('#busy');b.hidden=!m;b.classList.toggle('soft',!!o.soft);$('#bCancel').hidden=!o.cancel;if(m)$('#busyTx').textContent=m}
const V3=THREE.Vector3,D2R=Math.PI/180;
const lsGet=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};

/* ---------- escena ---------- */
const view=$('#view'),cv=$('#cv');
const renderer=new THREE.WebGLRenderer({canvas:cv,antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
/* qué tarjeta de video está usando el navegador: con una dedicada (NVIDIA, AMD, Intel Arc) el modo Realista calcula más muestras por cuadro */
const GPU=(()=>{try{const gl=renderer.getContext(),x=gl.getExtension('WEBGL_debug_renderer_info');return String(x?gl.getParameter(x.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)||'')}catch(e){return ''}})();
const GPU_NAME=(GPU.match(/ANGLE \([^,]*,\s*(.+?)\s*(?:\(0x|Direct3D|OpenGL|Vulkan|,|\))/i)?.[1]||GPU).trim();
const GPU_STRONG=/nvidia|geforce|rtx|gtx|quadro|radeon\s*(rx|pro)|arc\s*a|apple\s*m\d\s*(pro|max|ultra)/i.test(GPU);
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
/* no esperar a la revisión de errores de cada shader: en Windows (ANGLE/Direct3D) esa espera congela la página mientras compila */
renderer.debug.checkShaderErrors=false;
renderer.toneMapping=THREE.NeutralToneMapping;
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.setClearColor(0x000000,0);
const scene=new THREE.Scene();
const sun=new THREE.DirectionalLight(0xffffff,1.5);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-0.0004;sun.shadow.normalBias=.002;sun.shadow.radius=4;
sun.layers.enable(2);scene.add(sun,sun.target);
/* piso para la vista rápida: solo recibe sombra (capa 2) */
const floor=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShadowMaterial({opacity:.28}));
floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;floor.layers.set(2);scene.add(floor);
/* piso para el trazado de rayos (capa 3, nunca se dibuja en la vista rápida) */
const floorPT=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9}));
floorPT.rotation.x=-Math.PI/2;floorPT.layers.set(3);floorPT.visible=false;scene.add(floorPT);
const pivot=new THREE.Group();scene.add(pivot);
const cam=new PhysicalCamera(35,1,.01,200);cam.layers.enable(2);cam.fStop=1e6;cam.apertureBlades=6;
const controls=new OrbitControls(cam,cv);controls.enableDamping=true;controls.autoRotateSpeed=2.5;
/* como en AutoCAD: rueda oprimida = mover el plano (arriba/abajo, izquierda/derecha); girar la rueda = zoom; clic izquierdo = orbitar */
controls.mouseButtons={LEFT:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.PAN};controls.screenSpacePanning=true;
cv.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault()});/* evita el autodesplazamiento del navegador con la rueda */

/* ---------- trazado de rayos (como KeyShot) ---------- */
let pt=null,live=false,ptDirty=true,compBg=null,cancelR=false;
const LIVE_MAX=1500;
try{
  if(!renderer.capabilities.isWebGL2||!renderer.extensions.has('EXT_color_buffer_float'))throw new Error('sin float');
  pt=new WebGLPathTracer(renderer);
  pt.renderDelay=0;pt.minSamples=1;pt.fadeDuration=0;pt.dynamicLowRes=false;pt.rasterizeScene=true;
  pt.bounces=6;pt.transmissiveBounces=8;pt.filterGlossyFactor=.5;pt.textureSize.set(1024,1024);
  pt.renderToCanvasCallback=(t,r,quad)=>{const ac=r.autoClear;r.autoClear=false;
    if(compBg)r.setClearColor(compBg,1);else r.setClearColor(0x000000,0);r.clear();
    if(floorMode==='sombra')shadowPass(pt.camera);
    quad.material.blending=THREE.NormalBlending;quad.render(r);
    r.setClearColor(0x000000,0);r.autoClear=ac};
}catch(e){pt=null;console.warn('Trazado de rayos no disponible',e)}
const ghost=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false});
/* pasada de sombra: el mueble se vuelve invisible pero sigue proyectando sombra sobre el piso */
function shadowPass(c){const bg=scene.background,saved=pieces.map(p=>p.mesh.material);scene.background=null;
  pieces.forEach(p=>p.mesh.material=ghost);const ev=[...edgeMeshes].map(e=>e.visible);setEdgesVisible(false);
  try{renderer.render(scene,c)}finally{pieces.forEach((p,i)=>p.mesh.material=saved[i]);scene.background=bg;[...edgeMeshes].forEach((e,i)=>e.visible=ev[i])}}
function ptPrepare(c){
  highlight(false);
  const fv=floor.visible,bg=scene.background,glossy=floorMode==='brillante';
  floorPT.visible=floorMode!=='ninguno';
  floorPT.material.matte=!glossy;
  floorPT.material.color.set(glossy?bgHex():'#ffffff');floorPT.material.roughness=glossy?.12:.9;
  floorPT.scale.setScalar(floor.scale.x*(glossy?8:1));
  floor.visible=false;sun.visible=false;
  scene.background=glossy?new THREE.Color(bgHex()):null;
  setEdgesVisible(false);
  try{pt.setScene(scene,c)}finally{floor.visible=fv;sun.visible=true;floorPT.visible=false;scene.background=bg;setEdgesVisible(!live)}
  ptDirty=false;
}
let redraw=true;
const dirty=()=>{ptDirty=true;redraw=true};

function ajustarVisor(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h||ocupado)return;redraw=true;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();if(pt){pt.updateCamera?.();pt.reset()}}
const ro=new ResizeObserver(ajustarVisor);ro.observe(view);ajustarVisor();
controls.addEventListener('change',()=>{redraw=true;cam.focusDistance=cam.position.distanceTo(controls.target);if(live&&pt&&!ptDirty)pt.updateCamera()});
let paused=false;
/* muestras por cuadro en modo Realista: sube mientras el cuadro tarde poco y baja si se pone lento, para que girar siga fluido */
let spf=1,lastT=performance.now();const SPF_MAX=GPU_STRONG?12:3;
const ritmo=new RitmoVista();
let ultimaLectura=0;
document.addEventListener('visibilitychange',()=>ritmo.registrar(0,false));
(function loop(){requestAnimationFrame(loop);const now=performance.now(),dt=now-lastT;lastT=now;
  if(paused){ritmo.registrar(0,false);return}
  controls.update();
  ritmo.registrar(now,!live&&redraw&&!document.hidden);
  if(now-ultimaLectura>500){
    ultimaLectura=now;
    if($('#gpuStats').parentElement.open)diagnostico();
  }
  if(live&&pt){
    try{if(ptDirty)ptPrepare(cam);
      if(!pt.isCompiling){if(dt<20&&spf<SPF_MAX)spf++;else if(dt>32&&spf>1)spf=Math.max(1,spf>>1)}
      for(let k=0;k<spf&&pt.samples<LIVE_MAX;k++)pt.renderSample();
      $('#ptInfo').textContent=pt.isCompiling?'Preparando trazado de rayos…':`Realista · ${Math.floor(pt.samples)} muestras${GPU_STRONG?' · '+GPU_NAME.replace(/^NVIDIA\s+/i,''):''}`}
    catch(e){console.error(e);setLive(false);toast('El trazado de rayos falló en este equipo; volví a la vista rápida')}}
  else if(redraw){try{renderer.render(scene,cam);redraw=false;renderErr=false}catch(e){if(!renderErr){renderErr=true;console.error(e);toast('Hubo un problema al dibujar el mueble; usa Deshacer o vuelve a cargar el modelo')}}}})();
var renderErr=false;
function setLive(on){
  if(on&&!pt){toast('Este equipo no soporta trazado de rayos en el navegador');return}
  live=on;$('#tReal').classList.toggle('on',on);$('#ptInfo').hidden=!on;setEdgesVisible(!on);
  if(on){ptDirty=true;pt.renderScale=1/renderer.getPixelRatio();pt.tiles.set(1,1);compBg=bgMode==='transparente'?null:new THREE.Color(bgHex());$('#ptInfo').textContent='Preparando trazado de rayos…'}
  highlight()}
$('#tReal').onclick=()=>setLive(!live);
function diagnostico(){
  const {geometries,textures}=renderer.info.memory;
  const ms=ritmo.promedio;
  const tiempo=ms===null?'Activa Girar en vista rápida para medir.':
    ms.toFixed(1)+' ms por cuadro en vista rápida ('+ritmo.intervalos.length+' intervalos).';
  $('#gpuStats').textContent=geometries+' geometrías · '+textures+' texturas · '+renderer.info.render.triangles.toLocaleString('es-CO')+' triángulos en el último cuadro. '+tiempo;
}
$('#gpuStats').parentElement.addEventListener('toggle',diagnostico);
$('#tabScene').addEventListener('click',diagnostico);
$('#gpuInfo').textContent=GPU_NAME?`Tarjeta de video en uso: ${GPU_NAME}${GPU_STRONG?' · alto rendimiento':/intel/i.test(GPU)?' · si tu equipo tiene una NVIDIA o AMD, en Windows ve a Configuración › Pantalla › Gráficos y pon tu navegador en «Alto rendimiento»':''}`:'';

/* ---------- iluminación HDRI ---------- */
const ENVS={};let envKey='estudio',envKeyDir=new V3(0,1,0),envI=1,envR=0;
Object.entries(PRESETS).forEach(([k,p])=>{ENVS[k]={n:p.n,tex:makeEnv(p)}});
function renderEnvs(){
  $('#envs').innerHTML=Object.entries(ENVS).map(([k,e])=>`<button type="button" class="env${k===envKey?' on':''}" data-env="${k}"><canvas width="160" height="80"></canvas>${esc(e.n)}</button>`).join('');
  $('#envs').querySelectorAll('[data-env]').forEach(b=>envPreview(ENVS[b.dataset.env].tex,b.querySelector('canvas')))}
let lastR=1;
function placeSun(){const r=lastR,k=envKeyDir.clone().applyEuler(new THREE.Euler(0,envR,0));
  sun.position.copy(k).multiplyScalar(r*4);sun.target.position.set(0,0,0);
  const sc=sun.shadow.camera;sc.left=sc.bottom=-r*2.4;sc.right=sc.top=r*2.4;sc.near=r*.5;sc.far=r*10;sc.updateProjectionMatrix()}
function applyEnv(){const e=ENVS[envKey];
  scene.environment=e.tex;scene.environmentIntensity=envI;scene.environmentRotation.set(0,envR,0);
  envKeyDir=e.key||(e.key=keyDir(e.tex));sun.intensity=1.1*envI;placeSun();dirty()}
$('#envs').onclick=e=>{const b=e.target.closest('[data-env]');if(!b)return;envKey=b.dataset.env;applyEnv();renderEnvs();saveScene()};
$('#envI').oninput=e=>{envI=+e.target.value/100;$('#envIOut').textContent=e.target.value+' %';scene.environmentIntensity=envI;sun.intensity=1.1*envI;dirty();saveScene()};
$('#envR').oninput=e=>{envR=+e.target.value*D2R;$('#envROut').textContent=e.target.value+'°';scene.environmentRotation.set(0,envR,0);placeSun();dirty();saveScene()};
$('#hdrFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)loadHDR(f,true)};
async function leerHDR(f){
  const url=URL.createObjectURL(f);
  try{
    const t=await new RGBELoader().setDataType(THREE.FloatType).loadAsync(url);
    if(!t.image?.width||!t.image?.height)throw new Error();
    t.mapping=THREE.EquirectangularReflectionMapping;
    return t;
  }catch{throw new Error('El archivo HDRI no es válido. Se conserva la escena actual.')}
  finally{URL.revokeObjectURL(url)}
}
function instalarHDR(f,tex){
  ENVS.hdr?.tex.dispose();
  archivoHDR=f;
  ENVS.hdr={n:f.name.replace(/\.hdr$/i,'').slice(0,28),tex};
  envKey='hdr';
}
async function loadHDR(f,keep){
  return exclusivo(async()=>{
    busy('Abriendo HDRI…');
    f=new File([await f.arrayBuffer()],f.name,{type:f.type});
    instalarHDR(f,await leerHDR(f));applyEnv();renderEnvs();cambio();toast('HDRI cargado');
    if(keep&&FS&&!(await FS.exists(jp(froot,'Iluminación HDRI',f.name)).catch(()=>true)))
      await writeBlob(jp(froot,'Iluminación HDRI',f.name),f).catch(()=>{});
  });
}

/* ---------- fondo, piso, imagen ---------- */
let bgMode='transparente',bgColor='#e9e6e1',floorMode='sombra';
const bgHex=()=>bgMode==='color'?bgColor:'#ffffff';
function applyBg(){scene.background=bgMode==='transparente'?null:new THREE.Color(bgHex());
  if(live)compBg=bgMode==='transparente'?null:new THREE.Color(bgHex());
  floor.visible=floorMode!=='ninguno';$('#tShadow').classList.toggle('on',floor.visible);markBg();dirty()}
function markBg(){const cur=bgMode==='transparente'?null:bgHex().toLowerCase();let name='';
  document.querySelectorAll('#bgPresets [data-col]').forEach(b=>{const on=b.dataset.col===cur;b.classList.toggle('on',on);if(on)name=b.title});
  $('#bgName').textContent=name?'Fondo: '+name:bgMode==='color'?'Fondo: color personalizado '+bgColor:'Fondos rápidos: toca uno para ponerlo detrás del mueble.'}
$('#bgPresets').onclick=e=>{const b=e.target.closest('[data-col]');if(!b)return;
  if(b.dataset.col==='#ffffff'){bgMode='blanco'}else{bgMode='color';bgColor=b.dataset.col;$('#bgCol').value=bgColor}
  $('#bgMode').value=bgMode;applyBg();saveScene()};
$('#bgPick').onclick=()=>{const c=$('#bgCol');if(c.showPicker)try{c.showPicker();return}catch(e){}c.click()};
$('#bgMode').onchange=e=>{bgMode=e.target.value;applyBg();saveScene()};
$('#bgCol').oninput=e=>{bgColor=e.target.value;if(bgMode!=='color'){bgMode='color';$('#bgMode').value='color'}applyBg();saveScene()};
$('#floorMode').onchange=e=>{floorMode=e.target.value;applyBg();saveScene()};
const TONES={neutral:THREE.NeutralToneMapping,agx:THREE.AgXToneMapping,aces:THREE.ACESFilmicToneMapping};
function applyTone(k){dirty();renderer.toneMapping=TONES[k]||THREE.NeutralToneMapping;scene.traverse(o=>{if(o.material)[].concat(o.material).forEach(m=>m.needsUpdate=true)});if(pt&&pt._quad)pt._quad.material.needsUpdate=true}
$('#tone').onchange=e=>{applyTone(e.target.value);saveScene()};
$('#expo').oninput=e=>{dirty();renderer.toneMappingExposure=Math.pow(2,+e.target.value);$('#expOut').textContent=(+e.target.value).toFixed(1).replace('.',',');saveScene()};

/* ---------- cámara ---------- */
const DIRS={frente:new V3(0,.12,1),tres:new V3(.85,.5,1.15),lateral:new V3(1,.12,0),superior:new V3(0,1,.0001)};
function setLens(mm){redraw=true;cam.filmGauge=36;cam.setFocalLength(mm);cam.updateProjectionMatrix();$('#lensOut').textContent=mm+' mm'}
$('#lens').oninput=e=>{const keep=cam.position.clone().sub(controls.target);setLens(+e.target.value);frame(keep);saveScene()};
$('#views').onclick=e=>{const b=e.target.closest('[data-v]');if(b)frame(DIRS[b.dataset.v])};
function applyDof(){dirty();const on=$('#dof').checked;$('#fstopBox').hidden=!on;cam.fStop=on?+$('#fstop').value:1e6;cam.focusDistance=cam.position.distanceTo(controls.target);if(pt&&live)pt.updateCamera()}
$('#dof').onchange=applyDof;$('#fstop').onchange=applyDof;
let cams=lsGet('lince-estudio-camaras')||[];
function renderCams(){$('#cams').innerHTML=cams.map((c,i)=>`<div class="cam"><button type="button" class="btn" data-cam="${i}">${esc(c.n)} · ${c.mm} mm</button><button type="button" class="btn" data-cdel="${i}" aria-label="Borrar ${esc(c.n)}">×</button></div>`).join('')||'<p class="note" style="margin:0">Ubica el mueble como quieras y guarda la vista para repetir la misma toma en cada render.</p>'}
$('#camSave').onclick=()=>{cams.push({n:'Vista '+(cams.length+1),p:cam.position.toArray(),t:controls.target.toArray(),mm:+$('#lens').value});lsSet('lince-estudio-camaras',cams);renderCams();toast('Vista guardada')};
$('#cams').onclick=e=>{const d=e.target.closest('[data-cdel]');if(d){cams.splice(+d.dataset.cdel,1);cams.forEach((c,i)=>c.n='Vista '+(i+1));lsSet('lince-estudio-camaras',cams);renderCams();return}
  const b=e.target.closest('[data-cam]');if(!b)return;const c=cams[+b.dataset.cam];$('#lens').value=c.mm;setLens(c.mm);cam.position.fromArray(c.p);controls.target.fromArray(c.t);controls.update()};
function camFrom(c){const k=cam.clone();k.filmGauge=36;k.setFocalLength(c.mm);k.position.fromArray(c.p);k.lookAt(new V3().fromArray(c.t));k.focusDistance=k.position.distanceTo(new V3().fromArray(c.t));k.updateMatrixWorld();return k}

/* ---------- materiales ---------- */
let filt='todos';
let userMats=[],localMats=[],catMats=[];
let vinculados=[],urlsProyecto=[];
const allMats=()=>{
  const disponibles=new Map();
  for(const m of [...localMats,...userMats,...catMats,...SAMPLES,...vinculados])disponibles.set(m.id,m);
  return [...disponibles.values()].filter(m=>!['polvo_9005','polvo_7040'].includes(m.id)||vinculados.includes(m));
};
const matById=id=>vinculados.find(m=>m.id===id)||localMats.find(m=>m.id===id)||userMats.find(m=>m.id===id)||catMats.find(m=>m.id===id)||SAMPLES.find(m=>m.id===id);
const texCache=Object.create(null);
function texFor(m){
  if(!m.canvas&&!m.src)return null;
  if(texCache[m.id])return texCache[m.id];
  limitarCache(texCache,pieces);
  const t=m.canvas?new THREE.CanvasTexture(m.canvas):loadTex(m.src,()=>toast('No se pudo cargar la textura de '+m.nombre));
  t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();
  if(m.canvas)renderer.initTexture(t);
  return texCache[m.id]=t}
/* las fotos se decodifican fuera del hilo principal (ImageBitmap) y se suben a la tarjeta de video apenas llegan,
   así aplicar un material nuevo no congela el programa */
const ibl=new THREE.ImageBitmapLoader().setOptions({imageOrientation:'flipY',premultiplyAlpha:'none'});
const texturasPendientes=new WeakMap();
function loadTex(src,onErr){const t=new THREE.Texture();t.flipY=false;
  let listo;
  texturasPendientes.set(t,new Promise(resolve=>{listo=resolve}));
  ibl.load(src,bm=>{listo(true);if(t.userData.descartada){bm.close();return}t.image=bm;t.needsUpdate=true;try{renderer.initTexture(t)}catch(e){}dirty()},undefined,err=>{listo(false);onErr(err)});return t}
async function esperarTexturas(){
  const espera=new Set();
  for(const p of pieces)for(const mat of matsOf(p.mesh)){
    for(const recurso of Object.values(mat)){
      const trabajo=texturasPendientes.get(recurso);
      if(trabajo)espera.add(trabajo);
    }
  }
  if(!espera.size)return;
  busy('Comprobando texturas…');
  if((await Promise.all(espera)).includes(false))
    throw new Error('Faltan texturas. Revisa la biblioteca antes de exportar.');
}
/* mapas PBR (como los materiales de KeyShot): normal, rugosidad, metal, oclusión, opacidad */
const MAPK={color:'Color',normal:'Normal',rough:'Rugosidad',metal:'Metal',ao:'Oclusión',alpha:'Opacidad'};
function mapTex(m,k){const src=m.maps?.[k];if(!src)return null;const key=m.id+':'+k;if(texCache[key])return texCache[key];
  limitarCache(texCache,pieces);
  const t=loadTex(src,()=>toast('No se pudo cargar el mapa '+MAPK[k]+' de '+m.nombre));
  t.colorSpace=THREE.NoColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return texCache[key]=t}
const roughOf=m=>m.rough??(m.maps?.rough?1:(FIN[m.acabado]||FIN.mate).r);
function makeMat(m){const map=texFor(m),f=FIN[m.acabado]||FIN.mate;
  const o={name:m.nombre,map,roughness:roughOf(m),metalness:m.id?.startsWith('polvo_')?0:f.m};
  const nm=mapTex(m,'normal'),rm=mapTex(m,'rough'),mm=mapTex(m,'metal'),ao=mapTex(m,'ao'),al=mapTex(m,'alpha');
  if(nm){o.normalMap=nm;o.normalScale=new THREE.Vector2(1,m.dx?-1:1)}
  if(rm)o.roughnessMap=rm;
  if(mm){o.metalnessMap=mm;o.metalness=1}
  if(ao){o.aoMap=ao;o.aoMapIntensity=1}
  if(al){o.alphaMap=al;o.alphaTest=.5;o.side=THREE.DoubleSide}
  /* vidrio sólido como el de KeyShot: refracta, y la luz que recorre el espesor se tiñe; por eso el canto se ve verde y oscuro */
  if(m.acabado==='vidrio'){const att=m.att||m.color||'#7fc8ae',dist=m.dist??((m.op??.3)<=.3?.2:(m.op??.3)<.6?.035:.012);
    return new THREE.MeshPhysicalMaterial({name:m.nombre,color:'#ffffff',metalness:0,roughness:m.rough??0,transmission:1,ior:1.52,thickness:.01,
      attenuationColor:att,attenuationDistance:dist,specularIntensity:1,envMapIntensity:1.2,side:THREE.FrontSide,userData:{glass:{att,dist}}})}
  return new THREE.MeshStandardMaterial({...o,color:map?0xffffff:(m.color||'#cccccc')})}
let isChair=false;
function detectChair(ejemplo){
  isChair=identificarSilla(pieces,$('#pname').value,ejemplo);
  filt=isChair&&pieces.every(p=>p.chair)?'tapiz':'todos';
  $('#libQ').value='';
  updChair();renderLib();
}
function updChair(){
  const tap=grupoSilla(pieces,true).length, est=grupoSilla(pieces,false).length;
  $('#chairBox').hidden=!isChair;
  $('#isChair').hidden=isChair;
  $('#chairTxt').textContent=est+tap
    ? 'Silla · '+tap+' de tapizado y '+est+' de estructura'+(est+tap<pieces.length?' · '+(pieces.length-est-tap)+' fuera del grupo':'')
    : 'Selecciona las piezas de la silla y define su grupo.';
  $('#selTap').disabled=!tap;
  $('#selEst').disabled=!est;
}
const thumbOf=m=>m.thumb||m.src||'';

/* ---------- modelo y piezas ---------- */
const UNIT={m:1,cm:.01,mm:.001,in:.0254};
let byLayer=false,activeMat=null;
let root=null,pieces=[],sel=new Set(),size=new V3(1,1,1);
const hist=new Historial();
const matsOf=o=>[].concat(o.material);
function prepararPiezas(obj){
  const nuevas=[];
  const seen=Object.create(null);let n=0;
  obj.traverse(o=>{if(!o.isMesh)return;n++;
    let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
    if(!g.attributes.normal)g.computeVertexNormals();
    if(g.attributes.uv)g.setAttribute('uv0',g.attributes.uv.clone());
    o.geometry=g;o.castShadow=o.receiveShadow=true;
    const orig=o.material;o.material=Array.isArray(orig)?orig.map(m=>m.clone()):orig.clone();
    let nm=(o.name||o.parent?.name||'').replace(/_/g,' ').trim()||'Pieza '+n;
    if(seen[nm])nm+=' '+(++seen[nm]);else seen[nm]=1;
    const om=Array.isArray(orig)?orig[0]:orig,hex=om?.color?'#'+om.color.getHexString():'#cccccc';
    let lk=(om?.name||'').trim();if(!lk||/^(material|default|lambert|phong|standard)\b/i.test(lk))lk='Color '+hex;
    nuevas.push({mesh:o,name:nm,key:JSON.stringify([nm,lk,n]),mat:null,rot:0,ajustes:{},orig,layer:lk,lcol:hex})});

  return nuevas;
}
function setModel(obj,name,ext='demo',esperadas=null){
  const nuevas=prepararPiezas(obj);
  if(!nuevas.length)throw new Error('El modelo no contiene piezas visibles');
  if(esperadas&&(nuevas.length!==esperadas.length||nuevas.some((p,i)=>p.key!==esperadas[i].key)))
    throw new Error('Las piezas del proyecto no coinciden con el modelo original.');

  if(root){clearOutline();pivot.remove(root);liberarModelo(root,pieces,edgeMeshes,texCache)}
  ritmo.reiniciar();
  invalidarQR();$('#arUrl').value='';
  controls.autoRotate=false;$('#tSpin').classList.remove('on');activeMat=null;

  pivot.rotation.set(0,0,0);root=new THREE.Group();root.add(obj);pivot.add(root);
  sel.clear();hist.limpiar();pieces=nuevas;
  const nl=new Set(pieces.map(p=>p.layer)).size;byLayer=nl>1&&nl<pieces.length;
  if(name)$('#pname').value=name;
  obj.updateMatrixWorld(true);
  const s=new THREE.Box3().setFromObject(obj).getSize(new V3()),mx=Math.max(s.x,s.y,s.z);
  $('#units').value=unidadInicial(ext,mx);
  applyUnits(true);detectChair(ext==='demo'&&name==='Silla operativa');renderPieces();updUndo();showAdj();dirty();
  setTimeout(prewarm,1200);
}
/* compila por adelantado los tipos de material (color, textura, textura con relieve, metal, vidrio) para que
   la primera vez que se aplica uno no se congele la imagen mientras la tarjeta prepara su programa de dibujo */
let warmKey='';
async function prewarm(){
  if(ocupado||!renderer.compileAsync)return;const key=(scene.environment?'e':'')+renderer.toneMapping;if(warmKey===key)return;warmKey=key;
  const tx=new THREE.DataTexture(new Uint8Array([200,200,200,255]),1,1);tx.colorSpace=THREE.SRGBColorSpace;tx.needsUpdate=true;
  const g=new THREE.BoxGeometry(.001,.001,.001),grp=new THREE.Group();
  [makeMat({nombre:'c',acabado:'semi',color:'#888888'}),makeMat({nombre:'m',acabado:'cromo',color:'#cccccc'}),
   new THREE.MeshStandardMaterial({map:tx,roughness:.5}),new THREE.MeshStandardMaterial({map:tx,normalMap:tx,roughnessMap:tx}),
   makeMat({nombre:'v',acabado:'vidrio',color:'#7fc8ae'})]
   .forEach(m=>{const me=new THREE.Mesh(g,m);me.castShadow=me.receiveShadow=true;me.position.y=-50;grp.add(me)});
  pivot.add(grp);try{await renderer.compileAsync(scene,cam)}catch(e){}finally{pivot.remove(grp);grp.children.forEach(m=>m.material.dispose());g.dispose();tx.dispose()}}
function applyUnits(fresh){
  if(!root)return;root.scale.setScalar(UNIT[$('#units').value]);root.position.set(0,0,0);root.updateMatrixWorld(true);
  const b=new THREE.Box3().setFromObject(root),c=b.getCenter(new V3());
  root.position.set(-c.x,-b.min.y,-c.z);root.updateMatrixWorld(true);
  size=b.getSize(new V3());
  $('#dims').textContent=`Medidas: ${Math.round(size.x*100)} × ${Math.round(size.z*100)} × ${Math.round(size.y*100)} cm (ancho × fondo × alto) · ${pieces.length} piezas`;
  pieces.forEach(p=>{if(p.mat){applyUV(p);glassEdges(p)}});frame(fresh===true?null:undefined);dirty();
}
function frame(dir){
  redraw=true;
  const r=Math.max(size.length()/2,.05),t=new V3(0,size.y/2,0);lastR=r;
  if(!dir){const cur=cam.position.clone().sub(controls.target);dir=dir===null||cur.lengthSq()<1e-8?DIRS.tres:cur}
  dir=dir.clone().normalize();
  const vf=cam.fov*D2R,hf=2*Math.atan(Math.tan(vf/2)*cam.aspect),d=r/Math.sin(Math.min(vf,hf)/2)*1.02;
  cam.position.copy(t).addScaledVector(dir,d);cam.near=d/100;cam.far=d*20;cam.updateProjectionMatrix();
  controls.target.copy(t);controls.update();cam.focusDistance=d;
  floor.scale.setScalar(r*8);placeSun();
  if(pt&&live&&!ptDirty)pt.updateCamera();
}
function applyUV(p){
  const m=materialActual(p,matById(p.mat)),g=p.mesh.geometry,map=m&&texFor(m);dirty();
  const transformar=transformarVeta(p.ajustes,p.rot);
  if(!$('#autouv').checked&&g.attributes.uv0){
    const base=g.attributes.uv0,datos=new Float32Array(base.count*2);
    for(let i=0;i<base.count;i++)transformar(datos,i*2,base.getX(i),base.getY(i),1,1);
    g.setAttribute('uv',new THREE.BufferAttribute(datos,2));return;
  }
  pivot.updateMatrixWorld(true);
  const M=new THREE.Matrix4().copy(pivot.matrixWorld).invert().multiply(p.mesh.matrixWorld);
  const pos=g.attributes.position,uv=new Float32Array(pos.count*2);
  const W=(m?.ancho||60)/100,H=(m?.alto||60)/100,P=[new V3(),new V3(),new V3()],e1=new V3(),e2=new V3(),n=new V3();
  for(let i=0;i+2<pos.count;i+=3){
    for(let k=0;k<3;k++)P[k].fromBufferAttribute(pos,i+k).applyMatrix4(M);
    n.crossVectors(e1.subVectors(P[1],P[0]),e2.subVectors(P[2],P[0]));
    const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z);
    for(let k=0;k<3;k++){let u,v;const q=P[k];
      if(ax>=ay&&ax>=az){u=q.z;v=q.y}else if(ay>=az){u=q.x;v=q.z}else{u=q.x;v=q.y}
      transformar(uv,(i+k)*2,u,v,W,H)}}
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  if(map)map.repeat.set(1,1);
}
const lineas=new Map();
const borde=new THREE.LineBasicMaterial({color:0xe94b2c,toneMapped:false,transparent:true,opacity:.95});
function clearOutline(){
  for(const l of lineas.values()){l.removeFromParent();l.geometry.dispose()}
  lineas.clear();
}
function highlight(on=true){
  for(const [p,l] of lineas){
    if(!sel.has(p)){l.removeFromParent();l.geometry.dispose();lineas.delete(p)}
    else l.visible=on&&!live;
  }
  if(on&&!live)for(const p of sel){
    if(lineas.has(p))continue;
    const l=new THREE.LineSegments(new THREE.EdgesGeometry(p.mesh.geometry,35),borde);
    l.userData.contorno=true;l.raycast=()=>{};l.renderOrder=5;
    p.mesh.add(l);lineas.set(p,l);
  }
  redraw=true;
}
function syncSelection(){
  const ids=new Set([...sel].map(p=>p.mat));
  activeMat=ids.size===1?[...ids][0]:null;
  $('#adjScope').value='selection';
  highlight();renderPieces();showAdj();renderLib();
}
const snap=()=>({piezas:pieces.map(estadoPieza),silla:isChair,seleccion:[...sel].map(p=>p.key)});
function pushHist(accion='cambiar material'){hist.guardar({...snap(),accion});updUndo();cambio()}
function updUndo(){
  $('#tUndo').disabled=!hist.antes.length;
  $('#tRedo').disabled=!hist.despues.length;
  $('#tUndo').title='Deshacer · '+(hist.antes.at(-1)?.accion||'sin ediciones')+' (Ctrl + Z)';
  $('#tRedo').title='Rehacer · '+(hist.despues.at(-1)?.accion||'sin ediciones')+' (Ctrl + Y)';
}
function restaurarEdicion(h){
  const elegidas=new Set(h.seleccion);
  sel.clear();isChair=h.silla;
  pieces.forEach((p,i)=>{
    const reg=h.piezas[i];
    p.chair=reg.chair;p.tapiz=reg.tapiz;
    if(elegidas.has(p.key))sel.add(p);
    if(p.mat!==reg.mat||p.rot!==reg.rot||JSON.stringify(p.ajustes)!==JSON.stringify(reg.ajustes)){
      setPiece(p,reg.mat,reg.rot,reg.ajustes);
    }
  });
  updChair();syncSelection();updUndo();
}
function moverHistorial(rehacer){
  const accion=(rehacer?hist.despues:hist.antes).at(-1)?.accion;
  const h=hist.mover({...snap(),accion},rehacer);
  if(h){restaurarEdicion(h);cambio()}
}
/* cantos del vidrio para la vista rápida: una franja de color en las caras delgadas del panel */
const edgeMeshes=new Set();
function setEdgesVisible(v){edgeMeshes.forEach(e=>e.visible=v)}
function glassEdges(p){
  p.mesh.children.filter(c=>c.userData.glassEdge).forEach(c=>{p.mesh.remove(c);c.geometry.dispose();c.material.dispose();edgeMeshes.delete(c)});
  const mat=p.mesh.material,gl=mat?.userData?.glass;p.mesh.castShadow=!gl;if(!gl)return;
  const g=p.mesh.geometry,pos=g.attributes.position,n=pos.count;p.mesh.updateMatrixWorld(true);
  const W=p.mesh.matrixWorld,nm=new THREE.Matrix3().getNormalMatrix(W),a=new V3(),b=new V3(),c=new V3(),e1=new V3(),e2=new V3(),N=new V3();
  const tri=[];let seed=null,best=0;
  for(let i=0;i+2<n;i+=3){a.fromBufferAttribute(pos,i).applyMatrix4(W);b.fromBufferAttribute(pos,i+1).applyMatrix4(W);c.fromBufferAttribute(pos,i+2).applyMatrix4(W);
    N.crossVectors(e1.subVectors(b,a),e2.subVectors(c,a));const ar=N.length();if(ar<1e-14){tri.push(null);continue}
    const t=N.divideScalar(ar).clone();tri.push(t);if(ar>best){best=ar;seed=t}}
  if(!seed)return;
  let mn=1e9,mx=-1e9;for(let i=0;i<n;i++){const d=a.fromBufferAttribute(pos,i).applyMatrix4(W).dot(seed);if(d<mn)mn=d;if(d>mx)mx=d}
  mat.thickness=Math.min(.05,Math.max(.003,mx-mn));
  const keep=[];tri.forEach((t,k)=>{if(t&&Math.abs(t.dot(seed))<.35)keep.push(k)});if(!keep.length)return;
  const ep=new Float32Array(keep.length*9);keep.forEach((k,j)=>{for(let q=0;q<3;q++){ep[j*9+q*3]=pos.getX(k*3+q);ep[j*9+q*3+1]=pos.getY(k*3+q);ep[j*9+q*3+2]=pos.getZ(k*3+q)}});
  const eg=new THREE.BufferGeometry();eg.setAttribute('position',new THREE.BufferAttribute(ep,3));eg.computeVertexNormals();
  const col=new THREE.Color(gl.att).multiplyScalar(gl.dist<.05?.35:.6);
  const em=new THREE.Mesh(eg,new THREE.MeshStandardMaterial({color:col,roughness:.08,metalness:0,transparent:true,opacity:.92,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  em.userData.glassEdge=true;em.castShadow=em.receiveShadow=false;em.raycast=()=>{};em.visible=!live;p.mesh.add(em);edgeMeshes.add(em)}
function setPiece(p,id,rot,ajustes={}){
  for(const m of matsOf(p.mesh))m.dispose();
  p.mat=id;p.rot=rot;p.ajustes={...ajustes};
  const m=id&&materialActual(p,matById(id));dirty();
  if(m){p.mesh.material=makeMat(m);applyUV(p);glassEdges(p)}
  else{p.mat=null;p.mesh.material=Array.isArray(p.orig)?p.orig.map(x=>x.clone()):p.orig.clone();if(p.mesh.geometry.attributes.uv0)p.mesh.geometry.setAttribute('uv',p.mesh.geometry.attributes.uv0.clone());glassEdges(p)}
}
function assign(id){
  activeMat=id;showAdj();renderLib();
  if(!sel.size){toast('Toca una pieza o capa del mueble para aplicar este material');return}
  pushHist();sel.forEach(p=>setPiece(p,id,p.rot));syncSelection();
  toast(`${matById(id).nombre} aplicado a ${sel.size} pieza${sel.size>1?'s':''}`);
}
const layersOf=()=>{const L=[];pieces.forEach(p=>{let l=L.find(x=>x.key===p.layer);if(!l)L.push(l={key:p.layer,col:p.lcol,ps:[]});l.ps.push(p)});return L};
function renderPieces(){
  $('#vLay').classList.toggle('on',byLayer);$('#vPie').classList.toggle('on',!byLayer);
  if(byLayer){$('#pieces').innerHTML=layersOf().map((l,i)=>{const ids=[...new Set(l.ps.map(p=>p.mat))],m=ids.length===1&&ids[0]&&matById(ids[0]),th=m?thumbOf(m):'';
    const bg=th?`background-image:url('${esc(th)}')`:`background:${esc(m?m.color:l.col)}`,on=l.ps.every(p=>sel.has(p));
    return `<button type="button" class="pc${on?' sel':''}" data-l="${i}"><i style="${bg}"></i><span>${esc(l.key)} <em>· ${l.ps.length}</em></span><small>${m?esc(m.nombre):ids.length>1?'Varios':'Original'}</small></button>`}).join('')}
  else $('#pieces').innerHTML=pieces.map((p,i)=>{const m=p.mat&&matById(p.mat),th=m?thumbOf(m):'';
    const bg=th?`background-image:url('${esc(th)}')`:m?`background:${esc(m.color)}`:'';
    return `<button type="button" class="pc${sel.has(p)?' sel':''}" data-i="${i}"><i style="${bg}"></i><span>${esc(p.name)}</span><small>${m?esc(m.nombre)+((p.ajustes.angulo??p.rot*90)?' ↻':''):'Original'}</small></button>`}).join('');
  const s=[...sel];
  $('#chip').innerHTML=s.length?`<b>${s.length===1?esc(s[0].name):s.length+' piezas'}</b> seleccionada${s.length>1?'s':''} · elige un material`:'Toca una pieza del mueble para seleccionarla';
}
$('#pieces').onclick=e=>{const b=e.target.closest('.pc');if(!b)return;
  if(b.dataset.l!==undefined){const ps=layersOf()[b.dataset.l].ps,on=ps.every(p=>sel.has(p));ps.forEach(p=>on?sel.delete(p):sel.add(p))}
  else{const p=pieces[b.dataset.i];sel.has(p)?sel.delete(p):sel.add(p)}
  syncSelection()};
$('#vLay').onclick=()=>{byLayer=true;renderPieces()};
$('#vPie').onclick=()=>{byLayer=false;renderPieces()};
$('#pAll').onclick=()=>{sel=new Set(pieces);syncSelection()};
$('#pNone').onclick=()=>{sel.clear();syncSelection()};
$('#pRot').onclick=()=>girarVeta(90,[...sel]);
$('#pClear').onclick=()=>{if(!sel.size)return toast('Selecciona una pieza');pushHist('quitar material');sel.forEach(p=>setPiece(p,null,0));syncSelection()};
$('#tUndo').onclick=()=>{clearTimeout(tt);$('#toast').hidden=true;moverHistorial(false)};
$('#tRedo').onclick=()=>moverHistorial(true);
$('#autouv').onchange=()=>pieces.forEach(p=>p.mat&&applyUV(p));
$('#units').onchange=()=>applyUnits();
$('#tFit').onclick=()=>frame();
$('#tSpin').onclick=e=>{controls.autoRotate=!controls.autoRotate;e.currentTarget.classList.toggle('on',controls.autoRotate)};
$('#tShadow').onclick=()=>{floorMode=floor.visible?'ninguno':'sombra';$('#floorMode').value=floorMode;applyBg();saveScene()};

/* selección con clic en el visor */
const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();let down=null,puntoVeta=null;
cv.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY]);
cv.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
  const r=cv.getBoundingClientRect();ptr.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
  ray.setFromCamera(ptr,cam);const hit=ray.intersectObjects(pieces.map(p=>p.mesh),false)[0];
  const p=hit&&pieces.find(q=>q.mesh===hit.object);
  puntoVeta=p?{p,punto:hit.point.clone()}:null;
  const grp=p?(byLayer?pieces.filter(q=>q.layer===p.layer):[p]):[];
  if(!p)sel.clear();else if(e.shiftKey||e.ctrlKey||e.metaKey){const on=grp.every(q=>sel.has(q));grp.forEach(q=>on?sel.delete(q):sel.add(q))}else sel=new Set(grp);
  syncSelection()});

/* arrastrar una muestra de la biblioteca hasta una capa (en el visor o en la lista): vista previa en vivo y se aplica al soltar */
const dnd={id:null,x0:0,y0:0,on:false,ghost:null,prevMat:null,grp:[],saved:new Map(),raf:0,lx:0,ly:0,justDropped:false};
function dndTarget(x,y){
  const el=document.elementFromPoint(x,y);if(!el)return null;
  const pc=el.closest('#pieces .pc');
  if(pc){if(pc.dataset.l!==undefined){const l=layersOf()[pc.dataset.l];return l?{grp:l.ps,label:'capa '+l.key}:null}
    const p=pieces[pc.dataset.i];return p?{grp:[p],label:p.name}:null}
  if(el!==cv)return null;
  const r=cv.getBoundingClientRect();ptr.set((x-r.left)/r.width*2-1,-(y-r.top)/r.height*2+1);
  ray.setFromCamera(ptr,cam);const hit=ray.intersectObjects(pieces.map(p=>p.mesh),false)[0];
  const p=hit&&pieces.find(q=>q.mesh===hit.object);if(!p)return null;
  return byLayer?{grp:pieces.filter(q=>q.layer===p.layer),label:'capa '+p.layer}:{grp:[p],label:p.name}}
function dndRestore(){dnd.saved.forEach((s,p)=>{p.mesh.material=s.material;p.mat=s.mat;
  /* piezas que no traían coordenadas de textura: se quita la que puso la vista previa, nunca se deja un atributo vacío */
  const g=p.mesh.geometry;if(s.uv)g.setAttribute('uv',s.uv);else g.deleteAttribute('uv')});dnd.saved.clear();dnd.grp=[];dirty()}
function dndPreview(t){
  if(t&&dnd.grp.length===t.grp.length&&t.grp.every(p=>dnd.grp.includes(p)))return;
  dndRestore();
  const pc=document.querySelectorAll('#pieces .pc.drop-on');pc.forEach(b=>b.classList.remove('drop-on'));
  if(!t){$('#chip').innerHTML=`Arrastra <b>${esc(matById(dnd.id).nombre)}</b> sobre una capa del mueble`;return}
  if(!dnd.prevMat)dnd.prevMat=makeMat(matById(dnd.id));
  t.grp.forEach(p=>{dnd.saved.set(p,{material:p.mesh.material,mat:p.mat,uv:p.mesh.geometry.attributes.uv});p.mat=dnd.id;p.mesh.material=dnd.prevMat;applyUV(p)});
  dnd.grp=t.grp;dirty();
  if(byLayer){const i=layersOf().findIndex(l=>l.ps.includes(t.grp[0]));document.querySelector(`#pieces .pc[data-l="${i}"]`)?.classList.add('drop-on')}
  else document.querySelector(`#pieces .pc[data-i="${pieces.indexOf(t.grp[0])}"]`)?.classList.add('drop-on');
  $('#chip').innerHTML=`Suelta para poner <b>${esc(matById(dnd.id).nombre)}</b> en ${esc(t.label)}${t.grp.length>1?' · '+t.grp.length+' piezas':''}`}
function dndEnd(apply){
  cancelAnimationFrame(dnd.raf);const id=dnd.id,grp=dnd.grp.slice();
  dndRestore();dnd.ghost?.remove();dnd.ghost=null;document.body.classList.remove('dragging');
  document.querySelectorAll('#pieces .pc.drop-on').forEach(b=>b.classList.remove('drop-on'));
  dnd.prevMat?.dispose?.();dnd.prevMat=null;dnd.id=null;dnd.on=false;
  if(apply&&grp.length){pushHist();grp.forEach(p=>setPiece(p,id,p.rot));sel=new Set(grp);syncSelection();
    toast(`${matById(id).nombre} aplicado a ${grp.length} pieza${grp.length>1?'s':''}`)}
  highlight();renderPieces()}
$('#lib').addEventListener('pointerdown',e=>{
  if(e.button!==0||e.pointerType!=='mouse'||e.target.closest('[data-del]'))return;
  const s=e.target.closest('.sw');if(!s||!pieces.length)return;
  Object.assign(dnd,{id:s.dataset.id,x0:e.clientX,y0:e.clientY,on:false});down=null;e.preventDefault();
  const m=matById(s.dataset.id);if(m)texFor(m)});
/* la foto de la textura se empieza a cargar al pasar el mouse, para que la vista previa no salga negra */
$('#lib').addEventListener('pointerover',e=>{const s=e.target.closest('.sw'),m=s&&matById(s.dataset.id);if(m)texFor(m)});
window.addEventListener('pointermove',e=>{
  if(!dnd.id)return;
  if(!dnd.on){if(Math.hypot(e.clientX-dnd.x0,e.clientY-dnd.y0)<6)return;
    dnd.on=true;highlight(false);document.body.classList.add('dragging');
    const m=matById(dnd.id),th=thumbOf(m),g=document.createElement('div');g.className='dnd-ghost';
    g.style.background=th?`center/cover url('${th.replace(/'/g,"%27")}')`:m.color;g.innerHTML=`<span>${esc(m.nombre)}</span>`;document.body.append(g);dnd.ghost=g}
  dnd.ghost.style.transform=`translate(${e.clientX+14}px,${e.clientY+14}px)`;
  dnd.lx=e.clientX;dnd.ly=e.clientY;cancelAnimationFrame(dnd.raf);dnd.raf=requestAnimationFrame(()=>dndPreview(dndTarget(dnd.lx,dnd.ly)))});
window.addEventListener('pointerup',e=>{
  if(!dnd.id)return;
  if(!dnd.on){dnd.id=null;return}
  dnd.justDropped=true;setTimeout(()=>dnd.justDropped=false,0);
  dndPreview(dndTarget(e.clientX,e.clientY));dndEnd(true)});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&dnd.on)dndEnd(false)});
window.addEventListener('blur',()=>{if(dnd.on)dndEnd(false)});

/* ---------- biblioteca ---------- */
let DB=null,ASSETS=null,DL=null,armed=null;
function renderLib(){
  $('#cats').innerHTML=[['todos','Todos'],...Object.entries(CATS)].map(([k,l])=>`<button type="button" class="btn${filt===k?' on':''}" data-c="${k}">${l}</button>`).join('');
  const raw=$('#libQ').value.trim(),q=raw?slug(raw):'';
  const L=allMats().filter(m=>(filt==='todos'||(m.cat||'madera')===filt)&&(!q||slug(m.nombre+' '+(m.ref||'')).includes(q.replace(/^ral(\d{4})$/, 'ral-$1'))));
  $('#libNone').hidden=L.length>0;
  $('#lib').innerHTML=L.map(m=>{const th=thumbOf(m);
    const bg=th?`background-image:url('${esc(th)}')`:`background:${esc(m.color)}`;
    const own=!m.muestra&&!m.catalogo;
    return `<div class="muestra"><button type="button" class="sw${activeMat===m.id?' act':''}" tabindex="0" data-id="${esc(m.id)}" title="Aplicar ${esc(m.nombre)}"><span class="th" style="${bg}"></span>${m.muestra?'<span class="tag">Muestra</span>':''}<span class="tx"><b>${esc(m.nombre)}</b><span>${m.id.startsWith('polvo_')?esc(m.ref)+' · '+esc(m.textura||'Mate fino'):m.muestra?'':esc(m.ref||'')+' · '}${m.id.startsWith('polvo_')?'':m.ancho&&(m.src||m.canvas)?`${m.ancho}×${m.alto} cm`:FIN[m.acabado]?.l||''}</span></span></button>${own?`<button type="button" class="del${armed===m.id?' warn':''}" data-del="${esc(m.id)}">${armed===m.id?'¿Eliminar?':'×'}</button>`:''}</div>`}).join('');
}
$('#lib').onclick=async e=>{
  const d=e.target.closest('[data-del]');
  if(d){e.stopPropagation();const id=d.dataset.del;
    if(pieces.some(p=>p.mat===id)||[...hist.antes,...hist.despues].some(h=>h.piezas.some(p=>p.mat===id)))
      return toast('Material en uso en este proyecto o en el historial');
    if(armed!==id){armed=id;renderLib();setTimeout(()=>{if(armed===id){armed=null;renderLib()}},3000);return}
    armed=null;const m=matById(id);
    try{if(m.docId&&DB){await DB.doc('materiales/'+m.docId).delete();if(ASSETS)for(const a of [m.img,...Object.values(m.mapIds||{})])if(a)await ASSETS.delete(a).catch(()=>{})}
      else {localMats=localMats.filter(x=>x.id!==id);cambio()}
      if(activeMat===id){activeMat=null;showAdj()}toast('Material eliminado')}catch(err){toast('No se pudo eliminar el material')}
    renderLib();return}
  if(dnd.justDropped)return;
  const s=e.target.closest('.sw');if(s)assign(s.dataset.id)};
function materialPanel(){
  const base=activeMat&&matById(activeMat);
  return materialActual([...sel].find(p=>p.mat===activeMat),base);
}
function objetivoAjuste(){
  return activeMat?afectados(pieces,sel,activeMat,$('#adjScope').value):[];
}
function showAdj(){
  mostrarVeta();
  const m=materialPanel(),ctl=$('#adjCtl'),n=objetivoAjuste().length;
  $('#adjScope').disabled=!m;
  $('#adjScopeInfo').textContent=!m?'':n?'Afecta a '+n+' pieza'+(n===1?'':'s')+' del proyecto':'Selecciona piezas con este material';
  $('#gloss').disabled=!n;
  ctl.querySelectorAll('input').forEach(el=>el.disabled=!n||!(m?.src||m?.canvas));

  if(!m){$('#adjName').textContent=new Set([...sel].map(p=>p.mat)).size>1?'Varios materiales':'Elige un material';$('#adjInfo').textContent='Toca una muestra para ajustar su tamaño y brillo';ctl.setAttribute('aria-disabled','true');$('#glossBox').setAttribute('aria-disabled','true');$('#adjTh').style.background='';$('#adjMaps').innerHTML='';$('#matExp').disabled=true;return}
  const th=thumbOf(m);$('#adjTh').style.background=th?`center/cover url('${th.replace(/'/g,"%27")}')`:m.color;
  $('#adjName').textContent=m.nombre;const tex=!!(m.src||m.canvas);
  $('#adjInfo').textContent=m.id.startsWith('polvo_')?m.ref+' · '+(m.textura||'Mate fino')+' · Tono aproximado':tex?`${m.ref?m.ref+' · ':''}${FIN[m.acabado]?.l||''}`:`${FIN[m.acabado]?.l||''} · color sólido, sin veta`;
  ctl.setAttribute('aria-disabled',String(!tex||!n));$('#glossBox').setAttribute('aria-disabled',String(!n));
  $('#adjMaps').innerHTML=Object.keys(m.maps||{}).map(k=>`<span class="mp"><i style="background-image:url('${esc(m.maps[k])}')"></i>${MAPK[k]}</span>`).join('');$('#matExp').disabled=false;
  const gv=Math.round((1-roughOf(m))*100);$('#gloss').value=gv;$('#glossOut').textContent=gv+' %';
  $('#adjRange').value=Math.min(300,m.ancho||60);$('#adjW').value=m.ancho||60;$('#adjH').value=m.alto||60;$('#adjOut').textContent=(m.ancho||60)+' cm'}
// Un gesto del deslizador corresponde a un único paso de deshacer.
let editando=null;
function ajustarMaterial(propiedades,control){
  const destinos=objetivoAjuste();
  if(!destinos.length)return;
  if(!control||control!==editando)pushHist('rough' in propiedades?'ajustar brillo':'ajustar veta');
  editando=control;
  for(const p of destinos){
    Object.assign(p.ajustes,propiedades);
    if('rough' in propiedades){
      for(const mm of matsOf(p.mesh))if('roughness' in mm)mm.roughness=propiedades.rough;
    }else applyUV(p);
  }
  dirty();cambio();
}
function conVeta(p){
  const m=p.mat&&matById(p.mat);
  return m&&(m.src||m.canvas);
}
function mostrarVeta(){
  const panel=$('#veta'),destinos=objetivoAjuste().filter(conVeta);
  $('#vetaControles').hidden=!destinos.length;
  if(!destinos.length){
    $('#vetaInfo').textContent='Selecciona una pieza con madera o aplica una textura de la biblioteca.';
    colocarBrujula();return;
  }
  $('#vetaInfo').textContent=destinos.length+' pieza'+(destinos.length===1?'':'s')+($('#adjScope').value==='all'?' · Todo el material':' · Selección');
  for(const k of ['angulo','moverX','moverY']){
    const valores=new Set(destinos.map(p=>p.ajustes[k]??(k==='angulo'?p.rot*90:0)));
    const valor=valores.values().next().value;
    $('#'+k).value=valor;
    $('#'+k+'Out').textContent=valores.size>1?'Varios':valor+(k==='angulo'?'°':' %');
  }
  colocarBrujula();
}
const brujula=$('#brujula');
let gestoVeta=null;
function colocarBrujula(){
  const panel=$('#veta');
  const visible=panel.open&&!$('#vetaControles').hidden;
  brujula.toggleAttribute('hidden',!visible);
  if(!visible)return;
  $('#aguja').setAttribute('transform','rotate('+$('#angulo').value+')');
  if(gestoVeta)return;
  const piezas=objetivoAjuste().filter(conVeta);
  if(!piezas.length)return;
  const punto=puntoVeta&&piezas.includes(puntoVeta.p)?puntoVeta.punto.clone():
    new THREE.Box3().setFromObject(piezas[0].mesh).getCenter(new V3());
  punto.project(cam);
  const w=view.clientWidth,h=view.clientHeight;
  const limite=panel.offsetHeight<h*.48?4:panel.offsetWidth+18;
  brujula.style.maxWidth=Math.max(70,w-limite-4)+'px';
  const radio=brujula.clientWidth/2;
  brujula.style.left=Math.min(w-radio,Math.max(limite+radio,(1+punto.x)*w/2))+'px';
  brujula.style.top=Math.min(h-radio,Math.max(radio,(1-punto.y)*h/2))+'px';
}
$('#veta').addEventListener('toggle',colocarBrujula);
$('#vetaDetalle').addEventListener('toggle',colocarBrujula);
controls.addEventListener('change',()=>{if($('#veta').open)colocarBrujula()});
new ResizeObserver(colocarBrujula).observe(view);
brujula.addEventListener('pointerdown',e=>{
  const eje=e.target.closest('[data-eje]')?.dataset.eje;
  if(!eje||gestoVeta||e.button!==0)return;
  e.preventDefault();
  const b=brujula.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2;
  gestoVeta={id:e.pointerId,eje,cx,cy,x:e.clientX,y:e.clientY,
    inicio:Math.atan2(e.clientY-cy,e.clientX-cx),angulo:+$('#angulo').value,
    u:+$('#moverX').value,v:+$('#moverY').value};
  brujula.setPointerCapture(e.pointerId);
});
brujula.addEventListener('pointermove',e=>{
  const g=gestoVeta;
  if(!g||g.id!==e.pointerId)return;
  const valores={},limitar=n=>Math.max(-100,Math.min(100,Math.round(n)));
  if(g.eje==='giro'){
    const rad=Math.atan2(e.clientY-g.cy,e.clientX-g.cx)-g.inicio;
    valores.angulo=(Math.round(g.angulo+rad*180/Math.PI)+540)%360-180;
  }
  if(g.eje.includes('x'))valores.moverX=limitar(g.u+(e.clientX-g.x)/2);
  if(g.eje.includes('y'))valores.moverY=limitar(g.v+(g.y-e.clientY)/2);
  if(Object.keys(valores).every(k=>+$('#'+k).value===valores[k]))return;
  ajustarMaterial(valores,brujula);mostrarVeta();
});
brujula.addEventListener('lostpointercapture',e=>{
  if(gestoVeta?.id!==e.pointerId)return;
  gestoVeta=null;editando=null;renderPieces();colocarBrujula();
});
function girarVeta(delta,grupo=objetivoAjuste()){
  const destinos=grupo.filter(conVeta);
  if(!destinos.length)return toast('Selecciona una pieza con madera o una textura de la biblioteca');
  pushHist('girar veta');
  for(const p of destinos){
    const a=(p.ajustes.angulo??p.rot*90)+delta;
    p.ajustes.angulo=a>180?a-360:a< -180?a+360:a;
    applyUV(p);
  }
  mostrarVeta();renderPieces();
}
$('#vetaMenos').onclick=()=>girarVeta(-90);
$('#vetaMas').onclick=()=>girarVeta(90);
$('#vetaReset').onclick=()=>{ajustarMaterial({angulo:0,moverX:0,moverY:0});mostrarVeta();renderPieces()};
$('#vetaFin').onclick=()=>{$('#veta').open=false;$('#veta summary').focus()};
for(const k of ['angulo','moverX','moverY']){
  const el=$('#'+k);
  el.oninput=()=>{
    ajustarMaterial({[k]:+el.value},el);
    $('#'+k+'Out').textContent=el.value+(k==='angulo'?'°':' %');
    colocarBrujula();
  };
  el.onchange=()=>{editando=null;renderPieces()};
  el.onblur=()=>{editando=null};
}
$('#adjScope').onchange=showAdj;
for(const el of [$('#gloss'),$('#adjRange')]){
  for(const event of ['change','blur','pointercancel'])el.addEventListener(event,()=>{editando=null});
}
$('#gloss').oninput=e=>{
  const v=+e.target.value;
  ajustarMaterial({rough:1-v/100},e.target);
  $('#glossOut').textContent=v+' %';
};
function setSize(w,h,control){
  const limitar=v=>Math.min(1000,Math.max(1,Math.round(v)||1));
  w=limitar(w);h=limitar(h);
  ajustarMaterial({ancho:w,alto:h},control);
  $('#adjW').value=w;$('#adjH').value=h;$('#adjRange').value=Math.min(300,w);$('#adjOut').textContent=w+' cm';
}
const ratio=()=>{const m=materialPanel();return m?(m.alto||60)/(m.ancho||60):1};
$('#adjRange').oninput=e=>{const w=+e.target.value;setSize(w,$('#adjLock').checked?w*ratio():+$('#adjH').value,e.target)};
$('#adjW').onchange=e=>{const w=+e.target.value||60;setSize(w,$('#adjLock').checked?w*ratio():+$('#adjH').value)};
$('#adjH').onchange=e=>{const h=+e.target.value||60;setSize($('#adjLock').checked?h/ratio():+$('#adjW').value,h)};
$('#cats').onclick=e=>{const b=e.target.closest('[data-c]');if(b){filt=b.dataset.c;renderLib()}};
$('#libQ').oninput=()=>renderLib();
/* catálogo de melaminas: texturas/catalogo.json (lo arma texturas/actualizar-catalogo.ps1) */
fetch('texturas/catalogo.json').then(r=>r.ok?r.json():[]).then(L=>{const aj=lsGet('lince-catalogo-ajustes')||{};
  const catalogo=(Array.isArray(L)?L:[]).filter(c=>c&&c.archivo);
  for(const logo of catalogo.filter(c=>c.cat==='logo').sort((a,b)=>a.nombre.localeCompare(b.nombre))){
    $('#logoFoto').add(new Option(logo.nombre,encodeURI(logo.archivo)));
  }
  catMats=catalogo.filter(c=>c.cat!=='logo').map(c=>{const id='c_'+slug((c.marca||'')+'-'+c.nombre),a=aj[id]||{};
    return {id,cat:CATS[c.cat]?c.cat:'madera',nombre:c.nombre||'Sin nombre',ref:c.marca||'',src:encodeURI(c.archivo).replaceAll('(','%28').replaceAll(')','%29'),ancho:a.ancho||+c.ancho||60,alto:a.alto||+c.alto||60,acabado:FIN[c.acabado]?c.acabado:'semi',rough:a.rough??undefined,catalogo:true}});
  renderLib()}).catch(()=>{});
function seleccionarSilla(tapizado){
  sel=new Set(grupoSilla(pieces,tapizado));
  filt=tapizado?'tapiz':'metal';$('#libQ').value='';
  syncSelection();
}
$('#selTap').onclick=()=>seleccionarSilla(true);
$('#selEst').onclick=()=>seleccionarSilla(false);
$('#markChair').onclick=()=>{
  if(!sel.size)return toast('Selecciona primero las piezas que forman la silla');
  pushHist('definir silla');
  for(const p of pieces){p.chair=sel.has(p);if(!p.chair)p.tapiz=false}
  isChair=true;updChair();syncSelection();toast('Grupo de silla actualizado');
};
$('#markTap').onclick=()=>{
  if(!sel.size)return toast('Selecciona las piezas que van tapizadas');
  pushHist('marcar tapizado');sel.forEach(p=>{p.chair=true;p.tapiz=true});isChair=true;updChair();syncSelection();
  toast('Marcadas como tapizadas');
};
$('#isChair').onclick=()=>{pushHist('activar grupo de silla');isChair=true;updChair();toast('Selecciona las piezas de la silla y define el grupo')};
const norm=(r,id)=>({id,docId:r.docId,cat:CATS[r.cat]?r.cat:'madera',nombre:r.nombre||'Sin nombre',ref:r.ref||'',color:/^#[0-9a-f]{6}$/i.test(r.color)?r.color:'#cccccc',img:r.img||null,src:r.src||(r.img&&/^[0-9a-f]{32}$/.test(r.img)?'/_blob/'+r.img:null),ancho:+r.ancho||60,alto:+r.alto||60,acabado:FIN[r.acabado]?r.acabado:'mate',op:+r.op>0?Math.min(1,+r.op):undefined,dx:!!r.dx,mapIds:r.maps&&typeof r.maps==='object'?r.maps:null,
  maps:Object.fromEntries(Object.entries(r.mapSrc||(r.maps&&typeof r.maps==='object'?r.maps:{})).filter(([k])=>MAPK[k]&&k!=='color').map(([k,v])=>[k,r.mapSrc?v:(/^[0-9a-f]{32}$/.test(v)?'/_blob/'+v:null)]).filter(([,v])=>v)),rough:Number.isFinite(+r.rough)&&r.rough!==null&&r.rough!==undefined?Math.min(1,Math.max(0,+r.rough)):undefined,creado:+r.creado||0});
async function shrink(f){const bm=await createImageBitmap(f),k=Math.min(1,2048/Math.max(bm.width,bm.height));
  const c=document.createElement('canvas');c.width=Math.round(bm.width*k);c.height=Math.round(bm.height*k);c.getContext('2d').drawImage(bm,0,0,c.width,c.height);
  return new Promise(r=>c.toBlob(r,'image/jpeg',.9))}
/* guardar un material con todos sus mapas (biblioteca compartida o solo esta sesión) */
async function saveMat(rec,files){
  const blobs={};for(const [k,b] of Object.entries(files||{}))if(b&&MAPK[k])blobs[k]=await shrink(b);
  rec={...rec,creado:Date.now()};Object.keys(rec).forEach(k=>{if(rec[k]===undefined||rec[k]===null)delete rec[k]});
  if(DB&&(!Object.keys(blobs).length||ASSETS)){const ids={};
    for(const [k,b] of Object.entries(blobs))ids[k]=(await ASSETS.upload(b,{type:'image/jpeg'})).id;
    if(ids.color)rec.img=ids.color;delete ids.color;if(Object.keys(ids).length)rec.maps=ids;
    await DB.collection('materiales').add(rec)}
  else{const u={};for(const [k,b] of Object.entries(blobs))u[k]=URL.createObjectURL(b);const src=u.color||null;delete u.color;
    localMats.unshift(norm({...rec,src,mapSrc:u},'l_'+Date.now()+Math.random().toString(36).slice(2,6)));renderLib();cambio()}}
/* reconocer cada imagen por su nombre, como hace KeyShot al arrastrar texturas */
function mapKind(n){n=n.toLowerCase().replace(/^.*\//,'').replace(/\.[^.]+$/,'');
  if(/normal|nrm|[_\-. ]nor([_\-. ]|gl|dx|$)|[_-]n$/.test(n))return 'normal';
  if(/(^|[_\-. ])(arm|orm)([_\-. ]|$)/.test(n))return 'arm';
  if(/rough|rgh/.test(n))return 'rough';
  if(/gloss|gls/.test(n))return 'gloss';
  if(/metal|mtl/.test(n))return 'metal';
  if(/(^|[_\-. ])ao([_\-. ]|$)|ambient.?occ|occlusion/.test(n))return 'ao';
  if(/opacity|alpha|transp|cutout|mask/.test(n))return 'alpha';
  if(/height|disp|bump|depth|spec|preview|thumb|sphere/.test(n))return null;
  return /color|colour|[_\-. ]col([_\-. ]|$)|diff|albedo|base/.test(n)?'color':'color?'}
const isImg=n=>/\.(jpe?g|png|webp|bmp|tga|tiff?)$/i.test(n);
async function invert(b){const bm=await createImageBitmap(b),c=document.createElement('canvas');c.width=bm.width;c.height=bm.height;const x=c.getContext('2d');x.drawImage(bm,0,0);x.globalCompositeOperation='difference';x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);return toBlob(c,'image/png')}
async function groupMaps(entries){/* entries: [{name,blob}] → {maps,dx,name} */
  if(entries.length===1){const n=entries[0].name.replace(/^.*\//,'').replace(/\.[^.]+$/,'').replace(/[_\-.]+/g,' ').trim();return {maps:{color:entries[0].blob},dx:false,name:n?n.charAt(0).toUpperCase()+n.slice(1):'Material importado'}}
  const maps={};let dx=false,base='';
  /* solo se mira lo que cambia entre archivos: "roble_metal_diff" no es un mapa de metal */
  const bn=entries.map(e=>e.name.replace(/^.*\//,'').replace(/\.[^.]+$/,''));let pre=bn[0]||'';
  if(bn.length>1)for(const n of bn)while(!n.toLowerCase().startsWith(pre.toLowerCase()))pre=pre.slice(0,-1);else pre='';
  const kindOf=e=>{const n=e.name.replace(/^.*\//,'').slice(pre.length);return mapKind('_'+n)};
  const sorted=[...entries].sort((a,b)=>(kindOf(a)==='color'?0:1)-(kindOf(b)==='color'?0:1));
  for(const e of sorted){let k=kindOf(e);if(!k)continue;
    if(k==='color?'){if(maps.color)continue;k='color'}
    if(k==='normal'&&/dx|directx/i.test(e.name))dx=true;
    if(k==='gloss'){if(!maps.rough)maps.rough=await invert(e.blob);continue}
    if(k==='arm'){maps.ao=maps.ao||e.blob;maps.rough=maps.rough||e.blob;maps.metal=maps.metal||e.blob;continue}
    if(k==='color'&&!base)base=e.name;
    if(!maps[k])maps[k]=e.blob}
  base=(pre.replace(/[_\-. ]+$/,'').length>=3?pre:(base||entries[0]?.name||'Material')).replace(/^.*\//,'').replace(/\.[^.]+$/,'').replace(/[_\-. ]?(\d+k|\d{3,4}px)(?=[_\-. ]|$)/ig,'').replace(/[_\-. ]?(base.?colou?r|colou?r|col|diff(use)?|albedo)$/i,'').replace(/[_\-.]+/g,' ').trim();
  return {maps,dx,name:base?base.charAt(0).toUpperCase()+base.slice(1):'Material importado'}}
let pend=null;
function renderPend(){const b=$('#mapsBox');$('#mimgBox').hidden=!!pend;
  if(!pend){b.hidden=true;b.innerHTML='';return}
  b.hidden=false;b.innerHTML=Object.entries(pend.maps).map(([k,v])=>`<span class="mp"><i style="background-image:url('${URL.createObjectURL(v)}')"></i>${MAPK[k]}</span>`).join('')+`<button type="button" class="btn" id="pendX" style="min-height:34px;font-size:13px">Quitar</button>`;
  $('#pendX').onclick=()=>{pend=null;renderPend()}}
async function importPackage(zip,mj){
  const dir=mj.name.replace(/[^/]*$/,''),j=JSON.parse(await mj.async('string')),list=Array.isArray(j.materiales)?j.materiales:[];let n=0;
  for(const r of list){const files={};
    for(const [k,p] of Object.entries(r.maps||{})){if(!MAPK[k]||typeof p!=='string')continue;const f=zip.file(dir+p);if(f)files[k]=await f.async('blob')}
    busy(`Importando ${n+1} de ${list.length}: ${String(r.nombre||'').slice(0,40)}…`);
    await saveMat({cat:CATS[r.cat]?r.cat:'madera',nombre:String(r.nombre||'Material').slice(0,80),ref:String(r.ref||'').slice(0,40),ancho:+r.ancho||60,alto:+r.alto||60,acabado:FIN[r.acabado]?r.acabado:'mate',color:/^#[0-9a-f]{6}$/i.test(r.color)?r.color:'#cccccc',rough:Number.isFinite(r.rough)?r.rough:undefined,op:Number.isFinite(r.op)?r.op:undefined,dx:r.dx?true:undefined},files);n++}
  return n}
$('#mpbr').onchange=e=>{const fs=[...e.target.files];e.target.value='';importFiles(fs)};
async function importFiles(fs){if(!fs.length)return;busy('Leyendo el material…');
  try{let entries=[];
    for(const f of fs){
      if(/\.zip$/i.test(f.name)){if(!window.JSZip)throw new Error('No se cargó el lector ZIP; recarga la página');
        const z=await JSZip.loadAsync(f),mj=z.file(/(^|\/)materiales\.json$/)[0];
        if(mj){const n=await importPackage(z,mj);busy(null);toast(`${n} material${n!==1?'es':''} importado${n!==1?'s':''} del paquete`);return}
        for(const zf of Object.values(z.files))if(!zf.dir&&isImg(zf.name)&&!/__MACOSX/.test(zf.name))entries.push({name:zf.name,blob:await zf.async('blob')})}
      else if(isImg(f.name))entries.push({name:f.name,blob:f})}
    if(!entries.length)throw new Error('No encontré imágenes de texturas');
    /* un ZIP con varias carpetas = varios materiales */
    const groups={};entries.forEach(x=>{const d=x.name.includes('/')?x.name.replace(/[^/]*$/,''):'';(groups[d]=groups[d]||[]).push(x)});
    const gs=Object.values(groups);
    if(gs.length>1){let n=0;for(const g of gs){const r=await groupMaps(g);if(!Object.keys(r.maps).length)continue;busy(`Importando ${r.name}…`);
        await saveMat({cat:$('#mcat').value,nombre:r.name,ref:'',ancho:+$('#mw').value||60,alto:+$('#mh').value||60,acabado:r.maps.metal?'metal':$('#mfin').value,color:'#ffffff',dx:r.dx||undefined},r.maps);n++}
      busy(null);toast(`${n} materiales importados`);return}
    pend=await groupMaps(entries);if(!Object.keys(pend.maps).length){pend=null;throw new Error('No reconocí los mapas')}
    if(!$('#mname').value.trim())$('#mname').value=pend.name;
    if(pend.maps.metal&&!pend.maps.color)$('#mfin').value='metal';
    renderPend();$('#addForm').closest('details').open=true;toast(`Reconocí ${Object.keys(pend.maps).map(k=>MAPK[k].toLowerCase()).join(', ')}. Revisa el nombre y guarda.`)}
  catch(err){toast(err?.message||'No se pudo importar')}
  busy(null)}
$('#addForm').onsubmit=async e=>{e.preventDefault();
  const rec={cat:$('#mcat').value,nombre:$('#mname').value.trim(),ref:$('#mref').value.trim(),ancho:+$('#mw').value||60,alto:+$('#mh').value||60,acabado:$('#mfin').value,color:$('#mcol').value,dx:pend?.dx||undefined};
  if(!rec.nombre)return toast('Ponle un nombre al material');
  const f=$('#mimg').files[0],files=pend?{...pend.maps}:f?{color:f}:{};busy('Guardando material…');
  try{await saveMat(rec,files);
    e.target.reset();pend=null;renderPend();$('#mw').value=60;$('#mh').value=60;toast(sel.size?'Material guardado. Tócalo para aplicarlo.':'Material guardado')}
  catch(err){toast('No se pudo guardar: '+(err?.code||err?.message||'error'))}
  busy(null)};
/* tomar los materiales que ya trae el modelo (GLB/FBX) */
async function texBlob(t){const im=t?.image;if(!im||!im.width)return null;const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);return toBlob(c,'image/jpeg',.92)}
$('#fromModel').onclick=async()=>{if(!pieces.length)return toast('Primero carga un modelo');
  const ps=sel.size?[...sel]:pieces,seen=new Map();ps.forEach(p=>[].concat(p.orig).forEach(om=>{if(om&&!seen.has(om.uuid))seen.set(om.uuid,om)}));
  busy('Guardando materiales del modelo…');let n=0;
  try{for(const om of seen.values()){
      const files={color:await texBlob(om.map),normal:await texBlob(om.normalMap),rough:await texBlob(om.roughnessMap),metal:await texBlob(om.metalnessMap),ao:await texBlob(om.aoMap),alpha:await texBlob(om.alphaMap)};
      Object.keys(files).forEach(k=>{if(!files[k])delete files[k]});
      const met=om.metalness??0,rg=om.roughness??.8,tr=om.transparent&&(om.opacity??1)<.95;
      const nm=om.name&&!/^(material|default|lambert|phong|standard)\b/i.test(om.name)?om.name:'Material '+(n+1);
      await saveMat({cat:tr?'vidrio':met>.5?'metal':'madera',nombre:nm.slice(0,60),ref:$('#pname').value.slice(0,40),ancho:60,alto:60,acabado:tr?'vidrio':met>.5?'metal':rg<.3?'brillo':rg<.6?'semi':'mate',color:om.color?'#'+om.color.getHexString():'#cccccc',rough:files.rough?undefined:rg,op:tr?om.opacity:undefined},files);n++}
    toast(`${n} material${n!==1?'es':''} del modelo guardado${n!==1?'s':''} en tu biblioteca`)}
  catch(err){toast('No se pudo guardar: '+(err?.message||''))}
  busy(null)};
/* paquetes de materiales para compartir (como los .kmp de KeyShot) */
async function srcBlob(m,k){if(k==='color'){if(m.canvas)return toBlob(m.canvas,'image/jpeg',.92);if(!m.src)return null;return (await fetch(m.src)).blob()}
  const u=m.maps?.[k];return u?(await fetch(u)).blob():null}
async function exportMats(list,fname){
  if(!window.JSZip)return toast('No se cargó el compresor ZIP; recarga la página');
  busy('Empacando materiales…');
  try{const z=new JSZip(),recs=[];
    for(const [i,m] of list.entries()){const r={nombre:m.nombre,ref:m.ref&&m.ref!=='Predeterminado'?m.ref:'',cat:m.cat||'madera',ancho:m.ancho||60,alto:m.alto||60,acabado:m.acabado,color:m.color||'#cccccc',maps:{}};
      if(m.rough!=null)r.rough=m.rough;if(m.op!=null)r.op=m.op;if(m.dx)r.dx=true;
      for(const k of Object.keys(MAPK)){const b=await srcBlob(m,k).catch(()=>null);if(!b)continue;const p=`texturas/${String(i+1).padStart(3,'0')}-${slug(m.nombre)}-${k}.jpg`;z.file(p,b);r.maps[k]=p}
      recs.push(r)}
    z.file('materiales.json',JSON.stringify({formato:'lince-materiales',version:1,creado:new Date().toLocaleDateString('es-CO'),materiales:recs},null,1));
    z.file('LEEME.txt','Paquete de materiales del Estudio de materiales 3D.\n\nPara usarlo en otro computador: Biblioteca → Agregar material → Importar material completo, y elige este ZIP sin descomprimirlo.\nLas texturas también sirven en KeyShot, Twinmotion, SketchUp o Blender: están en la carpeta texturas.\n');
    const blob=await z.generateAsync({type:'blob'});busy(null);await save(fname+'.zip',blob,'Materiales')}
  catch(e){busy(null);toast('No se pudo exportar: '+(e?.message||''))}}
$('#matExp').onclick=()=>{const m=materialPanel();if(m)exportMats([m],'material-'+slug(m.nombre))};
$('#libExp').onclick=()=>{const mine=[...userMats,...localMats];if(!mine.length)return toast('Aún no tienes materiales propios; agrega uno o exporta una muestra desde su ajuste');exportMats(mine,'biblioteca-materiales-lince')};

/* ---------- pestañas y escena guardada ---------- */
function escenaActual(){return {env:envKey,envI:$('#envI').value,envR:$('#envR').value,bgMode,bgColor,floorMode,lens:$('#lens').value,expo:$('#expo').value,tone:$('#tone').value}}
function saveScene(){cambio();lsSet('lince-estudio-escena',{...escenaActual(),env:envKey==='hdr'?'estudio':envKey})}
function loadScene(s=lsGet('lince-estudio-escena')||{}){
  if(Object.hasOwn(ENVS,s.env))envKey=s.env;
  if(s.envI){$('#envI').value=s.envI;envI=+s.envI/100;$('#envIOut').textContent=s.envI+' %'}
  if(s.envR){$('#envR').value=s.envR;envR=+s.envR*D2R;$('#envROut').textContent=s.envR+'°'}
  if(s.bgMode){bgMode=s.bgMode;$('#bgMode').value=bgMode}
  if(s.bgColor){bgColor=s.bgColor;$('#bgCol').value=bgColor}
  if(s.floorMode){floorMode=s.floorMode;$('#floorMode').value=floorMode}
  if(s.lens)$('#lens').value=s.lens;
  if(s.expo){$('#expo').value=s.expo;renderer.toneMappingExposure=Math.pow(2,+s.expo);$('#expOut').textContent=(+s.expo).toFixed(1).replace('.',',')}
  if(TONES[s.tone]){$('#tone').value=s.tone;applyTone(s.tone)}
  setLens(+$('#lens').value);applyEnv();applyBg();renderEnvs();renderCams()}

/* ---------- exportar ---------- */
const toBlob=(c,t,q)=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('No se pudo codificar la imagen')),t,q));
async function save(name,data,sub){
  if(sub&&FS&&$('#toFold').checked){try{const d=await uniquePath(jp(froot,sub,name));await writeBlob(d,data instanceof Blob?data:new Blob([data]));toast('Guardado en tu carpeta: '+sub+' › '+d.split('/').pop());fGo([sub.split('/')[0]]);return}catch(e){toast('No pude guardar en la carpeta ('+(e?.message||'error')+'); lo descargo')}}
  if(DL){try{await DL.save({filename:name,data});toast('Archivo listo: '+name)}catch(e){toast(e?.code==='declined'?'Descarga cancelada':'No se pudo descargar ('+(e?.code||'error')+')')}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data]));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function camFor(W,H,base){const c2=(base||cam).clone();c2.aspect=W/H;
  if(c2.aspect<cam.aspect)c2.fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(c2.fov/2))*cam.aspect/c2.aspect));
  c2.updateProjectionMatrix();c2.updateMatrixWorld();return c2}
function withSize(W,H,fn){
  const prev=renderer.getSize(new THREE.Vector2()),pr=renderer.getPixelRatio();
  renderer.setPixelRatio(1);renderer.setSize(W,H,false);
  const done=()=>{renderer.setPixelRatio(pr);renderer.setSize(prev.x,prev.y,false);if(pt)pt.reset()};
  try{const r=fn();if(r&&r.then)return r.finally(done);done();return r}catch(e){done();throw e}}
const grab=(W,H)=>{const out=document.createElement('canvas');out.width=W;out.height=H;out.getContext('2d').drawImage(cv,0,0);return out};
/* vista rápida (WebGL) */
function shot(W,H,base){return withSize(W,H,()=>{highlight(false);const c2=camFor(W,H,base),bg=scene.background;scene.background=null;
  try{renderer.render(scene,c2);return grab(W,H)}finally{scene.background=bg;highlight()}})}
/* render fotorrealista con trazado de rayos */
async function renderPT(W,H,N,base,label=''){
  if(!pt)throw new Error('Este equipo no soporta el render fotorrealista; usa calidad Rápida');
  const wasLive=live,wasPaused=paused,cb=compBg;live=false;paused=true;cancelR=false;
  busy(label+'Preparando la iluminación…',{cancel:true});
  const sm=sun.shadow.mapSize.x;sun.shadow.mapSize.set(4096,4096);sun.shadow.map?.dispose();sun.shadow.map=null;
  try{return await withSize(W,H,async()=>{
    const c2=camFor(W,H,base);compBg=null;
    const t=Math.max(1,Math.ceil(Math.max(W,H)/(GPU_STRONG?2400:1100)));pt.tiles.set(t,t);pt.renderScale=1;pt.bounces=10;pt.filterGlossyFactor=.15;
    await new Promise(resolve=>setTimeout(resolve,30));
    if(cancelR)throw new Error('cancelado');
    ptPrepare(c2);pt.reset();
    let last=0,t0=performance.now();
    while(pt.samples<N){pt.renderSample();
      if(performance.now()-last>150){last=performance.now();
        const s=Math.floor(pt.samples),el=(last-t0)/1000,eta=s>2?Math.round(el/s*(N-s)):null;
        busy(`${label}Render fotorrealista: ${s} de ${N} muestras${eta!=null?` · faltan ~${eta>90?Math.round(eta/60)+' min':eta+' s'}`:''}`,{soft:true,cancel:true});
        await new Promise(r=>setTimeout(r,0));
        if(cancelR)throw new Error('cancelado')}}
    composeFinal(c2);return grab(W,H)})}
  finally{pt.tiles.set(1,1);pt.bounces=6;pt.filterGlossyFactor=.5;pt.renderScale=1/renderer.getPixelRatio();
    sun.shadow.mapSize.set(sm,sm);sun.shadow.map?.dispose();sun.shadow.map=null;
    compBg=cb;ptDirty=true;paused=wasPaused;live=wasLive;setEdgesVisible(!live);highlight();busy(null)}}
let tareaPro=null;
$('#bCancel').onclick=()=>{
  cancelR=true;
  if(tareaPro){
    busy('Cancelando Render Pro…');
    local('/api/cancelar-pro',{method:'POST',headers:{'X-Nombre':tareaPro}});
  }
};
/* composición final: sombra suave de área + imagen trazada */
function composeFinal(c){const r=renderer,ac=r.autoClear;
  const q=pt._quad,mezcla=q.material.blending;
  try{
    r.autoClear=false;r.setClearColor(0x000000,0);r.clear();softShadow(c);
    q.material.map=pt.target.texture;q.material.opacity=1;q.material.blending=THREE.NormalBlending;q.render(r);
  }finally{q.material.blending=mezcla;r.autoClear=ac}}
function softShadow(c){const sp=sun.position.clone(),op=floor.material.opacity,n=64;
  if(floorMode==='sombra'&&floor.visible){
    const dir=sp.clone().normalize(),u=new V3().crossVectors(dir,new V3(0,1,0));if(u.lengthSq()<1e-6)u.set(1,0,0);u.normalize();const w=new V3().crossVectors(u,dir).normalize(),R=sp.length();
    floor.material.opacity=1-Math.pow(1-Math.min(.9,op*1.75),1/n);
    try{for(let i=0;i<n;i++){const a=i*2.39996,rr=Math.sqrt((i+.5)/n)*.2;
      const d=i%4===3?new V3(0,1,0).lerp(dir,.35).normalize():dir.clone().addScaledVector(u,Math.cos(a)*rr).addScaledVector(w,Math.sin(a)*rr).normalize();
      sun.position.copy(d).multiplyScalar(R);sun.updateMatrixWorld();shadowPass(c)}}
    finally{sun.position.copy(sp);sun.updateMatrixWorld();floor.material.opacity=op}}}
/* capas para Photoshop: ID de materiales, máscara y sombra sola */
function idColorMap(){const keys=[...new Set(pieces.map(p=>p.mat||'capa:'+p.layer))],M={};
  keys.forEach((k,i)=>M[k]=new THREE.MeshBasicMaterial({color:new THREE.Color().setHSL((i*.618034)%1,.75,.5),toneMapped:false}));return M}
function makePasses(W,H,base){return withSize(W,H,()=>{
  const c2=camFor(W,H,base),r=renderer,ac=r.autoClear,bg=scene.background,M=idColorMap(),saved=pieces.map(p=>p.mesh.material),fv=floor.visible;
  scene.background=null;highlight(false);
  try{pieces.forEach(p=>p.mesh.material=M[p.mat||'capa:'+p.layer]);floor.visible=false;setEdgesVisible(false);
    r.setClearColor(0,0);r.clear();r.render(scene,c2);const id=grab(W,H);
    pieces.forEach((p,i)=>p.mesh.material=saved[i]);floor.visible=fv;
    const mask=document.createElement('canvas');mask.width=W;mask.height=H;const x=mask.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,W,H);
    x.globalCompositeOperation='destination-out';x.drawImage(id,0,0);x.globalCompositeOperation='destination-over';x.fillStyle='#fff';x.fillRect(0,0,W,H);
    let sh=null;if(floorMode==='sombra'&&fv){r.autoClear=false;r.setClearColor(0,0);r.clear();softShadow(c2);r.autoClear=ac;sh=grab(W,H)}
    return {'id-materiales':id,'mascara':mask,'sombra':sh}}
  finally{Object.values(M).forEach(m=>m.dispose());pieces.forEach((p,i)=>p.mesh.material=saved[i]);floor.visible=fv;scene.background=bg;r.autoClear=ac;setEdgesVisible(!live);highlight()}})}
/* servidor del estudio (iniciar-estudio.bat): el mismo origen o, si se abrió con Live Server, el puerto 5510 */
async function local(path,opts){
  const go=async u=>{try{const x=await fetch(u,opts);return [404,405,501].includes(x.status)?null:x}catch(e){return null}};
  let r=await go(path);if(!r&&location.port!=='5510')r=await go('http://127.0.0.1:5510'+path);return r}
const fecha=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`};
/* guarda cada foto como archivo suelto en REDER 3D › Fotos; sin el servidor, se descarga normal */
async function guardarFotos(files){
  const ok=[];let offline=false;
  for(const f of files){
    const r=offline?null:await local('/api/guardar',{method:'POST',headers:{'X-Nombre':encodeURIComponent(f.name)},body:f.blob});
    if(r&&!r.ok)throw new Error((await r.text()).slice(0,160));
    if(r&&r.ok){ok.push((await r.json()).nombre);continue}
    offline=true;const a=document.createElement('a');a.href=URL.createObjectURL(f.blob);a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
  if(ok.length)toast(ok.length===1?`Foto guardada en REDER 3D › Fotos › ${ok[0]}`:`${ok.length} fotos guardadas en REDER 3D › Fotos`);
  if(offline)toast((ok.length?ok.length+' en la carpeta Fotos. ':'')+'Revisa las descargas del navegador para '+(files.length-ok.length)+' archivo(s).');}
$('#openFotos').onclick=async()=>{const r=await local('/api/abrir-fotos',{method:'POST'});if(!r?.ok)toast('Abre el estudio con iniciar-estudio.bat para poder abrir la carpeta Fotos')};
$('#ePhoto').onclick=()=>exclusivo(async()=>{
  if(!root)return toast('Primero carga un mueble');
  if(!$('#oPng').checked&&!$('#oJpg').checked)return toast('Marca JPG o PNG');
  $('#ePhoto').disabled=true;
  try{await esperarTexturas();const files=[];await exportPhotos(null,files);busy('Guardando…');await guardarFotos(files)}
  catch(e){toast(e?.message==='cancelado'?'Render cancelado':'Error al guardar la foto: '+(e?.message||''))}
  finally{busy(null);$('#ePhoto').disabled=false}});
function posicionLogo(w,h,iw,ih){
  const lado=Math.min(w,h),margen=Math.round(lado*.025);
  const factor=lado*Number($('#logoTam').value)/100/Math.max(iw,ih);
  const ancho=Math.round(iw*factor),alto=Math.round(ih*factor),pos=$('#logoPos').value;
  return [pos[1]==='d'?w-margen-ancho:margen,pos[0]==='b'?h-margen-alto:margen,ancho,alto];
}
function verLogo(){
  const url=$('#logoFoto').value,img=$('#logoImagen');
  $('#logoOpciones').hidden=!url;
  if(!url)return;
  if(img.getAttribute('src')!==url)img.src=url;
  $('#logoValor').textContent=$('#logoTam').value+' %';
  const [x,y,w,h]=posicionLogo(150,100,img.naturalWidth||1,img.naturalHeight||1);
  Object.assign(img.style,{left:x/1.5+'%',top:y+'%',width:w/1.5+'%',height:h+'%'});
}
$('#logoImagen').onload=verLogo;
for(const id of ['logoFoto','logoTam','logoPos'])$('#'+id).oninput=verLogo;
function elegirMotor(pro){
  $('#opcionesPro').hidden=!pro;
  $('#equal').closest('label').hidden=pro;
  for(const id of ['motorWeb','motorPro']){
    const activo=(id==='motorPro')===pro;
    $('#'+id).setAttribute('aria-pressed',String(activo));
    $('#'+id).classList.toggle('on',activo);
  }
  const ambiente=$('#ambientePro').value;
  $('#notaPro').textContent=ambiente==='hdr'?'Primero carga un archivo .hdr en Escena.':
    ['oscuro','oficina'].includes(ambiente)?'Este ambiente incluye un fondo o piso visible en el PNG.':
    'Ajusta intensidad, rotación de luz y enfoque en Escena. Las muestras son un máximo adaptativo.';
  actualizarFoto();
}
$('#motorWeb').onclick=()=>elegirMotor(false);
$('#motorPro').onclick=()=>elegirMotor(true);
$('#ambientePro').onchange=()=>elegirMotor(true);

async function fotoPro(w,h,base,modelo,label){
  const c=camFor(w,h,base),ambiente=$('#ambientePro').value;
  const zip=new JSZip();
  zip.file('modelo.glb',modelo);
  if(ambiente==='hdr'){
    if(!archivoHDR)throw new Error('Carga un HDRI en Escena o elige otro ambiente Pro.');
    zip.file('luz.hdr',archivoHDR);
  }
  zip.file('vista.json',JSON.stringify({
    w,h,ambiente,muestras:+$('#calidadPro').value,bisel:$('#biselPro').checked,
    dir:c.getWorldDirection(new V3()).toArray(),p:c.position.toArray(),fov:c.fov,
    foco:base?.focusDistance||cam.position.distanceTo(controls.target),
    apertura:+$('#fstop').value,dof:$('#dof').checked,
    intensidad:+$('#envI').value,giro:+$('#envR').value,expo:+$('#expo').value,
    piso:floorMode,alto:size.y,lado:Math.max(size.x,size.y,size.z)
  }));
  const body=await zip.generateAsync({type:'blob',compression:'STORE'});
  if(body.size>300*1024*1024)throw new Error('El modelo y sus texturas superan 300 MB.');
  const id=tareaPro=crypto.randomUUID(),inicio=Date.now();
  const indicar=()=>{if(!cancelR)busy(label+'Cycles · '+w+' × '+h+' · '+Math.round((Date.now()-inicio)/1000)+' s',{cancel:true})};
  indicar();
  const reloj=setInterval(indicar,1000);
  try{
    const respuesta=await local('/api/render-pro',{method:'POST',body,headers:{'X-Nombre':id}});
    if(cancelR)throw new Error('cancelado');
    if(!respuesta)throw new Error('Reinicia iniciar-estudio.bat para usar Render Pro.');
    if(!respuesta.ok)throw new Error((await respuesta.text()).slice(0,180));
    const imagen=await createImageBitmap(await respuesta.blob());
    const salida=document.createElement('canvas');salida.width=w;salida.height=h;
    salida.getContext('2d').drawImage(imagen,0,0);imagen.close();
    return salida;
  }finally{clearInterval(reloj);tareaPro=null}
}
async function exportPhotos(z,files){
  const logo=$('#logoFoto').value?$('#logoImagen'):null;
  if(logo)await logo.decode().catch(()=>{throw new Error('No se pudo cargar el logo seleccionado')});
  if(!root)return;const S=+$('#esize').value,{W,H}=dimensiones(S,+$('#eratio').value),Q=+$('#equal').value;
  const png=$('#oPng').checked,jpg=$('#oJpg').checked;if(!png&&!jpg)return;
  const put=async(name,blob)=>{if(files)files.push({name,blob});else z.folder('Render').file(name,blob)};
  const nombre=winName($('#pname').value||'Mueble'),cuando=fecha();
  const pro=!$('#opcionesPro').hidden;
  let modelo;
  if(pro){
    cancelR=false;busy('Preparando materiales para Cycles…');
    modelo=await makeGLB();
  }
  const list=[{n:'',c:null}];if($('#eCams').checked)cams.forEach(c=>list.push({n:slug(c.n),c:camFromRaw(c)}));
  for(const [i,it] of list.entries()){
    const label=list.length>1?`Foto ${i+1} de ${list.length} · `:'';
    if(!Q){busy(label+'Generando imagen…');await new Promise(r=>setTimeout(r,30))}
    let c=pro?await fotoPro(W,H,it.c,modelo,label):Q?await renderPT(W,H,Q,it.c,label):shot(W,H,it.c);
    const passes=$('#ePass').checked?makePasses(W,H,it.c):null;
    const libre=!$('#ecrop').disabled&&$('#ecrop').checked,pad=Math.round(S*.03);
    const ajustar=libre||(!$('#eFit').disabled&&$('#eFit').checked);
    let R=null;
    if(ajustar&&pro&&floorMode==='sombra'){
      const anterior=floor.visible;
      try{
        floor.visible=false;
        const silueta=shot(W,H,it.c);
        R=encuadrarPro(c,silueta,Math.max(1,Math.round(Math.min(W,H)*.065)));
      }finally{floor.visible=anterior}
    }else if(ajustar)R=cropRect(c);
    c=recortar(c,R,pad,libre);
    if(libre)$('#photoSize').textContent='Último recorte · '+c.width+' × '+c.height+' px';
    const base=`${nombre}${it.n?' - '+it.n:''} ${cuando}`;
    if(passes)for(const [k,pc] of Object.entries(passes))if(pc)await put(`${base} capa ${k}.png`,await toBlob(recortar(pc,R,pad,libre,k==='mascara'?'#000':null,k==='id-materiales'),'image/png'));
    if(logo){
      const ctx=c.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(logo,...posicionLogo(c.width,c.height,logo.naturalWidth,logo.naturalHeight));
    }
    if(png)await put(base+'.png',await toBlob(c,'image/png'));
    const fondoPro={oscuro:'#171b20',catalogo:'#ffffff',oficina:'#ebe8e1'};
    const fondo=pro?fondoPro[$('#ambientePro').value]||bgHex():bgHex();
    if(jpg)await put(base+'.jpg',await toBlob(onBg(c,fondo),'image/jpeg',.93));
    busy(null)}}
function camFromRaw(c){return camFrom(c)}

const exportGiro=async z0=>{
  if(!root)return;
  const N=+$('#gN').value,S=+$('#gSize').value,jpg=$('#gFmt').value==='jpg',ext=jpg?'jpg':'png',Q=+$('#gQual').value,zip=z0.folder('Giro 360'),start=pivot.rotation.y;
  const pausaPrevia=paused;paused=true;cancelR=false;
  try{for(let i=0;i<N;i++){pivot.rotation.y=start+i*Math.PI*2/N;pivot.updateMatrixWorld(true);
      let c;if(Q){c=await renderPT(S,S,Q,null,`Giro 360: imagen ${i+1} de ${N} · `);paused=true}
      else{busy(`Giro 360: imagen ${i+1} de ${N}…`,{cancel:true});await new Promise(r=>setTimeout(r,0));if(cancelR)throw new Error('cancelado');c=shot(S,S)}
      zip.file(`giro/giro_${String(i+1).padStart(2,'0')}.${ext}`,jpg?await toBlob(onBg(c),'image/jpeg',.9):await toBlob(c,'image/png'))}
    zip.file('visor.html',visor360($('#pname').value,N,ext));busy(null)}
  finally{busy(null);pivot.rotation.y=start;pivot.updateMatrixWorld(true);paused=pausaPrevia;dirty()}};
function visor360(name,N,ext){return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)} – 360°</title>
<style>body{margin:0;background:#fff;font:15px system-ui,sans-serif;color:#222;display:grid;place-items:center;min-height:100vh}#v{width:min(92vw,900px);touch-action:none;cursor:grab;user-select:none}#v:active{cursor:grabbing}img{width:100%;display:block}h1{font-size:20px;margin:0 0 6px;text-align:center}p{color:#777;text-align:center;margin:8px 0}</style>
<div id="v"><h1>${esc(name)}</h1><img id="i" draggable="false" alt="${esc(name)}"><p>Arrastra para girar</p></div>
<script>const N=${N},E='${ext}',fr=[];for(let k=1;k<=N;k++){const im=new Image();im.src='giro/giro_'+String(k).padStart(2,'0')+'.'+E;fr.push(im)}
let f=0,x0=null,f0=0,auto=true;const I=document.getElementById('i'),V=document.getElementById('v');I.src=fr[0].src;
function show(n){f=((n%N)+N)%N;I.src=fr[f].src}
V.onpointerdown=e=>{auto=false;x0=e.clientX;f0=f;V.setPointerCapture(e.pointerId)};
V.onpointermove=e=>{if(x0!==null)show(f0-Math.round((e.clientX-x0)/(V.clientWidth/N/1.2)))};
V.onpointerup=V.onpointercancel=()=>x0=null;setInterval(()=>{if(auto)show(f+1)},100)<\/script></html>`}

function cleanClone(){const c=root.clone(true),rm=[];c.traverse(o=>{if(o.userData.glassEdge||o.userData.contorno)rm.push(o)});rm.forEach(o=>o.parent.remove(o));return c}
/* la realidad aumentada del teléfono (Scene Viewer, Quick Look) no entiende la refracción: el vidrio se exporta
   translúcido, teñido con su color de canto y más opaco si es esmerilado. Solo cambia la copia, nunca la escena */
function vidrioAR(g){const cache=new Map();
  const conv=m=>{const gl=m?.userData?.glass;if(!gl)return m;if(cache.has(m))return cache.get(m);
    const r=m.roughness??0,v=new THREE.MeshStandardMaterial({name:m.name,color:new THREE.Color('#ffffff').lerp(new THREE.Color(gl.att),.45),
      roughness:Math.min(.6,Math.max(.04,r)),metalness:0,transparent:true,opacity:Math.min(.75,.28+r*.6+(gl.dist<.05?.1:0)),depthWrite:false,side:THREE.FrontSide});
    cache.set(m,v);return v};
  const mallas=[];g.traverse(o=>{if(o.isMesh)mallas.push(o)});
  mallas.forEach(o=>{const antes=o.material;if(!Array.isArray(antes)&&antes?.userData?.glass)cantoAR(o,antes.userData.glass);
    o.material=Array.isArray(antes)?antes.map(conv):conv(antes);if(o.material!==antes)o.renderOrder=1});return g}
/* separa las caras delgadas del panel en una malla opaca del color del canto, igual que la franja de la vista rápida,
   pero sin superponerse a la cara (así no parpadea en el teléfono) */
function cantoAR(o,gl){const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry,pos=geo.attributes.position,n=pos.count;
  const a=new V3(),b=new V3(),c=new V3(),e1=new V3(),e2=new V3(),N=new V3(),tri=[];let seed=null,best=0;
  for(let i=0;i+2<n;i+=3){a.fromBufferAttribute(pos,i);b.fromBufferAttribute(pos,i+1);c.fromBufferAttribute(pos,i+2);
    N.crossVectors(e1.subVectors(b,a),e2.subVectors(c,a));const ar=N.length();if(ar<1e-14){tri.push(null);continue}
    const t=N.divideScalar(ar).clone();tri.push(t);if(ar>best){best=ar;seed=t}}
  if(!seed)return;
  const canto=[],cara=[];tri.forEach((t,k)=>(t&&Math.abs(t.dot(seed))<.35?canto:cara).push(k));if(!canto.length||!cara.length)return;
  const partir=ks=>{const r=new THREE.BufferGeometry();for(const [k,at] of Object.entries(geo.attributes)){const s=at.itemSize,d=new at.array.constructor(ks.length*3*s);
      ks.forEach((t,j)=>{for(let v=0;v<3;v++)for(let q=0;q<s;q++)d[(j*3+v)*s+q]=at.getComponent(t*3+v,q)});r.setAttribute(k,new THREE.BufferAttribute(d,s,at.normalized))}
    if(!r.attributes.normal)r.computeVertexNormals();return r};
  o.geometry=partir(cara);
  const col=new THREE.Color(gl.att).multiplyScalar(gl.dist<.05?.35:.6);
  const em=new THREE.Mesh(partir(canto),new THREE.MeshStandardMaterial({name:(o.material.name||'Vidrio')+' canto',color:col,roughness:.08,metalness:0}));
  em.name=(o.name||'Vidrio')+' canto';o.add(em)}
async function makeGLB(){highlight(false);try{const g=new THREE.Group();g.add(cleanClone());g.updateMatrixWorld(true);return await new GLTFExporter().parseAsync(g,{binary:true,maxTextureSize:2048})}finally{highlight()}}
const exportGLB=async z0=>{if(!root)return;busy('Preparando modelo 3D con materiales…');
  try{z0.folder('Modelo 3D').file(slug($('#pname').value)+'.glb',await makeGLB());
    z0.folder('Modelo 3D').file('LEEME.txt',`${$('#pname').value}\n\nModelo GLB con materiales y texturas incluidas, en metros.\nMedidas: ${Math.round(size.x*100)} x ${Math.round(size.z*100)} x ${Math.round(size.y*100)} cm (ancho x fondo x alto).\n\nSe abre en Twinmotion, SketchUp, Blender, PowerPoint (Insertar → Modelos 3D) y el Visor 3D de Windows.\n`)}
  finally{busy(null)}};
async function aligerarAR(grupo){
  const {mergeVertices}=await import('three/addons/utils/BufferGeometryUtils.js');
  let simplificador;
  try{
    const {MeshoptSimplifier}=await import('https://cdn.jsdelivr.net/npm/meshoptimizer@0.22.0/meshopt_simplifier.module.js');
    await MeshoptSimplifier.ready;
    if(MeshoptSimplifier.supported)simplificador=MeshoptSimplifier;
  }catch{console.warn('Se usará la compresión básica de geometría')}
  grupo.traverse(o=>{
    if(!o.isMesh||o.isSkinnedMesh||Object.keys(o.geometry.morphAttributes).length)return;
    const copia=o.geometry.clone();
    copia.deleteAttribute('uv0');
    let geo=mergeVertices(copia,1e-6);
    if(simplificador&&geo.index.count>3000&&!Array.isArray(o.material)&&geo.groups.length<=1&&geo.attributes.position.array instanceof Float32Array){
      const pos=geo.attributes.position;
      const indices=Uint32Array.from(geo.index.array);
      const [reducidos]=simplificador.simplify(indices,pos.array,3,Math.floor(indices.length/12)*3,.002);
      if(reducidos.length>=3&&reducidos.length<indices.length){
        geo.setIndex(new THREE.BufferAttribute(reducidos,1));
        geo.clearGroups();
        geo=mergeVertices(geo.toNonIndexed(),1e-6);
      }
    }
    o.geometry=geo;
  });
}
const base64=bytes=>new Promise((resolve,reject)=>{const lector=new FileReader();
  lector.onload=()=>resolve(lector.result.split(',')[1]);lector.onerror=()=>reject(lector.error);lector.readAsDataURL(new Blob([bytes]))});
const LEEME_AR=(nombre,medidas)=>nombre+' · '+medidas+'\n\nExtrae el ZIP completo y abre index.html con doble clic: verás el modelo 3D girable (necesita internet). '+
  'La realidad aumentada solo funciona en el teléfono: publica la carpeta completa en un sitio HTTPS y abre el enlace desde el celular. Al publicar puedes omitir modelo-local.js.';
const exportAR=async (z0,ligero=false)=>{
  if(!root)return;
  busy('Preparando modelo AR (GLB)…');highlight(false);
  try{const g=new THREE.Group();g.add(vidrioAR(cleanClone()));g.updateMatrixWorld(true);
    if(ligero){busy('Reduciendo el detalle del modelo…');await aligerarAR(g)}
    const glb=await new GLTFExporter().parseAsync(g,{binary:true,maxTextureSize:ligero?768:Infinity});
    busy('Preparando modelo para iPhone (USDZ)…');
    let usdz=null;
    // USDZ no interpreta DoubleSide. La conversión solo afecta a la copia de iOS.
    const soloIOS=new Set();
    g.traverse(o=>{
      if(!o.isMesh)return;
      const frontal=m=>{
        if(m.side!==THREE.DoubleSide)return m;
        const copia=m.clone();copia.side=THREE.FrontSide;soloIOS.add(copia);return copia;
      };
      o.material=Array.isArray(o.material)?o.material.map(frontal):frontal(o.material);
    });
    try{const ex=new USDZExporter();
      usdz=ex.parseAsync?await ex.parseAsync(g,{maxTextureSize:ligero?768:1024}):await new Promise((res,rej)=>{const r=ex.parse(g,res,rej);if(r&&r.then)r.then(res,rej);else if(r)res(r)})}
    catch(e){console.warn(e)}finally{soloIOS.forEach(m=>m.dispose())}
    const name=$('#pname').value||'Mueble',zip=ligero?z0:z0.folder('Realidad aumentada');
    zip.file('modelo.glb',glb);if(usdz)zip.file('modelo.usdz',usdz);
    const lado=ligero?720:1200,vista=shot(lado,lado);
    const foto=onBg(recortar(vista,cropRect(vista),lado*.04,false)).toDataURL('image/jpeg',ligero ? .74 : .92);
    const medidas=[size.x,size.z,size.y].map(v=>Math.round(v*100)).join(' × ')+' cm';
    zip.file('index.html',paginaAR(name,medidas,!!usdz,foto,ligero));
    if(!ligero)zip.file('vista-previa.jpg',foto.split(',')[1],{base64:true});
    zip.file('modelo-local.js',modeloLocal(await base64(glb)));
    zip.file('LEEME.txt',LEEME_AR(name,medidas));
    busy(null);highlight();
    if(ligero)return !!usdz;
    if(!usdz)toast('El GLB quedó listo; el USDZ para iPhone no se pudo generar con este modelo')}
  catch(e){busy(null);highlight();throw new Error('No se pudo exportar AR. '+(e?.message||''))}};

[['oGiro','optGiro'],['oGlb','optGlb'],['oAR','optAR']].forEach(([c,o])=>$('#'+c).onchange=e=>$('#'+o).hidden=!e.target.checked);
if(!pt){['#equal','#gQual'].forEach(s=>{$(s).value='0';[...$(s).options].forEach(o=>o.disabled=o.value!=='0')});$('#tReal').disabled=true;$('#tReal').title='Este equipo no soporta trazado de rayos en el navegador'}
/* modelo ultraligero compactado con Blender: GLB + USDZ + página */
async function paqueteMovil(nombre){
  if(!root||!window.JSZip)throw new Error('Carga un modelo y comprueba la conexión.');
  busy('Compactando con Blender…');
  await esperarTexturas();
  const grupo=vidrioAR(cleanClone());
  const entrada=await new GLTFExporter().parseAsync(grupo,{binary:true,maxTextureSize:768});
  const respuesta=await local('/api/ar-movil',{method:'POST',body:entrada});
  if(!respuesta)throw new Error('Reinicia iniciar-estudio.bat para activar el modo ultraligero.');
  if(!respuesta.ok)throw new Error((await respuesta.text()).slice(0,160));
  const zip=await JSZip.loadAsync(await respuesta.arrayBuffer());
  const [glb,usdz]=await Promise.all(['modelo.glb','modelo.usdz'].map(k=>zip.file(k).async('uint8array')));
  const vista=shot(560,560);
  const foto=onBg(recortar(vista,cropRect(vista),22,false)).toDataURL('image/jpeg',.7);
  const medidas=[size.x,size.z,size.y].map(v=>Math.round(v*100)).join(' × ')+' cm';
  zip.file('index.html',paginaAR(nombre,medidas,true,foto,true));
  return {zip,glb,usdz,medidas}}
$('#arPublicar').onclick=()=>exclusivo(async()=>{
  const estado=$('#pesoAR'),nombre=$('#pname').value||'Mueble';estado.textContent='';
  const {zip}=await paqueteMovil(nombre);
  busy('Publicando en internet…');
  const envio=new JSZip();for(const k of ['index.html','modelo.glb','modelo.usdz'])envio.file(k,await zip.file(k).async('uint8array'));
  const r=await local('/api/publicar-ar',{method:'POST',headers:{'X-Nombre':slug(nombre)},body:await envio.generateAsync({type:'blob'})});
  if(!r)throw new Error('Reinicia iniciar-estudio.bat para poder publicar.');
  if(!r.ok)throw new Error((await r.text()).slice(0,200));
  const {url}=await r.json();busy(null);
  $('#arUrl').value=url;$('#qrGen').click();
  let copiado=false;try{await navigator.clipboard.writeText(url);copiado=true}catch{}
  estado.innerHTML='Publicado: <a href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(url)+'</a>';
  toast(copiado?'Enlace copiado. Pégalo en WhatsApp o correo, o comparte el QR.':'Publicado. Copia el enlace o comparte el QR.')});
$('#arMovil').onclick=()=>exclusivo(async()=>{
  const estado=$('#pesoAR'),nombre=$('#pname').value||'Mueble';
  estado.textContent='';
  const {zip,glb,usdz,medidas}=await paqueteMovil(nombre);
  zip.file('modelo-local.js',modeloLocal(await base64(glb)));
  zip.file('LEEME.txt',LEEME_AR(nombre,medidas));
  const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE'});
  const kb=n=>Math.round(n/1000)+' KB';
  estado.textContent='GLB '+kb(glb.length)+' · USDZ '+kb(usdz.length)+' · ZIP '+kb(blob.size);
  await save(slug(nombre)+'-ar-ultraligero.zip',blob);
});
$('#arLigero').onclick=()=>exclusivo(async()=>{
  if(!root||!window.JSZip)throw new Error('Carga un modelo y comprueba la conexión.');
  const zip=new JSZip(),estado=$('#pesoAR');
  estado.textContent='';
  busy('Preparando texturas…');
  await esperarTexturas();
  const ios=await exportAR(zip,true);
  busy('Comprimiendo ZIP ligero…');
  const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:6}});
  estado.textContent='ZIP ligero · '+(blob.size/1e6).toFixed(2)+' MB'+(ios?' · Android e iPhone':' · Solo Android, falló el USDZ');
  await save(slug($('#pname').value||'mueble')+'-ar-ligero.zip',blob);
});
$('#eRun').onclick=()=>exclusivo(async()=>{const jobs=[];
  if($('#oGiro').checked)jobs.push(exportGiro);if($('#oGlb').checked)jobs.push(exportGLB);if($('#oAR').checked)jobs.push(exportAR);
  if(!jobs.length)return toast('Marca al menos una exportación');
  if(!window.JSZip)return toast('No se cargó el compresor ZIP; recarga la página');
  const name=$('#pname').value||'Mueble',top=new JSZip(),z=top.folder(slug(name));
  $('#eRun').disabled=true;
  try{await esperarTexturas();for(const j of jobs)await j(z);
    if(FS&&$('#toFold').checked){const r=await zipToFolder(top);busy(null);toast(`${r.n} archivo${r.n!==1?'s':''} guardado${r.n!==1?'s':''} en tu carpeta`);if(r.first)fGo(r.first);return}
    busy('Comprimiendo…');const blob=await top.generateAsync({type:'blob'});busy(null);await save(`${slug(name)}.zip`,blob)}
  catch(e){busy(null);toast(e?.message==='cancelado'?'Render cancelado':'Error al exportar: '+(e?.message||''))}
  finally{$('#eRun').disabled=false}});
/* QR */
let qrReady=false;
function invalidarQR(){
  qrReady=false;$('#qrDl').disabled=true;
  const qr=$('#qr');qr.getContext('2d').clearRect(0,0,qr.width,qr.height);
}
$('#arUrl').addEventListener('input',invalidarQR);
$('#pname').addEventListener('input',invalidarQR);
$('#qrGen').onclick=()=>{
  const u=$('#arUrl').value.trim();
  if(!enlaceQR(u))return toast('Pega el enlace completo, empezando por https://');
  if(!window.qrcode)return toast('No se cargó el generador de QR; recarga la página');
  const q=qrcode(0,'M');
  try{q.addData(new URL(u).href);q.make()}
  catch{return toast('El enlace es demasiado largo para el código QR. Usa una dirección más corta.')}
  const c=$('#qr'),x=c.getContext('2d'),n=q.getModuleCount(),S=c.width,m=Math.floor(S/(n+8)),o=Math.floor((S-m*n)/2);
  x.fillStyle='#fff';x.fillRect(0,0,S,S);x.fillStyle='#000';
  for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(q.isDark(r,k))x.fillRect(o+k*m,o+r*m,m,m);
  qrReady={url:u,nombre:$('#pname').value};$('#qrDl').disabled=false};
$('#qrDl').onclick=async()=>{if(!qrReady||qrReady.url!==$('#arUrl').value.trim()||qrReady.nombre!==$('#pname').value)return invalidarQR();
  const q=$('#qr'),c=document.createElement('canvas');c.width=q.width;c.height=q.height+90;const x=c.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(q,0,0);
  x.fillStyle='#111';x.textAlign='center';x.font='600 30px Inter, sans-serif';x.fillText($('#pname').value||'Mueble',c.width/2,q.height+20);
  x.font='22px Inter, sans-serif';x.fillStyle='#555';x.fillText('Escanea para verlo en tu espacio',c.width/2,q.height+58);
  save(`qr-ar-${slug($('#pname').value)}.png`,await toBlob(c,'image/png'),'Realidad aumentada/'+winName($('#pname').value))};

/* ---------- carga de archivos ---------- */
async function loadFile(f){
  if(!f)return;
  if(/\.lince$/i.test(f.name))return abrirProyecto(f);
  await reemplazar(async()=>{
    busy('Abriendo '+f.name+'…');
    const entrada=await importarModelo(f,{FIN,dirty,IMGX,EXT,local,busy,copiar:true});
    setModel(entrada.obj,entrada.nombre,entrada.ext);
    archivoBase=entrada.file;ejemplo=null;
    if(entrada.capas){byLayer=true;renderPieces()}
    toast(entrada.mensaje);
  });
}
$('#mfile3d').onchange=e=>{loadFile(e.target.files[0]);e.target.value=''};
let dc=0;
view.addEventListener('dragenter',e=>{e.preventDefault();dc++;$('#drop').hidden=false});
view.addEventListener('dragover',e=>e.preventDefault());
view.addEventListener('dragleave',()=>{if(--dc<=0){dc=0;$('#drop').hidden=true}});
view.addEventListener('drop',e=>{e.preventDefault();dc=0;$('#drop').hidden=true;loadFile(e.dataTransfer.files[0])});

/* ---------- ejemplo ---------- */
function loadDemo(k,esperadas=null){
  archivoBase=null;ejemplo=k;
  if(k==='silla'){setModel(nameLayers(demoChair(),[[/Asiento|Espaldar$|Apoyabrazo/,'TAPIZADO'],[/Columna|Base|Mecanismo/,'CROMO'],[/Rodachina/,'RODACHINAS'],[/./,'ESTRUCTURA']]),'Silla operativa','demo',esperadas);byLayer=false;renderPieces();
    pieces.forEach(p=>{const id=p.tapiz?'t2':/Columna|Base|Mecanismo/.test(p.name)?'m1':'m3';setPiece(p,id,0)})}
  else{setModel(nameLayers(demo(),[[/Superficie|Costado/,'MELAMINA-ROBLE'],[/Faldón/,'MELAMINA-GRIS'],[/Cajonera/,'MELAMINA-BLANCO'],[/Frente/,'FRENTES'],[/Manija/,'MANIJAS']]),'Escritorio ejecutivo','demo',esperadas);filt='todos';
    const preset={'Superficie':'s1','Costado izquierdo':'s1','Costado derecho':'s1','Faldón':'s5','Cajonera cuerpo':'s4'};
    pieces.forEach(p=>{const id=preset[p.name]||(p.name.startsWith('Frente')?'s2':p.name.startsWith('Manija')?'m1':null);if(id)setPiece(p,id,0)})}
  renderPieces();renderLib()}
$('#dDesk').onclick=()=>reemplazar(()=>loadDemo('escritorio'));
$('#dChair').onclick=()=>reemplazar(()=>loadDemo('silla'));
window.__estudio={get pt(){return pt},matById,get sel(){return sel},assign,pieces:()=>pieces,setLive,renderPT,frame,loadDemo,applyEnv,scene,cam};

/* ---------- mi carpeta (como la carpeta de recursos de KeyShot) ---------- */
let DESK=null,FS=null,froot=lsGet('lince-carpeta')||'~/Documents/Estudio Lince',fcur=['Renders'],fArmed=null,fUrls=[];
const FOLD=['Renders','Giro 360','Realidad aumentada','Modelos 3D','Materiales','Iluminación HDRI','Otros'];
const ZMAP={'Render':'Renders','Giro 360':'Giro 360','Modelo 3D':'Modelos 3D','Realidad aumentada':'Realidad aumentada'};
function winName(s){return String(s||'Mueble').replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim().replace(/[. ]+$/,'').slice(0,80)||'Mueble'}
function jp(...a){return a.filter(x=>x!==''&&x!=null).join('/')}
async function uniquePath(p){if(!await FS.exists(p))return p;const m=p.match(/^(.*?)(\.[^./]+)?$/);for(let i=2;i<999;i++){const q=`${m[1]} (${i})${m[2]||''}`;if(!await FS.exists(q))return q}return p}
async function writeBlob(path,blob){await FS.mkdir(path.replace(/\/[^/]*$/,''),{recursive:true});await FS.writeFile(path,new Uint8Array(await blob.arrayBuffer()))}
async function zipToFolder(top){const prod=winName($('#pname').value);let n=0,first=null;const files=Object.values(top.files).filter(f=>!f.dir);
  for(const zf of files){const parts=zf.name.split('/');parts.shift();const sub=ZMAP[parts.shift()]||'Otros';
    let dest=jp(froot,sub,prod,...parts);if(sub==='Renders')dest=await uniquePath(dest);
    if(n%5===0)busy(`Guardando en tu carpeta: ${n+1} de ${files.length}…`);
    await FS.mkdir(dest.replace(/\/[^/]*$/,''),{recursive:true});await FS.writeFile(dest,await zf.async('uint8array'));n++;if(!first)first=[sub,prod]}
  return {n,first}}
const EXT=n=>(n.match(/\.([^.]+)$/)||[,''])[1].toLowerCase();
const IMGX=/^(png|jpe?g|webp|gif|bmp)$/,MODX=/^(glb|gltf|obj|fbx|ksp|bip)$/;
function fGo(path){fcur=Array.isArray(path)?path:[path];document.querySelector('[data-tab=carpeta]')&&renderFold()}
async function renderFold(){if(!FS)return;
  const dir=jp(froot,...fcur);fUrls.forEach(u=>URL.revokeObjectURL(u));fUrls=[];
  $('#fPath').textContent=froot.replace(/^~\//,'').split('/').join(' › ');
  $('#fCats').innerHTML=FOLD.map(d=>`<button type="button" class="btn${fcur[0]===d?' on':''}" data-fc="${esc(d)}">${esc(d)}</button>`).join('');
  $('#fCrumb').innerHTML=fcur.map((d,i)=>`<button type="button" data-fx="${i}">${esc(d)}</button>`).join(' › ');
  let ents=[];
  try{ents=await FS.readdir(dir)}catch(e){if(/ENOENT/.test(e.message)){try{await FS.mkdir(dir,{recursive:true})}catch(_){}}else{$('#fList').textContent='No pude leer la carpeta: '+e.message;return}}
  ents=ents.filter(e=>!e.name.startsWith('.')&&!/^(desktop\.ini|thumbs\.db)$/i.test(e.name));
  const st=await Promise.all(ents.map(e=>e.isFile?FS.stat(jp(dir,e.name)).catch(()=>null):null));
  const rows=ents.map((e,i)=>({e,st:st[i]})).sort((a,b)=>(b.e.isDirectory-a.e.isDirectory)||(b.st?.mtimeMs||0)-(a.st?.mtimeMs||0)||a.e.name.localeCompare(b.e.name,'es',{numeric:true}));
  if(!rows.length){$('#fList').innerHTML=`<p class="note">Vacía. Lo que exportes con «Guardar en mi carpeta» aparece aquí, o usa «Subir archivos aquí».</p>`;return}
  $('#fList').innerHTML=rows.map(({e,st},i)=>{const x=EXT(e.name);
    const inMat=fcur[0]==='Materiales';
    const act=e.isDirectory?'Abrir':MODX.test(x)?'Cargar':x==='hdr'?'Usar luz':x==='zip'&&inMat?'Importar':IMGX.test(x)&&inMat?'Crear material':'Abrir';
    const info=e.isDirectory?'Carpeta':`${x.toUpperCase()} · ${st?(st.size>1e6?(st.size/1e6).toFixed(1)+' MB':Math.max(1,Math.round(st.size/1e3))+' KB'):''}${st?' · '+new Date(st.mtimeMs).toLocaleDateString('es-CO',{day:'numeric',month:'short'}):''}`;
    return `<div class="fi" data-i="${i}"><i data-th="${i}">${e.isDirectory?'▤':esc(x.toUpperCase())}</i><div><b title="${esc(e.name)}">${esc(e.name)}</b><span>${info}</span></div>
      <button type="button" class="btn" data-fa="${i}">${act}</button>${e.isDirectory&&fcur[0]==='Materiales'?`<button type="button" class="btn" data-fm="${i}">Crear materiales</button>`:''}${e.isFile?`<button type="button" class="btn" data-fs="${i}" title="Mostrar en el Explorador">↗</button>`:''}<button type="button" class="btn${fArmed===e.name?' warn':''}" data-fd="${i}" title="Enviar a la papelera">${fArmed===e.name?'¿Papelera?':'×'}</button></div>`}).join('');
  $('#fList')._rows=rows;$('#fList')._dir=dir;
  let k=0;for(const [i,{e,st}] of rows.entries()){if(!e.isFile||!IMGX.test(EXT(e.name))||!st||st.size>25e6||k++>48)continue;
    try{const b=await FS.readFile(jp(dir,e.name));if($('#fList')._dir!==dir)return;const u=URL.createObjectURL(new Blob([b]));fUrls.push(u);const el=$(`[data-th="${i}"]`);if(el){el.style.backgroundImage=`url('${u}')`;el.textContent=''}}catch(_){}}}
$('#fCats').onclick=e=>{const b=e.target.closest('[data-fc]');if(b)fGo([b.dataset.fc])};
$('#fCrumb').onclick=e=>{const b=e.target.closest('[data-fx]');if(b)fGo(fcur.slice(0,+b.dataset.fx+1))};
$('#fRef').onclick=()=>renderFold();
$('#fOpen').onclick=()=>DESK.shell.openPath(jp(froot,...fcur)).catch(e=>toast('No pude abrir la carpeta: '+e.message));
$('#fList').onclick=async e=>{const L=$('#fList'),rows=L._rows,dir=L._dir;if(!rows)return;
  const b=e.target.closest('[data-fa],[data-fs],[data-fd],[data-fm]');if(!b)return;
  const i=+(b.dataset.fa??b.dataset.fs??b.dataset.fd??b.dataset.fm),{e:en}=rows[i],path=jp(dir,en.name),x=EXT(en.name);
  try{
    if(b.dataset.fd!==undefined){if(fArmed!==en.name){fArmed=en.name;renderFold();setTimeout(()=>{if(fArmed===en.name){fArmed=null;renderFold()}},3500);return}
      fArmed=null;await DESK.shell.trashItem(path);toast(en.name+' quedó en la Papelera de reciclaje');renderFold();return}
    if(b.dataset.fs!==undefined)return DESK.shell.showItemInFolder(path);
    if(b.dataset.fm!==undefined)return matsFromFolder(path,en.name);
    if(en.isFile&&IMGX.test(x)&&fcur[0]==='Materiales'){/* junta los mapas hermanos: madera_color, madera_normal… */
      const sib=rows.filter(r=>r.e.isFile&&IMGX.test(EXT(r.e.name))&&stemOf(r.e.name)===stemOf(en.name)).map(r=>r.e.name);
      busy('Leyendo '+en.name+'…');const fs=[];for(const n of sib)fs.push(new File([await FS.readFile(jp(dir,n))],n));busy(null);
      $('.add').open=true;return importFiles(fs)}
    if(en.isDirectory)return fGo([...fcur,en.name]);
    if(MODX.test(x)||x==='hdr'||(x==='zip'&&fcur[0]==='Materiales')){busy('Leyendo '+en.name+'…');const f=new File([await FS.readFile(path)],en.name);busy(null);
      if(MODX.test(x))return loadFile(f);if(x==='hdr')return loadHDR(f,false);return importFiles([f])}
    await DESK.shell.openPath(path)}
  catch(err){busy(null);toast('No se pudo: '+(err?.message||'error'))}};
function stemOf(n){return n.toLowerCase().replace(/\.[^.]+$/,'').replace(/[_\-. ](\d+k|\d{3,4}px)(?=[_\-. ]|$)/g,'').replace(/[_\-. ]+(base.?colou?r|colou?r|col|diff(use)?|albedo|base|nrm|normal(gl|dx)?|nor([_\-. ]?(gl|dx))?|rough(ness)?|gloss(iness)?|metal(ness|lic)?|disp(lacement)?|height|bump|alpha|opacity|ao|ambient.?occlusion|arm|orm|spec(ular)?|[nbl])$/,'').replace(/[_\-. ]+$/,'')}
/* una carpeta = un material con sus mapas, o un material por imagen (catálogos de melamina) */
async function matsFromFolder(path,name){busy('Leyendo '+name+'…');
  try{const ents=(await FS.readdir(path)).filter(e=>e.isFile&&IMGX.test(EXT(e.name)));if(!ents.length)throw new Error('La carpeta no tiene imágenes');
    const files=[];for(const e of ents)files.push({name:e.name,blob:new Blob([await FS.readFile(jp(path,e.name))])});
    const kinds=files.map(f=>mapKind('_'+f.name.slice(0)));const fams={};files.forEach(f=>{(fams[stemOf(f.name)]=fams[stemOf(f.name)]||[]).push(f)});
    let n=0;const cat=/tela|fabric|cloth|cuero|leather|denim/i.test(path)?'tapiz':/metal|acero|steel|alumin/i.test(path)?'metal':'madera';
    for(const fam of Object.values(fams)){const r=await groupMaps(fam);if(!Object.keys(r.maps).length)continue;
      const nm=fam.length===1?fam[0].name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim():r.name;
      busy(`Creando ${n+1} de ${Object.keys(fams).length}: ${nm}…`);
      await saveMat({cat,nombre:nm.slice(0,60),ref:name.slice(0,40),ancho:60,alto:60,acabado:r.maps.metal?'metal':cat==='tapiz'?'tela':'mate',color:'#ffffff',dx:r.dx||undefined},r.maps);n++}
    toast(`${n} material${n!==1?'es':''} creado${n!==1?'s':''} en tu biblioteca. Ajusta el tamaño de la veta de cada uno.`)}
  catch(err){toast('No se pudo: '+(err?.message||''))}
  busy(null)}
/* copiar texturas y renders de KeyShot antes de desinstalarlo */
const KS='C:/Users/Public/Documents/KeyShot Studio';
async function walkCopy(src,dst,filter,st){let ents=[];try{ents=await FS.readdir(src)}catch(e){return}
  for(const e of ents){const a=jp(src,e.name),b=jp(dst,e.name);
    if(e.isDirectory){await walkCopy(a,b,filter,st);continue}
    if(!e.isFile||!filter(e.name))continue;
    try{if(await FS.exists(b)){st.skip++;continue}const sz=(await FS.stat(a)).size;if(sz>60e6){st.skip++;continue}
      await FS.mkdir(dst,{recursive:true});await FS.copyFile(a,b);st.n++;st.mb+=sz/1e6;
      if(st.n%10===0)busy(`Copiando de KeyShot: ${st.n} archivos (${Math.round(st.mb)} MB)…`)}catch(_){st.err++}}}
$('#fKS').onclick=async()=>{
  if(!await FS.exists(KS+'/Textures').catch(()=>false))return toast('No encontré la carpeta de KeyShot en Documentos públicos');
  const st={n:0,skip:0,err:0,mb:0};busy('Copiando de KeyShot…');
  try{await walkCopy(KS+'/Textures',jp(froot,'Materiales','Texturas de KeyShot'),n=>IMGX.test(EXT(n)),st);
    await walkCopy(KS+'/Renderings',jp(froot,'Renders','Renders de KeyShot'),n=>/^(png|jpe?g|tiff?|exr|psd|bmp)$/.test(EXT(n)),st);
    await walkCopy(KS+'/Animations',jp(froot,'Giro 360','Animaciones de KeyShot'),n=>/^(mp4|mov|avi|gif|png|jpe?g)$/.test(EXT(n)),st);
    toast(`Copiados ${st.n} archivos (${Math.round(st.mb)} MB)${st.skip?`, ${st.skip} ya estaban o eran muy grandes`:''}${st.err?`, ${st.err} con error`:''}. Revisa Materiales › Texturas de KeyShot.`);fGo(['Materiales','Texturas de KeyShot'])}
  catch(err){toast('Se detuvo la copia: '+(err?.message||''))}
  busy(null)};
$('#fUp').onchange=async e=>{const fs=[...e.target.files];e.target.value='';if(!fs.length)return;
  const sub=fcur.length?fcur:['Otros'];let n=0;
  try{for(const f of fs){busy(`Subiendo ${n+1} de ${fs.length}…`);await writeBlob(await uniquePath(jp(froot,...sub,f.name)),f);n++}toast(`${n} archivo${n!==1?'s':''} en ${sub.join(' › ')}`)}
  catch(err){toast('No se pudo copiar: '+(err?.message||''))}
  busy(null);fGo(sub)};
$('#fRootForm').onsubmit=async e=>{e.preventDefault();const v=$('#fRoot').value.trim().replace(/[\\]+/g,'/').replace(/\/+$/,'');if(!v)return;
  try{await FS.mkdir(v,{recursive:true});froot=v;lsSet('lince-carpeta',v);for(const d of FOLD)await FS.mkdir(jp(froot,d),{recursive:true});toast('Carpeta lista');fGo(['Renders'])}
  catch(err){toast('No pude usar esa carpeta: '+(err?.message||''))}};
async function fEnable(){FS=DESK.fs;$('#fOff').hidden=true;$('#fOn').hidden=false;$('#toFoldBox').hidden=false;$('#fRoot').value=froot;
  try{for(const d of FOLD)await FS.mkdir(jp(froot,d),{recursive:true})}catch(e){toast('No pude crear la carpeta: '+e.message)}
  renderFold()}
async function fSetup(){
  if(!DESK)return;
  if(!DESK.fs){const st=await DESK.install?.state?.().catch(()=>'unavailable');const b=$('#fInstall');
    if(st==='available'){b.hidden=false;b.textContent='Instalar como app';b.onclick=()=>DESK.install.request().then(r=>{if(r==='installed')$('#fOffTx').textContent='Listo. Abre «Estudio de materiales 3D» desde tus apps y entra a la pestaña Carpeta.'}).catch(()=>{})}
    else if(st==='installed'&&DESK.install.open){b.hidden=false;b.textContent='Abrir la app';$('#fOffTx').textContent='Ya está instalada como app. La carpeta funciona dentro de esa ventana.';b.onclick=()=>DESK.install.open().catch(()=>{})}
    return}
  $('#fOffTx').textContent='Esta ventana es la app de escritorio. Falta darle permiso para escribir en tu carpeta.';
  const st=await DESK.permissions.state('full-access').catch(()=>'unavailable');
  if(st==='granted')return fEnable();
  const g=$('#fGrant');g.hidden=false;
  if(st==='denied'){g.textContent='Revisar permisos';g.onclick=()=>DESK.permissions.manage().then(fSetup).catch(()=>{});return}
  if(st==='unavailable'){$('#fOffTx').textContent='El permiso de archivos no está disponible ahora. Cierra y vuelve a abrir la app, o revisa que estés en tu organización en la app de Claude.';g.textContent='Intentar de nuevo';g.onclick=fSetup;return}
  g.textContent='Dar acceso a la carpeta';g.onclick=async()=>{try{const r=await DESK.permissions.request(['full-access']);if(r['full-access']==='granted'){g.hidden=true;fEnable()}else toast('Sin permiso no puedo guardar en tu carpeta; las exportaciones seguirán saliendo como ZIP')}catch(e){toast('No se pudo pedir el permiso: '+e.message)}}}
document.querySelector('.tabs').addEventListener('click',e=>{if(e.target.closest('[data-tab=carpeta]')&&FS)renderFold()});

/* ---------- capacidades (biblioteca compartida, descargas) ---------- */
(async()=>{
  const C=window.claude;
  if(C?.use)C.use('desktop').then(d=>{DESK=d;fSetup()}).catch(()=>{});
  if(!C?.use){$('#fOff').hidden=true;$('#carpetaLocal').hidden=false;$('#libStatus').textContent='Los materiales locales se incluyen en el borrador y en tu proyecto .lince.';return}
  const [d,a,dl]=await Promise.all([C.use('db'),C.use('assets'),C.use('downloads')]);
  DB=d;ASSETS=a;DL=dl;
  if(!d){$('#libStatus').textContent='Los materiales locales se incluyen en el borrador y en tu proyecto .lince.';return}
  $('#libStatus').textContent=a?'Tus materiales quedan guardados aquí y los ve quien abra esta página.':'Puedes ver la biblioteca; solo los editores pueden subir fotos de texturas.';
  const t=setTimeout(()=>$('#libStatus').textContent='La biblioteca está tardando en responder…',10000);
  d.collection('materiales').onSnapshot(s=>{
    if(!s.metadata.fromCache)clearTimeout(t);
    userMats=s.docs.map(x=>norm({...x.data(),docId:x.id},'u_'+x.id)).sort((p,q)=>q.creado-p.creado);
    renderLib();
    pieces.forEach(p=>{if(p.mat?.startsWith('u_')&&matById(p.mat))setPiece(p,p.mat,p.rot,p.ajustes)});highlight();renderPieces();
  },()=>{clearTimeout(t);$('#libStatus').textContent='No se pudo leer la biblioteca guardada.'});
})();

/* ---------- proyectos y recuperación ---------- */
let archivoBase=null,ejemplo=null;
const actualizarFoto=controlesFoto($,local);
const sesion=crearSesion({
  capturar:capturarProyecto,restaurar:restaurarProyecto,avisar:toast,
  descargar:async(nombre,blob)=>{
    const filename=slug(nombre)+'.lince';
    if(DL)await DL.save({filename,data:blob});
    else await save(filename,blob);
  },
  estado:txt=>{
    const estado=$('#projectStatus');
    estado.title=estado.textContent=txt;
  },
  esperar:()=>dnd.on||ocupado
});
function cambio(){sesion.cambio()}

function capturarProyecto(){
  const usados=new Set(pieces.map(p=>p.mat));
  const materiales=allMats().filter(m=>usados.has(m.id)||localMats.includes(m));
  const estado={
    nombre:$('#pname').value||'Mueble',ejemplo,unidad:$('#units').value,
    porCapas:byLayer,autoUV:$('#autouv').checked,edicion:snap(),
    escena:escenaActual(),vistas:structuredClone(cams),
    camara:{p:cam.position.toArray(),t:controls.target.toArray(),mm:+$('#lens').value,
      dof:$('#dof').checked,fstop:$('#fstop').value}
  };
  return empaquetar(estado,archivoBase,archivoHDR,materiales);
}

async function restaurarProyecto(datos){
  const m=validarProyecto(datos.manifest);
  const file=m.archivo?new File([datos.recursos.modelo],m.archivo):null;
  const entrada=file?await importarModelo(file,{FIN,dirty,IMGX,EXT,local,busy}):null;
  const hdr=m.hdr?new File([datos.recursos.luz],m.hdr):null;
  const nuevos=abrirMateriales(datos,SAMPLES);
  let texturaHDR;
  const previo={ejemplo,archivoBase};
  try{
    if(hdr)texturaHDR=await leerHDR(hdr);
    if(entrada)setModel(entrada.obj,m.nombre,entrada.ext,m.edicion.piezas);
    else loadDemo(m.ejemplo,m.edicion.piezas);
  }catch(error){
    texturaHDR?.dispose();ejemplo=previo.ejemplo;archivoBase=previo.archivoBase;
    nuevos.urls.forEach(url=>URL.revokeObjectURL(url));throw error;
  }
  archivoBase=file;ejemplo=m.ejemplo;
  urlsProyecto.forEach(url=>URL.revokeObjectURL(url));
  urlsProyecto=nuevos.urls;
  localMats=nuevos.materiales.filter(r=>!r.muestra&&!r.catalogo);
  vinculados=nuevos.materiales.filter(r=>r.muestra||r.catalogo);
  $('#pname').value=m.nombre;
  $('#units').value=m.unidad;$('#autouv').checked=m.autoUV;
  byLayer=m.porCapas;applyUnits(true);
  // La plantilla de ejemplo puede tener el mismo ID y parámetros diferentes.
  for(const p of pieces)if(p.mat)setPiece(p,null,0);
  restaurarEdicion(m.edicion);
  cams=m.vistas;
  if(hdr)instalarHDR(hdr,texturaHDR);
  else if(archivoHDR){
    archivoHDR=null;ENVS.hdr?.tex.dispose();delete ENVS.hdr;envKey='estudio';
  }
  loadScene(m.escena);
  cam.position.fromArray(m.camara.p);controls.target.fromArray(m.camara.t);
  $('#dof').checked=m.camara.dof;$('#fstop').value=m.camara.fstop;
  controls.update();applyDof();actualizarFoto();dirty();
}

async function exclusivo(operacion){
  if(ocupado||dnd.on)return;
  ocupado=true;
  const liberar=bloquearInterfaz($('#busy')),girar=controls.autoRotate;
  controls.autoRotate=false;controls.enabled=false;
  const pausa=paused;
  paused=true;
  try{await operacion()}
  catch(error){console.error(error);toast(error?.message||'Operación interrumpida')}
  finally{
    ocupado=false;paused=pausa;controls.enabled=true;
    controls.autoRotate=girar&&$('#tSpin').classList.contains('on');
    busy(null);liberar();ajustarVisor();highlight();dirty();
  }
}
function reemplazar(operacion,desdeArchivo=false){
  return exclusivo(()=>sesion.reemplazar(operacion,desdeArchivo));
}
function abrirProyecto(f){
  if(!f)return;
  return reemplazar(async()=>{
    busy('Abriendo proyecto…');
    await restaurarProyecto(await leerArchivo(f));
    toast('Proyecto abierto');
  },true);
}
$('#projectSave').onclick=()=>exclusivo(async()=>{
  busy('Preparando proyecto…');await sesion.guardar();
});
$('#projectOpen').onclick=()=>$('#projectFile').click();
$('#carpetaLocal').onclick=e=>{
  const boton=e.target.closest('button[data-accion]');
  if(boton)$('#'+boton.dataset.accion).click();
};
$('#projectFile').onchange=e=>{abrirProyecto(e.target.files[0]);e.target.value=''};
$('#pname').addEventListener('input',cambio);
for(const id of ['autouv','units','dof','fstop']){
  $('#'+id).addEventListener('change',cambio);
}
for(const id of ['tFit','camSave','cams','views']){
  $('#'+id).addEventListener('click',cambio);
}
controls.addEventListener('end',()=>{if(!ocupado)cambio()});
$('#tSpin').addEventListener('click',()=>{if(!controls.autoRotate)cambio()});
window.addEventListener('keydown',e=>{
  if(ocupado||dnd.on||e.defaultPrevented||(!e.ctrlKey&&!e.metaKey))return;
  const tecla=e.key.toLowerCase();
  if(tecla==='s'||tecla==='o'){
    e.preventDefault();
    $(tecla==='s'?'#projectSave':'#projectOpen').click();
  }else if(!e.target.closest('input,textarea,select,[contenteditable]')&&(tecla==='y'||tecla==='z')){
    e.preventDefault();moverHistorial(tecla==='y'||e.shiftKey);
  }
});

initUI();
ajustarVisor();
loadScene();
loadDemo('escritorio');
renderer.render(scene,cam);
window.__ok=true;
busy('Buscando el último borrador…');
await exclusivo(async()=>{await sesion.iniciar()});

}
