const silla = /\b(sillas?|chairs?|butaca|sof[aá]|poltrona|taburete|stool)\b/i;
const asiento = /asiento|seat|espald|respaldo|coj[ií]n|cushion|tapiz|tela|fabric|espuma|foam|almohad|upholst/i;
const tela = /tela|fabric|tapiz|upholst|coj[ií]n|cushion|espuma|foam|vinil|cuero|leather/i;
const estructura = /soporte|estructura|marco|frame|base|pata|leg|mecanismo|carcasa|shell|rueda|caster|tire|pist[oó]n|shaft|perilla|knob|brazo|arm|ribete|trim|tornillo|screw|cromad|chrome|pl[aá]stic/i;

// El nombre del archivo orienta, pero no basta para incluir piezas de otros muebles.
export function identificarSilla(piezas, nombre, ejemplo = false) {
  const etiqueta = p => p.name + ' ' + p.layer;
  const explicita = piezas.some(p => silla.test(etiqueta(p)));
  const detectada = explicita || silla.test(nombre) || piezas.some(p => asiento.test(p.name));
  const soloSilla = ejemplo || (!explicita && detectada && piezas.every(p =>
    asiento.test(etiqueta(p)) || estructura.test(p.name)));
  for (const p of piezas) {
    p.chair = soloSilla || silla.test(etiqueta(p)) || (detectada && !explicita && asiento.test(p.name));
  }
  const estricta = piezas.some(p => p.chair && tela.test(etiqueta(p)) && !estructura.test(p.name));
  for (const p of piezas) {
    p.tapiz = p.chair && !estructura.test(p.name) && (estricta ? tela.test(etiqueta(p)) : asiento.test(p.name));
  }
  return detectada;
}

export function grupoSilla(piezas, tapizado) {
  return piezas.filter(p => p.chair && Boolean(p.tapiz) === tapizado);
}

export function unidadInicial(extension, maximo) {
  if (['glb', 'gltf', 'dwg', 'demo'].includes(extension)) return 'm';
  return maximo > 300 ? 'mm' : maximo > 8 ? 'cm' : 'm';
}

export function estadoPieza(p) {
  return {key:p.key, mat:p.mat, rot:p.rot, chair:p.chair, tapiz:p.tapiz, ajustes:{...p.ajustes}};
}

export function materialActual(p, material) {
  if (!material || !p || p.mat !== material.id) return material;
  return {...material, ...p.ajustes};
}

export function afectados(piezas, seleccion, id, alcance) {
  return (alcance === 'all' ? piezas : [...seleccion]).filter(p => p.mat === id);
}

export function transformarVeta(ajustes={},rot=0){
  const rad=(ajustes.angulo??rot*90)*Math.PI/180;
  const c=Math.cos(rad),s=Math.sin(rad);
  const x=(ajustes.moverX||0)/100,y=(ajustes.moverY||0)/100;
  return (uv,i,u,v,w,h)=>{
    const a=u-w*x,b=v-h*y;
    uv[i]=(a*c-b*s)/w;
    uv[i+1]=(a*s+b*c)/h;
  };
}

export class Historial {
  constructor(limite = 40) {
    this.limite = limite;
    this.limpiar();
  }
  limpiar() {
    this.antes = [];
    this.despues = [];
  }
  guardar(estado) {
    this.antes.push(estado);
    if (this.antes.length > this.limite) this.antes.shift();
    this.despues.length = 0;
  }
  mover(actual, rehacer = false) {
    const origen = rehacer ? this.despues : this.antes;
    if (!origen.length) return null;
    (rehacer ? this.antes : this.despues).push(actual);
    return origen.pop();
  }
}
