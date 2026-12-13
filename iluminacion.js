import * as THREE from 'three';
const D2R=Math.PI/180,V3=THREE.Vector3;
const PRESETS={
  estudio:{n:'Estudio suave',top:[.26,.27,.28],hor:[.19,.19,.20],bot:[.09,.09,.09],L:[
    {el:40,az:100,w:70,h:45,i:6,c:[1,1,1]},{el:18,az:10,w:55,h:40,i:1.5,c:[1,1,1]},
    {el:84,az:60,w:100,h:22,i:1.6,c:[1,1,1]},{el:22,az:-115,w:22,h:55,i:2.6,c:[1,1,1]}]},
  contraste:{n:'Estudio contraste',top:[.05,.05,.055],hor:[.035,.035,.04],bot:[.02,.02,.02],L:[
    {el:45,az:105,w:40,h:30,i:15,c:[1,1,1]},{el:16,az:-100,w:14,h:60,i:7,c:[1,1,1]},{el:10,az:5,w:40,h:30,i:.6,c:[1,1,1]}]},
  showroom:{n:'Showroom cálido',top:[.52,.48,.42],hor:[.72,.65,.56],bot:[.20,.17,.14],L:[
    {el:28,az:95,w:60,h:30,i:4,c:[1,.9,.76]},{el:14,az:10,w:60,h:26,i:2.2,c:[1,.9,.76]},{el:14,az:-120,w:60,h:26,i:1.6,c:[1,.9,.76]},
    {el:76,az:60,w:130,h:18,i:1.3,c:[1,.95,.88]}]},
  exterior:{n:'Exterior día',top:[.30,.50,.92],hor:[.85,.92,1.05],bot:[.26,.23,.19],L:[
    {el:48,az:110,w:3,h:3,i:700,c:[1,.95,.86],sun:1}]}
};
function makeEnv(p,W=1024,H=512){
  const d=new Float32Array(W*H*4);
  const Ls=p.L.map(l=>({...l,cx:Math.cos(l.el*D2R)*Math.cos(l.az*D2R),cy:Math.sin(l.el*D2R),cz:Math.cos(l.el*D2R)*Math.sin(l.az*D2R)}));
  for(let y=0;y<H;y++){
    const el=((y+.5)/H-.5)*Math.PI,ce=Math.cos(el),se=Math.sin(el);
    const base=se>=0?p.hor.map((h,k)=>h+(p.top[k]-h)*Math.pow(se,.6)):p.hor.map((h,k)=>h+(p.bot[k]-h)*Math.pow(-se,.35));
    for(let x=0;x<W;x++){
      const az=((x+.5)/W-.5)*2*Math.PI;let r=base[0],g=base[1],b=base[2];
      for(const l of Ls){let f;
        if(l.sun){const ang=Math.acos(Math.min(1,ce*Math.cos(az)*l.cx+se*l.cy+ce*Math.sin(az)*l.cz))/D2R;
          f=ang<l.w/2?1:0;const halo=Math.exp(-ang/7)*1.6;r+=l.c[0]*halo;g+=l.c[1]*halo;b+=l.c[2]*halo}
        else{let da=az-l.az*D2R;da=Math.atan2(Math.sin(da),Math.cos(da));
          const sx=Math.abs(da)*Math.cos((el+l.el*D2R)/2)/D2R/(l.w/2),sy=Math.abs(el/D2R-l.el)/(l.h/2),m=Math.max(sx,sy);
          f=m<.82?1:m<1?(1-m)/.18:0}
        if(f){r+=l.c[0]*l.i*f;g+=l.c[1]*l.i*f;b+=l.c[2]*l.i*f}}
      const o=(y*W+x)*4;d[o]=r;d[o+1]=g;d[o+2]=b;d[o+3]=1}}
  return envTex(d,W,H)}
function envTex(d,W,H){const t=new THREE.DataTexture(d,W,H,THREE.RGBAFormat,THREE.FloatType);
  t.mapping=THREE.EquirectangularReflectionMapping;t.magFilter=t.minFilter=THREE.LinearFilter;t.generateMipmaps=false;t.needsUpdate=true;return t}
/* dirección de la luz principal: el punto más brillante del HDRI */
function keyDir(t){const {data,width:W,height:H}=t.image;let best=-1,bx=0,by=0;
  for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){const o=(y*W+x)*4,l=data[o]*.2126+data[o+1]*.7152+data[o+2]*.0722;if(l>best){best=l;bx=x;by=y}}
  if(t.flipY)by=H-1-by;
  let el=((by+.5)/H-.5)*Math.PI;el=Math.min(Math.max(el,25*D2R),80*D2R);const az=((bx+.5)/W-.5)*2*Math.PI;
  return new V3(Math.cos(el)*Math.cos(az),Math.sin(el),Math.cos(el)*Math.sin(az))}
function envPreview(t,c){const {data,width:W,height:H}=t.image,cw=c.width,ch=c.height,x=c.getContext('2d'),img=x.createImageData(cw,ch);
  for(let j=0;j<ch;j++)for(let i=0;i<cw;i++){let y=Math.floor((1-(j+.5)/ch)*H);if(t.flipY)y=H-1-y;const o=(y*W+Math.floor((i+.5)/cw*W))*4,q=(j*cw+i)*4;
    for(let k=0;k<3;k++){const v=data[o+k]*.9;img.data[q+k]=255*Math.pow(v/(1+v),1/2.2)}img.data[q+3]=255}
  x.putImageData(img,0,0)}

export {PRESETS,makeEnv,keyDir,envPreview};
