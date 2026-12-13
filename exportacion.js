export function enlaceQR(texto){
  try{
    if(!/^https:\/\/[^\s/]+/i.test(texto)||/\s/.test(texto))return false;
    const u=new URL(texto);
    return !u.username&&!u.password&&u.hostname.split('.').length>1&&
      u.hostname.split('.').every(parte=>parte.length>0);
  }catch{return false}
}

export function dimensiones(lado, proporcion){
  const W=proporcion>=1?lado:Math.round(lado*proporcion);
  const H=proporcion>=1?Math.round(lado/proporcion):lado;
  return {W,H};
}

// Calcula la misma transformación para foto, máscara, sombra y materiales.
export function encaje(W,H,rect,pad,libre){
  if(!rect)return null;
  const {w,h}=rect;
  const ancho=libre?w+2*pad:W, alto=libre?h+2*pad:H;
  const escala=libre?1:Math.min((W-2*pad)/w,(H-2*pad)/h);
  const dw=Math.round(w*escala),dh=Math.round(h*escala);
  return {ancho,alto,dx:Math.round((ancho-dw)/2),dy:Math.round((alto-dh)/2),dw,dh};
}
export function recortar(c,rect,pad,libre,fondo,plano=false){
  const t=encaje(c.width,c.height,rect,pad,libre);
  if(!t)return c;
  const out=document.createElement('canvas');
  out.width=t.ancho;out.height=t.alto;
  const ctx=out.getContext('2d');
  if(fondo){ctx.fillStyle=fondo;ctx.fillRect(0,0,t.ancho,t.alto)}
  ctx.imageSmoothingEnabled=!plano;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(c,rect.x0,rect.y0,rect.w,rect.h,t.dx,t.dy,t.dw,t.dh);
  return out;
}

export function controlesFoto($,local){
  const crop=$('#ecrop'),ajuste=$('#eFit');
  const actualizar=()=>{
    const ambiente=$('#opcionesPro').hidden?'':$('#ambientePro').value;
    const brillante=$('#floorMode').value==='brillante'||['oscuro','oficina'].includes(ambiente);
    crop.disabled=brillante;
    ajuste.disabled=brillante||crop.checked;
    const {W,H}=dimensiones(+$('#esize').value,+$('#eratio').value);
    $('#photoSize').textContent=brillante
      ? W+' × '+H+' px · Lienzo completo'
      : crop.checked?'Tamaño variable según la silueta · base de '+W+' × '+H+' px'
      : W+' × '+H+' px'+(ajuste.checked?' · Margen del 3 %':'');
  };
  for(const id of ['esize','eratio','ecrop','eFit','floorMode','tShadow'])
    $('#'+id).addEventListener(id==='tShadow'?'click':'change',actualizar);
  async function destino(){
    const r=await local('/api/estado',{cache:'no-store',signal:AbortSignal.timeout(3500)});
    const datos=await r?.json().catch(()=>null);
    const disponible=!!(datos?.estudio&&datos.fotos);
    $('#fotoDest').textContent=disponible?'Destino · REDER 3D › Fotos':'Destino · Descargas del navegador';
    $('#openFotos').hidden=!disponible;
    $('#verFotos').hidden=!disponible;
    $('#destinoLocal').textContent=disponible?'Las fotos se guardan en REDER 3D › Fotos.':'Abre iniciar-estudio.bat para guardar en la carpeta Fotos. Mientras tanto se usarán las descargas del navegador.';
  }
  document.querySelector('[data-tab=carpeta]').addEventListener('click',destino);
  document.querySelector('[data-tab=exportar]').addEventListener('click',()=>{actualizar();destino()});
  actualizar();destino();
  return actualizar;
}
