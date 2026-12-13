// La foto incrustada funciona incluso si el visor no puede cargar el GLB.
export function paginaAR(nombre,medidas,ios,foto,ligero=false){
  const titulo=nombre.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  return `<!doctype html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titulo}</title>
<style>
body{margin:0;font:16px system-ui;color:#153832;height:100dvh;display:flex;flex-direction:column}
header{padding:16px 5%;background:#103834;color:white}
h1{font-size:20px;margin:0}p{margin:5px 0;font-size:14px}
main{position:relative;flex:1;min-height:0}
img,model-viewer{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:white}
model-viewer{opacity:0;pointer-events:none}
model-viewer.listo{opacity:1;pointer-events:auto}
button{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);padding:14px 22px;border:0;border-radius:28px;background:#086853;color:white;font-size:16px;white-space:nowrap}
footer{text-align:center;padding:10px 12px;font-size:14px}
#app{display:none;padding:12px 5%;background:#fff4d6;color:#5a4300;font-size:14px;line-height:1.4}
#app a{display:inline-block;margin-top:8px;padding:9px 16px;border-radius:20px;background:#086853;color:white;text-decoration:none;font-weight:600}
</style></head><body>
<header><h1>${titulo}</h1><p>${medidas}</p></header>
<div id="app" role="note"></div>
<main><img alt="${titulo}" src="${foto}">
<model-viewer ${ios?'ios-src="./modelo.usdz"':''} ar ar-modes="webxr scene-viewer quick-look" ar-scale="fixed" ar-placement="floor" camera-controls auto-rotate shadow-intensity="1" loading="eager" alt="${titulo}">
<button slot="ar-button">Ver en tu espacio</button></model-viewer></main>
<footer role="status">Vista previa · Cargando modelo 3D…</footer>
<script>
const visor=document.querySelector('model-viewer'),estado=document.querySelector('footer');
const local=location.protocol==='file:';
/* dentro del navegador de Instagram, Facebook, TikTok… la realidad aumentada no arranca: se pide abrir en el navegador */
(()=>{const ua=navigator.userAgent,android=/Android/i.test(ua),ios=/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
  const enApp=/FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|TikTok|musical_ly|Bytedance|Snapchat|LinkedInApp|Line\\/|Twitter|GSA\\//i.test(ua)||(android&&/; wv\\)/.test(ua));
  if(local||!enApp||!(android||ios))return;const app=document.getElementById('app');app.style.display='block';
  if(android){app.innerHTML='Para ver el mueble en tu espacio, ábrelo en Chrome.<br>';const a=document.createElement('a');
    a.href='intent://'+location.host+location.pathname+location.search+'#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url='+encodeURIComponent(location.href)+';end';
    a.textContent='Abrir en Chrome';app.append(a)}
  else app.textContent='Para ver el mueble en tu espacio, toca el menú (••• o el ícono de compartir) y elige «Abrir en Safari» o «Abrir en el navegador».'})();
function aviso(){if(!visor.classList.contains('listo'))estado.textContent='Vista previa · Para ver el modelo 3D, extrae la carpeta completa y revisa la conexión a internet.'}
visor.addEventListener('load',()=>{
  visor.classList.add('listo');
  document.querySelector('img').hidden=true;
  estado.textContent=local?'Arrastra para girar. Para realidad aumentada abre la página publicada con HTTPS en tu teléfono.':'Arrastra para girar el modelo';
});
visor.addEventListener('error',aviso);
setTimeout(aviso,30000);
function modulo(url,fallo){
  const s=document.createElement('script');s.type='module';s.src=url;s.onerror=fallo;document.head.append(s);
}
modulo('https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js',()=>{
  modulo('https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js',aviso);
});
if(local){
  const s=document.createElement('script');s.src='modelo-local.js';s.onerror=aviso;document.head.append(s);
}else visor.setAttribute('src','./modelo.glb');
</script></body></html>`;
}

// file:// no siempre permite leer un GLB vecino mediante fetch.
export function modeloLocal(base64){
  return `(()=>{const bytes=Uint8Array.from(atob('${base64}'),c=>c.charCodeAt(0));
document.querySelector('model-viewer').setAttribute('src',URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'})));})();`;
}
