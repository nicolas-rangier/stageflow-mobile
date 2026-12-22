/* StageFlow Mobile V3.6 — extension de consultation locale, sans écriture dans StageFlow PC. */
const pdfFileMax=25*1024*1024,pdfTotalMax=100*1024*1024;
const fmtBytes=n=>n>=1024**2?(n/1024**2).toLocaleString('fr-FR',{maximumFractionDigits:2})+' Mio':Math.ceil(n/1024)+' Kio';
const normalizeSearch=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const dmxAddress=u=>Number.isInteger(u?.dmxAddress)&&u.dmxAddress>=1&&u.dmxAddress<=512?String(u.dmxAddress).padStart(3,'0'):'';
const inspectionName=s=>({conforme:'Conforme',verifier:'À vérifier / incomplet',endommage:'Endommagé'})[s]||'Non contrôlé';
function manuals(){return arr(dataset?.manuals)}
function linkedManuals(id){return manuals().map((m,index)=>({m,index})).filter(({m})=>m.materialIds.includes(id))}
function manualMaterialNames(m){return m.materialIds.map(id=>arr(dataset?.items).find(x=>x.id===id)?.name).filter(Boolean)}
function manualTotal(){return manuals().reduce((n,m)=>n+m.size,0)}
function validateManuals(data){
 if(data.manuals===undefined)return [];
 if(!Array.isArray(data.manuals))throw Error('Bibliothèque de manuels invalide.');
 const ids=new Set(),contents=new Set(),materialIds=new Set(data.items.map(i=>i.id));let total=0;
 return data.manuals.map(m=>{
  if(!m||typeof m.id!=='string'||!m.id||ids.has(m.id)||typeof m.title!=='string'||!m.title.trim()||typeof m.filename!=='string'||!/\.pdf$/i.test(m.filename)||!Array.isArray(m.materialIds)||new Set(m.materialIds).size!==m.materialIds.length||m.materialIds.some(id=>!materialIds.has(id)))throw Error('Fiche de manuel ou liaison matériel invalide.');
  const b=m.data;
  if(typeof b!=='string'||b.length<8||b.length%4||b.length>Math.ceil(pdfFileMax/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(b))throw Error('PDF invalide : '+m.title);
  const size=b.length/4*3-(b.endsWith('==')?2:b.endsWith('=')?1:0);
  if(size!==m.size||size<5||size>pdfFileMax||!atob(b.slice(0,8)).startsWith('%PDF-')||contents.has(b))throw Error('PDF invalide ou dupliqué : '+m.title);
  total+=size;if(total>pdfTotalMax)throw Error('La bibliothèque dépasse 100 Mio de PDF.');
  ids.add(m.id);contents.add(b);
  // Une source externe reste facultative. Aucun lien externe n’est chargé automatiquement.
  let sourceUrl='';if(m.sourceUrl){try{const u=new URL(m.sourceUrl);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)sourceUrl=u.href}catch{}}
  return {...m,sourceUrl,filename:m.filename.replace(/[\\/<>:"|?*\u0000-\u001f]/g,'_')};
 });
}
function validateIllusions(data){
 if(data.illusions===undefined){if(data.shows.some(s=>arr(s.illusionLines).length))throw Error('Catalogue Illusions manquant.');return []}
 if(!Array.isArray(data.illusions))throw Error('Catalogue Illusions invalide.');
 const ids=new Set(),refs=new Set(),itemIds=new Set();
 for(const i of data.illusions){
  if(!i||typeof i.id!=='string'||itemIds.has(i.id)||typeof i.name!=='string'||!Array.isArray(i.units)||!i.units.length||!Array.isArray(i.components)||!i.components.every(c=>typeof c==='string'))throw Error('Fiche illusion invalide.');
  itemIds.add(i.id);
  for(const u of i.units){if(!u||typeof u.id!=='string'||ids.has(u.id)||!/^ILL-\d{4,}$/.test(u.code)||refs.has(u.code))throw Error('Référence illusion invalide ou en double.');ids.add(u.id);refs.add(u.code)}
 }
 for(const s of data.shows){
  if(s.illusionLines===undefined)continue;
  if(!Array.isArray(s.illusionLines))throw Error('Affectations Illusions invalides.');
  const used=new Set();
  for(const r of s.illusionLines){if(!r||!ids.has(r.unitId)||used.has(r.unitId)||!Array.isArray(r.components)||!r.components.every(c=>c&&typeof c.name==='string'&&typeof c.prepared==='boolean'&&typeof c.returned==='boolean'))throw Error('Affectation ou éléments d’illusion invalides.');used.add(r.unitId)}
 }
 return data.illusions;
}
function makeSnapshot(data){
 if(!data||data.application!=='Light Inventory'||data.formatVersion!==1||!['items','categories','shows','accessories'].every(k=>Array.isArray(data[k])))throw Error('Fichier non reconnu : utilise une sauvegarde JSON complète de StageFlow PC.');
 if(!data.items.every(x=>x&&typeof x.id==='string'&&typeof x.name==='string')||!data.accessories.every(x=>x&&typeof x.name==='string')||!data.shows.every(x=>x&&typeof x.name==='string')||!data.categories.every(x=>x&&typeof x.name==='string'))throw Error('Fichier incomplet ou invalide.');
 return {items:data.items,categories:data.categories,shows:data.shows,accessories:data.accessories,venues:arr(data.venues),illusions:validateIllusions(data),manuals:validateManuals(data),importedOn:new Date().toLocaleString('fr-FR'),exportedAt:data.exportedAt||''};
}
function manualButtons(list){return list.length?list.map(({m,index})=>`<button class="item manual-item" data-manual="${index}"><span class="pdf-badge">PDF</span><span class="item-copy"><strong>${esc(m.title)}</strong><small>${esc([m.brand,m.model,m.kind,m.language,fmtBytes(m.size)].filter(Boolean).join(' · '))}</small>${manualMaterialNames(m).length?`<small>${esc(manualMaterialNames(m).join(' · '))}</small>`:''}</span></button>`).join(''):'<p class="muted tiny">Aucun manuel associé.</p>'}
let manualQuery='';
function filteredManuals(q){const normalized=normalizeSearch(q);return manuals().map((m,index)=>({m,index})).filter(({m})=>normalizeSearch([m.title,m.brand,m.model,m.kind,m.language,m.filename,...manualMaterialNames(m),...arr(dataset?.items).filter(i=>m.materialIds.includes(i.id)).flatMap(i=>arr(i.units).map(u=>u.code))].join(' ')).includes(normalized))}
function manualPage(){return `<div class="panel"><h2>Manuels constructeurs</h2><p class="muted tiny">${manuals().length} document(s) · ${fmtBytes(manualTotal())} de PDF · Consultation hors connexion après import et préparation de l’application.</p><label for="manualQ" class="tiny gold">Titre, matériel, marque, modèle, référence ou langue</label><input id="manualQ" type="search" class="search" placeholder="Ex. lyre, MAT-0001" value="${esc(manualQuery)}"><div id="manual-results">${manualButtons(filteredManuals(manualQuery))}</div></div>`}
function itemRoute(x){return x?.type==='acc'?'accessories':x?.type==='ill'?'illusions':'equipment'}
function parkTabs(active){return '<div class="park-tabs">'+[['equipment','Matériel'],['accessories','Accessoires'],['illusions','Illusions']].map(([key,label])=>`<button data-page="${key}" class="${active===key?'selected':''}" aria-pressed="${active===key}">${label}</button>`).join('')+'</div>'}
function matchRecord(x,q){return normalizeSearch([x.ref,x.name,x.category,x.location,x.item?.brand,x.item?.model,x.accessory?.notes,dmxAddress(x.unit),dmxAddress(x.unit)?'DMX '+dmxAddress(x.unit):''].join(' ')).includes(normalizeSearch(q))}
function illComponentRows(components){return components.length?components.map(c=>typeof c==='string'?`<div class="kv"><b>${esc(c)}</b></div>`:`<div class="kv"><b>${esc(c.name)}</b><span>Préparé : ${c.prepared?'Oui':'Non'} · Revenu : ${c.returned?'Oui':'Non'}</span></div>`).join(''):'<p class="muted tiny">Aucun élément constitutif.</p>'}
function illReservationRows(st,equipment){return st.ill.map(r=>{const idx=equipment.findIndex(e=>e.type==='ill'&&e.unit?.id===r.unitId),item=equipment[idx];return `<div class="ill-reservation"><div class="reservation"><div><strong>${esc(item?.name||r.name)}</strong><div class="tiny muted">${esc(item?.ref||r.code)} · ${esc(item?.state||'')}</div><div class="tiny muted">Chargée : ${r.loaded?'Oui':'Non'} · Retournée : ${r.returned?'Oui':'Non'}</div><div class="tiny muted">Contrôle : ${esc(inspectionName(r.returnInspection?.status))}</div>${r.returnInspection?.note?`<div class="tiny event-note">${esc(r.returnInspection.note)}</div>`:''}</div>${idx>=0?`<button class="mini" data-linked-item="${idx}">Voir fiche</button>`:''}</div>${illComponentRows(arr(r.components))}${arr(r.incidents).length?`<p class="tiny gold">Incidents : ${arr(r.incidents).length}</p>`:''}</div>`}).join('')}
const parkQueries={equipment:'',accessories:'',illusions:''};
function parkPage(equipment,page){
 const type={equipment:'mat',accessories:'acc',illusions:'ill'}[page];
 const records=equipment.map((x,i)=>({...x,idx:i})).filter(x=>x.type===type);
 return parkTabs(page)+`<p class="tiny muted">${records.length} ${type==='acc'?'référence(s)':'unité(s)'} · Consultation uniquement</p><label for="parkQ" class="tiny gold">Rechercher dans ce catalogue</label><input class="search" id="parkQ" type="search" value="${esc(parkQueries[page])}" placeholder="Nom, catégorie, référence…"><div id="park-results">${itemList(records.filter(x=>matchRecord(x,parkQueries[page])))}</div>`;
}
function historyRows(h){return h.slice().reverse().map(v=>`<div class="event-top"><strong>${esc(v.type||'Suivi technique')}</strong><div class="tiny muted">${esc(fmtDate(v.date))}${v.maintenanceState?' · '+esc(v.maintenanceState):''}</div>${v.note?`<div class="event-note tiny">${esc(v.note)}</div>`:''}</div>`).join('')}
function bindNewContent(){
 const p=byId('parkQ');if(p)p.oninput=()=>{parkQueries[page]=p.value;const result=byId('park-results'),equipment=records().equipment;result.innerHTML=itemList(equipment.map((x,i)=>({...x,idx:i})).filter(x=>itemRoute(x)===page&&matchRecord(x,p.value)));result.querySelectorAll('[data-item]').forEach(b=>b.onclick=()=>go(itemRoute(equipment[Number(b.dataset.item)]),{kind:'item',index:Number(b.dataset.item)}))};
 const q=document.getElementById('manualQ');if(q)q.oninput=()=>{manualQuery=q.value;document.getElementById('manual-results').innerHTML=manualButtons(filteredManuals(manualQuery));};
 // Délégation : fonctionne aussi après filtrage, sans reconstruire le champ de saisie.
 content.onclick=e=>{const b=e.target.closest('[data-manual]');if(b&&content.contains(b))openManual(Number(b.dataset.manual))};
}
function pdfBytes(m){const binary=atob(m.data),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes}
let pdfState=null,pdfModule=null;
const byId=id=>document.getElementById(id);
async function openManual(index){
 const m=manuals()[index];if(!m)return;
 closeManual();const owner=document.activeElement, state={m,index,owner,doc:null,task:null,renderTask:null,token:0,page:1,zoom:1,url:null,bytes:null};pdfState=state;
 byId('pdfTitle').textContent=m.title;byId('pdfStatus').textContent='Ouverture du document…';byId('pdfCanvas').hidden=true;byId('pdfToolbar').hidden=true;byId('pdfInfo').textContent=[m.kind,m.language,fmtBytes(m.size)].filter(Boolean).join(' · ');
 byId('pdfOverlay').hidden=false;document.body.style.overflow='hidden';byId('pdfClose').focus();
 try{
  state.bytes=pdfBytes(m);state.url=URL.createObjectURL(new Blob([state.bytes],{type:'application/pdf'}));
  byId('pdfDownload').href=state.url;byId('pdfDownload').download=m.filename;byId('pdfDownload').hidden=false;
  byId('pdfNative').href=state.url;byId('pdfNative').hidden=false;
  byId('pdfShare').hidden=typeof navigator.share!=='function'||typeof File!=='function';
  // Copie dédiée : PDF.js transfère le buffer au worker, la copie d’origine reste disponible pour partager.
  pdfModule??=import('./pdfjs/pdf.min.mjs').catch(e=>{pdfModule=null;throw e});
  const lib=await pdfModule;if(pdfState!==state)return;
  lib.GlobalWorkerOptions.workerSrc=new URL('./pdfjs/pdf.worker.min.mjs',location.href).href;
  state.task=lib.getDocument({data:state.bytes.slice(),cMapUrl:new URL('./pdfjs/cmaps/',location.href).href,cMapPacked:true,standardFontDataUrl:new URL('./pdfjs/standard_fonts/',location.href).href,wasmUrl:new URL('./pdfjs/wasm/',location.href).href,iccUrl:new URL('./pdfjs/iccs/',location.href).href,isEvalSupported:false,enableXfa:false,stopAtErrors:false});
  state.doc=await state.task.promise;if(pdfState!==state)return;
  byId('pdfToolbar').hidden=false;await renderPDF();
 }catch(err){if(pdfState===state){byId('pdfStatus').textContent='Visionneuse indisponible : '+(err?.message||err)+'. Utilise Ouvrir le PDF ou Enregistrer.'}}
}
async function renderPDF(){
 const state=pdfState;if(!state?.doc)return;state.page=Math.max(1,Math.min(state.doc.numPages,state.page));const token=++state.token;
 if(state.renderTask){const previous=state.renderTask;previous.cancel();try{await previous.promise}catch{}}
 if(pdfState!==state||state.token!==token)return;
 byId('pdfStatus').textContent='Affichage de la page '+state.page+'…';byId('pdfPage').value=state.page;byId('pdfPage').max=state.doc.numPages;byId('pdfPages').textContent='/ '+state.doc.numPages;byId('pdfPrev').disabled=state.page===1;byId('pdfNext').disabled=state.page===state.doc.numPages;byId('pdfZoom').textContent=Math.round(state.zoom*100)+' %';
 try{
  const p=await state.doc.getPage(state.page);if(pdfState!==state||state.token!==token)return;
  const base=p.getViewport({scale:1}),width=Math.max(180,byId('pdfScroll').clientWidth-16),scale=width/base.width*state.zoom,viewport=p.getViewport({scale});
  const dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(4000000/(viewport.width*viewport.height)),4096/Math.max(viewport.width,viewport.height));
  const canvas=byId('pdfCanvas');canvas.width=Math.max(1,Math.floor(viewport.width*dpr));canvas.height=Math.max(1,Math.floor(viewport.height*dpr));canvas.style.width=Math.floor(viewport.width)+'px';canvas.style.height=Math.floor(viewport.height)+'px';canvas.hidden=false;
  state.renderTask=p.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport,transform:[dpr,0,0,dpr,0,0]});await state.renderTask.promise;
  if(pdfState!==state||state.token!==token)return;
  state.renderTask=null;byId('pdfStatus').textContent='Page '+state.page+' sur '+state.doc.numPages;byId('pdfScroll').scrollTo(0,0);
 }catch(e){if(pdfState===state&&state.token===token&&e?.name!=='RenderingCancelledException')byId('pdfStatus').textContent='Page non affichée : '+(e?.message||e)+'. Le PDF original reste disponible.'}
}
function closeManual(){
 const s=pdfState;pdfState=null;if(s){s.token++;try{s.renderTask?.cancel()}catch{};if(s.task)Promise.resolve(s.task.destroy()).catch(()=>{});if(s.url)URL.revokeObjectURL(s.url)}
 const overlay=byId('pdfOverlay');if(!overlay)return;const wasOpen=!overlay.hidden;overlay.hidden=true;byId('pdfCanvas').width=1;byId('pdfCanvas').height=1;for(const id of ['pdfNative','pdfDownload']){byId(id).removeAttribute('href');byId(id).hidden=true}byId('pdfShare').hidden=true;if(wasOpen){document.body.style.overflow='';s?.owner?.focus?.()}
}
async function shareManual(){const s=pdfState;if(!s?.bytes)return;try{const file=new File([s.bytes],s.m.filename,{type:'application/pdf'});if(navigator.canShare&&!navigator.canShare({files:[file]}))throw Error('Partage de fichiers indisponible');await navigator.share({files:[file],title:s.m.title})}catch(e){if(e.name!=='AbortError')byId('pdfStatus').textContent='Partage indisponible. Utilise Enregistrer le PDF.'}}
function bindPDF(){
 byId('pdfClose').onclick=closeManual;byId('pdfPrev').onclick=()=>{if(pdfState){pdfState.page--;renderPDF()}};byId('pdfNext').onclick=()=>{if(pdfState){pdfState.page++;renderPDF()}};
 byId('pdfPage').onchange=()=>{if(pdfState){const n=Number(byId('pdfPage').value);if(Number.isFinite(n)){pdfState.page=Math.trunc(n);renderPDF()}}};
 byId('pdfMinus').onclick=()=>{if(pdfState){pdfState.zoom=Math.max(.75,pdfState.zoom-.25);renderPDF()}};
 byId('pdfPlus').onclick=()=>{if(pdfState){pdfState.zoom=Math.min(3,pdfState.zoom+.25);renderPDF()}};
 byId('pdfZoom').onclick=()=>{if(pdfState){pdfState.zoom=1;renderPDF()}};
 byId('pdfShare').onclick=shareManual;
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&pdfState)closeManual()});
 window.addEventListener('resize',()=>{if(pdfState?.doc)renderPDF()});
}
