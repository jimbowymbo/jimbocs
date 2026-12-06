// Lógica de la aplicación Jimbo Cocktail Society.
// Se carga como módulo ES (<script type="module">), por lo que los imports
// de Firebase y de los datos de cócteles se resuelven aquí mismo.

import '../css/styles.css';
import { initializeApp } from 'firebase/app';
import { getDatabase, ref, set, get, child } from 'firebase/database';
import { IBA_SEED } from './data.js';
import { artHtml, ART_STYLES } from './art.js';
import { THEMES, normalizeTheme } from './themes.js';

const FB={apiKey:"AIzaSyCequ_IRHIuPfsceCEnKqgM29Nq9QEA6EY",authDomain:"jimbococktails.firebaseapp.com",databaseURL:"https://jimbococktails-default-rtdb.europe-west1.firebasedatabase.app",projectId:"jimbococktails",storageBucket:"jimbococktails.firebasestorage.app",messagingSenderId:"81027495505",appId:"1:81027495505:web:ad0b49a3badea79909aa70"};
const db=getDatabase(initializeApp(FB));
const dbRef=ref(db);
const fbGet=async p=>{try{const s=await get(child(dbRef,p));return s.exists()?s.val():null;}catch{return null;}};
const fbSet=async(p,v)=>{try{await set(ref(db,p),v);}catch{}};
const setProgress=(pct,msg)=>{document.getElementById('splashBar').style.width=pct+'%';document.getElementById('splashMsg').textContent=msg;};
const sha256=async s=>{try{const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(buf));}catch{return[];}};
const hashEq=async(s,h)=>{if(!h||!Array.isArray(h))return false;const a=await sha256(s);return a.length===h.length&&a.every((b,i)=>b===h[i]);};
const arraysEq=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]);

// --- "Recordar este dispositivo" -------------------------------------------
// Guarda solo el nombre de usuario y el hash de su PIN (ya calculado, nunca el
// PIN en claro) en localStorage, para poder auto-iniciar sesión en este mismo
// dispositivo sin volver a pedir usuario y PIN. Al cargar la app se vuelve a
// comprobar contra Firebase que ese hash sigue siendo el vigente, así que si
// el usuario cambia su PIN desde otro dispositivo, este queda invalidado.
const REMEMBER_KEY='jimbo_remember_v1';
const saveRemember=(u,h)=>{try{localStorage.setItem(REMEMBER_KEY,JSON.stringify({u,h}));}catch{}};
const clearRemember=()=>{try{localStorage.removeItem(REMEMBER_KEY);}catch{}};
const loadRemember=()=>{try{const raw=localStorage.getItem(REMEMBER_KEY);return raw?JSON.parse(raw):null;}catch{return null;}};
const isDeviceRemembered=()=>{const r=loadRemember();return !!(r&&currentUser&&r.u===currentUser);};
const escHtml=s=>typeof s==='string'?s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'):'';
// Escapa SIEMPRE (incluidas comillas): el texto acaba tanto en nodos como en
// atributos (value="…", src="…"). DOMPurify con ALLOWED_TAGS:[] no escapaba las
// comillas, lo que permitía romper un atributo desde un dato guardado.
const sanitize=s=>escHtml(typeof s==='number'?String(s):s);
const debounce=(fn,ms)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms);};};



let cocktails=[],currentUser=null,currentUserPinHash=null,myData={},myIngredients=new Set();
let selectedLiquors=new Set(),selectedCat='all',currentId=null,currentRating=0,editImgBase64=null;
let historiaLoaded={},quizAnswers={},quizStep=0;
let _pinBuf='',_pinTarget=null,_pendingLoginUser=null,_pinFailCount=0,_pinLocked=false,_pinLockTimer=null,_pendingRemember=true;
let gridSize=1,theme='clasico',artStyle='ilustracion';
const SESSION_MS=30*60*1000,WARN_MS=25*60*1000;
let _sesTimer=null,_sesWarn=null,_sesInterval=null;

window.resetSessionTimer=function(){
  clearTimeout(_sesTimer);clearTimeout(_sesWarn);clearInterval(_sesInterval);
  document.getElementById('sessionWarning').style.display='none';
  if(!currentUser)return;
  _sesWarn=setTimeout(()=>{
    let s=Math.round((SESSION_MS-WARN_MS)/1000);
    const w=document.getElementById('sessionWarning'),cd=document.getElementById('sessionCountdown');
    w.style.display='block';cd.textContent=s+'s';
    _sesInterval=setInterval(()=>{s--;cd.textContent=s+'s';if(s<=0)clearInterval(_sesInterval);},1000);
  },WARN_MS);
  _sesTimer=setTimeout(()=>{clearInterval(_sesInterval);document.getElementById('sessionWarning').style.display='none';logout(true);},SESSION_MS);
};
// Reinicia el temporizador como mucho cada 5 s (antes: en cada mousemove).
let _lastActivity=0;
['click','keydown','pointermove','touchstart','scroll'].forEach(ev=>document.addEventListener(ev,()=>{const n=Date.now();if(currentUser&&n-_lastActivity>5000){_lastActivity=n;resetSessionTimer();}},{passive:true}));

const RATE={max:5,winMs:15*60*1000};
async function checkRate(u){const d=await fbGet(`jimbo_login_attempts/${u}`),now=Date.now();if(!d)return{ok:true};if(d.lockedUntil>now){const m=Math.ceil((d.lockedUntil-now)/60000);return{ok:false,msg:`Demasiados intentos. Espera ${m} min.`};}if(now-d.firstAttempt>RATE.winMs){await fbSet(`jimbo_login_attempts/${u}`,null);return{ok:true};}if(d.count>=RATE.max){await fbSet(`jimbo_login_attempts/${u}`,{...d,lockedUntil:now+RATE.winMs});return{ok:false,msg:'Demasiados intentos. Espera 15 minutos.'};}return{ok:true};}
async function recordFail(u){const d=await fbGet(`jimbo_login_attempts/${u}`),now=Date.now();if(!d||now-(d.firstAttempt||now)>RATE.winMs){await fbSet(`jimbo_login_attempts/${u}`,{count:1,firstAttempt:now,lockedUntil:0});return;}const nc=(d.count||0)+1;await fbSet(`jimbo_login_attempts/${u}`,{...d,count:nc,lockedUntil:nc>=RATE.max?now+RATE.winMs:0});}
const clearFails=u=>fbSet(`jimbo_login_attempts/${u}`,null);

const CAT_FILTER={u:'Los Inolvidables',c:'Clásicos Contemporáneos',n:'Nueva Era',x:'custom'};
const LIQUORS=['Gin','Vodka','Rum','Tequila','Whisky','Bourbon','Cognac','Triple Sec','Campari','Vermouth','Champagne','Amaretto','Kahlúa','Mezcal','Absenta','Brandy','Cointreau','Pisco','Cachaça'];
const QUIZ=[
  {id:'sabor',q:'¿Qué sabor te pide el cuerpo?',opts:[{label:'Amargo y seco',val:'amargo'},{label:'Dulce y frutal',val:'dulce'},{label:'Fresco y cítrico',val:'fresco'},{label:'Cremoso o especiado',val:'cremoso'},{label:'Me da igual',val:'any'}]},
  {id:'alcohol',q:'¿Cuánto alcohol quieres?',opts:[{label:'Suave y ligero',val:'suave'},{label:'Medio, lo justo',val:'medio'},{label:'Potente y directo',val:'potente'},{label:'Me es indiferente',val:'any'}]},
  {id:'base',q:'¿Con qué base te apetece?',opts:[{label:'Gin',val:'gin'},{label:'Vodka',val:'vodka'},{label:'Rum / Ron',val:'rum'},{label:'Whisky / Bourbon',val:'whisky'},{label:'Tequila / Mezcal',val:'tequila'},{label:'Sin preferencia',val:'any'}]},
];

const uPath=s=>`jimbo_data/${currentUser}/${s}`;
const isIBA=c=>IBA_SEED.some(x=>x.id===c.id);
const getImg=c=>c.img||'';
const canMake=c=>myIngredients.size&&c.ingredients.every(i=>myIngredients.has(i.n));
const allIngs=()=>{const s=new Set();cocktails.forEach(c=>c.ingredients.forEach(i=>s.add(i.n)));return[...s].sort();};

const savePrefs=()=>{if(currentUser)fbSet(uPath('prefs'),{gridSize,theme,art:artStyle});};
const THEME_KEY='jimbo_theme_v2';
function applyTheme(t){
  theme=normalizeTheme(t);
  const meta=THEMES.find(x=>x.id===theme);
  document.documentElement.dataset.theme=theme;
  document.documentElement.style.colorScheme=meta.dark?'dark':'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',meta.meta);
  document.querySelectorAll('.theme-card').forEach(b=>b.setAttribute('aria-pressed',b.dataset.theme===theme));
  try{localStorage.setItem(THEME_KEY,theme);}catch{}
}
window.setTheme=t=>{applyTheme(t);savePrefs();};
window.setArtStyle=a=>{
  artStyle=ART_STYLES.some(x=>x.id===a)?a:'ilustracion';
  document.querySelectorAll('.art-card').forEach(b=>b.setAttribute('aria-pressed',b.dataset.art===artStyle));
  if(cocktails.length)render();
  savePrefs();
};
function buildLookPickers(){
  const tp=document.getElementById('themePicker'),ap=document.getElementById('artPicker');
  if(tp)tp.innerHTML=THEMES.map(t=>`<button type="button" class="theme-card" data-theme="${t.id}" aria-pressed="${t.id===theme}" onclick="setTheme('${t.id}')">
    <span class="theme-sw">${t.sw.map(c=>`<i style="background:${c}"></i>`).join('')}</span>
    <span class="theme-name">${sanitize(t.label)}</span><span class="theme-desc">${sanitize(t.desc)}</span></button>`).join('');
  const sample=cocktails.find(c=>c.name==='Negroni')||cocktails[0]||IBA_SEED[0];
  if(ap)ap.innerHTML=ART_STYLES.map(a=>`<button type="button" class="art-card" data-art="${a.id}" aria-pressed="${a.id===artStyle}" onclick="setArtStyle('${a.id}')">
    ${artHtml({...sample,img:''},a.id,'thumb')}<span class="theme-name">${sanitize(a.label)}</span><span class="theme-desc">${sanitize(a.hint)}</span></button>`).join('');
}
// Aplica el último tema usado en este dispositivo antes de pintar nada.
try{applyTheme(localStorage.getItem(THEME_KEY)||'clasico');}catch{applyTheme('clasico');}



async function loadUserData(){
  setProgress(80,'Cargando tu perfil…');
  const[rOverrides,rM,rI]=await Promise.all([
    fbGet('jimbo_cocktails'),   // overrides compartidos (fotos, ediciones IBA)
    fbGet(uPath('my')),
    fbGet(uPath('ings'))
  ]);
  // Base = IBA_SEED + overrides de Firebase para cócteles modificados
  const overrides = rOverrides || {};
  const base = IBA_SEED.map(c => overrides[c.id] ? {...c,...overrides[c.id]} : c);
  const uc=await fbGet(uPath('custom_cocktails'));
  cocktails=uc?[...base,...Object.values(uc)]:[...base];
  cocktails.sort((a,b)=>a.id-b.id);
  myData=rM?(typeof rM==='object'?rM:JSON.parse(rM)):{};
  myIngredients=rI&&Array.isArray(rI)?new Set(rI):new Set();
}

// IBA: guarda solo los campos modificados en Firebase (override compartido)
// Custom: guarda en el espacio personal del usuario
async function saveCocktailToDb(c){
  if(isIBA(c)) await fbSet(`jimbo_cocktails/${c.id}`,c);
  else await fbSet(`${uPath('custom_cocktails')}/${c.id}`,c);
}
async function deleteCocktailFromDb(c){if(!isIBA(c))await fbSet(`${uPath('custom_cocktails')}/${c.id}`,null);}
const saveMyData=()=>fbSet(uPath('my'),myData);

window.setCat=(cat,el)=>{selectedCat=cat;document.querySelectorAll('.chip-cat').forEach(c=>c.classList.remove('active'));el.classList.add('active');render();};

function buildChips(){
  const w=document.getElementById('chipContainer');w.innerHTML='';
  LIQUORS.forEach(l=>{const d=document.createElement('div');d.className='chip'+(selectedLiquors.has(l)?' active':'');d.textContent=l;d.onclick=()=>{selectedLiquors.has(l)?selectedLiquors.delete(l):selectedLiquors.add(l);d.classList.toggle('active');render();};w.appendChild(d);});
}

window.render=function(){
  const q=document.getElementById('searchInput').value.toLowerCase();
  const tried=document.getElementById('triedOnly').checked;
  const cm=document.getElementById('canMake').checked;
  let list=[...cocktails];
  if(q)list=list.filter(c=>c.name.toLowerCase().includes(q)||c.ingredients.some(i=>i.n.toLowerCase().includes(q)));
  if(selectedCat==='x')list=list.filter(c=>c.cat==='Custom');
  else if(selectedCat!=='all')list=list.filter(c=>c.cat===CAT_FILTER[selectedCat]);
  if(selectedLiquors.size)list=list.filter(c=>!c.liquors||!c.liquors.length||[...selectedLiquors].every(l=>c.liquors.includes(l)));
  if(tried)list=list.filter(c=>myData[c.id]&&myData[c.id].tried);
  if(cm)list=list.filter(c=>canMake(c));
  const grid=document.getElementById('grid'),empty=document.getElementById('emptyMsg');
  document.getElementById('countBadge').textContent=list.length+' de '+cocktails.length;
  if(!list.length){grid.innerHTML='';empty.style.display='block';return;}
  empty.style.display='none';
  grid.innerHTML=list.map(c=>{
    const my=myData[c.id]||{},id=Number(c.id);
    const stars=Math.max(0,Math.min(5,Number(my.rating)||0));
    return `<button type="button" class="card" id="card-${id}" onclick="openModal(${id})">
      <div class="card-media">${artHtml(c,artStyle,'card')}
        ${stars?`<span class="card-rating" aria-label="${stars} de 5">${'★'.repeat(stars)}</span>`:''}
        ${my.tried?'<span class="badge-tried">Probado</span>':''}
      </div>
      <div class="card-body">
        <div class="card-name">${sanitize(c.name)}</div>
        <div class="card-cat">${sanitize(c.cat)}</div>
        ${c.taste?`<div class="card-taste">${sanitize(c.taste)}</div>`:''}
      </div>
    </button>`;
  }).join('');
};

window.openModal=function(id){
  currentId=id;currentRating=0;editImgBase64=null;
  const c=cocktails.find(x=>x.id===id);if(!c)return;
  document.getElementById('modalTitle').textContent=c.name;
  document.getElementById('modalCat').textContent=c.cat;
  document.getElementById('modalTaste').textContent=c.taste||'';
  document.getElementById('modalImgWrap').innerHTML=artHtml(c,artStyle,'modal');
  document.getElementById('modalIngredients').innerHTML=c.ingredients.map(i=>{
    const have=myIngredients.has(i.n);
    const cls=myIngredients.size?(have?'ing-name ing-have':'ing-name ing-miss'):'ing-name';
    return `<li><span class="${cls}">${myIngredients.size?(have?'✓ ':'✗ '):''}${sanitize(i.n)}</span><span class="ing-amount">${sanitize(i.a)}</span></li>`;
  }).join('');
  document.getElementById('modalInstructions').textContent=c.instructions;
  document.getElementById('modalGlass').textContent=c.glass||'—';
  document.getElementById('editImgUrl').value=c.img||'';
  document.getElementById('editImgFile').value='';
  document.getElementById('editName').value=c.name;
  document.getElementById('editCat').value=c.cat;
  document.getElementById('editEmoji').value=c.emoji||'';
  document.getElementById('editTaste').value=c.taste||'';
  document.getElementById('editGlass').value=c.glass||'';
  document.getElementById('editHistoria').value=c.historia||'';
  document.getElementById('editInstructions').value=c.instructions||'';
  document.getElementById('editIngList').innerHTML='';
  (c.ingredients||[]).forEach(i=>addEditIngRow(i.n,i.a));
  document.getElementById('editCustomOnly').style.display=!isIBA(c)?'block':'none';
  historiaLoaded[id]=false;
  loadHistoria();
  loadMySection();
  switchTab('recipe',document.querySelector('.tabs .tab'));
  document.getElementById('overlay').classList.add('open');
  document.body.style.overflow='hidden';
};

function loadMySection(){const my=myData[currentId]||{};document.getElementById('triedCheck').checked=!!my.tried;document.getElementById('commentArea').value=my.comment||'';currentRating=my.rating||0;renderStars();}
function renderStars(){document.getElementById('starsInput').innerHTML=[1,2,3,4,5].map(i=>`<span class="${i<=currentRating?'active':''}" onclick="setRating(${i})">★</span>`).join('');}
window.setRating=n=>{currentRating=n;renderStars();saveMy();};
const _saveMyNow=async()=>{if(!currentId)return;myData[currentId]={tried:document.getElementById('triedCheck').checked,rating:currentRating,comment:document.getElementById('commentArea').value};await saveMyData();render();};
window.saveMy=_saveMyNow;
// Al escribir notas se guarda 700 ms después de la última tecla, no en cada una.
window.saveMyTyping=debounce(_saveMyNow,700);
window.handleFileUpload=()=>{const f=document.getElementById('editImgFile').files[0];if(!f)return;const r=new FileReader();r.onload=e=>{editImgBase64=e.target.result;document.getElementById('editImgUrl').value='(imagen subida)';};r.readAsDataURL(f);};
window.saveImg=async()=>{if(!currentId)return;const c=cocktails.find(x=>x.id===currentId);if(!c)return;c.img=editImgBase64||document.getElementById('editImgUrl').value.trim();await saveCocktailToDb(c);openModal(currentId);render();};
window.addEditIngRow=(n='',a='')=>{const row=document.createElement('div');row.className='ing-item-row';row.innerHTML=`<input type="text" placeholder="Ingrediente" value="${sanitize(n)}" style="flex:2"><input type="text" placeholder="Cantidad" value="${sanitize(a)}" style="flex:1"><button class="remove-ing" onclick="this.parentNode.remove()">×</button>`;document.getElementById('editIngList').appendChild(row);};
window.saveCocktailData=async()=>{
  if(!currentId)return;const c=cocktails.find(x=>x.id===currentId);if(!c)return;
  c.name=document.getElementById('editName').value.trim()||c.name;
  c.cat=document.getElementById('editCat').value;
  c.emoji=document.getElementById('editEmoji').value.trim()||c.emoji;
  c.taste=document.getElementById('editTaste').value.trim();
  c.glass=document.getElementById('editGlass').value.trim();
  c.historia=document.getElementById('editHistoria').value.trim();
  c.instructions=document.getElementById('editInstructions').value.trim();
  const rows=[...document.getElementById('editIngList').querySelectorAll('.ing-item-row')];
  c.ingredients=rows.map(r=>{const ins=r.querySelectorAll('input');return{n:ins[0].value.trim(),a:ins[1].value.trim()};}).filter(i=>i.n);
  await saveCocktailToDb(c);
  document.getElementById('editDataMsg').textContent='✓ Guardado.';document.getElementById('editDataMsg').className='status-msg ok';
  setTimeout(()=>document.getElementById('editDataMsg').textContent='',2500);
  openModal(currentId);render();
};
window.deleteCocktail=async()=>{if(!confirm('¿Eliminar este cocktail?'))return;const c=cocktails.find(x=>x.id===currentId);await deleteCocktailFromDb(c);cocktails=cocktails.filter(x=>x.id!==currentId);closeModalDirect();render();};
window.switchTab=(tab,el)=>{
  const m={recipe:'tabRecipe',historia:'tabHistoria',editar:'tabEditar',miFicha:'tabMiFicha'};
  Object.values(m).forEach(id=>{const e=document.getElementById(id);if(e)e.style.display='none';});
  const a=document.getElementById(m[tab]);if(a)a.style.display='block';
  document.querySelectorAll('.tabs .tab').forEach(t=>t.classList.remove('active'));
  if(el?.classList)el.classList.add('active');
  if(tab==='historia'&&currentId&&!historiaLoaded[currentId])loadHistoria();
};
function loadHistoria(){
  // Antes se llamaba a la API de Anthropic desde el navegador sin clave: en
  // GitHub Pages siempre fallaba. Se muestra la historia guardada.
  const c=cocktails.find(x=>x.id===currentId);if(!c)return;
  document.getElementById('historiaText').textContent=c.historia||'Aún no hay historia para este cóctel. Puedes escribirla en «Editar».';
  historiaLoaded[currentId]=true;
}
window.closeModal=e=>{if(e.target===document.getElementById('overlay'))closeModalDirect();};
window.closeModalDirect=()=>{document.getElementById('overlay').classList.remove('open');document.body.style.overflow='';currentId=null;};
window.switchCfgTab=(p,el)=>{document.querySelectorAll('.cfg-tab').forEach(t=>t.classList.remove('active'));document.querySelectorAll('.cfg-panel').forEach(x=>x.classList.remove('active'));el.classList.add('active');document.getElementById('cfg'+p.charAt(0).toUpperCase()+p.slice(1)).classList.add('active');if(p==='despensa')buildIngGrid();if(p==='personal'){const sl=document.getElementById('gridSizeSlider');if(sl)sl.value=gridSize;buildLookPickers();}};
window.openConfig=()=>{document.getElementById('configOverlay').classList.add('open');document.body.style.overflow='hidden';const dr=document.getElementById('deviceRemember');if(dr)dr.checked=isDeviceRemembered();};
window.toggleRememberDevice=checked=>{
  const msg=document.getElementById('deviceMsg');
  if(checked){saveRemember(currentUser,currentUserPinHash);msg.textContent='✓ Este dispositivo recordará tu usuario.';msg.className='status-msg ok';}
  else{clearRemember();msg.textContent='Dispositivo olvidado: se pedirá usuario y PIN de nuevo.';msg.className='status-msg';}
  setTimeout(()=>{msg.textContent='';},3000);
};
window.logout=(auto=false)=>{
  if(!auto&&!confirm('¿Cerrar sesión?'))return;
  if(!auto)clearRemember(); // cierre de sesión manual = olvidar este dispositivo
  clearTimeout(_sesTimer);clearTimeout(_sesWarn);clearInterval(_sesInterval);
  document.getElementById('sessionWarning').style.display='none';
  currentUser=null;currentUserPinHash=null;myData={};myIngredients=new Set();
  cocktails=[];selectedLiquors=new Set();selectedCat='all';gridSize=1;artStyle='ilustracion';
  document.getElementById('grid').style.gridTemplateColumns='';
  document.getElementById('app').style.display='none';
  closeModalDirect();closeConfig();closeQuiz();
  if(auto)document.getElementById('loginErr').textContent='Sesión cerrada por inactividad.';
  document.getElementById('userScreen').classList.remove('hidden');
  loadUserScreen();
};
window.closeConfig=()=>{document.getElementById('configOverlay').classList.remove('open');document.body.style.overflow='';};
window.closeConfigModal=e=>{if(e.target===document.getElementById('configOverlay'))closeConfig();};
window.addIngRow=(n='',a='')=>{const row=document.createElement('div');row.className='ing-item-row';row.innerHTML=`<input type="text" placeholder="Ingrediente" value="${sanitize(n)}" style="flex:2"><input type="text" placeholder="Cantidad" value="${sanitize(a)}" style="flex:1"><button class="remove-ing" onclick="this.parentNode.remove()">×</button>`;document.getElementById('mIngList').appendChild(row);};
window.saveManual=async()=>{
  const name=document.getElementById('mName').value.trim();
  if(!name){document.getElementById('manualMsg').textContent='El nombre es obligatorio.';document.getElementById('manualMsg').className='status-msg err';return;}
  const rows=[...document.getElementById('mIngList').querySelectorAll('.ing-item-row')];
  const ings=rows.map(r=>{const ins=r.querySelectorAll('input');return{n:ins[0].value.trim(),a:ins[1].value.trim()};}).filter(i=>i.n);
  const c={id:Date.now(),name,cat:document.getElementById('mCat').value,emoji:document.getElementById('mEmoji').value||'🍸',taste:document.getElementById('mTaste').value,historia:document.getElementById('mHistoria').value,glass:document.getElementById('mGlass').value,instructions:document.getElementById('mInstructions').value,ingredients:ings,img:document.getElementById('mImg').value.trim(),liquors:[],q:{sabor:['dulce','fresco'],alcohol:['medio'],base:['otros']}};
  await saveCocktailToDb(c);cocktails.push(c);render();
  ['mName','mEmoji','mTaste','mHistoria','mGlass','mInstructions','mImg'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('mIngList').innerHTML='';
  document.getElementById('manualMsg').textContent=`✓ "${sanitize(name)}" añadido.`;document.getElementById('manualMsg').className='status-msg ok';
  setTimeout(()=>document.getElementById('manualMsg').textContent='',3000);
};
function buildIngGrid(){const all=allIngs(),grid=document.getElementById('ingGrid');grid.innerHTML=all.map(i=>{const sid='ing_'+btoa(unescape(encodeURIComponent(i))).replace(/[^a-z0-9]/gi,'');return `<div class="ing-check"><input type="checkbox" id="${sid}" ${myIngredients.has(i)?'checked':''}><label for="${sid}">${sanitize(i)}</label></div>`;}).join('');}
window.saveIngredients=async()=>{const all=allIngs();myIngredients=new Set();all.forEach(i=>{const sid='ing_'+btoa(unescape(encodeURIComponent(i))).replace(/[^a-z0-9]/gi,'');const el=document.getElementById(sid);if(el&&el.checked)myIngredients.add(i);});await fbSet(uPath('ings'),[...myIngredients]);render();document.getElementById('ingMsg').textContent='✓ Despensa guardada ('+myIngredients.size+' ingredientes).';document.getElementById('ingMsg').className='status-msg ok';setTimeout(()=>document.getElementById('ingMsg').textContent='',3000);};
window.changePin=async()=>{
  const old=document.getElementById('cpOld').value.trim(),n1=document.getElementById('cpNew').value.trim(),n2=document.getElementById('cpNew2').value.trim();
  const msg=document.getElementById('cpMsg');msg.className='status-msg';
  if(!old||!n1||!n2){msg.textContent='Rellena todos los campos.';msg.className='status-msg err';return;}
  if(!/^\d{4}$/.test(n1)){msg.textContent='El PIN debe tener 4 dígitos.';msg.className='status-msg err';return;}
  if(n1!==n2){msg.textContent='Los PINes no coinciden.';msg.className='status-msg err';return;}
  if(!(await hashEq(old,currentUserPinHash))){msg.textContent='El PIN actual es incorrecto.';msg.className='status-msg err';return;}
  const h=await sha256(n1);await fbSet(`jimbo_users/${currentUser}/pinHash`,h);currentUserPinHash=h;
  ['cpOld','cpNew','cpNew2'].forEach(id=>document.getElementById(id).value='');
  msg.textContent='✓ PIN actualizado.';msg.className='status-msg ok';setTimeout(()=>msg.textContent='',3000);
};
const GRID_SIZES=[150,200,260,340,440];
window.applyGridSize=val=>{
  gridSize=parseInt(val);
  document.getElementById('grid').style.gridTemplateColumns=`repeat(auto-fill,minmax(${GRID_SIZES[gridSize-1]}px,1fr))`;
  const sl=document.getElementById('gridSizeSlider');if(sl)sl.value=gridSize;
  savePrefs();
};

window.openQuiz=()=>{quizAnswers={};quizStep=0;renderQuiz();document.getElementById('quizOverlay').classList.add('open');document.body.style.overflow='hidden';};
window.closeQuiz=()=>{document.getElementById('quizOverlay').classList.remove('open');document.body.style.overflow='';};
window.closeQuizModal=e=>{if(e.target===document.getElementById('quizOverlay'))closeQuiz();};
window.quizAnswer=(id,val)=>{quizAnswers[id]=val;quizStep++;if(quizStep>=QUIZ.length)showQuizResult();else renderQuiz();};
function renderQuiz(){
  const body=document.getElementById('quizBody'),q=QUIZ[quizStep],prog=Math.round((quizStep/QUIZ.length)*100);
  body.innerHTML=`<div class="quiz">
    <div class="quiz-progress"><div class="quiz-bar"><i style="width:${prog}%"></i></div><span>${quizStep+1}/${QUIZ.length}</span></div>
    <h3 class="quiz-q">${sanitize(q.q)}</h3>
    <div class="quiz-opts">
      ${q.opts.map(o=>`<button type="button" class="quiz-opt" onclick="quizAnswer('${sanitize(q.id)}','${sanitize(o.val)}')">${sanitize(o.label)}</button>`).join('')}
    </div>
    ${quizStep>0?`<button type="button" class="link-btn" onclick="quizStep--;renderQuiz()">← Anterior</button>`:''}
  </div>`;
}
function scoreMatch(c){
  const q=c.q||{};let s=0;
  if(quizAnswers.sabor==='any'||(q.sabor||[]).includes(quizAnswers.sabor))s+=2;
  if(quizAnswers.alcohol==='any'||(q.alcohol||[]).includes(quizAnswers.alcohol))s+=2;
  return s;
}
function showQuizResult(){
  // 1. Solo cócteles que el usuario puede preparar
  let pool=myIngredients.size?cocktails.filter(c=>canMake(c)):cocktails;
  if(!pool.length)pool=cocktails; // fallback si despensa vacía

  // 2. Filtro DURO por base: si el usuario eligió una base concreta,
  //    solo se muestran cócteles que la tengan
  if(quizAnswers.base!=='any'){
    const filtered=pool.filter(c=>(c.q?.base||[]).includes(quizAnswers.base));
    if(filtered.length)pool=filtered; // solo aplica si hay resultados
  }

  // 3. Puntuar por sabor y alcohol
  const scored=pool.map(c=>({c,s:scoreMatch(c)})).sort((a,b)=>b.s-a.s||Math.random()-.5);
  const top=scored[0]?.s??0,topPool=scored.filter(x=>x.s===top);
  for(let i=topPool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[topPool[i],topPool[j]]=[topPool[j],topPool[i]];}
  const picks=topPool.slice(0,3).map(x=>x.c);
  if(picks.length<3){const rest=scored.filter(x=>x.s<top);for(let i=0;picks.length<3&&i<rest.length;i++)picks.push(rest[i].c);}
  const fromPantry=myIngredients.size&&picks.every(c=>canMake(c));
  document.getElementById('quizBody').innerHTML=`<div class="quiz">
    <div class="quiz-result-head"><div class="quiz-spark">✨</div>
      <h3 class="quiz-q">${fromPantry?'Puedes preparar esta noche':'Te proponemos'}</h3>
      <p class="quiz-sub">${fromPantry?'Con los ingredientes de tu despensa':'Marca tu despensa en Configuración para afinar la sugerencia'}</p></div>
    <div class="quiz-picks">
      ${picks.map(c=>`<button type="button" class="quiz-pick" onclick="closeQuiz();openModal(${Number(c.id)})">
        ${artHtml(c,artStyle,'thumb')}
        <span class="quiz-pick-txt"><span class="card-name">${sanitize(c.name)}</span><span class="card-cat">${sanitize(c.cat)}</span><span class="card-taste">${sanitize(c.taste||'')}</span></span>
        <span class="quiz-chev">›</span>
      </button>`).join('')}
    </div>
    <button type="button" onclick="quizStep=0;quizAnswers={};renderQuiz()" class="btn btn-full">Repetir</button>
  </div>`;
}

function startPinLockout(){
  _pinLocked=true;
  const secs=10*Math.pow(2,Math.max(0,Math.floor(_pinFailCount/3)-1));
  let remaining=secs;const errEl=document.getElementById('pinError');
  _pinBuf='';updateDots(false);
  const tick=()=>{errEl.textContent=`Bloqueado ${remaining}s`;if(remaining<=0){_pinLocked=false;errEl.textContent='';return;}remaining--;_pinLockTimer=setTimeout(tick,1000);};
  tick();
}
function openLoginPin(u){_pendingLoginUser=u;_pinBuf='';_pinTarget='login';document.getElementById('pinTitle').textContent='Hola, '+u;document.getElementById('pinSub').textContent='Introduce tu PIN';document.getElementById('pinError').textContent='';updateDots(false);document.getElementById('pinOverlay').classList.add('open');}
window.pinKey=async k=>{
  if(_pinLocked||_pinBuf.length>=4)return;
  _pinBuf+=k;updateDots(false);
  if(_pinBuf.length===4){
    const entered=_pinBuf;
    if(_pinTarget==='login'){
      const rl=await checkRate(_pendingLoginUser);
      if(!rl.ok){updateDots(true);document.getElementById('pinError').textContent=rl.msg;setTimeout(()=>{_pinBuf='';updateDots(false);},900);return;}
      const ud=await fbGet(`jimbo_users/${_pendingLoginUser}`);
      const ok=ud&&await hashEq(entered,ud.pinHash);
      if(ok){
        await clearFails(_pendingLoginUser);_pinFailCount=0;_pinLocked=false;
        document.getElementById('pinOverlay').classList.remove('open');
        if(_pendingRemember)saveRemember(_pendingLoginUser,ud.pinHash);else clearRemember();
        await loginAs(_pendingLoginUser,ud.pinHash);
      } else {
        await recordFail(_pendingLoginUser);_pinFailCount++;updateDots(true);
        const rechk=await checkRate(_pendingLoginUser);
        if(!rechk.ok){setTimeout(()=>startPinLockout(),600);}
        else{document.getElementById('pinError').textContent='Credenciales incorrectas.';setTimeout(()=>{_pinBuf='';updateDots(false);if(!_pinLocked)document.getElementById('pinError').textContent='';},1200);}
      }
      return;
    }
    const ok=await hashEq(entered,currentUserPinHash);
    if(ok){document.getElementById('pinOverlay').classList.remove('open');document.body.style.overflow='';if(_pinTarget==='config')openConfig();_pinBuf='';}
    else{_pinFailCount++;updateDots(true);document.getElementById('pinError').textContent='Código incorrecto.';setTimeout(()=>{_pinBuf='';updateDots(false);document.getElementById('pinError').textContent='';},900);}
  }
};
window.pinDel=()=>{_pinBuf=_pinBuf.slice(0,-1);updateDots(false);document.getElementById('pinError').textContent='';};
window.pinCancel=()=>{_pinBuf='';_pinTarget=null;document.getElementById('pinError').textContent='';updateDots(false);document.getElementById('pinOverlay').classList.remove('open');document.body.style.overflow='';if(_pinLockTimer){clearTimeout(_pinLockTimer);_pinLockTimer=null;}_pinLocked=false;_pinFailCount=0;};
function updateDots(err){for(let i=0;i<4;i++){const d=document.getElementById('d'+i);d.className='pin-dot'+(i<_pinBuf.length?(err?' error':' filled'):'');}}

document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(document.getElementById('pinOverlay').classList.contains('open'))return;
  if(document.getElementById('overlay').classList.contains('open'))closeModalDirect();
  else if(document.getElementById('quizOverlay').classList.contains('open'))closeQuiz();
  else if(document.getElementById('configOverlay').classList.contains('open'))closeConfig();
});
document.addEventListener('keydown',e=>{
  const pinVisible=document.getElementById('pinOverlay').classList.contains('open');
  if(!pinVisible)return;
  if(e.key>='0'&&e.key<='9')pinKey(e.key);
  else if(e.key==='Backspace')pinDel();
  else if(e.key==='Escape')pinCancel();
});

function loadUserScreen(){document.getElementById('userListBox').style.display='block';document.getElementById('newUserForm').style.display='none';document.getElementById('loginName').value='';}
window.loginUser=async()=>{
  const name=document.getElementById('loginName').value.trim().toLowerCase().replace(/[^a-z0-9]/g,'');
  const err=document.getElementById('loginErr');
  if(!name){err.textContent='Introduce un nombre de usuario.';return;}
  const rl=await checkRate(name);
  if(!rl.ok){err.textContent=rl.msg;return;}
  err.textContent='Verificando…';
  try{
    const ud=await fbGet(`jimbo_users/${name}`);
    if(!ud){await recordFail(name);err.textContent='Credenciales incorrectas.';return;}
    err.textContent='';
    _pendingRemember=document.getElementById('rememberMe')?.checked??true;
    openLoginPin(name);
  }
  catch{err.textContent='Error de conexión.';}
};
window.showNewUserForm=()=>{document.getElementById('userListBox').style.display='none';document.getElementById('newUserForm').style.display='block';['nufName','nufPin','nufPin2'].forEach(id=>document.getElementById(id).value='');document.getElementById('nufErr').textContent='';};
window.showUserList=()=>{document.getElementById('userListBox').style.display='block';document.getElementById('newUserForm').style.display='none';document.getElementById('loginName').value='';document.getElementById('loginErr').textContent='';};
window.createUser=async()=>{
  const name=document.getElementById('nufName').value.trim().toLowerCase().replace(/[^a-z0-9]/g,'');
  const pin=document.getElementById('nufPin').value.trim(),pin2=document.getElementById('nufPin2').value.trim();
  const err=document.getElementById('nufErr');
  if(!name||name.length<2){err.textContent='Mínimo 2 caracteres.';return;}
  if(!/^\d{4}$/.test(pin)){err.textContent='El PIN debe tener exactamente 4 dígitos.';return;}
  if(pin!==pin2){err.textContent='Los PINes no coinciden.';return;}
  if(await fbGet(`jimbo_users/${name}`)){err.textContent='Ese nombre ya está en uso.';return;}
  const h=await sha256(pin);
  await fbSet(`jimbo_users/${name}`,{pinHash:h,createdAt:Date.now()});
  if(document.getElementById('nufRemember')?.checked??true)saveRemember(name,h);else clearRemember();
  await loginAs(name,h);
};
async function loginAs(username,pinHashArr){
  currentUser=username;currentUserPinHash=pinHashArr;
  setProgress(75,'Cargando tu colección…');
  document.getElementById('splashLoading').classList.remove('hidden');
  document.getElementById('userScreen').classList.add('hidden');
  try{await loadUserData();}catch{}
  try{
    const prefs=await fbGet(uPath('prefs'));
    if(prefs){if(prefs.gridSize)gridSize=prefs.gridSize;if(prefs.theme)applyTheme(prefs.theme);if(prefs.art)artStyle=prefs.art;}
  }catch{}
  setProgress(100,'¡Listo!');
  setTimeout(()=>{
    document.getElementById('splashLoading').classList.add('hidden');
    document.getElementById('app').style.display='block';
    buildChips();render();addIngRow();
    applyGridSize(gridSize);
    resetSessionTimer();
  },400);
}

async function init(){
  setProgress(50,'Preparando…');
  await new Promise(r=>setTimeout(r,150));

  // Si este dispositivo tiene un usuario recordado, comprobamos contra
  // Firebase que su PIN no ha cambiado y, si coincide, entramos directamente
  // sin pedir usuario ni PIN. Si algo falla o no coincide, seguimos con el
  // flujo normal de acceso.
  // Modo demo (npm run demo / muestrario): entra directamente como "demo".
  if(import.meta.env.MODE==='demo'){
    const ud=await fbGet('jimbo_users/demo');
    await loginAs('demo',ud.pinHash);
    import('./demo/showcase.js').then(m=>m.mountShowcase());
    return;
  }
  const rem=loadRemember();
  if(rem&&rem.u&&rem.h){
    try{
      setProgress(70,'Recordando tu perfil…');
      const ud=await fbGet(`jimbo_users/${rem.u}`);
      if(ud&&arraysEq(ud.pinHash,rem.h)){
        await loginAs(rem.u,ud.pinHash);
        return;
      }
      clearRemember();
    }catch{
      // Sin conexión o error: no forzamos logout, simplemente dejamos que
      // el usuario entre a mano y prerellenamos su nombre para agilizarlo.
    }
  }

  setProgress(100,'Listo.');
  await new Promise(r=>setTimeout(r,150));
  document.getElementById('splashLoading').classList.add('hidden');
  document.getElementById('userScreen').classList.remove('hidden');
  loadUserScreen();
  if(rem&&rem.u){const ln=document.getElementById('loginName');if(ln&&!ln.value)ln.value=rem.u;}
}
init();
