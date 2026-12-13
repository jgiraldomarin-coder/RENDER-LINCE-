const FIN={mate:{r:.85,m:0,l:'Mate'},semi:{r:.5,m:0,l:'Semibrillo'},brillo:{r:.18,m:0,l:'Alto brillo'},metal:{r:.32,m:.9,l:'Metálico'},cromo:{r:.05,m:1,l:'Cromo'},acero:{r:.28,m:1,l:'Acero'},pintura:{r:.6,m:.1,l:'Pintura electrostática'},vidrio:{r:.04,m:0,l:'Vidrio'},tela:{r:.97,m:0,l:'Tela'},vinilo:{r:.42,m:0,l:'Vinilo'},plastico:{r:.3,m:0,l:'Plástico brillante'},plasticoMate:{r:.72,m:0,l:'Plástico mate'}};
const CATS={madera:'Melamina y madera',variantes:'Variantes y reducidas',metal:'Metales',vidrio:'Vidrios',plastico:'Plásticos',tapiz:'Telas y vinilos'};
function rnd(s){return()=>(s=s*16807%2147483647)/2147483647}
function grain(base,ink,seed,kind){
  const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d'),r=rnd(seed);
  x.fillStyle=base;x.fillRect(0,0,512,512);x.fillStyle=ink;
  if(kind==='tela'){for(let i=0;i<512;i+=4){x.globalAlpha=.10+r()*.08;x.fillRect(0,i,512,2);x.globalAlpha=.07+r()*.08;x.fillRect(i,0,2,512)}
    for(let i=0;i<5000;i++){x.globalAlpha=r()*.12;x.fillRect(r()*512,r()*512,1.5,1.5)}}
  else if(kind==='vinilo'){for(let i=0;i<9000;i++){x.globalAlpha=r()*.10;const s=1+r()*3;x.beginPath();x.arc(r()*512,r()*512,s,0,7);x.fill()}}
  else if(kind==='acero'){for(let i=0;i<1400;i++){x.globalAlpha=r()*.10;x.fillRect(0,r()*512,512,.6+r())}}
  else if(kind==='pintura'){for(let i=0;i<14000;i++){x.globalAlpha=r()*.07;x.fillRect(r()*512,r()*512,1.2,1.2)}}
  x.globalAlpha=1;return c}
function wood(base,dark,seed){
  const c=document.createElement('canvas');c.width=c.height=1024;const x=c.getContext('2d'),r=rnd(seed);
  x.fillStyle=base;x.fillRect(0,0,1024,1024);
  for(let i=0;i<260;i++){const y=r()*1024,a=.04+r()*.16,w=.6+r()*2.4,f=r()*.02,ph=r()*6;
    x.strokeStyle=dark;x.globalAlpha=a;x.lineWidth=w;x.beginPath();
    for(let X=0;X<=1024;X+=16){const Y=y+Math.sin(X*f*.3+ph)*6+Math.sin(X*.004+ph)*14;X?x.lineTo(X,Y):x.moveTo(X,Y)}x.stroke()}
  x.globalAlpha=1;return c}
// Relieve fino y periódico para que la luz se disperse sobre la capa de pintura.
function relievePolvo(intensidad=.12){
  const n=256,c=document.createElement('canvas'),random=rnd(523);
  c.width=c.height=n;
  const ctx=c.getContext('2d'),img=ctx.createImageData(n,n);
  const altura=Float32Array.from({length:n*n},()=>random());
  const h=(x,y)=>altura[((y+n)%n)*n+(x+n)%n];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*4;
    const a=(h(x-1,y)-h(x+1,y))*intensidad,b=(h(x,y+1)-h(x,y-1))*intensidad;
    const escala=127/Math.hypot(a,b,1);
    img.data[i]=128+a*escala;img.data[i+1]=128+b*escala;
    img.data[i+2]=128+escala;img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);
  return c.toDataURL('image/png');
}
const polvo=relievePolvo(),gofrado=relievePolvo(.34);
const pinturas=[
  ['9016','blanca','#f1f2ed'],
  ['9005','negra','#17181a'],
  ['7040','gris','#9da3a6']
].map(([ral,tono,color])=>({
  id:'polvo_'+ral,cat:'metal',nombre:'Pintura electrostática '+tono,ref:'RAL '+ral,
  color,ancho:12,alto:12,acabado:'pintura',rough:.62,maps:{normal:polvo}
}));
const SAMPLES=[
  {id:'s1',cat:'madera',nombre:'Roble claro',canvas:wood('#caa679','#8e6438',11),ancho:80,alto:80,acabado:'mate'},
  {id:'s2',cat:'madera',nombre:'Wengue',canvas:wood('#4b352a','#1f1510',23),ancho:80,alto:80,acabado:'mate'},
  {id:'s3',cat:'madera',nombre:'Nogal',canvas:wood('#8b5b3c','#4f2e1b',37),ancho:80,alto:80,acabado:'semi'},
  {id:'s4',cat:'madera',nombre:'Blanco nevado',color:'#f1f0ec',acabado:'mate'},
  {id:'s5',cat:'madera',nombre:'Gris grafito',color:'#4a4d51',acabado:'mate'},
  ...pinturas,
  {id:'polvo_negro_gofrado',cat:'metal',nombre:'Negro gofrado',ref:'Pintura electrostática',
    textura:'Gofrado mate',color:'#121315',ancho:20,alto:20,acabado:'pintura',rough:.76,maps:{normal:gofrado}},
  {id:'polvo_gris_tornado',cat:'metal',nombre:'Gris Tornado',ref:'Pintura electrostática',
    textura:'Gofrado',color:'#74787b',ancho:16,alto:16,acabado:'pintura',rough:.67,maps:{normal:gofrado}},
  {id:'m1',cat:'metal',nombre:'Cromo',color:'#e6e8ea',acabado:'cromo'},
  {id:'m2',cat:'metal',nombre:'Acero inoxidable',canvas:grain('#b9bec3','#5d636a',5,'acero'),ancho:30,alto:30,acabado:'acero'},
  {id:'s6',cat:'metal',nombre:'Aluminio',color:'#c3c7cb',acabado:'metal'},
  {id:'m3',cat:'metal',nombre:'Pintura electrostática negra',canvas:grain('#1d1e20','#000000',7,'pintura'),ancho:20,alto:20,acabado:'pintura'},
  {id:'m4',cat:'metal',nombre:'Pintura electrostática gris',canvas:grain('#8a8e92','#3a3d40',9,'pintura'),ancho:20,alto:20,acabado:'pintura'},
  {id:'m5',cat:'metal',nombre:'Pintura electrostática blanca',canvas:grain('#f2f2f0','#9a9a96',13,'pintura'),ancho:20,alto:20,acabado:'pintura'},
  {id:'v1',cat:'vidrio',nombre:'Vidrio claro',color:'#7fc8ae',att:'#7fc8ae',dist:.2,acabado:'vidrio',rough:0},
  {id:'v5',cat:'vidrio',nombre:'Vidrio extra claro',color:'#cdeee2',att:'#cdeee2',dist:.6,acabado:'vidrio',rough:0},
  {id:'v2',cat:'vidrio',nombre:'Vidrio esmerilado',color:'#a9d6c6',att:'#a9d6c6',dist:.3,acabado:'vidrio',rough:.32},
  {id:'v3',cat:'vidrio',nombre:'Vidrio bronce',color:'#a2764a',att:'#a2764a',dist:.035,acabado:'vidrio',rough:0},
  {id:'v4',cat:'vidrio',nombre:'Vidrio negro',color:'#2a2e30',att:'#2a2e30',dist:.012,acabado:'vidrio',rough:0},
  {id:'p1',cat:'plastico',nombre:'Plástico negro brillante',color:'#141414',acabado:'plastico'},
  {id:'p2',cat:'plastico',nombre:'Plástico negro mate',color:'#1c1c1d',acabado:'plasticoMate'},
  {id:'p3',cat:'plastico',nombre:'Plástico gris',color:'#7f8388',acabado:'plasticoMate'},
  {id:'p4',cat:'plastico',nombre:'Plástico blanco',color:'#efefeb',acabado:'plastico'},
  {id:'p5',cat:'plastico',nombre:'Acrílico transparente',color:'#e3f1ec',att:'#e3f1ec',dist:.8,acabado:'vidrio',rough:0},
  {id:'p6',cat:'plastico',nombre:'Acrílico humo',color:'#5a5f63',att:'#5a5f63',dist:.05,acabado:'vidrio',rough:0},
  {id:'t1',cat:'tapiz',nombre:'Tela negra',canvas:grain('#26272a','#000000',17,'tela'),ancho:8,alto:8,acabado:'tela'},
  {id:'t2',cat:'tapiz',nombre:'Tela gris',canvas:grain('#7d8186','#2e3135',19,'tela'),ancho:8,alto:8,acabado:'tela'},
  {id:'t3',cat:'tapiz',nombre:'Tela azul',canvas:grain('#27466e','#0c1a2c',29,'tela'),ancho:8,alto:8,acabado:'tela'},
  {id:'t4',cat:'tapiz',nombre:'Vinilo negro',canvas:grain('#1b1b1c','#000000',31,'vinilo'),ancho:12,alto:12,acabado:'vinilo'},
  {id:'t5',cat:'tapiz',nombre:'Vinilo café',canvas:grain('#5b3a26','#2a170c',41,'vinilo'),ancho:12,alto:12,acabado:'vinilo'},
  {id:'t6',cat:'tapiz',nombre:'Vinilo blanco',canvas:grain('#ecebe6','#8c8a82',43,'vinilo'),ancho:12,alto:12,acabado:'vinilo'}
].map(m=>({...m,ref:m.ref||'Predeterminado',muestra:true,thumb:m.canvas?m.canvas.toDataURL('image/jpeg',.7):null}));

export {FIN,CATS,SAMPLES};
