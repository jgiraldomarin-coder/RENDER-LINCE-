// El archivo .lince es un ZIP. El borrador usa los mismos registros sin comprimirlos en cada cambio.
const VERSION=1;
const formatos=/\.(glb|gltf|fbx|obj|ksp|bip)$/i;
const canales=['color','normal','rough','metal','ao','alpha'];
const cacheMapas=new WeakMap();

async function obtenerMapa(material,canal,url){
  let mapas=cacheMapas.get(material);
  if(!mapas){mapas=new Map();cacheMapas.set(material,mapas)}
  const anterior=mapas.get(canal);
  if(anterior?.url===url)return anterior.blob;
  const respuesta=await fetch(url);
  if(!respuesta.ok)throw new Error('Falta la textura de '+material.nombre);
  const blob=await respuesta.blob();
  mapas.set(canal,{url,blob});
  return blob;
}

function comprobar(condicion){
  if(!condicion)throw new Error('Proyecto incompleto o incompatible. Se conserva la sesión actual.');
}

export function validarProyecto(m){
  comprobar(m?.version===VERSION&&typeof m.nombre==='string'&&['m','cm','mm','in'].includes(m.unidad));
  comprobar(m.archivo?formatos.test(m.archivo):['escritorio','silla'].includes(m.ejemplo));
  comprobar(m.escena?.env!=='hdr'||(typeof m.hdr==='string'&&/\.hdr$/i.test(m.hdr)));
  const camara=c=> c&&['p','t'].every(k=>Array.isArray(c[k])&&c[k].length===3&&c[k].every(Number.isFinite))
    && Number.isFinite(c.mm)&&c.mm>=18&&c.mm<=135;
  comprobar(camara(m.camara)&&Array.isArray(m.vistas)&&m.vistas.every(camara));
  comprobar(m.escena&&['blanco','transparente','color'].includes(m.escena.bgMode)
    &&['sombra','brillante','ninguno'].includes(m.escena.floorMode)&&/^#[0-9a-f]{6}$/i.test(m.escena.bgColor)
    &&['envI','envR','lens','expo'].every(k=>Number.isFinite(+m.escena[k])));
  comprobar(Array.isArray(m.materiales)&&Array.isArray(m.edicion?.piezas)&&m.edicion.piezas.length&&Array.isArray(m.edicion.seleccion));
  const ids=new Set();
  for(const r of m.materiales){
    comprobar(typeof r.id==='string'&&/^[a-z0-9_-]+$/i.test(r.id)&&!ids.has(r.id)
      &&typeof r.nombre==='string'&&Array.isArray(r.canales)&&r.canales.every(c=>canales.includes(c))
      &&[r.ancho,r.alto,r.rough].every(x=>x==null||Number.isFinite(x)));
    ids.add(r.id);
  }
  const claves=new Set();
  for(const p of m.edicion.piezas){
    comprobar(typeof p.key==='string'&&!claves.has(p.key)&&(p.mat===null||ids.has(p.mat))&&[0,1].includes(p.rot)
      &&p.ajustes&&Object.entries(p.ajustes).every(([k,v])=>['rough','ancho','alto','angulo','moverX','moverY'].includes(k)&&Number.isFinite(v)));
    claves.add(p.key);
  }
  return m;
}

export async function empaquetar(estado,archivo,hdr,materiales){
  const recursos={};
  if(archivo)recursos.modelo=archivo;
  if(hdr)recursos.luz=hdr;
  const registros=[];
  for(const m of materiales){
    const {id,nombre,cat,ref,ancho,alto,color,acabado,rough,op,dx,att,dist,muestra,catalogo}=m;
    const r={id,nombre,cat,ref,ancho,alto,color,acabado,rough,op,dx,att,dist,muestra,catalogo,canales:[]};
    for(const k of canales){
      const url=k==='color'?m.src:m.maps?.[k];
      if(!url)continue;
      recursos['mapas/'+id+'-'+k]=await obtenerMapa(m,k,url);
      r.canales.push(k);
    }
    registros.push(r);
  }
  const manifest=validarProyecto({...estado,version:VERSION,archivo:archivo?.name,hdr:hdr?.name,materiales:registros});
  return {manifest,recursos};
}

export async function archivoProyecto({manifest,recursos}){
  if(!window.JSZip)throw new Error('No se cargó JSZip. Revisa la conexión.');
  const zip=new JSZip();
  zip.file('proyecto.json',JSON.stringify(manifest));
  for(const [k,blob] of Object.entries(recursos))zip.file(k,blob);
  return zip.generateAsync({type:'blob',compression:'STORE'});
}

export async function leerArchivo(f){
  if(!window.JSZip)throw new Error('Falta el lector de proyectos. Recarga con conexión.');
  const zip=await JSZip.loadAsync(f,{checkCRC32:true});
  const manifest=validarProyecto(JSON.parse(await zip.file('proyecto.json')?.async('string')));
  const recursos={};
  async function leer(k){
    const entrada=zip.file(k);
    comprobar(entrada);
    recursos[k]=await entrada.async('blob');
  }
  if(manifest.archivo)await leer('modelo');
  if(manifest.hdr)await leer('luz');
  for(const m of manifest.materiales)for(const k of m.canales)await leer('mapas/'+m.id+'-'+k);
  return {manifest,recursos};
}

export function abrirMateriales(proyecto,muestras){
  const urls=[];
  try{
    const materiales=proyecto.manifest.materiales.map(r=>{
      if(r.muestra){
        const base=muestras.find(m=>m.id===r.id);
        comprobar(base);
        return {...base,ancho:r.ancho,alto:r.alto,rough:r.rough};
      }
      const {id,nombre,cat,ref,ancho,alto,color,acabado,rough,op,dx,att,dist,catalogo}=r;
      const m={id,nombre,cat,ref,ancho,alto,color,acabado,rough,op,dx,att,dist,catalogo,maps:{}};
      for(const k of r.canales){
        const url=URL.createObjectURL(proyecto.recursos['mapas/'+id+'-'+k]);
        urls.push(url);
        if(k==='color')m.src=url;
        else m.maps[k]=url;
      }
      return m;
    });
    return {materiales,urls};
  }catch(error){urls.forEach(url=>URL.revokeObjectURL(url));throw error}
}

async function transaccion(modo,operacion){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('espacios-lince',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('proyectos');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new Error('Base de datos ocupada'));
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('proyectos',modo);
      const resultado=operacion(tx.objectStore('proyectos'));
      tx.oncomplete=()=>resolve(resultado.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}

export const leerBorrador=()=>transaccion('readonly',store=>store.get('actual'));
// Comparamos y escribimos dentro de una sola transacción. Una pestaña antigua
// nunca debe sobrescribir una revisión más reciente de otro editor.
export function escribirRevision(store,proyecto,anterior,nueva){
  const lectura=store.get('revision');
  const salida={result:null};
  lectura.onsuccess=()=>{
    if((lectura.result??null)!==anterior)return;
    store.put({...proyecto,revisionID:nueva},'actual');
    store.put(nueva,'revision');
    salida.result=nueva;
  };
  return salida;
}
const guardarBorrador=(proyecto,anterior)=>transaccion('readwrite',
  store=>escribirRevision(store,proyecto,anterior,crypto.randomUUID()));

export function preguntarReemplazo(){
  return new Promise(resolve=>{
    const d=document.createElement('dialog');
    d.setAttribute('aria-labelledby','titulo-reemplazo');
    d.innerHTML='<form method="dialog"><h2 id="titulo-reemplazo">¿Guardar antes de cambiar de modelo?</h2>'+
      '<p>El próximo proyecto reemplazará el borrador de este navegador. Puedes descargar una copia para volver a editarlo.</p>'+
      '<div class="row"><button class="btn" value="cancelar" autofocus>Cancelar</button>'+
      '<button class="btn" value="descartar">Descartar cambios</button>'+
      '<button class="btn pri" value="guardar">Guardar y continuar</button></div></form>';
    d.onclose=()=>{resolve(d.returnValue||'cancelar');d.remove()};
    document.body.append(d);d.showModal();
  });
}

export function crearSesion({capturar,restaurar,descargar,avisar,estado,esperar}){
  let revision=0,escrita=0,pendiente=false,preparado=false,temporizador;
  let revisionID=null,conflicto=false;
  let cola=Promise.resolve();
  function programar(){
    clearTimeout(temporizador);
    temporizador=setTimeout(vaciar,800);
  }
  function cambio(){
    if(!preparado)return;
    pendiente=true;
    revision++;
    if(conflicto)estado('Otra pestaña guardó · Usa Ctrl + S');
    else{estado('Guardando borrador…');programar()}
  }
  function vaciar(){
    clearTimeout(temporizador);
    const turno=revision;
    cola=cola.then(async()=>{
      if(conflicto||turno!==revision||escrita===turno||!preparado)return;
      if(esperar()){programar();return}
      const datos=await capturar();
      if(turno!==revision)return;
      const nueva=await guardarBorrador(datos,revisionID);
      if(!nueva){
        conflicto=true;
        estado('Otra pestaña guardó · Usa Ctrl + S');
        avisar('Otra pestaña actualizó el borrador. Descarga tu copia .lince y vuelve a abrirla tras recargar.');
        return;
      }
      revisionID=nueva;
      escrita=turno;
      if(turno===revision)estado(pendiente?'Borrador guardado':'Proyecto guardado');
    }).catch(error=>{
      console.warn('Borrador sin guardar',error);
      estado('Sin autoguardado · Guarda una copia');
    });
    return cola;
  }
  async function guardar(){
    estado('Preparando proyecto…');
    try{
      const turno=revision;
      const datos=await capturar();
      await descargar(datos.manifest.nombre,await archivoProyecto(datos));
      if(turno===revision){
        pendiente=false;
        estado('Copia enviada a Descargas');
      }
      return true;
    }catch(error){
      estado('Error al guardar');
      throw error;
    }
  }
  async function reemplazar(operacion,desdeArchivo=false){
    if(!preparado)return;
    if(pendiente){
      const respuesta=await preguntarReemplazo();
      if(respuesta==='cancelar')return;
      if(respuesta==='guardar'&&!(await guardar()))return;
    }
    preparado=false;
    try{
      await cola;
      await operacion();
      pendiente=!desdeArchivo;
      revision++;
      estado(conflicto?'Autoguardado en pausa · Usa Ctrl + S':'Guardando borrador…');
    }finally{
      preparado=true;
      if(escrita!==revision)programar();
    }
  }
  async function iniciar(){
    try{
      const datos=await leerBorrador();
      if(datos){
        await restaurar(datos);
        revisionID=datos.revisionID??null;
        pendiente=true;
        estado('Borrador recuperado');
        avisar('Se recuperó el último proyecto de este navegador');
      }else estado('Ejemplo');
    }catch(error){
      console.warn(error);
      estado('No se pudo abrir el borrador');
      avisar('No se recuperó el borrador. Abre una copia .lince o guarda el trabajo en un archivo.');
    }finally{preparado=true}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)vaciar()});
  window.addEventListener('beforeunload',e=>{
    if(pendiente&&revision!==escrita){vaciar();e.preventDefault();e.returnValue=true}
  });
  return {cambio,iniciar,guardar,reemplazar};
}
