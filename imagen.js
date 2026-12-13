function cropRect(c){
  const x=c.getContext('2d'),d=x.getImageData(0,0,c.width,c.height).data;let x0=c.width,y0=c.height,x1=-1,y1=-1;
  for(let y=0;y<c.height;y++)for(let X=0;X<c.width;X++)if(d[(y*c.width+X)*4+3]>8){if(X<x0)x0=X;if(X>x1)x1=X;if(y<y0)y0=y;if(y>y1)y1=y}
  return x1<0?null:{x0,y0,w:x1-x0+1,h:y1-y0+1}}
function onBg(c,col='#ffffff'){const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const x=o.getContext('2d');x.fillStyle=col;x.fillRect(0,0,o.width,o.height);x.drawImage(c,0,0);return o}

export {cropRect,onBg};
