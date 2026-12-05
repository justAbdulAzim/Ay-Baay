/* টাকার হিসাব — offline cache + due-date reminders.
   Caches only this app's own files. Reminder data stays on the phone (IndexedDB); nothing is sent anywhere. */
const V="taka-v2",FILES=["./","./index.html","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable-512.png","./icon-180.png"];

/* ---- due-date reminders (pure logic; also used by the tests) ---- */
function dueNotes(snap,now,shown){
  const bn=snap.lang!=="en",loc=bn?"bn-BD":"en-US",today=new Date(now.getFullYear(),now.getMonth(),now.getDate()),
  L=(a,b)=>bn?a:b,money=n=>"৳ "+Number(n||0).toLocaleString(loc,{maximumFractionDigits:2}),
  days=d=>Math.round((new Date(d+"T00:00:00")-today)/864e5),
  rel=dd=>dd===0?L("আজ","Today"):dd>0?dd.toLocaleString(loc)+" "+L("দিন বাকি","days left"):Math.abs(dd).toLocaleString(loc)+" "+L("দিন পার হয়েছে","days overdue"),
  skip=k=>(snap.done||[]).includes(k)||(shown||[]).includes(k),out=[],bd=Number.isFinite(Number(snap.billDays))?Number(snap.billDays):3;
  (snap.debts||[]).forEach(d=>{if(!d.due)return;const dd=days(d.due),k="debt:"+d.id+":"+d.due;if(!isNaN(dd)&&dd<=0&&!skip(k))out.push({key:k,title:d.kind==="owe"?L("দেনা পরিশোধের সময়","Payable due"):L("পাওনা আদায়ের সময়","Receivable due"),body:d.person+" — "+money(d.amount)+" · "+rel(dd)})});
  (snap.bills||[]).forEach(b=>{const dd=days(b.due);if(isNaN(dd))return;const st=dd<=0?"due":dd<=bd?"soon":"";if(!st)return;const k="bill:"+b.id+":"+b.due+":"+st;if(!skip(k))out.push({key:k,title:L("বিলের তারিখ","Bill due"),body:b.name+" — "+money(b.amount)+" · "+rel(dd)})});
  return out}

/* ---- tiny key-value store shared with the page ---- */
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open("taka-sw",1);r.onupgradeneeded=()=>r.result.createObjectStore("kv");r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function kvGet(k){const d=await idb();return new Promise((res,rej)=>{const q=d.transaction("kv").objectStore("kv").get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}
async function kvPut(k,v){const d=await idb();return new Promise((res,rej)=>{const t=d.transaction("kv","readwrite");t.objectStore("kv").put(v,k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error)})}

async function checkNow(){
  const snap=await kvGet("snap");if(!snap||!snap.on)return 0;
  const shown=(await kvGet("shown"))||[],notes=dueNotes(snap,new Date(),shown);
  for(const n of notes){await self.registration.showNotification(n.title,{body:n.body,tag:n.key,icon:"icon-192.png",badge:"icon-192.png",data:{url:"./"}});shown.push(n.key)}
  if(notes.length)await kvPut("shown",shown.slice(-300));
  return notes.length}

if(typeof self!=="undefined"&&self.addEventListener){
  self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>Promise.all(FILES.map(f=>c.add(f).catch(()=>{})))).then(()=>self.skipWaiting()))});
  self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
  /* online: always the newest file (and refresh the cache); offline: the cached copy */
  self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET"||new URL(r.url).origin!==location.origin)return;
    e.respondWith(fetch(r).then(res=>{if(res&&res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r.mode==="navigate"?"./index.html":r,cp))}return res}).catch(()=>caches.match(r.mode==="navigate"?"./index.html":r).then(m=>m||caches.match("./"))))});
  self.addEventListener("periodicsync",e=>{if(e.tag==="taka-check")e.waitUntil(checkNow().catch(()=>{}))});
  self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(l=>{for(const c of l){if("focus" in c)return c.focus()}return clients.openWindow("./")}))});
}
if(typeof module!=="undefined")module.exports={dueNotes,checkNow};
