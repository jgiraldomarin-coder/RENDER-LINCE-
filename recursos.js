// Intervalos entre cuadros consecutivos de la vista rápida. Excluye el reposo.
export class RitmoVista {
  constructor(){this.reiniciar()}
  reiniciar(){this.intervalos=[];this.anterior=null}
  registrar(ahora,activo){
    if(activo&&this.anterior!==null){
      this.intervalos.push(ahora-this.anterior);
      if(this.intervalos.length>60)this.intervalos.shift();
    }
    this.anterior=activo?ahora:null;
  }
  get promedio(){
    const muestras=this.intervalos;
    return muestras.length?muestras.reduce((a,b)=>a+b,0)/muestras.length:null;
  }
}

// Las texturas pueden estar compartidas entre piezas y entre el modelo y su copia.
function liberarTextura(t){
  t.userData.descartada=true;
  t.dispose();
  t.image?.close?.();
}

export function liberarModelo(root,piezas,cantos,cache){
  const materiales=new Set(), geometrias=new Set(), texturas=new Set(Object.values(cache));
  root.traverse(o=>{
    if(o.geometry)geometrias.add(o.geometry);
    if(o.material)for(const m of [].concat(o.material))materiales.add(m);
  });
  for(const p of piezas)for(const m of [].concat(p.orig))materiales.add(m);
  for(const m of materiales){
    for(const t of Object.values(m))if(t?.isTexture)texturas.add(t);
    m.dispose();
  }
  for(const g of geometrias)g.dispose();
  for(const t of texturas)liberarTextura(t);
  for(const k of Object.keys(cache))delete cache[k];
  cantos.clear();
}

export function limitarCache(cache,piezas,maximo=36){
  const claves=Object.keys(cache);
  if(claves.length<=maximo)return;
  const activos=new Set(piezas.map(p=>p.mat));
  let n=claves.length;
  for(const k of claves){
    if(n<=maximo)break;
    if(activos.has(k.split(':')[0]))continue;
    liberarTextura(cache[k]);delete cache[k];n--;
  }
}

// Bloquea también teclado y paneles laterales, sin desactivar el botón de cancelar.
export function bloquearInterfaz(aviso){
  const foco=document.activeElement, cambios=[];
  for(let nodo=aviso;nodo&&nodo!==document.body;nodo=nodo.parentElement){
    for(const otro of nodo.parentElement.children){
      if(otro!==nodo&&!otro.inert&&!otro.matches('script,style,#toast')){
        otro.inert=true;
        cambios.push(otro);
      }
    }
  }
  return ()=>{
    for(const otro of cambios)otro.inert=false;
    if(foco?.isConnected)foco.focus({preventScroll:true});
  };
}
