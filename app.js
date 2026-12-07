/* แอปตรวจงานชีววิทยาบน iPad
   ข้อมูลทั้งหมดเก็บใน IndexedDB ของเครื่องนี้ แอปไม่ส่งข้อมูลไปที่ใด (ไม่มี fetch ไปเซิร์ฟเวอร์ใด ๆ)
   ไฟล์เข้า: .biopack จากเว็บบนคอม  ไฟล์ออก: result_*.json ให้นำเข้าที่เว็บบนคอม */
'use strict';
const VER='1.3.0';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SYM={ok:'✓',no:'✗',chk:'?','':'·'};
const STAT={new:'ยังไม่ตรวจ',ai:'ตรวจแล้ว รอยืนยัน',done:'ยืนยันผลแล้ว'};
const key=m=>m.q+'|'+m.s,cls=m=>m.st||'un',isPend=m=>!m.st||m.st==='chk';
const clone=o=>JSON.parse(JSON.stringify(o));
const now=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`};
const fmt=t=>{if(!t)return '';const[d,h]=t.split('T');const[y,m,dd]=d.split('-');return `${+dd}/${+m}/${+y+543} ${h.slice(0,5)} น.`};
function score(ms){return{got:ms.filter(m=>m.st==='ok').length,lost:ms.filter(m=>m.st==='no').length,pend:ms.filter(isPend).length,max:ms.length}}

/* ---------- ฐานข้อมูลในเครื่อง ---------- */
let DBP;
function idb(){if(!DBP)DBP=new Promise((res,rej)=>{const r=indexedDB.open('biograder',1);
  r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('packs',{keyPath:'pid'});d.createObjectStore('imgs')};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});return DBP}
async function tx(store,mode,fn){const d=await idb();return new Promise((res,rej)=>{const t=d.transaction(store,mode),s=t.objectStore(store);let out;
  const r=fn(s);if(r&&'onsuccess' in r)r.onsuccess=()=>{out=r.result};t.oncomplete=()=>res(out);t.onerror=t.onabort=()=>rej(t.error||new Error('บันทึกไม่สำเร็จ'))})}
const getPacks=()=>tx('packs','readonly',s=>s.getAll());
const putPack=p=>tx('packs','readwrite',s=>s.put(p));
const getImg=k=>tx('imgs','readonly',s=>s.get(k));
async function delPack(pid){await tx('packs','readwrite',s=>s.delete(pid));await tx('imgs','readwrite',s=>s.delete(IDBKeyRange.bound(pid+'/',pid+'/￿')))}

/* ---------- เครื่องมือหน้าจอ ---------- */
let toastT;function toast(msg,kind=''){const t=$('#toast');t.textContent=msg;t.className='toast show '+kind;clearTimeout(toastT);toastT=setTimeout(()=>t.className='toast',3200)}
function busy(msg){const b=$('#busy');b.hidden=!msg;b.textContent=msg||''}
function ask(text,{okText='ตกลง',danger=false}={}){return new Promise(res=>{const d=$('#dlg');$('#dlgT').textContent=text;$('#dlgY').textContent=okText;$('#dlgY').className=danger?'danger':'pri';
  $('#dlgY').onclick=()=>{d.close();res(true)};$('#dlgN').onclick=()=>{d.close();res(false)};d.showModal()})}

/* ---------- หน้าแรก: ชุดงานในเครื่อง ---------- */
async function renderHome(){
  const ps=(await getPacks()).sort((a,b)=>(b.importedAt||'').localeCompare(a.importedAt||''));
  $('#packs').innerHTML=ps.length?ps.map(p=>{const ms=p.students.flatMap(s=>s.marks),sc=score(ms),done=p.students.filter(s=>s.status==='done').length;
    const unsent=p.changedAt&&(!p.sentAt||p.changedAt>p.sentAt);
    const w=x=>sc.max?(x/sc.max*100).toFixed(1)+'%':'0';
    return `<div class="card" data-pid="${esc(p.pid)}"><h3>ห้อง ${esc(p.room)} · ${esc(p.chapter.name)}</h3>
      <div class="meta">ปีการศึกษา ${p.year} · ${p.students.length} คน · ยืนยันผลแล้ว ${done} คน · ส่งออกจากคอม ${fmt(p.made)}</div>
      <div class="bar"><i style="width:${w(sc.got)};background:var(--ok)"></i><i style="width:${w(sc.lost)};background:var(--no)"></i><i style="width:${w(ms.filter(m=>m.st==='chk').length)};background:var(--chk)"></i></div>
      <div class="pills"><span class="pill o">ได้ ${sc.got}</span><span class="pill x">หัก ${sc.lost}</span><span class="pill c">รอตัดสิน ${sc.pend}</span></div>
      <div class="meta">${unsent?`<b style="color:var(--chk)">มีผลที่ยังไม่ได้ส่งกลับเข้าคอม</b> (แก้ล่าสุด ${fmt(p.changedAt)})`:p.sentAt?`ส่งผลกลับแล้ว ${fmt(p.sentAt)}`:'ยังไม่ได้แก้ไข'}</div>
      <div class="acts"><button class="pri" data-open>ตรวจ</button><button data-send>ส่งผลกลับ</button><button class="ghost danger" data-del>ลบ</button></div></div>`}).join('')
    :'<div class="empty">ยังไม่มีชุดงานในเครื่องนี้</div>';
}
$('#packs').onclick=async e=>{const c=e.target.closest('.card');if(!c)return;const pid=c.dataset.pid;
  if(e.target.closest('[data-open]'))return openPack(pid);
  if(e.target.closest('[data-send]'))return sendBack(pid);
  if(e.target.closest('[data-del]')){const p=(await getPacks()).find(x=>x.pid===pid);const unsent=p.changedAt&&(!p.sentAt||p.changedAt>p.sentAt);
    if(!await ask(`ลบชุดงานห้อง ${p.room} (${p.chapter.name}) ออกจาก iPad นี้?${unsent?'\n\nชุดนี้มีผลที่ยังไม่ได้ส่งกลับเข้าคอม ถ้าลบแล้วผลที่ตรวจในแอปจะหายไป':'\nผลที่ส่งกลับเข้าคอมแล้วยังอยู่ในคอมครบ'}`,{okText:'ลบ',danger:true}))return;
    await delPack(pid);toast('ลบแล้ว','ok');renderHome()}};
$('#impBtn').onclick=()=>$('#impFile').click();
$('#impFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importFile(f)};

async function importFile(f){
  busy('กำลังนำเข้าชุดงาน…');
  try{
    const buf=await f.arrayBuffer(),td=new TextDecoder();
    if(buf.byteLength<12||td.decode(new Uint8Array(buf,0,8))!=='BIOPACK1')throw new Error('ไฟล์นี้ไม่ใช่ชุดงานจากระบบตรวจงาน (ต้องเป็นไฟล์ .biopack)');
    const n=new DataView(buf).getUint32(8,true),meta=JSON.parse(td.decode(new Uint8Array(buf,12,n))),base=12+n;
    if(meta.kind!=='bio-ipad')throw new Error('ไฟล์นี้ไม่ใช่ชุดงานของแอปนี้');
    const all=await getPacks();
    if(all.some(p=>p.pid===meta.pid)){busy();toast('ชุดงานนี้นำเข้าไว้แล้ว','warn');return}
    const old=all.filter(p=>p.room===meta.room&&p.year===meta.year&&p.chapter.slug===meta.chapter.slug&&p.changedAt&&(!p.sentAt||p.changedAt>p.sentAt));
    if(old.length){busy();if(!await ask(`ห้อง ${meta.room} มีชุดงานเดิมที่ยังไม่ได้ส่งผลกลับเข้าคอม\nนำเข้าชุดใหม่แยกไว้อีกชุดหรือไม่ (ชุดเดิมยังอยู่ ส่งผลกลับได้ตามปกติ)`,{okText:'นำเข้า'}))return;busy('กำลังนำเข้าชุดงาน…')}
    const d=await idb();
    await new Promise((res,rej)=>{const t=d.transaction('imgs','readwrite'),s=t.objectStore('imgs');
      for(const st of meta.students)for(const p of st.pages)if(p.len)s.put(new Blob([new Uint8Array(buf,base+p.off,p.len)],{type:'image/jpeg'}),meta.pid+'/'+st.id+'/'+p.n);
      t.oncomplete=res;t.onerror=t.onabort=()=>rej(t.error||new Error('พื้นที่ใน iPad ไม่พอ'))});
    const pack={pid:meta.pid,year:meta.year,room:meta.room,made:meta.made,chapter:meta.chapter,importedAt:now(),changedAt:'',sentAt:'',lastI:0,
      students:meta.students.map(s=>({...s,base:clone(s.marks),baseStatus:s.status}))};
    await putPack(pack);
    navigator.storage?.persist?.();
    /* ชุดเก่าของห้องและบทเดียวกันที่ส่งผลกลับครบแล้ว ใช้ชุดใหม่แทน (ชุดใหม่มีผลล่าสุดจากคอมอยู่แล้ว) */
    const stale=all.filter(p=>p.room===meta.room&&p.year===meta.year&&p.chapter.slug===meta.chapter.slug&&!(p.changedAt&&(!p.sentAt||p.changedAt>p.sentAt)));
    for(const p of stale)await delPack(p.pid);
    busy();toast(`นำเข้าห้อง ${meta.room} แล้ว ${meta.students.length} คน${stale.length?' · แทนชุดเดิมแล้ว':''}`,'ok');renderHome();
  }catch(err){busy();toast('นำเข้าไม่สำเร็จ: '+err.message,'bad')}
}

/* ---------- ส่งผลกลับเข้าคอม ---------- */
async function sendBack(pid){
  const p=(await getPacks()).find(x=>x.pid===pid);if(!p)return;
  /* บอกวิธีเฉพาะครั้งแรก ครั้งต่อไปเปิดหน้าบันทึกทันที (iPad จำโฟลเดอร์ล่าสุดไว้ให้) */
  if(!localStorage.getItem('sendHelp')){if(!await ask('ส่งผลกลับเข้าคอม\n\nหน้าถัดไปให้แตะ “บันทึกไปยังไฟล์” (Save to Files)\nเลือก OneDrive → โฟลเดอร์ “ตรวจงาน iPad” แล้วแตะ “บันทึก”\n\nคอมจะรับผลเข้าเองภายในไม่ถึงนาที ถ้าเปิดโปรแกรมตรวจงานอยู่ (ถ้าปิดอยู่ จะรับตอนเปิดครั้งถัดไป)\nครั้งต่อไปจะไม่แสดงข้อความนี้',{okText:'ต่อไป'}))return;localStorage.setItem('sendHelp','1')}
  const out={kind:'bio-ipad-result',v:1,pid:p.pid,year:p.year,room:p.room,chapter:p.chapter.slug,made:now(),
    students:p.students.map(s=>({id:s.id,no:s.no,base:s.base,marks:s.marks,baseStatus:s.baseStatus,status:s.status}))};
  const st=now().replace(/[-:]/g,'').replace('T','-').slice(0,13);
  const name=`result_${p.room}_${p.chapter.slug}_${st}.json`;
  const file=new File([JSON.stringify(out)],name,{type:'application/json'});
  let ok=false;
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:name});ok=true}catch(e){if(e.name==='AbortError')return}}
  if(!ok){const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
  p.sentAt=now();await putPack(p);if(S.pack?.pid===pid)S.pack.sentAt=p.sentAt;
  toast('บันทึกไว้ใน OneDrive → ตรวจงาน iPad แล้ว คอมจะรับผลเข้าเอง','ok');if(!S.pack)renderHome();
}

/* ---------- หน้าตรวจ ---------- */
const S={pack:null,i:0,sel:null,draw:false,zoom:100,urls:{},sheet:null};
const stu=()=>S.pack.students[S.i];
const ch=()=>S.pack.chapter;
function slotOf(m){const it=ch().items.find(i=>i.q===m.q);return{it,sl:it?.slots[m.s-1]||{}}}
function optLabel(m){const{it,sl}=slotOf(m);return 'ข้อ '+m.q+(sl.label?' '+sl.label:(it?.slots.length>1?' ช่อง '+m.s:''))}

async function openPack(pid,i){
  S.pack=(await getPacks()).find(p=>p.pid===pid);if(!S.pack)return;
  S.i=Math.min(i??S.pack.lastI??0,S.pack.students.length-1);S.sel=null;S.draw=false;
  $('#home').hidden=true;$('#grade').hidden=false;history.pushState({g:1},'');
  await openStudent(S.i);
}
function goHome(){closeSheet();Object.values(S.urls).forEach(u=>URL.revokeObjectURL(u));S.urls={};S.pack=null;$('#grade').hidden=true;$('#home').hidden=false;renderHome()}
window.addEventListener('popstate',()=>{if(S.pack)goHome()});

async function openStudent(i){
  closeSheet();S.i=i;S.sel=null;S.pack.lastI=i;
  Object.values(S.urls).forEach(u=>URL.revokeObjectURL(u));S.urls={};
  const s=stu();
  for(const p of s.pages){const b=p.len?await getImg(S.pack.pid+'/'+s.id+'/'+p.n):null;if(b)S.urls[p.n]=URL.createObjectURL(b)}
  renderAll();$('#scroller').scrollTop=0;$('#scroller').scrollLeft=0;drawerClose();
}
function renderAll(){renderTop();renderViewer();renderPanel();renderList()}

function roomPend(){return S.pack.students.reduce((a,s)=>a+score(s.marks).pend,0)}
function renderTop(){const s=stu(),sc=score(s.marks),rp=roomPend();
  $('#top').innerHTML=`<button id="back" class="ghost" aria-label="กลับหน้าแรก">‹ ชุดงาน</button><button class="dbtn" id="lBtn">รายชื่อ</button>
  <span class="who"><button id="prev" aria-label="คนก่อนหน้า" ${S.i?'':'disabled'}>‹</button><select id="stuSel" aria-label="เลือกนักเรียน">${S.pack.students.map((x,j)=>`<option value="${j}" ${j===S.i?'selected':''}>เลขที่ ${x.no}${x.name?' '+esc(x.name):''}</option>`).join('')}</select><button id="next" aria-label="คนถัดไป" ${S.i<S.pack.students.length-1?'':'disabled'}>›</button></span>
  <span class="chip">${sc.got}/${sc.max}</span><span class="sp"></span>
  <span class="zm"><button id="zOut" aria-label="ย่อ">−</button><button id="zFit">${Math.round(S.zoom)}%</button><button id="zIn" aria-label="ขยาย">+</button></span>
  <button id="drawT" aria-pressed="${S.draw}">${S.draw?'เสร็จแล้ว':'วงใหม่'}</button>
  <button id="nextP" class="nextp" ${rp?'':'disabled'}>${rp?`รอตัดสิน ${sc.pend}/${rp} ›`:'ครบแล้ว'}</button>
  <button class="dbtn" id="pBtn">ใบคะแนน</button>`}
$('#top').onclick=e=>{const t=e.target.closest('button');if(!t)return;
  ({back:()=>history.back(),lBtn:()=>drawer('#list'),pBtn:()=>drawer('#panel'),prev:()=>openStudent(S.i-1),next:()=>openStudent(S.i+1),
    zIn:()=>setZoom(S.zoom*1.25),zOut:()=>setZoom(S.zoom/1.25),zFit:()=>setZoom(100),
    drawT:()=>{S.draw=!S.draw;closeSheet();renderTop();renderViewer();if(S.draw)toast('ลากนิ้ววงรอบคำตอบ ใช้สองนิ้วเลื่อนหรือซูม')},
    nextP:()=>nextPending()}[t.id]||(()=>{}))()};
$('#top').onchange=e=>{if(e.target.id==='stuSel')openStudent(+e.target.value)};

function drawer(sel){const d=$(sel),open=!d.classList.contains('open');drawerClose();if(open){d.classList.add('open');$('#scrim').hidden=false}}
function drawerClose(){$$('.drawer').forEach(d=>d.classList.remove('open'));$('#scrim').hidden=true}
$('#scrim').onclick=drawerClose;

/* กระดาษคำตอบ */
function renderViewer(){
  const s=stu(),v=$('#viewer');$('#scroller').classList.toggle('drawing',S.draw);applyZoom();
  v.innerHTML=(S.draw?'<div class="hint">ลากนิ้ววงรอบคำตอบบนกระดาษ แล้วเลือกข้อ (สองนิ้ว = เลื่อน/ซูม)</div>':'')
    +(s.warn?.length?`<div class="hint w">${s.warn.map(esc).join('<br>')}</div>`:'')
    +s.pages.map(p=>S.urls[p.n]?`<div class="pg" data-p="${p.n}" id="pg${p.n}"><img src="${S.urls[p.n]}" alt="หน้า ${p.n}"><span class="pn">หน้า ${p.n}${p.how==='edge'||p.how==='weak'?' · จัดโดยประมาณ':p.how==='manual'?' · จัดเอง':!p.aligned?' · จัดไม่ได้':''}</span><span class="pga"><button data-clr="${p.n}">ล้างวงหน้านี้</button><button data-rst="${p.n}">คืนวงเดิม</button></span></div>`
      :`<div class="pg nopg" data-p="${p.n}" id="pg${p.n}"><span class="pn">หน้า ${p.n}</span>ไม่พบหน้านี้ในงานที่ส่ง (จัดหน้าเองได้บนคอม)</div>`).join('');
  drawBoxes();
}
function groupsOn(ms){const g=new Map();ms.forEach(m=>{if(!m.box||!m.page)return;const k=m.page+':'+m.box.join(',');if(!g.has(k))g.set(k,[]);g.get(k).push(m)});return[...g.values()]}
function worst(ms){for(const s of['no','chk','','ok'])if(ms.some(m=>(m.st||'')===s))return s||'un';return 'un'}
function drawBoxes(){$$('#viewer .bx').forEach(e=>e.remove());
  groupsOn(stu().marks).forEach(ms=>{const m=ms[0],pg=$('#pg'+m.page);if(!pg||pg.classList.contains('nopg'))return;const[x0,y0,x1,y1]=m.box;
    const d=document.createElement('div');d.className='bx '+worst(ms)+(ms.some(x=>key(x)===S.sel)?' on':'');
    Object.assign(d.style,{left:x0/10+'%',top:y0/10+'%',width:(x1-x0)/10+'%',height:(y1-y0)/10+'%'});d.dataset.ks=ms.map(key).join(' ');
    d.innerHTML=`<span class="tags">${ms.map(x=>`<b style="color:var(--${x.st||'un'})">${esc(x.q)}${ms.length>1||slotOf(x).it?.slots.length>1?'.'+x.s:''} ${SYM[x.st||'']}</b>`).join('')}</span>`;pg.appendChild(d)})}

/* ซูม: 100% = พอดีความกว้างจอ  ปุ่ม +/− หรือถ่างสองนิ้ว */
function applyZoom(){const sc=$('#scroller'),v=$('#viewer');v.style.setProperty('--pw',S.zoom===100?'100%':Math.round(sc.clientWidth*S.zoom/100)+'px');v.classList.toggle('zoomed',S.zoom>100);const b=$('#zFit');if(b)b.textContent=Math.round(S.zoom)+'%'}
function setZoom(z,at,round=true){const sc=$('#scroller'),old=S.zoom;z=Math.max(60,Math.min(500,z));if(round)z=Math.round(z/5)*5;if(Math.abs(z-old)<.5)return;
  const r=sc.getBoundingClientRect(),ax=at?at.x-r.left:r.width/2,ay=at?at.y-r.top:r.height/2,ow=$('#viewer').offsetWidth,oh=$('#viewer').offsetHeight;
  const fx=(sc.scrollLeft+ax)/ow,fy=(sc.scrollTop+ay)/oh;S.zoom=z;applyZoom();
  sc.scrollLeft=fx*$('#viewer').offsetWidth-ax;sc.scrollTop=fy*$('#viewer').offsetHeight-ay}
window.addEventListener('resize',()=>{if(S.pack)applyZoom()});
document.addEventListener('gesturestart',e=>e.preventDefault());
document.addEventListener('gesturechange',e=>e.preventDefault());
(()=>{const sc=$('#scroller');let P=null;
  const mid=t=>({x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2}),dist=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  sc.addEventListener('touchstart',e=>{if(e.touches.length===2){cancelDraw();P={d:dist(e.touches),z:S.zoom,m:mid(e.touches)}}},{passive:true});
  sc.addEventListener('touchmove',e=>{if(!P||e.touches.length!==2)return;e.preventDefault();const m=mid(e.touches);
    setZoom(P.z*dist(e.touches)/P.d,m,false);sc.scrollLeft-=m.x-P.m.x;sc.scrollTop-=m.y-P.m.y;P.m=m},{passive:false});
  sc.addEventListener('touchend',e=>{if(P&&e.touches.length<2){P=null;setZoom(S.zoom);renderTop()}},{passive:true});
})();

/* วาดวงใหม่ (โหมดวงใหม่) และแตะวงเพื่อให้คะแนน */
let DR=null;
function cancelDraw(){DR?.tmp.remove();DR=null}
$('#viewer').addEventListener('pointerdown',e=>{if(!S.draw||!e.isPrimary)return;const pg=e.target.closest('.pg');if(!pg||pg.classList.contains('nopg')||e.target.closest('button'))return;
  e.preventDefault();const tmp=document.createElement('div');tmp.className='tmp';pg.appendChild(tmp);DR={pg,r:pg.getBoundingClientRect(),x:e.clientX,y:e.clientY,tmp}});
$('#viewer').addEventListener('pointermove',e=>{if(!DR||!e.isPrimary)return;const{r}=DR,x0=Math.min(DR.x,e.clientX),y0=Math.min(DR.y,e.clientY);
  Object.assign(DR.tmp.style,{left:(x0-r.left)+'px',top:(y0-r.top)+'px',width:Math.abs(e.clientX-DR.x)+'px',height:Math.abs(e.clientY-DR.y)+'px'})});
$('#viewer').addEventListener('pointerup',e=>{if(!DR||!e.isPrimary)return;const{pg,r,tmp}=DR;tmp.remove();
  const f=(v,a,b)=>Math.round(Math.max(0,Math.min(1000,(v-a)/b*1000)));
  const box=[f(Math.min(DR.x,e.clientX),r.left,r.width),f(Math.min(DR.y,e.clientY),r.top,r.height),f(Math.max(DR.x,e.clientX),r.left,r.width),f(Math.max(DR.y,e.clientY),r.top,r.height)];
  DR=null;if(box[2]-box[0]<10||box[3]-box[1]<8)return;openSheet(+pg.dataset.p,box,null)});
$('#viewer').addEventListener('pointercancel',cancelDraw);
$('#viewer').addEventListener('click',e=>{
  const c=e.target.closest('[data-clr]'),r=e.target.closest('[data-rst]');if(c)return clearPage(+c.dataset.clr);if(r)return resetPage(+r.dataset.rst);
  if(S.draw)return;const bx=e.target.closest('.bx');
  if(!bx){closeSheet();return}
  const ks=bx.dataset.ks.split(' '),m=stu().marks.find(x=>key(x)===ks[0]);S.sel=ks[0];drawBoxes();openSheet(m.page,m.box,ks)});

async function clearPage(n){const ms=stu().marks.filter(m=>m.page===n&&m.box);if(!ms.length)return toast(`หน้า ${n} ไม่มีวงให้ล้าง`,'warn');
  if(!await ask(`ล้างวงทั้งหมดในหน้า ${n} (${groupsOn(ms).length} วง)?\nผลตรวจที่ให้ไว้ยังอยู่ครบ หลังล้างให้ลากนิ้ววงใหม่เอง\nเปลี่ยนใจกด “คืนวงเดิม” ได้`,{okText:'ล้างวง'}))return;
  ms.forEach(m=>{m.box=null;m.page=null});closeSheet();S.sel=null;S.draw=true;changed();renderTop();renderViewer();$('#pg'+n)?.scrollIntoView({behavior:'smooth'});toast(`ล้างวงหน้า ${n} แล้ว ลากนิ้ววงรอบคำตอบได้เลย`,'ok')}
function resetPage(n){const B=ch().boxes||{};let k=0;stu().marks.forEach(m=>{const b=B[m.q+'|'+m.s];if(b&&b[0]===n){m.page=b[0];m.box=b.slice(1);k++}});
  if(!k)return toast(`หน้า ${n} ไม่มีวงตั้งต้น`,'warn');closeSheet();changed();toast(`คืนวงเดิมหน้า ${n} แล้ว (${k} ช่อง)`,'ok')}

/* แผ่นให้คะแนน */
function cropHtml(n,box,big){const url=S.urls[n],p=stu().pages.find(x=>x.n===n);if(!url||!p||!box)return '';
  const ar=p.h/p.w;let[x0,y0,x1,y1]=box.map(v=>v/1000);x0=Math.max(0,x0-.02);x1=Math.min(1,x1+.02);y0=Math.max(0,y0-.012);y1=Math.min(1,y1+.012);
  const rw=x1-x0,rh=(y1-y0)*ar,maxW=big?innerWidth:Math.min(innerWidth,760)-28,maxH=big?innerHeight*.9:innerHeight*.3;
  let W=maxW,H=W*rh/rw;if(H>maxH){W*=maxH/H;H=maxH}const bs=W/rw;
  return `<div class="crop" data-n="${n}" data-box="${box.join(',')}" style="width:${Math.round(W)}px;height:${Math.round(H)}px;background-image:url('${url}');background-size:${bs}px ${bs*ar}px;background-position:${-x0*bs}px ${-y0*bs*ar}px"></div>`}
function closeSheet(){S.sheet=null;$('#sheet').hidden=true;$('#sheet').innerHTML='';$('.cropov')?.remove()}
function openSheet(n,box,ks,pref){
  const s=stu(),group=ks?ks.map(k=>s.marks.find(m=>key(m)===k)):null;
  let cur=pref&&ks?.includes(pref)?pref:group?key(group.find(m=>!m.st)||group[0]):(()=>{const B=ch().boxes||{};const nb=s.marks.find(m=>!m.box&&B[m.q+'|'+m.s]?.[0]===n)||s.marks.find(m=>!m.box)||s.marks.find(isPend)||s.marks[0];return key(nb)})();
  S.sheet={n,box,ks,cur};S.sel=cur;drawBoxes();renderSheet();
  const bx=$('#viewer .bx.on'),sc=$('#scroller');
  if(bx){const r=bx.getBoundingClientRect(),sr=sc.getBoundingClientRect();if(r.top<sr.top+10||r.bottom>sr.top+sr.height*.42)sc.scrollTop+=r.top-sr.top-sr.height*.12}
}
function renderSheet(){const{n,box,ks,cur}=S.sheet,s=stu(),m=s.marks.find(x=>key(x)===cur),{it,sl}=slotOf(m),group=ks?ks.map(k=>s.marks.find(x=>key(x)===k)):null;
  const sh=$('#sheet');sh.hidden=false;
  sh.innerHTML=`<div class="grab"></div>${cropHtml(n,box)}
    ${group?(group.length>1?`<div class="slots">${group.map(x=>`<button data-k="${esc(key(x))}" class="${key(x)===cur?'cur':''}" style="color:var(--${x.st||'ink'})">${esc(optLabel(x))} ${SYM[x.st||'']}</button>`).join('')}</div>`:`<b>${esc(optLabel(m))}</b>`)
      :`<label class="muted" style="display:grid;gap:4px">วงนี้คือคำตอบของ<select id="slotSel">${ch().items.map(i=>i.slots.map((x,j)=>{const k=i.q+'|'+(j+1),mm=s.marks.find(y=>key(y)===k);return `<option value="${esc(k)}" ${k===cur?'selected':''}>${esc(optLabel({q:i.q,s:j+1}))} ${mm?.st?SYM[mm.st]:''}${mm?.box?' (มีวงแล้ว)':''}</option>`}).join('')).join('')}</select></label>`}
    ${m.read?`<div class="rd">อ่านได้: ${esc(m.read)}</div>`:''}
    <div class="big3"><button class="ok" data-st="ok" aria-pressed="${m.st==='ok'}">✓ ได้</button><button class="no" data-st="no" aria-pressed="${m.st==='no'}">✗ หัก</button><button class="chk" data-st="chk" aria-pressed="${m.st==='chk'}">? รอ</button></div>
    <input id="why" placeholder="เหตุผลที่หัก หรือหมายเหตุ (ไม่ใส่ก็ได้)" value="${esc(m.why)}">
    <details class="key"><summary>ดูเฉลย</summary>${esc(sl.answer)}<br>คำสำคัญ: ${esc(sl.keys)}${it?.nocredit?'<br>ไม่ให้คะแนน: '+esc(it.nocredit):''}</details>
    <div class="sf">${ks?'<button class="ghost danger" data-del>ลบวงนี้</button>':'<span></span>'}<button data-close>ปิด</button></div>`}
$('#sheet').addEventListener('click',e=>{const t=e.target;if(!S.sheet)return;const s=stu();
  const cr=t.closest('.crop');if(cr){const ov=document.createElement('div');ov.className='cropov';ov.style.cssText='position:fixed;inset:0;z-index:70;background:#000d;display:grid;place-items:center';
    ov.innerHTML=cropHtml(+cr.dataset.n,cr.dataset.box.split(',').map(Number),true);ov.onclick=()=>ov.remove();document.body.appendChild(ov);return}
  if(t.closest('[data-close]'))return closeSheet();
  const k=t.closest('.slots [data-k]');if(k){S.sheet.cur=k.dataset.k;S.sel=k.dataset.k;drawBoxes();return renderSheet()}
  const m=s.marks.find(x=>key(x)===S.sheet.cur);
  if(t.closest('[data-del]')){m.box=null;m.page=null;closeSheet();changed();return}
  const b=t.closest('[data-st]');if(!b)return;
  if(!S.sheet.ks){m.box=S.sheet.box;m.page=S.sheet.n;S.sheet.ks=[key(m)]}
  m.st=b.dataset.st;const w=$('#why').value.trim();if(w!==(m.why||'').trim())m.why=w;
  const group=S.sheet.ks.map(k=>s.marks.find(x=>key(x)===k)),next=group.find(x=>x!==m&&!x.st);
  changed();
  if(next){S.sheet.cur=key(next);S.sel=S.sheet.cur;drawBoxes();renderSheet();toast(optLabel(m)+' '+SYM[m.st]+' · ต่อไป '+optLabel(next));return}
  /* ตรวจวงนี้ครบแล้ว → เด้งไปวงถัดไปตามลำดับข้อ */
  const last=Math.max(...group.map(x=>s.marks.indexOf(x))),nx=s.marks.slice(last+1).find(x=>x.box&&x.page&&!S.sheet.ks.includes(key(x)));
  if(nx){toast(optLabel(m)+' '+SYM[m.st]+' · ต่อไป '+optLabel(nx));return focusMark(nx)}
  closeSheet();const sc=score(s.marks);toast(`${optLabel(m)} ${SYM[m.st]} · ครบทุกข้อแล้ว ได้ ${sc.got}/${sc.max}${sc.pend?` · ยังรอ ${sc.pend} จุด`:''}`)});
$('#sheet').addEventListener('change',e=>{if(e.target.id==='slotSel'){S.sheet.cur=e.target.value;S.sel=e.target.value;drawBoxes();renderSheet()}
  if(e.target.id==='why'&&S.sheet?.ks){const m=stu().marks.find(x=>key(x)===S.sheet.cur);m.why=e.target.value.trim();changed(false)}});

/* ไปจุดถัดไปที่รอตัดสิน แล้วต่อไปคนถัดไป */
async function nextPending(){
  const ms=stu().marks,i=S.sel?ms.findIndex(m=>key(m)===S.sel):-1;
  const m=[...ms.slice(i+1),...ms.slice(0,i+1)].find(isPend);if(m)return focusMark(m);
  const L=S.pack.students.length;
  for(let d=1;d<L;d++){const j=(S.i+d)%L;if(S.pack.students[j].marks.some(isPend)){await openStudent(j);await imgsReady();toast('ไปเลขที่ '+stu().no);return focusMark(stu().marks.find(isPend))}}
  toast('ไม่มีจุดที่รอตัดสินแล้วในห้องนี้','ok');
}
const imgsReady=()=>Promise.all($$('#viewer img').filter(i=>!i.complete).map(i=>new Promise(r=>{i.onload=i.onerror=r})));
function focusMark(m){drawerClose();S.sel=key(m);drawBoxes();
  const bx=m.box&&m.page?$('#viewer .bx.on'):null;
  if(!bx){renderPanel();drawer('#panel');$(`#panel .sl[data-k="${CSS.escape(key(m))}"]`)?.scrollIntoView({block:'center'});return toast(optLabel(m)+' ไม่มีวงบนกระดาษ ตัดสินในใบคะแนน หรือกด “วงใหม่”','warn')}
  openSheet(m.page,m.box,bx.dataset.ks.split(' '),key(m))}

/* ใบคะแนนและรายชื่อ */
function ring(got,max){const c=2*Math.PI*36,p=max?got/max:0;return `<div class="ring"><svg width="84" height="84" viewBox="0 0 84 84"><circle cx="42" cy="42" r="36" fill="none" stroke="var(--line)" stroke-width="8"/><circle cx="42" cy="42" r="36" fill="none" stroke="var(--ok)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c*p} ${c}"/></svg><span><span>${got}<small>จาก ${max}</small></span></span></div>`}
function renderPanel(){const s=stu(),sc=score(s.marks);
  $('#panel').innerHTML=`<div class="scorebox">${ring(sc.got,sc.max)}<div><b style="font:600 17px Anuphan">เลขที่ ${s.no}${s.name?' '+esc(s.name):''}</b><div class="muted" style="font-size:14px">${STAT[s.status]||''}</div><div class="pills"><span class="pill o">ได้ ${sc.got}</span><span class="pill x">หัก ${sc.lost}</span><span class="pill c">รอ ${sc.pend}</span></div></div></div>
  <div class="pacts">${s.status==='done'?'<button id="undone">ยกเลิกการยืนยัน</button>':`<button class="pri" id="done">ยืนยันผลตรวจ</button>`}<button id="fillOk">ที่ยังว่าง ✓</button><button id="nextS">คนถัดไป ›</button></div>
  ${s.note?`<div class="note">${esc(s.note)}</div>`:''}`+
  ch().items.map(it=>{const ms=s.marks.filter(m=>m.q===it.q),g=ms.filter(m=>m.st==='ok').length,open=ms.some(m=>m.st!=='ok')||ms.some(m=>S.sel===key(m));
    return `<details class="q" ${open?'open':''}><summary>ข้อ ${esc(it.q)}<span class="dots">${ms.map(m=>`<i class="${cls(m)}"></i>`).join('')}</span><span>${g}/${ms.length}</span></summary>`+ms.map(m=>{const sl=it.slots[m.s-1]||{};
      return `<div class="sl ${cls(m)}${S.sel===key(m)?' on':''}" data-k="${esc(key(m))}"><div class="r1"><span class="lb">${m.box?`<u data-go>${esc(sl.label||'คำตอบ')} ›</u>`:`${esc(sl.label||'คำตอบ')} <span class="muted" style="font-weight:400">(ไม่มีวง)</span>`}</span><span class="stb">${['ok','no','chk'].map(x=>`<button data-st="${x}" aria-pressed="${m.st===x}" aria-label="${{ok:'ได้',no:'หัก',chk:'รอตัดสิน'}[x]}">${SYM[x]}</button>`).join('')}</span></div>
      ${m.read?`<div class="rd">อ่านได้: ${esc(m.read)}</div>`:''}<input class="why" value="${esc(m.why)}" placeholder="เหตุผลที่หัก หรือหมายเหตุ">
      <details class="key"><summary>ดูเฉลย</summary>${esc(sl.answer)}<br>คำสำคัญ: ${esc(sl.keys)}${it.nocredit?'<br>ไม่ให้คะแนน: '+esc(it.nocredit):''}</details></div>`}).join('')+'</details>'}).join('')}
$('#panel').addEventListener('click',async e=>{const s=stu(),t=e.target;
  if(t.id==='done'){const p=score(s.marks).pend;if(p)return toast(`ยังมี ${p} จุดที่รอตัดสิน ตัดสินให้ครบก่อนยืนยัน`,'bad');s.status='done';changed();toast(`ยืนยันผลเลขที่ ${s.no} แล้ว`,'ok');return}
  if(t.id==='undone'){s.status='ai';changed();return}
  if(t.id==='nextS'){if(S.i<S.pack.students.length-1)openStudent(S.i+1);else toast('คนสุดท้ายแล้ว');return}
  if(t.id==='fillOk'){const ms=s.marks.filter(m=>!m.st);if(!ms.length)return toast('ไม่มีช่องว่างที่ยังไม่ได้ตัดสิน');
    if(!await ask(`ให้ ✓ ทุกช่องที่ยังไม่ได้ตัดสิน (${ms.length} ช่อง)?\nช่องสีส้ม (?) ไม่เปลี่ยน`))return;ms.forEach(m=>m.st='ok');changed();return}
  const sl=t.closest('.sl');if(!sl)return;const m=s.marks.find(x=>key(x)===sl.dataset.k);
  const b=t.closest('[data-st]');if(b){m.st=m.st===b.dataset.st?'':b.dataset.st;S.sel=key(m);changed();return}
  if(t.closest('[data-go]'))focusMark(m)});
$('#panel').addEventListener('change',e=>{if(!e.target.classList.contains('why'))return;const m=stu().marks.find(x=>key(x)===e.target.closest('.sl').dataset.k);m.why=e.target.value.trim();changed(false)});
function renderList(){const ss=S.pack.students;
  $('#list').innerHTML=`<div class="lhead"><span>ห้อง ${esc(S.pack.room)} · ${ss.length} คน</span></div><ul class="slist">${ss.map((x,j)=>{const sc=score(x.marks);
    return `<li><button data-i="${j}" class="${j===S.i?'cur ':''}${x.status==='done'?'done':''}"><span class="n">${x.no}</span><span><span class="nm">${esc(x.name||'เลขที่ '+x.no)}</span><small>${STAT[x.status]||''} · ${sc.got}/${sc.max}</small></span>${sc.pend?`<span class="pd">${sc.pend}</span>`:'<span></span>'}</button></li>`}).join('')}</ul>`}
$('#list').addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)openStudent(+b.dataset.i)});

/* บันทึกลงเครื่องทุกครั้งที่แก้ */
let saveT;
function changed(redraw=true){const s=stu();if(s.status==='new')s.status='ai';if(s.status==='done'&&score(s.marks).pend)s.status='ai';
  S.pack.changedAt=now();drawBoxes();if(redraw){renderPanel();renderList();renderTop()}
  clearTimeout(saveT);saveT=setTimeout(()=>putPack(S.pack).catch(e=>toast('บันทึกไม่สำเร็จ: '+e.message,'bad')),250)}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&S.pack){clearTimeout(saveT);putPack(S.pack)}});

/* เริ่มต้น */
$('#ver').textContent='รุ่น '+VER;
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').catch(()=>{});
renderHome();
