import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
const V3=THREE.Vector3;
/* ---------- escenas de KeyShot (.ksp paquete, .bip escena) ----------
   Se leen la geometría de cada pieza, su material original (nombre, color, tipo) y las texturas del paquete.
   Los materiales avanzados de KeyShot (nodos, cifrados .mtl) no se traducen: se aplican los tuyos por capa. */
function bfind(d,pat,from=0,to=d.length){const p0=pat[0],n=pat.length;for(let i=from;i<=to-n;i++){if(d[i]!==p0)continue;let k=1;while(k<n&&d[i+k]===pat[k])k++;if(k===n)return i}return -1}
const ksErr=m=>Object.assign(new Error(m),{ks:true});
async function loadKeyShot(f,{FIN,dirty,IMGX,EXT}){
  let bip,tex={};
  if(/\.ksp$/i.test(f.name)){if(!window.JSZip)throw ksErr('No se cargó el lector ZIP; recarga la página');
    const z=await JSZip.loadAsync(f),bf=z.file(/\.bip$/i)[0];if(!bf)throw ksErr('El paquete de KeyShot no trae la escena (.bip)');
    bip=new Uint8Array(await bf.async('arraybuffer'));
    for(const zf of Object.values(z.files))if(!zf.dir&&IMGX.test(EXT(zf.name)))tex[zf.name.replace(/^.*[\/\\]/,'').toLowerCase()]=await zf.async('blob')}
  else bip=new Uint8Array(await f.arrayBuffer());
  const lat=new TextDecoder('latin1'),utf=new TextDecoder('utf-8'),L=bip.length,dv=new DataView(bip.buffer,bip.byteOffset,L);
  if(!lat.decode(bip.subarray(0,12)).startsWith('//---luxion'))throw ksErr('No parece una escena de KeyShot');
  const str=lat.decode(bip),enc=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
  const VP=enc('\x08\x00\x00\x00vertices'),TP=enc('\x09\x00\x00\x00triangles'),TT=enc('[\ttriangles');
  /* tamaño de un bloque: 4, 1 o 2 bytes antes de la etiqueta; incluye el largo del nombre */
  const blk=(t,nl,unit)=>{const ok=s=>s>4+nl&&(s-4-nl)%unit===0&&t+s<=L;
    const c=[];if(t>=5)c.push(dv.getUint32(t-4,true));if(bip[t-2]===0x7f)c.unshift(bip[t-1]);if(bip[t-3]===0x7d)c.unshift(dv.getUint16(t-2,true));c.push(bip[t-1],dv.getUint16(t-2,true));
    return c.find(ok)||0};
  /* materiales originales: id de pieza → "nombre:r:g:b" */
  const keyOf={};let e=-1;const OM=enc('original_material_name');
  while((e=bfind(bip,OM,e+1))>=0){let key=null;for(let s=e-5;s>e-260&&s>0;s--)if(dv.getUint32(s,true)===e-s-4){key=utf.decode(bip.subarray(s+4,e));break}
    const q=str.lastIndexOf('q\x04',e);if(key&&q>e-90)keyOf[dv.getUint16(q+2,true)]=key}
  const keys=Object.values(keyOf),recPos=keys.map(k=>({k,i:str.indexOf(k+';')})).filter(r=>r.i>=0).sort((a,b)=>a.i-b.i);
  const decName=b64=>{try{const b=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),tag=Uint8Array.from([...'__name'].flatMap(c=>[0,c.charCodeAt(0)]));
      const i=bfind(b,tag);if(i<0)return null;const j=i+tag.length+5,n=new DataView(b.buffer).getUint32(j);let o='';for(let k=0;k<n;k+=2)o+=String.fromCharCode(b[j+4+k]<<8|b[j+5+k]);return o}catch(_){return null}};
  const matInfo=key=>{const r=recPos.findIndex(x=>x.k===key);if(r<0)return {};const i=recPos[r].i,from=r>0?recPos[r-1].i+recPos[r-1].k.length:Math.max(0,i-8000),seg=str.slice(from,i);
    const tx=[...seg.matchAll(/\.\\([^\x00-\x1f\\\/:*?"<>|]{1,160}?\.(?:jpe?g|png|webp|bmp|gif))texture/gi)].pop()?.[1];
    const meta=[...seg.matchAll(/--MATMETA--([A-Za-z0-9+\/=]+?)(?:attribute|matgraph)/g)].map(m=>decName(m[1])).filter(Boolean).pop();
    const ty=/lux_(glass|solid_glass|dielectric|liquid|gem|thin_film)/.test(seg)?'vidrio':/lux_(metal|anodized|metallic)/.test(seg)?'metal':/lux_paint/.test(seg)?'brillo':/lux_(fuzz|cloth|velvet|realcloth)/.test(seg)?'tela':/lux_plastic|lux_translucent/.test(seg)?'semi':'mate';
    return {tx,meta,ty}};
  const texCacheKS={},texOf=n=>{const b=tex[String(n||'').toLowerCase()];if(!b)return null;if(texCacheKS[n])return texCacheKS[n];
    const u=URL.createObjectURL(b),t=new THREE.TextureLoader().load(u,()=>{URL.revokeObjectURL(u);dirty()},undefined,()=>URL.revokeObjectURL(u));t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;return texCacheKS[n]=t};
  const mats={},group=new THREE.Group();let p=0,n=0,ntex=0;
  while((p=bfind(bip,VP,p))>=0){const i=p;p+=VP.length;
    const sz=blk(i,8,12);if(!sz)continue;const nv=(sz-12)/12,vs=i+12;if(vs+nv*12>L)break;
    const j=bfind(bip,TT,Math.max(0,i-400),i);let name='',id=null;
    if(j>0)for(let k=j-1;k>j-200&&k>0;k--){const ln=bip[k+1];if(bip[k]===0x4d&&ln>0&&k+2+ln<j&&bip[k+2+ln]===0x39){name=utf.decode(bip.subarray(k+2,k+2+ln));if(bip[k+3+ln]===0x04)id=dv.getUint16(k+4+ln,true);break}}
    const t=bfind(bip,TP,vs+nv*12,Math.min(L,vs+nv*12+80));if(t<0)continue;const tsz=blk(t,9,12);if(!tsz)continue;
    const nt=(tsz-13)/12,ts=t+13;if(ts+nt*12>L)continue;
    const pos=new Float32Array(nv*3),uv=new Float32Array(nv*2);
    for(let q=0;q<nv;q++){const x=dv.getFloat32(vs+q*12,true),y=dv.getFloat32(vs+q*12+4,true),z=dv.getFloat32(vs+q*12+8,true);pos[q*3]=x;pos[q*3+1]=z;pos[q*3+2]=-y}
    const idx=new Uint32Array(nt*3);let bad=false;for(let k=0;k<nt*3;k++){const v=dv.getUint32(ts+k*4,true);if(v>=nv){bad=true;break}idx[k]=v}
    if(bad||!nt){p=ts;continue}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setIndex(new THREE.BufferAttribute(idx,1));g.computeVertexNormals();
    /* coordenadas de textura en caja, 1 m por repetición */
    const nr=g.attributes.normal;for(let q=0;q<nv;q++){const ax=Math.abs(nr.getX(q)),ay=Math.abs(nr.getY(q)),az=Math.abs(nr.getZ(q)),X=pos[q*3]/1000,Y=pos[q*3+1]/1000,Z=pos[q*3+2]/1000;
      if(ax>=ay&&ax>=az){uv[q*2]=Z;uv[q*2+1]=Y}else if(ay>=az){uv[q*2]=X;uv[q*2+1]=Z}else{uv[q*2]=X;uv[q*2+1]=Y}}
    g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    const key=keyOf[id]||'',mk=key||name||'Material';
    if(!mats[mk]){const mm=key.match(/^(.*):(\d+):(\d+):(\d+)$/),inf=matInfo(key),map=texOf(inf.tx),f2=FIN[inf.ty]||FIN.mate;
      const label=(inf.meta||(inf.tx||'').replace(/\.[^.]+$/,'')||(mm?mm[1]:name)||'Material').trim();
      const col=mm?new THREE.Color(+mm[2]/255,+mm[3]/255,+mm[4]/255):new THREE.Color('#cccccc');
      mats[mk]=inf.ty==='vidrio'?new THREE.MeshPhysicalMaterial({name:label,color:'#ffffff',transmission:1,ior:1.52,thickness:.01,attenuationColor:'#7fc8ae',attenuationDistance:.2,roughness:0}):
        new THREE.MeshStandardMaterial({name:label,color:map?0xffffff:col,map,roughness:f2.r,metalness:f2.m});
      if(map)ntex++}
    const mesh=new THREE.Mesh(g,mats[mk]);mesh.name=name||'Pieza '+(n+1);group.add(mesh);n++;p=ts+nt*12}
  if(!n)throw ksErr('No encontré piezas en esta escena de KeyShot. Exporta el modelo como GLB u OBJ desde KeyShot.');
  return {group,n,tex:ntex}}

export async function importarModelo(original,servicios){
  const {local,busy,EXT}=servicios;
  const ext=EXT(original.name);
  const nombre=original.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ');
  let file=original,obj,capas=false,mensaje='Modelo cargado · Comprueba las medidas';
  // El borrador sigue siendo editable aunque se mueva el archivo de entrada.
  const bytes=servicios.copiar&&ext!=='dwg'?await original.arrayBuffer():null;
  if(bytes)file=new File([bytes],original.name,{type:original.type});
  if(ext==='dwg'){
    busy('Convirtiendo el plano con AutoCAD y Blender…');
    const r=await local('/api/dwg',{method:'POST',headers:{'X-Nombre':encodeURIComponent(file.name)},body:file});
    if(!r)throw new Error('Abre iniciar-estudio.bat para convertir archivos DWG.');
    if(!r.ok)throw new Error(await r.text());
    mensaje=decodeURIComponent(r.headers.get('X-Resumen')||'DWG convertido');
    // Conservar el resultado permite reabrir el proyecto sin AutoCAD.
    file=new File([await r.blob()],nombre+'.glb',{type:'model/gltf-binary'});
    capas=true;
  }
  if(['dwg','glb','gltf'].includes(ext))obj=(await new GLTFLoader().parseAsync(bytes??await file.arrayBuffer(),'')).scene;
  else if(ext==='obj')obj=new OBJLoader().parse(await file.text());
  else if(ext==='fbx')obj=new FBXLoader().parse(bytes??await file.arrayBuffer(),'');
  else if(ext==='ksp'||ext==='bip'){
    const r=await loadKeyShot(file,servicios);
    obj=r.group;capas=true;mensaje='KeyShot · '+r.n+' piezas · '+r.tex+' con textura';
  }else throw new Error('Elige un archivo GLB, GLTF, OBJ, FBX, KSP, BIP o DWG.');
  return {obj,ext,file,capas,nombre,mensaje};
}
