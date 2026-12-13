import * as THREE from 'three';
function demo(){
  const g=new THREE.Group(),M=()=>new THREE.MeshStandardMaterial({color:0xcccccc,roughness:.7});
  const box=(n,w,h,d,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),M());m.name=n;m.position.set(x,y,z);g.add(m)};
  box('Superficie',1.6,.025,.7,0,.7375,0);
  box('Costado izquierdo',.025,.725,.66,-.7775,.3625,0);
  box('Costado derecho',.025,.725,.66,.7775,.3625,0);
  box('Faldón',1.53,.36,.018,0,.52,-.24);
  box('Cajonera cuerpo',.42,.6,.55,.5,.31,.02);
  [.11,.31,.51].forEach((y,i)=>{box('Frente cajón '+(i+1),.41,.19,.018,.5,y,.304);box('Manija '+(i+1),.14,.012,.02,.5,y+.06,.323)});
  return g}
function demoChair(){
  const g=new THREE.Group(),M=()=>new THREE.MeshStandardMaterial({color:0xcccccc,roughness:.7});
  const add=(n,geo,x,y,z,rx=0,ry=0)=>{const m=new THREE.Mesh(geo,M());m.name=n;m.position.set(x,y,z);m.rotation.set(rx,ry,0);g.add(m);return m};
  const rb=(w,h,d,r)=>{const s=new THREE.Shape(),a=w/2-r,b=d/2-r;s.moveTo(-a,-d/2);s.lineTo(a,-d/2);s.quadraticCurveTo(w/2,-d/2,w/2,-b);s.lineTo(w/2,b);s.quadraticCurveTo(w/2,d/2,a,d/2);s.lineTo(-a,d/2);s.quadraticCurveTo(-w/2,d/2,-w/2,b);s.lineTo(-w/2,-b);s.quadraticCurveTo(-w/2,-d/2,-a,-d/2);
    const e=new THREE.ExtrudeGeometry(s,{depth:h,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:3,curveSegments:8});e.rotateX(-Math.PI/2);e.translate(0,-h/2,0);return e};
  add('Asiento',rb(.5,.07,.48,.06),0,.47,0);
  add('Espaldar',rb(.46,.06,.5,.08),0,.82,-.25,Math.PI/2-.12);
  add('Soporte espaldar',new THREE.BoxGeometry(.06,.36,.02),0,.55,-.29,-.12);
  add('Mecanismo',new THREE.BoxGeometry(.2,.05,.24),0,.405,0);
  add('Columna',new THREE.CylinderGeometry(.025,.025,.3,24),0,.24,0);
  for(let i=0;i<5;i++){const a=i*Math.PI*2/5;
    add('Base estrella '+(i+1),new THREE.BoxGeometry(.3,.035,.05),Math.cos(a)*.15,.09,Math.sin(a)*.15,0,-a);
    add('Rodachina '+(i+1),new THREE.SphereGeometry(.03,16,12),Math.cos(a)*.3,.03,Math.sin(a)*.3)}
  [-1,1].forEach((s,i)=>{add('Brazo '+(i?'derecho':'izquierdo'),new THREE.BoxGeometry(.03,.22,.04),s*.27,.56,.02);add('Apoyabrazo '+(i?'derecho':'izquierdo'),rb(.06,.03,.26,.02),s*.27,.68,.02)});
  return g}
function nameLayers(g,rules){g.traverse(o=>{if(o.isMesh){const r=rules.find(([re])=>re.test(o.name));o.material.name=r?r[1]:'OTROS'}});return g}

export {demo,demoChair,nameLayers};
