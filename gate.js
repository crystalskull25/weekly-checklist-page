// One-off test: can a page on GitHub Pages read one file from the private repo with a pasted key?
const REPO="crystalskull25/00-brain",FILE="areas/README.md",KEY="wcl-key";
const $=id=>document.getElementById(id),say=t=>{$("out").textContent=t;};
const read=()=>{try{return localStorage.getItem(KEY)||"";}catch(e){return"";}};
const get=(url,key)=>fetch("https://api.github.com/repos/"+url,{cache:"no-store",headers:Object.assign({Accept:"application/vnd.github.raw+json"},key?{Authorization:"Bearer "+key}:{})});
if(read())say("A key is saved on this device. Press Test the key to use it.");
$("f").addEventListener("submit",async ev=>{
  ev.preventDefault();
  const typed=$("k").value.trim(),key=typed||read();
  if(!key){say("Paste your key first.");return;}
  say("Testing…");
  try{
    const open=await get(REPO+"/contents/"+FILE,"");          // without a key it must be refused
    const r=await get(REPO+"/contents/"+FILE,key);
    if(!r.ok){
      say("✗ Failed (GitHub said "+r.status+"). "+(r.status===401?"The key is wrong or has expired.":r.status===404||r.status===403?"The key can't see the repo: check it was given 00-brain and Contents.":"Try again in a minute."));
      return;
    }
    const text=await r.text();
    if(typed){try{localStorage.setItem(KEY,typed);}catch(e){}}
    $("k").value="";
    say("✓ It works: read "+text.length.toLocaleString("en-GB")+" characters of "+FILE+" from the private repo.\n"
      +(open.status===404?"✓ Without the key, GitHub refuses the same file.":"! Without the key GitHub answered "+open.status+", expected 404.")
      +(read()?"\nThe key is saved on this device for the checklist page.":"\nThis browser would not save the key."));
  }catch(e){say("✗ Failed: the browser could not reach GitHub ("+e.message+").");}
});
$("forget").addEventListener("click",()=>{try{localStorage.removeItem(KEY);}catch(e){}$("k").value="";say("Key forgotten on this device.");});
