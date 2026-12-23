"use strict";
/* Weekly checklist: page code only. The list and the edits live in a small private repo that holds nothing else; the key that opens
   it is pasted in by its owner, kept in this browser's storage and sent only to api.github.com.
   list.json and ledger.json are written there by the owner's sync; edits.json is written only here. */
const OWNER="https://api.github.com/repos/crystalskull25/",API=OWNER+"checklist-mailbox",BRANCH="main",KEY="wcl-mailbox-key",OPS="wcl-ops";
try{localStorage.removeItem("wcl-key");}catch(e){} // the first version's key opened more than this page needs: wipe it from the device
const $=id=>document.getElementById(id);
const h=(tag,attrs,...kids)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(attrs||{})){if(v==null||v===false)continue;if(k.startsWith("on"))e.addEventListener(k.slice(2),v);else if(k==="text")e.textContent=v;else e.setAttribute(k,v===true?"":v);}for(const c of kids.flat())if(c!=null&&c!==false)e.append(c.nodeType?c:document.createTextNode(String(c)));return e;};
const ls={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v);}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};
const DOW=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

let LIST=null,LEDGER={seen:{}},EDITS={},gotList=false,saving=0,failed="";
const UI={filter:ls.get("wc4-filter","now"),open:null,folds:new Set(ls.get("wc3-folds",[]))};

function todayISO(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function days(iso){const a=new Date(todayISO()+"T12:00:00"),b=new Date(iso+"T12:00:00");return Math.round((b-a)/864e5);}
function dueText(it){
  if(!it.due) return it.dueText?{t:it.dueText,c:""}:null;
  const n=days(it.due),d=new Date(it.due+"T12:00:00"),dm=d.getDate()+" "+MON[d.getMonth()];
  if(n<0) return{t:"Overdue · "+DOW[d.getDay()]+" "+dm,c:"over"};
  if(n===0) return{t:"Today",c:"soon"};
  if(n===1) return{t:"Tomorrow",c:"soon"};
  const wd=(new Date(todayISO()+"T12:00:00").getDay()+6)%7, left=6-wd;
  if(n<=left) return{t:"This "+DOW[d.getDay()]+" "+dm,c:"soon"};
  if(n<=left+7) return{t:"Next "+DOW[d.getDay()]+" "+dm,c:""};
  return{t:DOW[d.getDay()]+" "+dm+(d.getFullYear()!==new Date().getFullYear()?" "+d.getFullYear():""),c:""};
}
function ago(iso){const m=Math.round((Date.now()-new Date(iso))/6e4);if(!(m>=0))return"";if(m<2)return"just now";if(m<60)return m+" min ago";const hr=Math.round(m/60);if(hr<36)return hr+" h ago";return Math.round(hr/24)+" days ago";}

// an edit counts until Claude has recorded it (the ledger names its time); after that the list itself carries it
function pending(id){const e=EDITS[id];return e&&(LEDGER.seen||{})[id]!==e.at?e:null;}
function view(){
  const out=[];
  for(const it of (LIST&&LIST.items)||[]){
    const e=pending(it.id),x=Object.assign({},it);
    if(e){if("done"in e)x.done=!!e.done;if("due"in e&&e.due!=null){x.due=e.due;x.dueText="";}if("start"in e&&e.start!=null)x.actFrom=e.start;}
    const any=EDITS[it.id];if(any&&any.note)x.note=any.note;
    if(it.src==="keydate"&&any&&any.due&&any.due!==it.due&&!e)x.asked=any.due; // Claude moves key dates in a session
    out.push(x);
  }
  const titles=new Set(out.map(x=>x.title));
  for(const[id,e]of Object.entries(EDITS)){
    if(!e.new||!pending(id)||titles.has(e.title))continue;
    out.push({id,src:"new",area:e.area||"New",title:e.title,due:e.due||"",dueText:"",actFrom:e.start||"",done:!!e.done,note:e.note||"",fresh:true});
  }
  return out;
}

function order(a,b){const da=a.due||"9999",dbb=b.due||"9999";return da<dbb?-1:da>dbb?1:a.title.localeCompare(b.title);}
// the start date (Act from in the records): before it, an item waits under Starts later and stays out of Now
const waits=x=>!x.done&&!!x.actFrom&&x.actFrom>todayISO();
const dayMon=iso=>(+iso.slice(8))+" "+MON[+iso.slice(5,7)-1]+(iso.slice(0,4)!==String(new Date().getFullYear())?" "+iso.slice(0,4):"");
const byStart=(a,b)=>a.actFrom<b.actFrom?-1:a.actFrom>b.actFrom?1:order(a,b);
// search: every word must be somewhere in the item (title, details, note, area, status), whatever the case or accents
let query="";
const plain=t=>String(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
function found(x){const hay=plain([x.title,x.info,x.note,x.area,x.status,(dueText(x)||{}).t].join(" "));return plain(query).split(/\s+/).every(w=>hay.includes(w));}
$("search").addEventListener("input",ev=>{query=ev.target.value.trim();UI.open=null;render();});
$("search").addEventListener("keydown",ev=>{if(ev.key==="Escape"){ev.target.value=query="";render();}else if(ev.key==="Enter")ev.target.blur();});
function render(){
  const all=view(),box=$("list");box.textContent="";
  const inWeek=x=>x.due&&days(x.due)<=7;
  const shown=query?all.filter(found):UI.filter==="now"?all.filter(x=>!waits(x)):UI.filter==="later"?all.filter(waits):UI.filter==="week"?all.filter(inWeek):all; // a search looks through everything
  const open=all.filter(x=>!x.done&&x.src!=="event");
  const later=open.filter(waits).length;
  $("count").textContent=(open.length-later)+" to do now · "+later+" start later"+(open.filter(x=>x.due&&days(x.due)<0).length?" · "+open.filter(x=>x.due&&days(x.due)<0).length+" overdue":"");
  if(query)$("count").textContent=shown.length+" found";
  if(!query&&UI.filter==="later"){ // by the month they start, soonest first
    const months=[...new Set(shown.map(x=>x.actFrom.slice(0,7)))].sort();
    for(const m of months){
      const items=shown.filter(x=>x.actFrom.startsWith(m)).sort(byStart),name="Starts in "+MON[+m.slice(5)-1]+" "+m.slice(0,4),ul=h("ul",{});
      items.forEach(x=>ul.append(row(x)));
      box.append(h("section",{"aria-label":name},h("h2",{},h("span",{},name),h("span",{},String(items.length))),ul));
    }
    if(!months.length)box.append(h("p",{class:"empty"},gotList?"Nothing is waiting for a start date.":"Your list appears here once it loads."));
    meta();return;
  }
  const areas=[...((LIST&&LIST.areas)||[])];
  for(const x of shown) if(!areas.includes(x.area)) areas.push(x.area);
  let any=false;
  for(const a of areas){
    const items=shown.filter(x=>x.area===a);if(!items.length)continue;any=true;
    const todo=items.filter(x=>!x.done).sort(order),done=items.filter(x=>x.done);
    const ul=h("ul",{});todo.forEach(x=>ul.append(row(x)));
    const sec=h("section",{"aria-label":a},h("h2",{},h("span",{},a),h("span",{},todo.length?String(todo.length):"")),ul);
    if(done.length){
      const openF=!!query||UI.folds.has(a);
      if(openF) done.forEach(x=>ul.append(row(x)));
      if(!query)sec.append(h("button",{type:"button",class:"fold","aria-expanded":String(openF),onclick:()=>{openF?UI.folds.delete(a):UI.folds.add(a);ls.set("wc3-folds",[...UI.folds]);render();}},(openF?"Hide ":"Show ")+done.length+" done"));
    }
    box.append(sec);
  }
  if(!any) box.append(h("p",{class:"empty"},gotList?(query?"Nothing matches \""+query+"\".":UI.filter==="now"?"Nothing to do now. Look under Starts later.":UI.filter==="week"?"Nothing due in the next 7 days.":"Nothing on the list. Add a to-do above."):"Your list appears here once it loads."));
  meta();
}

function row(x){
  const d=dueText(x),ro=x.src==="event";
  const li=h("li",{class:x.done?"done":""});
  li.append(ro?h("span",{class:"dot","aria-hidden":"true"},"•"):h("input",{type:"checkbox",class:"tick",checked:x.done,"aria-label":(x.done?"Untick ":"Tick ")+x.title,onchange:ev=>save(x,{done:ev.target.checked})}));
  const top=h("div",{class:"top"},h("span",{class:"t"},x.title),x.time?h("span",{class:"due"},x.time):null,d?h("span",{class:"due "+d.c},d.t):null,
    x.status?h("span",{class:"chip"},x.status):null,x.fresh?h("span",{class:"chip"},"New"):null,x.asked?h("span",{class:"chip"},"Move to "+(+x.asked.slice(8))+" "+MON[+x.asked.slice(5,7)-1]+" asked"):null,waits(x)?h("span",{class:"chip"},"Starts "+dayMon(x.actFrom)):null);
  const main=h("div",{class:"main"},top);
  if(x.info) main.append(h("div",{class:"info"},x.info));
  if(x.note) main.append(h("div",{class:"mynote"},h("b",{},"Your note: "),x.note));
  const acts=h("div",{class:"acts"});
  if(x.link&&/^https:\/\//.test(x.link.url)) acts.append(h("a",{href:x.link.url,target:"_blank",rel:"noopener"},(x.link.label||"Open")+" ↗"));
  if(!ro) acts.append(h("button",{type:"button","aria-expanded":String(UI.open===x.id),onclick:()=>{UI.open=UI.open===x.id?null:x.id;render();const t=document.getElementById("note-"+x.id);if(t)t.focus();}},UI.open===x.id?"Close":(x.note?"Edit note or dates":"Add note or dates")));
  if(acts.childNodes.length) main.append(acts);
  if(UI.open===x.id) main.append(editor(x));
  li.append(main);return li;
}
function editor(x){
  const ta=h("textarea",{id:"note-"+x.id,"aria-label":"Note for "+x.title,maxlength:"1000",placeholder:"A note for Claude or yourself"});ta.value=x.note||"";
  const dt=h("input",{type:"date",id:"due-"+x.id,"aria-label":"Due date"});dt.value=x.due||"";
  const st=x.src==="keydate"?null:h("input",{type:"date",id:"start-"+x.id,"aria-label":"Start date"});if(st)st.value=x.actFrom||"";
  const f=h("form",{class:"edit",onsubmit:ev=>{ev.preventDefault();const p={},n=ta.value.trim();if(n!==(x.note||""))p.note=n;if(dt.value!==(x.due||""))p.due=dt.value;if(st&&st.value!==(x.actFrom||""))p.start=st.value;if(datesWrong(st&&st.value,dt.value))return;if(looksSecret(n))return;UI.open=null;if(Object.keys(p).length)save(x,p);else render();}},ta,
    h("div",{class:"row"},st?h("span",{class:"date"},h("label",{for:"start-"+x.id},"Start"),st):null,h("span",{class:"date"},h("label",{for:"due-"+x.id},x.src==="keydate"?"Move to":"Due"),dt),h("button",{type:"submit",class:"primary"},"Save"),h("button",{type:"button",onclick:()=>{UI.open=null;render();}},"Cancel")));
  return f;
}

const TABS={now:"fNow",later:"fLater",week:"fWeek",all:"fAll"};
function setFilter(f){if(!TABS[f])f="now";UI.filter=f;ls.set("wc4-filter",f);for(const[k,id]of Object.entries(TABS))$(id).setAttribute("aria-pressed",String(k===f));render();}
for(const[k,id]of Object.entries(TABS))$(id).onclick=()=>setFilter(k);

// ---- the key ----
const getKey=()=>{try{return localStorage.getItem(KEY)||"";}catch(e){return"";}};
function showKey(on){$("keyForm").hidden=!on;$("add").hidden=on;$("forget").hidden=!getKey();}
$("keyForm").addEventListener("submit",ev=>{
  ev.preventDefault();const k=$("key").value.trim();if(!k)return;
  try{localStorage.setItem(KEY,k);}catch(e){failed="This browser won't keep the key (private window?).";meta();return;}
  $("key").value="";failed="";showKey(false);meta();load(true).then(checkKey);
});
$("forget").addEventListener("click",()=>{
  if(ops.length&&!confirm("Some edits have not reached GitHub yet and will be lost. Forget the key anyway?"))return;
  try{localStorage.removeItem(KEY);localStorage.removeItem(OPS);}catch(e){}
  ops=[];LIST=null;LEDGER={seen:{}};EDITS={};remote={};gotList=false;tip="";failed="";showKey(true);render();
});

// a key just pasted in: show that it opens the mailbox and nothing more
async function checkKey(){
  if(failed||!getKey())return;
  const hd={Authorization:"Bearer "+getKey(),Accept:"application/vnd.github+json"},bad=[];
  try{
    for(const r of["00-brain","01-brain-tools"])if((await fetch(OWNER+r,{cache:"no-store",headers:hd})).ok)bad.push("open "+r);
    // the job that wakes the sync: writing it back unchanged must be refused, since that job holds a secret
    const w="/contents/.github/workflows/wake.yml",f=await gh(w);
    if((await fetch(API+w,{method:"PUT",headers:hd,body:JSON.stringify({message:"Key check",sha:f.sha,content:f.content.replace(/\s/g,"")})})).ok)bad.push("change the sync job");
  }catch(e){$("keyCheck").textContent="Key check didn't finish: reload, then forget the key and paste it again.";return;}
  $("keyCheck").textContent=bad.length?"! This key can do too much: it can "+bad.join(" and ")+". Tell Claude.":"✓ Key check passed: it opens only this list and can't change the sync job.";
}

// ---- GitHub ----
class Refused extends Error{constructor(status){super("GitHub "+status);this.status=status;}}
async function gh(path,opt={}){
  const r=await fetch(API+path,{method:opt.method||"GET",cache:opt.cache||"no-store",body:opt.body?JSON.stringify(opt.body):undefined,
    headers:{Authorization:"Bearer "+getKey(),Accept:opt.raw?"application/vnd.github.raw+json":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
  if(!r.ok)throw new Refused(r.status);
  return r.status===204?null:r.json();
}
const file=(name,sha)=>gh("/contents/"+name+"?ref="+sha,{raw:true,cache:"default"});
function why(e){
  if(e.status===401){showKey(true);return"Your key is wrong or has expired: paste a new one.";}
  if(e.status===403||e.status===404){showKey(true);return"This key can't open your list: check it covers the right repo, with Contents set to Read and write.";}
  return e.status?"GitHub had a problem ("+e.status+"). It will try again.":"No connection: it will try again.";
}

// ---- reading: one commit at a time, so the list and its ledger always match ----
let tip="",loading=null,remote={};
function load(force){return loading=loading||(async()=>{
  try{
    if(!getKey()){showKey(true);return;}
    const sha=(await gh("/git/ref/heads/"+BRANCH)).object.sha;
    if(sha!==tip||force){
      const[l,g,e]=await Promise.all(["list.json","ledger.json","edits.json"].map(n=>file(n,sha)));
      LIST=l;LEDGER=g||{seen:{}};remote=e||{};tip=sha;gotList=true;overlay();areas();
    }
    failed="";showKey(false);if(!UI.open)render();else meta();
  }catch(e){failed=why(e);meta();}
})().finally(()=>{loading=null;});}

// ---- writing: every edit waits in this browser until GitHub has it, so a lost connection loses nothing ----
let ops=ls.get(OPS,[]),flushing=false;
const recorded=(id,e)=>(LEDGER.seen||{})[id]===e.at;
function apply(edits,op){
  const cur=edits[op.id],alive=cur&&!recorded(op.id,cur);
  // once an edit is in the records only its note is kept, so an old date or tick is never sent a second time
  const body=Object.assign({},alive?cur:(cur&&cur.note?{note:cur.note}:{}),op.base,op.patch);
  if(alive&&cur.title)body.title=cur.title;
  body.at=cur&&cur.at>=op.at?new Date(+new Date(cur.at)+1).toISOString():op.at;
  edits[op.id]=body;
}
function overlay(){EDITS=Object.assign({},remote);for(const op of ops)apply(EDITS,op);}
const b64=s=>{let t="";for(const b of new TextEncoder().encode(s))t+=String.fromCharCode(b);return btoa(t);};
const unb64=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,"")),c=>c.charCodeAt(0)));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function flush(){
  if(flushing||!ops.length||!getKey())return;
  flushing=true;saving=1;meta();
  try{
    for(let n=0;ops.length;){
      const f=await gh("/contents/edits.json?ref="+BRANCH),edits=JSON.parse(unb64(f.content)),batch=ops.slice();
      const old=Date.now()-30*864e5;
      for(const[id,e]of Object.entries(edits))if(recorded(id,e)&&+new Date(e.at)<old)delete edits[id];
      for(const op of batch)apply(edits,op);
      try{await gh("/contents/edits.json",{method:"PUT",body:{message:"Page edit",branch:BRANCH,sha:f.sha,content:b64(JSON.stringify(edits,null,1))}});}
      catch(e){if((e.status===409||e.status===422)&&++n<8){await pause(300*n+Math.random()*400);continue;}throw e;} // someone wrote first: read again
      ops=ops.slice(batch.length);ls.set(OPS,ops);remote=edits;overlay();n=0;
      watchUntil=Date.now()+5*6e4;
    }
    failed="";
  }catch(e){failed=(e.status===401||e.status===403||e.status===404?"Not saved. ":"Not saved yet. ")+why(e);}
  finally{flushing=false;saving=0;if(!UI.open)render();else meta();}
}
// the Action holds these too; refusing them here keeps them out of the repo altogether
const SECRET=/\b\d{13,19}\b|\b\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}\b|\b\d{4}[ -]\d{6}[ -]\d{5}\b|\b[A-CEGHJ-PR-TW-Z]{2} ?(?:\d\d ?){3}[A-D]\b|\b\d\d-\d\d-\d\d\b.{0,20}\b\d{8}\b|\bgh[a-z]_\w{20,}|\bgithub_pat_\w{10,}|\bsk-[\w-]{16,}/i;
function looksSecret(t){if(!SECRET.test(t))return false;failed="Not saved: that looks like a card, account or ID number, or a key.";meta();return true;}
function datesWrong(start,due){if(!start||!due||start<=due)return false;failed="Not saved: the start date is after the due date.";meta();return true;}
function put(id,base,patch){ops.push({id,base,patch,at:new Date().toISOString()});ls.set(OPS,ops);overlay();render();flush();}
function save(x,patch){failed="";put(x.id,Object.assign({title:x.title,src:x.src,area:x.area},x.src==="new"?{new:true}:{}),patch);}
$("add").addEventListener("submit",ev=>{
  ev.preventDefault();const t=$("addTitle").value.trim(),start=$("addStart").value||"";if(!t||looksSecret(t)||datesWrong(start,$("addDue").value))return;
  const id="n-"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),area=$("addArea").value;
  ls.set("wc3-area",area);$("addTitle").value="";const due=$("addDue").value||"";$("addDue").value="";$("addStart").value="";failed="";
  put(id,{title:t,src:"new",new:true,area},Object.assign({due,done:false},start?{start}:{}));
});
function areas(){ // the to-do areas come with the list; the first three groups that aren't areas are left out
  const s=$("addArea"),was=s.value||ls.get("wc3-area","");s.textContent="";
  const names=((LIST&&LIST.areas)||[]).filter(a=>!["Important now","Key dates","Calendar"].includes(a));
  names.forEach(a=>s.append(h("option",{value:a},a)));
  s.value=names.includes(was)?was:(names.find(a=>a.startsWith("Home"))||names[0]||"");
}

function meta(){
  const m=$("meta");m.classList.toggle("warn",!!failed);
  if(failed){m.textContent=failed;return;}
  if(!getKey()){m.textContent="Paste your key to see your list";return;}
  if(saving){m.textContent="Saving…";return;}
  if(!gotList){m.textContent="Loading your list…";return;}
  const waiting=Object.keys(EDITS).filter(pending).length;
  const stuck=waiting&&Object.keys(EDITS).some(id=>pending(id)&&Date.now()-new Date(EDITS[id].at)>36*36e5);
  const old=LIST&&LIST.made&&(Date.now()-new Date(LIST.made))>36*36e5;
  m.classList.toggle("warn",!!(old||stuck));
  m.textContent="Synced with your records "+ago(LIST.made)+(waiting?" · "+waiting+" on the way":"");
}

// ---- keep up: every minute while the page is in view, every 6 seconds while an edit is on its way ----
let watchUntil=0,last=0;
setInterval(()=>{
  if(document.hidden||!getKey())return;
  const busy=Date.now()<watchUntil&&Object.keys(EDITS).some(pending);
  if(Date.now()-last<(busy?6e3:6e4))return;
  last=Date.now();if(ops.length)flush();load();
},2000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden){last=Date.now();flush();load();}});
overlay();showKey(!getKey());setFilter(UI.filter);
if(getKey())load().then(flush);
