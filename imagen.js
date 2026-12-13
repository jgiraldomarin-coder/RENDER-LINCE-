function cropRect(c){
  const x=c.getContext('2d'),d=x.getImageData(0,0,c.width,c.height).data;let x0=c.width,y0=c.height,x1=-1,y1=-1;
  for(let y=0;y<c.height;y++)for(let X=0;X<c.width;X++)if(d[(y*c.width+X)*4+3]>8){if(X<x0)x0=X;if(X>x1)x1=X;if(y<y0)y0=y;if(y>y1)y1=y}
  return x1<0?null:{x0,y0,w:x1-x0+1,h:y1-y0+1}}
function onBg(c,col='#ffffff'){const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const x=o.getContext('2d');x.fillStyle=col;x.fillRect(0,0,o.width,o.height);x.drawImage(c,0,0);return o}

// La sombra de Cycles puede ocupar el fotograma completo. Encuadramos por
// la silueta de la pieza y atenuamos solo la sombra exterior al acercarse al borde.
export function encuadrarPro(c,modelo,margen){
  const silueta=cropRect(modelo);
  if(!silueta)return null;
  const {width:w,height:h}=c,ctx=c.getContext('2d');
  const imagen=ctx.getImageData(0,0,w,h),d=imagen.data;
  const mascara=modelo.getContext('2d').getImageData(0,0,w,h).data;
  const x0=Math.max(0,silueta.x0-margen),y0=Math.max(0,silueta.y0-margen);
  const x1=Math.min(w,silueta.x0+silueta.w+margen),y1=Math.min(h,silueta.y0+silueta.h+margen);
  const suavizar=t=>t*t*(3-2*t);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4+3;
    if(!d[i])continue;
    if(x<=x0||x>=x1-1||y<=y0||y>=y1-1){d[i]=0;continue}
    if(mascara[i]>4||d[i]>246)continue;
    const tx=Math.min(1,Math.min(x-x0,x1-x-1)/(margen*2.6));
    const ty=Math.min(1,Math.min(y-y0,y1-y-1)/(margen*2.6));
    d[i]*=suavizar(tx)*suavizar(ty)*(.14+.84*d[i]/255);
  }
  ctx.putImageData(imagen,0,0);
  return {x0,y0,w:x1-x0,h:y1-y0};
}
export {cropRect,onBg};
