// Lógica de la aplicación Jimbo Cocktail Society.
// Se carga como módulo ES (<script type="module">), por lo que los imports
// de Firebase y de los datos de cócteles se resuelven aquí mismo.

import '../css/styles.css';
import { ref, set, get, child } from 'firebase/database';
import { setPersistence, browserLocalPersistence, browserSessionPersistence } from 'firebase/auth';
import { db, auth } from './firebase.js';
import * as Auth from './auth.js';
import { IBA_SEED } from './data.js';
import { artHtml, ART_STYLES } from './art.js';
import { THEMES, normalizeTheme } from './themes.js';
import { mountIntro } from './intro.js';
import { canon, canMakeWith, missingWith, rank, displayName } from './match.js';
import { makeVersions, observePhotos, setPhotoFetcher, rememberPhoto } from './photos.js';
import { scaleAmount, shoppingList, amountText } from './ronda.js';
import { newShareId, shareable, shareUrl, renderPublic } from './public.js';
import * as Offline from './offline.js';

const dbRef=ref(db);
// Lecturas: si no hay conexión se usa la última copia guardada en el dispositivo.
const fbGet=async p=>{
  if(!navigator.onLine){const c=Offline.recall(p);if(c!==null)Offline.markOffline();return c;}
  try{const s=await Offline.withTimeout(get(child(dbRef,p)));const v=s.exists()?s.val():null;Offline.remember(p,v);return v;}
  catch{const c=Offline.recall(p);if(c!==null)Offline.markOffline();return c;}
};
// Escrituras: sin conexión Firebase las guarda en cola y no se espera por ellas.
const fbSet=async(p,v)=>{Offline.patch(p,v);try{const w=set(ref(db,p),v);if(navigator.onLine)await w;else w.catch(()=>{});}catch{}};
const setProgress=(pct,msg)=>{document.getElementById('splashBar').style.width=pct+'%';document.getElementById('splashMsg').textContent=msg;};

// --- "Recordar este dispositivo" -------------------------------------------
// La sesión la guarda Firebase Auth (persistencia local o de pestaña). Aquí
// solo se recuerda la preferencia y el último nombre, para rellenarlo.
const REMEMBER_KEY='jimbo_remember_v2';
const isDeviceRemembered=()=>{try{return localStorage.getItem(REMEMBER_KEY)!=='0';}catch{return true;}};
const setRememberPref=on=>{try{localStorage.setItem(REMEMBER_KEY,on?'1':'0');localStorage.removeItem('jimbo_remember_v1');}catch{}};
const saveLastUser=u=>{try{localStorage.setItem(Auth.lastUserKey,u);}catch{}};
const loadLastUser=()=>{try{return localStorage.getItem(Auth.lastUserKey)||'';}catch{return '';}};
const escHtml=s=>typeof s==='string'?s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'):'';
// Escapa SIEMPRE (incluidas comillas): el texto acaba tanto en nodos como en
// atributos (value="…", src="…"). DOMPurify con ALLOWED_TAGS:[] no escapaba las
// comillas, lo que permitía romper un atributo desde un dato guardado.
const sanitize=s=>escHtml(typeof s==='number'?String(s):s);
const debounce=(fn,ms)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms);};};



let cocktails=[],currentUser=null,myData={},myIngredients=new Set();
let selectedLiquors=new Set(),selectedCat='all',currentId=null,currentRating=0;
let historiaLoaded={},quizAnswers={},quizStep=0;
let _pinBuf='',_pinTarget=null,_pendingLoginUser=null,_pinFailCount=0,_pinLocked=false,_pinLockTimer=null,_pendingRemember=true;
let gridSize=1,theme='clasico',artStyle='ilustracion';
const SESSION_MS=30*60*1000,WARN_MS=25*60*1000;
let _sesTimer=null,_sesWarn=null,_sesInterval=null;

window.resetSessionTimer=function(){
  clearTimeout(_sesTimer);clearTimeout(_sesWarn);clearInterval(_sesInterval);
  document.getElementById('sessionWarning').style.display='none';
  // En un dispositivo recordado (de confianza) no se cierra por inactividad.
  if(!currentUser||isDeviceRemembered())return;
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

// El límite de intentos lo aplica Firebase Auth en el servidor.

const CAT_FILTER={u:'Los Inolvidables',c:'Clásicos Contemporáneos',n:'Nueva Era',a:'De autor',x:'custom'};
const LIQUORS=['Gin','Vodka','Rum','Tequila','Whisky','Bourbon','Cognac','Triple Sec','Campari','Vermouth','Champagne','Amaretto','Kahlúa','Mezcal','Absenta','Brandy','Cointreau','Pisco','Cachaça'];
const QUIZ=[
  {id:'sabor',q:'¿Qué sabor te pide el cuerpo?',opts:[{label:'Amargo y seco',val:'amargo'},{label:'Dulce y frutal',val:'dulce'},{label:'Fresco y cítrico',val:'fresco'},{label:'Cremoso o especiado',val:'cremoso'},{label:'Me da igual',val:'any'}]},
  {id:'alcohol',q:'¿Cuánto alcohol quieres?',opts:[{label:'Sin alcohol',val:'cero'},{label:'Suave y ligero',val:'suave'},{label:'Medio, lo justo',val:'medio'},{label:'Potente y directo',val:'potente'},{label:'Me es indiferente',val:'any'}]},
  {id:'base',q:'¿Con qué base te apetece?',opts:[{label:'Gin',val:'gin'},{label:'Vodka',val:'vodka'},{label:'Ron',val:'rum'},{label:'Whisky / Bourbon',val:'whisky'},{label:'Tequila / Mezcal',val:'tequila'},{label:'Brandy / Coñac / Pisco',val:'brandy'},{label:'Sin preferencia',val:'any'}]},
];
// --- Perfil (sabor y graduación) de un cóctel, editable por el usuario ------
const SABORES=[['amargo','Amargo y seco'],['dulce','Dulce y frutal'],['fresco','Fresco y cítrico'],['cremoso','Cremoso o especiado']];
const GRADOS=[['cero','Sin alcohol'],['suave','Suave'],['medio','Medio'],['potente','Potente'],['','No lo sé']];
function profileHtml(q){
  const sab=new Set(q?.sabor||[]),alc=(q?.alcohol||[])[0]||'';
  return `<div class="pp-row" data-kind="sabor" aria-label="Sabor (puedes elegir varios)">${SABORES.map(([v,l])=>`<button type="button" class="chip pp" data-val="${v}" aria-pressed="${sab.has(v)}">${l}</button>`).join('')}</div>
    <div class="pp-row" data-kind="alcohol" aria-label="Graduación">${GRADOS.map(([v,l])=>`<button type="button" class="chip pp" data-val="${v}" aria-pressed="${alc===v}">${l}</button>`).join('')}</div>`;
}
function readProfile(el){
  const sabor=[...el.querySelectorAll('[data-kind="sabor"] [aria-pressed="true"]')].map(b=>b.dataset.val);
  const a=el.querySelector('[data-kind="alcohol"] [aria-pressed="true"]')?.dataset.val||'';
  return {sabor,alcohol:a?[a]:[]};
}
document.addEventListener('click',e=>{
  const b=e.target.closest('.profile-pick .pp');if(!b)return;
  const row=b.parentElement;
  if(row.dataset.kind==='alcohol')row.querySelectorAll('.pp').forEach(x=>x.setAttribute('aria-pressed',x===b));
  else b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');
});
// Licores del filtro a partir de los ingredientes (antes los propios quedaban vacíos
// y aparecían con cualquier licor marcado).
const liquorsFrom=ings=>{const t=ings.map(i=>i.n.toLowerCase()).join(' | ');return LIQUORS.filter(l=>new RegExp('(^|[^a-záéíóúüñç])'+l.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'($|[^a-záéíóúüñç])').test(t)||(l==='Rum'&&/\bron\b/.test(t))||(l==='Whisky'&&/whisk|rye|scotch/.test(t)));};
const buildQ=(ings,prof)=>({sabor:prof.sabor,alcohol:prof.alcohol,base:[],user:true});
const QUIZ_LABEL=Object.fromEntries(QUIZ.flatMap(q=>q.opts.map(o=>[q.id+':'+o.val,o.label])));

const uPath=s=>`jimbo_data/${currentUser}/${s}`;
const photoPath=(own,size,id)=>own?uPath(`photos/${size}/${id}`):`jimbo_photos/${size}/${id}`;
setPhotoFetcher((own,id,size)=>fbGet(photoPath(own,size,id)));
// Guarda las dos versiones de una foto y devuelve su versión (marca de tiempo).
async function storePhoto(c,versions){
  const own=!!c._own,v=Date.now();
  await set(ref(db,photoPath(own,'thumb',c.id)),versions.thumb);
  await set(ref(db,photoPath(own,'full',c.id)),versions.full);
  rememberPhoto(own?1:0,c.id,v,versions);
  return v;
}
async function dropPhoto(c){const own=!!c._own;await fbSet(photoPath(own,'thumb',c.id),null);await fbSet(photoPath(own,'full',c.id),null);}
const isIBA=c=>IBA_SEED.some(x=>x.id===c.id);
// Orden alfabético en español (ignora mayúsculas y tildes: «Ángel» va con la A).
const _coll=new Intl.Collator('es',{sensitivity:'base',numeric:true});
const byName=(a,b)=>_coll.compare(a.name||'',b.name||'');
// Solo el administrador edita las fichas IBA (compartidas por todos). La regla
// de la base de datos (firebase/*.rules*.json) es la que de verdad lo impide.
const ADMIN_USER='jimbowymbo';
const canEdit=c=>!isIBA(c)||currentUser===ADMIN_USER;
const getImg=c=>c.img||'';
const canMake=c=>canMakeWith(c,myIngredients);
const haveIng=n=>{const k=canon(n);for(const m of myIngredients)if(canon(m)===k)return true;return false;};
// Un solo nombre por ingrediente aunque en las recetas se escriba distinto.
const allIngs=()=>{const m=new Map();cocktails.forEach(c=>(c.ingredients||[]).forEach(i=>{const d=displayName(i.n),k=canon(d);if(k&&!m.has(k))m.set(k,d);}));return[...m.values()].sort(_coll.compare);};
// Sugerencias al escribir un ingrediente: siempre los nombres unificados.
function refreshIngDatalist(){let dl=document.getElementById('ingNames');if(!dl){dl=document.createElement('datalist');dl.id='ingNames';document.body.appendChild(dl);}dl.innerHTML=allIngs().map(n=>`<option value="${sanitize(n)}">`).join('');}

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
  // El Scofflaw estaba duplicado (ids 50 y 68): se conserva el 50 y se
  // recuperan los datos que alguien hubiera guardado en el 68.
  if(overrides[68]&&!overrides[50])overrides[50]={...overrides[68],id:50};
  const normIngs=c=>Array.isArray(c.ingredients)?{...c,ingredients:c.ingredients.map(i=>({...i,n:displayName(i.n)}))}:c;
  // Una edición guardada con el nombre de OTRO cóctel de la carta (p. ej. un
  // segundo «Vesper» sobre la ficha de otro) lo duplicaba y tapaba el original:
  // se descarta y, si entra el administrador, se borra de la base de datos.
  const norm=n=>String(n||'').trim().toLowerCase();
  const seedIdByName=new Map(IBA_SEED.map(c=>[norm(c.name),c.id]));
  for(const c of IBA_SEED){
    const o=overrides[c.id];
    if(!o||!o.name||norm(o.name)===norm(c.name))continue;
    const other=seedIdByName.get(norm(o.name));
    if(other!==undefined&&other!==c.id){
      console.warn(`Edición de «${c.name}» (id ${c.id}) con el nombre de «${o.name}»: descartada`);
      delete overrides[c.id];
      if(currentUser===ADMIN_USER)fbSet(`jimbo_cocktails/${c.id}`,null);
    }
  }
  const base = IBA_SEED.map(c => overrides[c.id] ? normIngs({...c,...overrides[c.id]}) : c);
  const uc=await fbGet(uPath('custom_cocktails'));
  // Los cócteles propios antiguos se guardaban con un perfil de relleno
  // (dulce·fresco·medio) que nadie eligió: se trata como «sin perfil».
  const own=uc?Object.values(uc).map(c=>{
    const q=c.q;const filler=q&&!q.user&&JSON.stringify(q.sabor)==='["dulce","fresco"]'&&JSON.stringify(q.alcohol)==='["medio"]';
    const fixed=normIngs(filler?{...c,q:null}:c);
    const withL=(fixed.liquors&&fixed.liquors.length)?fixed:{...fixed,liquors:liquorsFrom(fixed.ingredients||[])};
    return {...withL,_own:true};
  }):[];
  cocktails=[...base,...own];
  cocktails.sort(byName);
  myData=rM?(typeof rM==='object'?rM:JSON.parse(rM)):{};
  ronda=(await fbGet(uPath('ronda')))||{};
  if(myData[68]&&!myData[50]){myData[50]=myData[68];delete myData[68];saveMyData();}
  // Despensa con los nombres unificados (y guardada así si venía con otros).
  const rawPantry=rI&&Array.isArray(rI)?rI:[];
  myIngredients=new Set(rawPantry.map(displayName));
  if(rawPantry.length&&(myIngredients.size!==rawPantry.length||rawPantry.some(n=>!myIngredients.has(n))))fbSet(uPath('ings'),[...myIngredients]);
}

// IBA: guarda solo los campos modificados en Firebase (override compartido)
// Custom: guarda en el espacio personal del usuario
const persistable=c=>Object.fromEntries(Object.entries(c).filter(([k])=>!k.startsWith('_')));
async function saveCocktailToDb(c){
  if(isIBA(c)) await set(ref(db,`jimbo_cocktails/${c.id}`),persistable(c));
  else await set(ref(db,`${uPath('custom_cocktails')}/${c.id}`),persistable(c));
}
async function deleteCocktailFromDb(c){if(!isIBA(c)){await fbSet(`${uPath('custom_cocktails')}/${c.id}`,null);if(c.photo)await dropPhoto(c);}}
const saveMyData=()=>fbSet(uPath('my'),myData);

// Sugerencia de la casa: algo que puedas preparar con tu despensa; si no,
// algo que aún no hayas probado. Cambia con «Otra».
let housePickId=null;
function chooseHousePick(){
  const pool=(myIngredients.size&&cocktails.filter(c=>canMake(c)).length?cocktails.filter(c=>canMake(c))
    :cocktails.filter(c=>!(myData[c.id]&&myData[c.id].tried)));
  const list=(pool.length?pool:cocktails).filter(c=>c.id!==housePickId);
  housePickId=list.length?list[Math.floor(Math.random()*list.length)].id:null;
}
function renderHousePick(){
  const el=document.getElementById('housePick');if(!el)return;
  if(housePickId==null)chooseHousePick();
  const c=cocktails.find(x=>x.id===housePickId);
  if(!c){el.hidden=true;return;}
  const why=myIngredients.size&&canMake(c)?'Lo tienes todo en tu despensa':(myData[c.id]&&myData[c.id].tried?'Uno de los tuyos':'Aún no lo has probado');
  el.hidden=false;
  el.innerHTML=`<button type="button" class="hp-main" onclick="openModal(${Number(c.id)})">
      ${artHtml(c,artStyle,'thumb')}
      <span class="hp-txt"><span class="kicker">Sugerencia de la casa</span><span class="hp-name">${sanitize(c.name)}</span><span class="hp-why">${sanitize(why)}</span></span>
    </button>
    <button type="button" class="hp-next" onclick="nextHousePick()" aria-label="Otra sugerencia" title="Otra sugerencia"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg></button>`;
}
window.nextHousePick=()=>{chooseHousePick();renderHousePick();};
window.setCat=(cat,el)=>{selectedCat=cat;document.querySelectorAll('.chip-cat').forEach(c=>c.classList.remove('active'));el.classList.add('active');render();};

function buildChips(){
  const w=document.getElementById('chipContainer');w.innerHTML='';
  LIQUORS.forEach(l=>{const d=document.createElement('div');d.className='chip'+(selectedLiquors.has(l)?' active':'');d.textContent=l;d.onclick=()=>{selectedLiquors.has(l)?selectedLiquors.delete(l):selectedLiquors.add(l);d.classList.toggle('active');render();};w.appendChild(d);});
}

window.render=function(){
  const q=document.getElementById('searchInput').value.toLowerCase();
  const tried=document.getElementById('triedOnly').checked;
  const cm=document.getElementById('canMake').checked;
  let list=[...cocktails].sort(byName); // siempre en orden alfabético, también tras crear o renombrar
  if(q)list=list.filter(c=>c.name.toLowerCase().includes(q)||c.ingredients.some(i=>i.n.toLowerCase().includes(q)));
  if(selectedCat==='x')list=list.filter(c=>c.cat==='Custom');
  else if(selectedCat!=='all')list=list.filter(c=>c.cat===CAT_FILTER[selectedCat]);
  if(selectedLiquors.size)list=list.filter(c=>[...selectedLiquors].every(l=>(c.liquors||[]).includes(l)));
  if(tried)list=list.filter(c=>myData[c.id]&&myData[c.id].tried);
  if(cm)list=list.filter(c=>canMake(c));
  const grid=document.getElementById('grid'),empty=document.getElementById('emptyMsg');
  document.getElementById('countBadge').textContent=list.length+' de '+cocktails.length;
  renderHousePick();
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
        <div class="card-cat">${sanitize(c.author||c.cat)}</div>
        <div class="card-name">${sanitize(c.name)}</div>
        ${c.taste?`<span class="card-rule" aria-hidden="true"></span><div class="card-taste">${sanitize(c.taste)}</div>`:''}
      </div>
    </button>`;
  }).join('');
};

// --- Raciones y «la ronda» (lista de la compra) -------------------------------
let ronda={},serves=1;
function renderRecipe(c){
  document.getElementById('servesN').textContent=serves;
  document.getElementById('servesLbl').textContent=serves===1?'persona':'personas';
  const inR=ronda[c.id]!=null,t=document.getElementById('rondaToggle');
  t.textContent=inR?'✓ En la ronda':'+ A la ronda';t.classList.toggle('btn-primary',inR);
  document.getElementById('modalIngredients').innerHTML=c.ingredients.map(i=>{
    const have=haveIng(i.n);
    const cls=myIngredients.size?(have?'ing-name ing-have':'ing-name ing-miss'):'ing-name';
    return `<li><span class="${cls}">${myIngredients.size?(have?'✓ ':'✗ '):''}${sanitize(i.n)}</span><span class="ing-leader" aria-hidden="true"></span><span class="ing-amount">${sanitize(scaleAmount(i.a,serves))}</span></li>`;
  }).join('');
}
const saveRonda=()=>{fbSet(uPath('ronda'),Object.keys(ronda).length?ronda:null);updateRondaCount();};
function updateRondaCount(){const n=Object.keys(ronda).length,b=document.getElementById('rondaCount');if(b){b.hidden=!n;b.textContent=n;}}
window.setServes=d=>{const c=cocktails.find(x=>x.id===currentId);if(!c)return;serves=Math.max(1,Math.min(20,serves+d));if(ronda[c.id]!=null){ronda[c.id]=serves;saveRonda();}renderRecipe(c);};
window.toggleRonda=()=>{const c=cocktails.find(x=>x.id===currentId);if(!c)return;if(ronda[c.id]!=null)delete ronda[c.id];else ronda[c.id]=serves;saveRonda();renderRecipe(c);};
window.openRonda=()=>{renderRonda();document.getElementById('rondaOverlay').classList.add('open');document.body.style.overflow='hidden';};
window.closeRonda=()=>{document.getElementById('rondaOverlay').classList.remove('open');document.body.style.overflow='';};
window.rondaStep=(id,d)=>{if(ronda[id]==null)return;ronda[id]=Math.max(1,Math.min(20,ronda[id]+d));saveRonda();renderRonda();};
window.rondaRemove=id=>{delete ronda[id];saveRonda();renderRonda();};
window.rondaClear=()=>{if(!confirm('¿Vaciar la ronda?'))return;ronda={};saveRonda();renderRonda();};
function rondaText(){
  const list=shoppingList(ronda,cocktails,haveIng),items=Object.entries(ronda).map(([id,n])=>[cocktails.find(c=>String(c.id)===id),n]).filter(x=>x[0]);
  const L=['La ronda · Jimbo Cocktail Society','',...items.map(([c,n])=>`• ${c.name} ×${n}`),''];
  const miss=list.filter(e=>!e.have),have=list.filter(e=>e.have);
  if(myIngredients.size){L.push('Te falta:',...miss.map(e=>`- ${e.name}: ${amountText(e)}`));if(have.length)L.push('','Ya tienes:',...have.map(e=>`- ${e.name}: ${amountText(e)}`));}
  else L.push('Ingredientes:',...list.map(e=>`- ${e.name}: ${amountText(e)}`));
  return L.join('\n');
}
window.rondaCopy=async()=>{const t=rondaText(),m=document.getElementById('rondaMsg');try{await navigator.clipboard.writeText(t);m.textContent='✓ Lista copiada.';}catch{const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');m.textContent='✓ Lista copiada.';}catch{m.textContent='No se ha podido copiar.';}ta.remove();}};
function renderRonda(){
  const body=document.getElementById('rondaBody');
  const items=Object.entries(ronda).map(([id,n])=>[cocktails.find(c=>String(c.id)===id),n]).filter(x=>x[0]);
  if(!items.length){body.innerHTML=`<div class="ronda-empty"><p class="quiz-sub">La ronda está vacía.</p><p class="hint">Abre un cóctel y pulsa «+ A la ronda» para planear una noche y sacar la lista de la compra.</p></div>`;return;}
  const list=shoppingList(ronda,cocktails,haveIng);
  const row=e=>`<li><span class="ing-name">${sanitize(e.name)}</span><span class="ing-leader" aria-hidden="true"></span><span class="ing-amount">${sanitize(amountText(e))}</span></li>`;
  const miss=list.filter(e=>!e.have),have=list.filter(e=>e.have);
  body.innerHTML=`<ul class="ronda-items">${items.map(([c,n])=>`<li class="ronda-item">
      ${artHtml(c,artStyle,'thumb')}
      <button type="button" class="ronda-name" onclick="closeRonda();openModal(${Number(c.id)})">${sanitize(c.name)}</button>
      <span class="serves"><button type="button" class="serves-btn" onclick="rondaStep(${Number(c.id)},-1)" aria-label="Menos">−</button><strong>${n}</strong><button type="button" class="serves-btn" onclick="rondaStep(${Number(c.id)},1)" aria-label="Más">+</button></span>
      <button type="button" class="remove-ing" onclick="rondaRemove(${Number(c.id)})" aria-label="Quitar">×</button></li>`).join('')}</ul>
    ${myIngredients.size?`<div class="sec-title">Te falta</div>${miss.length?`<ul class="ingredients">${miss.map(row).join('')}</ul>`:'<p class="hint">Nada: lo tienes todo en la despensa.</p>'}
      ${have.length?`<div class="sec-title">Ya tienes</div><ul class="ingredients ronda-have">${have.map(row).join('')}</ul>`:''}`
      :`<div class="sec-title">Lista de la compra</div><ul class="ingredients">${list.map(row).join('')}</ul><p class="hint">Marca tu despensa en Configuración y separaremos lo que ya tienes.</p>`}
    <div class="quiz-actions"><button type="button" class="btn btn-primary" onclick="rondaCopy()">Copiar lista</button><button type="button" class="btn" onclick="shareRonda()">Compartir carta</button><button type="button" class="btn btn-danger" onclick="rondaClear()">Vaciar</button></div>
    <p class="status-msg" id="rondaMsg"></p>`;
}
// --- Compartir (enlace público de solo lectura) -------------------------------
async function shareItems(items,title,msgEl){
  msgEl.className='status-msg';msgEl.textContent='Creando enlace…';
  const sid=newShareId();
  try{await set(ref(db,`jimbo_shared/${sid}`),{title,by:currentUser,uid:auth.currentUser.uid,at:Date.now(),items});}
  catch{msgEl.className='status-msg err';msgEl.textContent='No se ha podido crear el enlace.';return;}
  const url=shareUrl(sid);
  msgEl.innerHTML=`Enlace público (solo lectura): <a href="${sanitize(url)}" target="_blank" rel="noopener">${sanitize(url)}</a>`;
  if(navigator.share){try{await navigator.share({title:`${title} · Jimbo`,url});return;}catch{}}
  try{await navigator.clipboard.writeText(url);msgEl.insertAdjacentHTML('afterbegin','✓ Copiado. ');}catch{}
}
window.shareCocktail=()=>{const c=cocktails.find(x=>x.id===currentId);if(c)shareItems([shareable(c,serves)],c.name,document.getElementById('shareMsg'));};
window.shareRonda=()=>{
  const items=Object.entries(ronda).map(([id,n])=>{const c=cocktails.find(x=>String(x.id)===id);return c?shareable(c,n):null;}).filter(Boolean);
  if(items.length)shareItems(items,`La ronda de ${currentUser}`,document.getElementById('rondaMsg'));
};
async function showPublicCarta(sid){
  const root=document.getElementById('publicView'),appUrl=location.pathname;
  document.getElementById('splashLoading').classList.add('hidden');
  root.hidden=false;
  let data=null;try{data=await fbGet(`jimbo_shared/${sid}`);}catch{}
  if(!data){root.innerHTML=`<div class="pub-missing"><h2 class="quiz-q">Esta carta ya no existe</h2><p><a class="btn btn-primary" href="${sanitize(appUrl)}">Ir a Jimbo</a></p></div>`;return;}
  document.title=`${data.title||'Carta'} · Jimbo Cocktail Society`;
  renderPublic(root,data,appUrl);
}
window.openModal=function(id){
  currentId=id;currentRating=0;editPhoto=null;
  const c=cocktails.find(x=>x.id===id);if(!c)return;
  document.getElementById('modalTitle').textContent=c.name;
  document.getElementById('modalCat').textContent=c.cat;
  const by=document.getElementById('modalAuthor');
  if(by){by.hidden=!c.author;by.innerHTML=c.author?`Creado por <strong>${sanitize(c.author)}</strong>${c.origin?` · ${sanitize(c.origin)}`:''}`:'';}
  document.getElementById('modalTaste').textContent=c.taste||'';
  document.getElementById('modalImgWrap').innerHTML=artHtml(c,artStyle,'modal');
  serves=ronda[id]||1;
  document.getElementById('shareMsg').textContent='';
  renderRecipe(c);
  document.getElementById('modalInstructions').textContent=c.instructions;
  document.getElementById('modalGlass').textContent=c.glass||'—';
  document.getElementById('editImgUrl').value=c.photo?'(foto guardada)':(c.img||'');
  document.getElementById('editImgFile').value='';
  document.getElementById('editName').value=c.name;
  document.getElementById('editCat').value=c.cat;
  document.getElementById('editEmoji').value=c.emoji||'';
  document.getElementById('editTaste').value=c.taste||'';
  document.getElementById('editProfile').innerHTML=profileHtml(c.q);
  document.getElementById('editGlass').value=c.glass||'';
  document.getElementById('editHistoria').value=c.historia||'';
  document.getElementById('editInstructions').value=c.instructions||'';
  document.getElementById('editIngList').innerHTML='';
  (c.ingredients||[]).forEach(i=>addEditIngRow(i.n,i.a));
  document.getElementById('editCustomOnly').style.display=!isIBA(c)?'block':'none';
  document.getElementById('tabEditBtn').style.display=canEdit(c)?'':'none';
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
let editPhoto=null;
window.handleFileUpload=async()=>{
  const f=document.getElementById('editImgFile').files[0];if(!f)return;
  const url=document.getElementById('editImgUrl');url.value='Preparando foto…';
  try{editPhoto=await makeVersions(f);const kb=Math.round((editPhoto.thumb.length+editPhoto.full.length)*3/4/1024);url.value=`(foto lista: ${kb} KB)`;}
  catch{editPhoto=null;url.value='';alert('No se ha podido leer esa imagen.');}
};
window.saveImg=async()=>{
  if(!currentId)return;const c=cocktails.find(x=>x.id===currentId);if(!c)return;
  const msg=document.getElementById('editDataMsg');
  try{
    if(editPhoto){c.photo=await storePhoto(c,editPhoto);c.img='';editPhoto=null;}
    else{
      const u=document.getElementById('editImgUrl').value.trim();
      if(c.photo&&u==='(foto guardada)')return;
      if(u&&!/^https?:\/\//.test(u)){msg.textContent='Pega una dirección que empiece por https://';msg.className='status-msg err';return;}
      if(c.photo){await dropPhoto(c);c.photo=null;}
      c.img=u;
    }
    await saveCocktailToDb(c);
  }catch{msg.textContent='No se ha podido guardar la foto (¿tienes permiso para editar esta ficha?).';msg.className='status-msg err';return;}
  openModal(currentId);render();
};
window.addEditIngRow=(n='',a='')=>{const row=document.createElement('div');row.className='ing-item-row';row.innerHTML=`<input type="text" placeholder="Ingrediente" list="ingNames" autocomplete="off" value="${sanitize(n)}" style="flex:2"><input type="text" placeholder="Cantidad" value="${sanitize(a)}" style="flex:1"><button class="remove-ing" onclick="this.parentNode.remove()">×</button>`;document.getElementById('editIngList').appendChild(row);};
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
  c.ingredients=rows.map(r=>{const ins=r.querySelectorAll('input');return{n:displayName(ins[0].value),a:ins[1].value.trim()};}).filter(i=>i.n);
  const prof=readProfile(document.getElementById('editProfile'));
  c.q={...(c.q||{}),sabor:prof.sabor,alcohol:prof.alcohol,user:true};
  if(!isIBA(c))c.liquors=liquorsFrom(c.ingredients);
  await saveCocktailToDb(c);
  document.getElementById('editDataMsg').textContent='✓ Guardado.';document.getElementById('editDataMsg').className='status-msg ok';
  setTimeout(()=>document.getElementById('editDataMsg').textContent='',2500);
  openModal(currentId);render();refreshIngDatalist();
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
  document.getElementById('historiaText').textContent=c.historia||(canEdit(c)?'Aún no hay historia para este cóctel. Puedes escribirla en «Editar».':'Aún no hay historia para este cóctel.');
  historiaLoaded[currentId]=true;
}
window.closeModal=e=>{if(e.target===document.getElementById('overlay'))closeModalDirect();};
window.closeModalDirect=()=>{document.getElementById('overlay').classList.remove('open');document.body.style.overflow='';currentId=null;};
window.switchCfgTab=(p,el)=>{document.querySelectorAll('.cfg-tab').forEach(t=>t.classList.remove('active'));document.querySelectorAll('.cfg-panel').forEach(x=>x.classList.remove('active'));el.classList.add('active');document.getElementById('cfg'+p.charAt(0).toUpperCase()+p.slice(1)).classList.add('active');if(p==='despensa')buildIngGrid();if(p==='personal'){const sl=document.getElementById('gridSizeSlider');if(sl)sl.value=gridSize;buildLookPickers();}};
window.openConfig=()=>{document.getElementById('configOverlay').classList.add('open');document.body.style.overflow='hidden';const dr=document.getElementById('deviceRemember');if(dr)dr.checked=isDeviceRemembered();};
window.toggleRememberDevice=checked=>{
  const msg=document.getElementById('deviceMsg');
  setRememberPref(checked);
  setPersistence(auth,checked?browserLocalPersistence:browserSessionPersistence).catch(()=>{});
  resetSessionTimer();
  if(checked){msg.textContent='✓ Este dispositivo recordará tu sesión.';msg.className='status-msg ok';}
  else{msg.textContent='Al cerrar el navegador se pedirá usuario y PIN de nuevo.';msg.className='status-msg';}
  setTimeout(()=>{msg.textContent='';},3000);
};
window.logout=(auto=false)=>{
  if(!auto&&!confirm('¿Cerrar sesión?'))return;
  Auth.logout();
  clearTimeout(_sesTimer);clearTimeout(_sesWarn);clearInterval(_sesInterval);
  document.getElementById('sessionWarning').style.display='none';
  currentUser=null;myData={};myIngredients=new Set();
  ronda={};updateRondaCount();cocktails=[];selectedLiquors=new Set();selectedCat='all';gridSize=1;artStyle='ilustracion';housePickId=null;
  document.getElementById('grid').style.gridTemplateColumns='';
  document.getElementById('app').style.display='none';
  closeModalDirect();closeConfig();closeQuiz();
  if(auto)document.getElementById('loginErr').textContent='Sesión cerrada por inactividad.';
  document.getElementById('userScreen').classList.remove('hidden');
  loadUserScreen();
};
window.closeConfig=()=>{document.getElementById('configOverlay').classList.remove('open');document.body.style.overflow='';};
window.closeConfigModal=e=>{if(e.target===document.getElementById('configOverlay'))closeConfig();};
window.addIngRow=(n='',a='')=>{const row=document.createElement('div');row.className='ing-item-row';row.innerHTML=`<input type="text" placeholder="Ingrediente" list="ingNames" autocomplete="off" value="${sanitize(n)}" style="flex:2"><input type="text" placeholder="Cantidad" value="${sanitize(a)}" style="flex:1"><button class="remove-ing" onclick="this.parentNode.remove()">×</button>`;document.getElementById('mIngList').appendChild(row);};
window.saveManual=async()=>{
  const name=document.getElementById('mName').value.trim();
  if(!name){document.getElementById('manualMsg').textContent='El nombre es obligatorio.';document.getElementById('manualMsg').className='status-msg err';return;}
  const rows=[...document.getElementById('mIngList').querySelectorAll('.ing-item-row')];
  const ings=rows.map(r=>{const ins=r.querySelectorAll('input');return{n:displayName(ins[0].value),a:ins[1].value.trim()};}).filter(i=>i.n);
  const c={id:Date.now(),name,cat:document.getElementById('mCat').value,emoji:document.getElementById('mEmoji').value||'🍸',taste:document.getElementById('mTaste').value,historia:document.getElementById('mHistoria').value,glass:document.getElementById('mGlass').value,instructions:document.getElementById('mInstructions').value,ingredients:ings,img:document.getElementById('mImg').value.trim(),liquors:liquorsFrom(ings),q:buildQ(ings,readProfile(document.getElementById('mProfile')))};
  await saveCocktailToDb(c);cocktails.push(c);render();refreshIngDatalist();
  ['mName','mEmoji','mTaste','mHistoria','mGlass','mInstructions','mImg'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('mIngList').innerHTML='';
  document.getElementById('mProfile').innerHTML=profileHtml(null);
  document.getElementById('manualMsg').textContent=`✓ "${sanitize(name)}" añadido.`;document.getElementById('manualMsg').className='status-msg ok';
  setTimeout(()=>document.getElementById('manualMsg').textContent='',3000);
};
function buildIngGrid(){const all=allIngs(),grid=document.getElementById('ingGrid');grid.innerHTML=all.map(i=>{const sid='ing_'+btoa(unescape(encodeURIComponent(i))).replace(/[^a-z0-9]/gi,'');return `<div class="ing-check"><input type="checkbox" id="${sid}" ${haveIng(i)?'checked':''}><label for="${sid}">${sanitize(i)}</label></div>`;}).join('');}
window.saveIngredients=async()=>{const all=allIngs();myIngredients=new Set();all.forEach(i=>{const sid='ing_'+btoa(unescape(encodeURIComponent(i))).replace(/[^a-z0-9]/gi,'');const el=document.getElementById(sid);if(el&&el.checked)myIngredients.add(i);});await fbSet(uPath('ings'),[...myIngredients]);render();document.getElementById('ingMsg').textContent='✓ Despensa guardada ('+myIngredients.size+' ingredientes).';document.getElementById('ingMsg').className='status-msg ok';setTimeout(()=>document.getElementById('ingMsg').textContent='',3000);};
window.changePin=async()=>{
  const old=document.getElementById('cpOld').value.trim(),n1=document.getElementById('cpNew').value.trim(),n2=document.getElementById('cpNew2').value.trim();
  const msg=document.getElementById('cpMsg');msg.className='status-msg';
  if(!old||!n1||!n2){msg.textContent='Rellena todos los campos.';msg.className='status-msg err';return;}
  if(!/^\d{4}$/.test(n1)){msg.textContent='El PIN debe tener 4 dígitos.';msg.className='status-msg err';return;}
  if(n1!==n2){msg.textContent='Los PINes no coinciden.';msg.className='status-msg err';return;}
  msg.textContent='Guardando…';
  try{await Auth.changePin(currentUser,old,n1);}catch(e){msg.textContent=e.message;msg.className='status-msg err';return;}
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
window.quizAnswer=(id,val)=>{
  quizAnswers[id]=val;quizStep++;
  // Sin alcohol: la pregunta de la base no tiene sentido.
  if(QUIZ[quizStep]?.id==='base'&&quizAnswers.alcohol==='cero'){quizAnswers.base='any';quizStep++;}
  if(quizStep>=QUIZ.length){quizSeen=new Set();showQuizResult();}else renderQuiz();
};
let quizSeen=new Set();
window.quizAgain=()=>showQuizResult();
// Los botones del HTML no pueden tocar variables del módulo: van por funciones.
window.quizBack=()=>{quizStep=Math.max(0,quizStep-1);if(QUIZ[quizStep].id==='base'&&quizAnswers.alcohol==='cero')quizStep--;renderQuiz();};
window.quizRestart=()=>{quizStep=0;quizAnswers={};renderQuiz();};
function renderQuiz(){
  const body=document.getElementById('quizBody'),q=QUIZ[quizStep],prog=Math.round((quizStep/QUIZ.length)*100);
  body.innerHTML=`<div class="quiz">
    <div class="quiz-progress"><div class="quiz-bar"><i style="width:${prog}%"></i></div><span>${quizStep+1}/${QUIZ.length}</span></div>
    <h3 class="quiz-q">${sanitize(q.q)}</h3>
    <div class="quiz-opts">
      ${q.opts.map(o=>`<button type="button" class="quiz-opt" onclick="quizAnswer('${sanitize(q.id)}','${sanitize(o.val)}')">${sanitize(o.label)}</button>`).join('')}
    </div>
    ${quizStep>0?`<button type="button" class="link-btn" onclick="quizBack()">← Anterior</button>`:''}
  </div>`;
}
function showQuizResult(){
  const {list,baseRelaxed}=rank(cocktails,quizAnswers,myIngredients);
  // «Otra ronda»: no repetir lo ya sugerido mientras queden opciones igual de buenas.
  let fresh=list.filter(x=>!quizSeen.has(x.c.id));
  if(fresh.length<3){quizSeen=new Set();fresh=list;}
  const picks=fresh.slice(0,3);picks.forEach(x=>quizSeen.add(x.c.id));
  const hasPantry=myIngredients.size>0;
  const allPerfect=picks.length&&picks.every(x=>x.perfect);
  const allMakeable=hasPantry&&picks.every(x=>!x.missing.length);
  const asked=['sabor','alcohol','base'].filter(k=>quizAnswers[k]&&quizAnswers[k]!=='any').map(k=>QUIZ_LABEL[k+':'+quizAnswers[k]]);
  let title=allPerfect?(allMakeable?'Puedes prepararlos esta noche':'Te van a gustar'):'Lo más parecido';
  let sub=asked.length?asked.join(' · '):'Sin preferencias: sorpresa de la casa';
  const notes=[];
  if(!allPerfect)notes.push('No hay suficientes cócteles que cumplan todo lo que pediste; estos son los que más se acercan.');
  if(baseRelaxed)notes.push('No hay cócteles con esa base en la carta, así que hemos buscado entre todos.');
  if(!hasPantry)notes.push('Marca tu despensa en Configuración y te diremos cuáles puedes preparar.');
  else if(!allMakeable)notes.push('Con tu despensa no llegas a todos: te indicamos qué falta.');
  const tag=(ok,t)=>`<span class="qp-tag${ok?' ok':''}">${ok?'✓ ':''}${sanitize(t)}</span>`;
  const chips=x=>{
    const out=[];
    if(quizAnswers.sabor&&quizAnswers.sabor!=='any')out.push(tag(x.matched.includes('sabor'),QUIZ_LABEL['sabor:'+quizAnswers.sabor]));
    if(quizAnswers.alcohol&&quizAnswers.alcohol!=='any'&&quizAnswers.alcohol!=='cero')out.push(tag(x.matched.includes('alcohol'),QUIZ_LABEL['alcohol:'+quizAnswers.alcohol]));
    if(quizAnswers.base&&quizAnswers.base!=='any')out.push(tag(x.matched.includes('base'),QUIZ_LABEL['base:'+quizAnswers.base]));
    if(hasPantry)out.push(x.missing.length?`<span class="qp-tag miss">Te falta: ${sanitize(x.missing.slice(0,3).join(', '))}${x.missing.length>3?'…':''}</span>`:tag(true,'Lo tienes todo'));
    return out.join('');
  };
  document.getElementById('quizBody').innerHTML=`<div class="quiz">
    <div class="quiz-result-head"><div class="quiz-spark">✨</div>
      <h3 class="quiz-q">${title}</h3>
      <p class="quiz-sub">${sanitize(sub)}</p></div>
    ${picks.length?`<div class="quiz-picks">
      ${picks.map(x=>{const c=x.c;return `<button type="button" class="quiz-pick" onclick="closeQuiz();openModal(${Number(c.id)})">
        ${artHtml(c,artStyle,'thumb')}
        <span class="quiz-pick-txt"><span class="card-name">${sanitize(c.name)}</span><span class="card-taste">${sanitize(c.taste||'')}</span><span class="qp-tags">${chips(x)}</span></span>
        <span class="quiz-chev">›</span>
      </button>`;}).join('')}
    </div>`:'<p class="quiz-sub">No hemos encontrado nada. Prueba con otras respuestas.</p>'}
    ${notes.map(n=>`<p class="quiz-note">${sanitize(n)}</p>`).join('')}
    <div class="quiz-actions">
      <button type="button" onclick="quizAgain()" class="btn btn-primary">Otra ronda</button>
      <button type="button" onclick="quizRestart()" class="btn">Empezar de nuevo</button>
    </div>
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
    const errEl=document.getElementById('pinError');
    const fail=(text,lock)=>{_pinFailCount++;updateDots(true);errEl.textContent=text;
      if(lock||_pinFailCount%3===0)setTimeout(()=>startPinLockout(),600);
      else setTimeout(()=>{_pinBuf='';updateDots(false);if(!_pinLocked)errEl.textContent='';},1200);};
    errEl.textContent='Comprobando…';
    if(_pinTarget==='login'){
      try{
        const name=await Auth.login(_pendingLoginUser,entered,_pendingRemember);
        _pinFailCount=0;_pinLocked=false;errEl.textContent='';
        setRememberPref(_pendingRemember);saveLastUser(name);
        document.getElementById('pinOverlay').classList.remove('open');
        await loginAs(name);
      }catch(e){fail(e.message||'Credenciales incorrectas.',e.code==='rate');}
      return;
    }
    let ok=false;
    try{ok=await Auth.verifyPin(currentUser,entered);}catch(e){fail(e.message,e.code==='rate');return;}
    if(ok){errEl.textContent='';document.getElementById('pinOverlay').classList.remove('open');document.body.style.overflow='';if(_pinTarget==='config')openConfig();_pinBuf='';}
    else fail('Código incorrecto.');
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

function loadUserScreen(){document.getElementById('userListBox').style.display='block';document.getElementById('newUserForm').style.display='none';document.getElementById('loginName').value=loadLastUser();}
window.loginUser=()=>{
  const name=Auth.normName(document.getElementById('loginName').value);
  const err=document.getElementById('loginErr');
  if(!name){err.textContent='Introduce un nombre de usuario.';return;}
  err.textContent='';
  _pendingRemember=document.getElementById('rememberMe')?.checked??true;
  openLoginPin(name);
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
  err.textContent='Creando tu perfil…';
  const remember=document.getElementById('nufRemember')?.checked??true;
  try{const n=await Auth.register(name,pin,remember);setRememberPref(remember);saveLastUser(n);err.textContent='';await loginAs(n);}
  catch(e){err.textContent=e.message;}
};
async function loginAs(username){
  currentUser=username;
  const hello=document.getElementById('cartaHello');if(hello)hello.textContent='Salud, '+username;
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
    buildChips();render();addIngRow();updateRondaCount();refreshIngDatalist();
    migrateLegacyPhotos();
    document.getElementById('mProfile').innerHTML=profileHtml(null);
    applyGridSize(gridSize);
    resetSessionTimer();
  },400);
}

async function init(){
  setProgress(50,'Preparando…');
  await new Promise(r=>setTimeout(r,150));

  // Modo demo (npm run demo / muestrario): entra directamente como "demo".
  if(import.meta.env.MODE==='demo'){
    await loginAs(await Auth.login('demo','1234',false));
    import('./demo/showcase.js').then(m=>m.mountShowcase());
    return;
  }
  // Carta compartida: vista pública sin iniciar sesión.
  const sid=new URLSearchParams(location.search).get('carta');
  if(sid&&/^[A-Za-z0-9_-]{10,24}$/.test(sid)){await showPublicCarta(sid);return;}
  // Sesión guardada por Firebase Auth en este navegador.
  setProgress(70,'Recordando tu perfil…');
  const restored=await Auth.restoreSession();
  if(restored){await loginAs(restored);return;}

  setProgress(100,'Listo.');
  await new Promise(r=>setTimeout(r,150));
  document.getElementById('splashLoading').classList.add('hidden');
  document.getElementById('userScreen').classList.remove('hidden');
  loadUserScreen();
  const last=loadLastUser();if(last){const ln=document.getElementById('loginName');if(ln&&!ln.value)ln.value=last;}
}
// Las fotos se cargan cuando aparecen en pantalla, se pinten donde se pinten.
new MutationObserver(()=>observePhotos()).observe(document.body,{childList:true,subtree:true});

// Fotos antiguas (guardadas enteras dentro de la ficha): se convierten una vez a
// la versión ligera. Las de la carta común solo puede moverlas el administrador.
async function migrateLegacyPhotos(){
  const todo=cocktails.filter(c=>typeof c.img==='string'&&c.img.startsWith('data:image/')&&(c._own||(isIBA(c)&&currentUser===ADMIN_USER)));
  for(const c of todo){
    try{const v=await makeVersions(c.img);c.photo=await storePhoto(c,v);c.img='';await saveCocktailToDb(c);}
    catch(e){console.warn('No se pudo convertir la foto de',c.name,e);}
  }
  if(todo.length)render();
}

mountIntro();
init();
