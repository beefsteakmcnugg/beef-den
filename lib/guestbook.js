// The guest wall: sticky notes from visitors on the wall by the desk. Notes wait in the owner's own Google Sheet until a box is
// ticked there; only ticked ones ever come back. GUEST_URL is that sheet's web address (guest notes are off while it is empty).
export const GUEST_URL='https://script.google.com/macros/s/AKfycbzNC775fh9yaBCbiicg1_SRY7GDUQWuN-tIIcTn0_Cx_qTAdjsLNlgOet2qJ8Vviljg/exec';
const COLORS=['#ffe66b','#ff9ec4','#8fe3ff','#b4f08a','#ffb870'],NAMES=['Yellow','Pink','Blue','Green','Orange'],MAX=120,INK='#1d1a2b';
const COLS=5,ROWS=4,N=COLS*ROWS,CELL=256,SEG=8,SIZE=.142;
const store={get(k){try{return JSON.parse(localStorage.getItem(k))||[]}catch{return[]}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const HOUSE={i:'house',n:'management',t:'House rules: be nice. Mom reads these.',c:0};

export function guestbook({THREE,add,std,ctex,fit,clickable,tone,toast,RW,url=GUEST_URL}){
 if(!url)return null;
 const $=(e,s)=>e.querySelector(s),clean=a=>(Array.isArray(a)?a:[]).filter(n=>n&&typeof n.t==='string'&&n.t).map(n=>({i:String(n.i),t:n.t.slice(0,300),n:String(n.n||'Anonymous').slice(0,60),c:(n.c|0)%COLORS.length,d:+n.d||0}));
 let wall=clean(store.get('guest-wall')),mine=store.get('guest-mine').filter(n=>Date.now()-n.d<45*864e5);
 const all=()=>[...mine.map(n=>({...n,wait:true})),...wall,HOUSE];

 /* ---------- in the room ---------- */
 // seeded, so every note keeps its tilt; the middle spots fill first
 let s=77;const r=()=>((s=s*16807%2147483647)/2147483647);
 const G=new THREE.Group();G.position.set(-RW,1.55,2.04);G.rotation.y=Math.PI/2;
 const spots=[];for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++)spots.push({x:(x-(COLS-1)/2)*.166+(r()-.5)*.02,y:.2-y*.17+(r()-.5)*.022,a:(r()-.5)*.24,lift:.012+r()*.014});
 spots.sort((a,b)=>Math.hypot(a.x,(a.y-.06)*1.1)-Math.hypot(b.x,(b.y-.06)*1.1));
 const can=document.createElement('canvas');can.width=COLS*CELL;can.height=ROWS*CELL;const X=can.getContext('2d'),tex=new THREE.CanvasTexture(can);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
 const words=(x,t,w)=>{const L=[];let l='';for(let q of t.split(' ')){while(x.measureText(q).width>w){let k=q.length;while(k>1&&x.measureText(q.slice(0,k)).width>w)k--;if(l){L.push(l);l=''}L.push(q.slice(0,k));q=q.slice(k)}if(l&&x.measureText(l+' '+q).width>w){L.push(l);l=q}else l=l?l+' '+q:q}if(l)L.push(l);return L};
 function drawNote(k,n){const x=X,S=CELL,ox=(k%COLS)*S,oy=Math.floor(k/COLS)*S;x.save();x.translate(ox,oy);x.beginPath();x.rect(0,0,S,S);x.clip();x.fillStyle=COLORS[n.c];x.fillRect(0,0,S,S);
  const g=x.createLinearGradient(0,0,0,S);g.addColorStop(0,'rgba(0,0,0,.1)');g.addColorStop(.2,'rgba(0,0,0,0)');g.addColorStop(.75,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(255,255,255,.28)');x.fillStyle=g;x.fillRect(0,0,S,S);
  x.fillStyle=INK;x.textAlign='left';let f=42,L;do{x.font=f+'px "Permanent Marker"';L=words(x,n.t,S-36);f-=2}while(L.length*(f+2)*1.12>S-76&&f>13);f+=2;L.forEach((l,i)=>x.fillText(l,18,20+f+i*f*1.12));
  x.textAlign='right';x.globalAlpha=.75;x.font='24px "Permanent Marker"';const nm='- '+n.n;fit(x,nm,S-36,12);x.fillText(nm,S-18,S-18);x.restore()}
 // every note is one little sheet stuck down at the top and curling off the wall at the bottom, all in one mesh
 const V=(SEG+1)*2,pos=new Float32Array(N*V*3),uv=new Float32Array(N*V*2),ix=[],sp=new Float32Array(N*12),su=new Float32Array(N*8),si=[];
 spots.forEach((o,k)=>{const c=Math.cos(o.a),q=Math.sin(o.a),cx=k%COLS,cy=Math.floor(k/COLS),h=SIZE/2;
  for(let j=0;j<=SEG;j++)for(let e=0;e<2;e++){const v=j/SEG,lx=(e-.5)*SIZE,ly=h-v*SIZE,i=k*V+j*2+e;pos.set([o.x+lx*c-ly*q,o.y+lx*q+ly*c,.0025+o.lift*v**2.6],i*3);uv.set([(cx+.006+e*.988)/COLS,1-(cy+.006+v*.988)/ROWS],i*2);if(j<SEG&&!e)ix.push(i,i+2,i+1,i+1,i+2,i+3)}
  const w=h*1.16,b=k*4;[[-w,w],[w,w],[-w,-w],[w,-w]].forEach(([lx,ly],e)=>{sp.set([o.x+.005+lx*c-ly*q,o.y-.009+lx*q+ly*c,.0012],(b+e)*3);su.set([e%2,e<2?1:0],(b+e)*2)});si.push(b,b+2,b+1,b+1,b+2,b+3)});
 const geo=(p,u,i)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('uv',new THREE.BufferAttribute(u,2));g.setIndex(i);g.computeVertexNormals();return g};
 const lit=o=>std({roughness:.86,emissive:0xffffff,emissiveIntensity:.2,...o,emissiveMap:o.map}),put=(g,m,p=[0,0,0],a=[0,0,0])=>{const o=add(g,m,p,a,{parent:G,cast:false});o.userData.noCollide=true;return o};
 const shT=ctex(64,64,(x,w,h)=>{x.clearRect(0,0,w,h);x.filter='blur(5px)';x.fillStyle='rgba(0,0,0,.62)';x.fillRect(11,11,w-22,h-22)});
 const shM=new THREE.MeshBasicMaterial({map:shT,transparent:true,depthWrite:false}),shade=put(geo(sp,su,si),shM),notes=put(geo(pos,uv,ix),lit({map:tex,side:THREE.DoubleSide}));
 function redraw(){const L=all().slice(0,N);L.forEach((n,k)=>drawNote(k,n));tex.needsUpdate=true;notes.geometry.setDrawRange(0,L.length*SEG*6);shade.geometry.setDrawRange(0,L.length*6)}
 // the sign: a strip of torn paper, taped up
 const tape=ctex(64,24,(x,w,h)=>{x.fillStyle='#d9cfa6';x.fillRect(0,0,w,h);x.fillStyle='rgba(255,255,255,.35)';x.fillRect(0,0,w,5)});
 const sign=ctex(1024,232,(x,w,h)=>{x.fillStyle='#f6efdc';x.fillRect(0,0,w,h);x.fillStyle='rgba(60,110,200,.22)';for(let y=46;y<h;y+=46)x.fillRect(0,y,w,3);x.textAlign='center';x.fillStyle='#d8382b';x.font='136px "Permanent Marker"';fit(x,'SIGN THE WALL',w-90);x.fillText('SIGN THE WALL',w/2,150);x.fillStyle='#20306a';x.font='40px "Permanent Marker"';x.fillText('read a few, leave your own',w/2,206)});
 put(new THREE.PlaneGeometry(.62,.1405),lit({map:sign}),[0,.385,.003],[0,0,.022]);
 {const m=std({map:tape,roughness:.5,transparent:true,opacity:.85});for(const e of[-1,1])put(new THREE.PlaneGeometry(.075,.028),m,[e*.3,.385+e*.0066+.052,.0042],[0,0,e*.7])}
 // a pad of blank notes under the others, with a marker resting on its nail
 {const y=-.475,edge=std({color:0xe8c93f,roughness:.9}),top=ctex(256,256,(x,w,h)=>{x.fillStyle=COLORS[0];x.fillRect(0,0,w,h);x.fillStyle='rgba(0,0,0,.08)';x.fillRect(0,0,w,34);x.fillStyle=INK;x.textAlign='center';x.font='60px "Permanent Marker"';['your','note','here'].forEach((l,i)=>x.fillText(l,w/2,92+i*60))}),face=lit({map:top});
  put(new THREE.BoxGeometry(.12,.12,.022),[edge,edge,edge,edge,face,edge],[-.05,y,.0112],[0,0,-.04]).castShadow=true;
  const M=new THREE.Group();M.position.set(.075,y,.012);M.rotation.z=.16;G.add(M);const cy=(a,b,h,c,yy)=>{const o=add(new THREE.CylinderGeometry(a,b,h,18),std({color:c,roughness:.45}),[0,yy,0],[0,0,0],{parent:M});o.userData.noCollide=true};cy(.0078,.0078,.078,0xf4f1ea,-.012);cy(.0088,.0088,.036,0xd8382b,.045);cy(.0045,.0045,.014,0xd8382b,.067)
  ;put(new THREE.TorusGeometry(.009,.0016,8,20),std({color:0xb9bcc4,metalness:1,roughness:.35}),[.0655,y+.073,.01])}
 // one big invisible sheet, so a finger doesn't have to hit a note exactly
 put(new THREE.PlaneGeometry(.88,1.04),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,colorWrite:false}),[0,-.05,.03]);
 clickable(G,'Guest wall: read the notes, leave your own',open);
 redraw();

 /* ---------- the sheet ---------- */
 let busy=null;
 function load(){return busy||=fetch(url,{credentials:'omit'}).then(q=>q.json()).then(j=>{if(!j||!j.ok)throw 0;wall=clean(j.notes);store.set('guest-wall',wall);const up=new Set(wall.map(n=>n.i)),was=mine.length;mine=mine.filter(n=>!up.has(n.i));store.set('guest-mine',mine);redraw();list();if(mine.length<was)toast('Your note is up on the guest wall');return true}).catch(()=>false).finally(()=>{busy=null})}
 const WHY={link:'No links on the wall, please.',empty:'Write something first.',busy:'The wall is busy right now. Your note is still here; try again in a while.'};
 async function send(q){const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),2e4);
  // sent as plain text, because Google doesn't answer the extra question a browser asks before sending JSON
  try{const j=await(await fetch(url,{method:'POST',credentials:'omit',headers:{'content-type':'text/plain;charset=utf-8'},body:JSON.stringify(q),signal:ctl.signal})).json();return j&&j.ok?{id:String(j.id)}:{why:WHY[j&&j.why]||WHY.busy}}catch{return{why:'That didn’t go through. Your note is still here; check your connection and try again.'}}finally{clearTimeout(t)}}

 /* ---------- up close ---------- */
 let el=null,back=null,draft={t:'',n:'',c:0};
 const day=d=>d?new Date(d).toLocaleDateString(undefined,{month:'short',day:'numeric'}):'';
 function list(){if(!el)return;const u=$(el,'ul');u.textContent='';all().forEach((n,k)=>{const li=document.createElement('li');li.style.setProperty('--c',COLORS[n.c]);li.style.setProperty('--r',((k*37)%7-3)*.55+'deg');const p=document.createElement('p'),f=document.createElement('footer'),b=document.createElement('b'),m=document.createElement('small');p.textContent=n.t;b.textContent=n.n;m.textContent=n.wait?'waiting for the OK':day(n.d);f.append(b,m);li.append(p,f);u.append(li)})}
 function close(){if(!el)return;removeEventListener('keydown',keys,true);el.remove();el=null;back?.focus?.({preventScroll:true})}
 function keys(e){if(e.key==='Escape'){close();e.preventDefault();e.stopImmediatePropagation()}else if(e.key==='Tab'){const q=[...el.querySelectorAll('textarea,input:not([tabindex="-1"]),button,ul')].filter(b=>!b.disabled&&b.offsetParent&&(b.type!=='radio'||b.checked)),a=document.activeElement;if(e.shiftKey?a===q[0]:a===q[q.length-1]){q[e.shiftKey?q.length-1:0].focus();e.preventDefault()}}}
 function open(){if(el)return;back=document.activeElement;el=document.createElement('div');el.className='toybox guest';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Guest wall');
  el.innerHTML='<div class="gw"><button class="x" type="button" aria-label="Back to the room">&times;</button><form novalidate><h2>Sign the wall</h2><div class="pad"><label class="vh" for="gbT">Your note</label><textarea id="gbT" maxlength="'+MAX+'" placeholder="Write something nice"></textarea><span class="ct" aria-hidden="true"></span></div><fieldset><legend class="vh">Paper color</legend>'+NAMES.map((n,i)=>'<label style="--c:'+COLORS[i]+'"><input type="radio" name="gbC" value="'+i+'"><span class="vh">'+n+'</span></label>').join('')+'</fieldset><label class="nm" for="gbN">Name or nickname<input id="gbN" maxlength="20" autocomplete="off" placeholder="Anonymous"></label><input class="site" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="go" type="submit">Stick it up</button><p class="msg" role="status">Notes get checked before they go up, and anyone can read them.</p></form><ul tabindex="0" aria-label="Notes on the wall"></ul></div>';
  const T=$(el,'textarea'),nm=$(el,'#gbN'),msg=$(el,'.msg'),go=$(el,'.go'),paint=()=>{$(el,'.pad').style.setProperty('--c',COLORS[draft.c]);$(el,'.ct').textContent=MAX-T.value.length};
  T.value=draft.t;nm.value=draft.n;el.querySelectorAll('[type=radio]').forEach(q=>{q.checked=+q.value===draft.c;q.onchange=()=>{draft.c=+q.value;paint()}});
  T.oninput=()=>{T.value=T.value.replace(/\n/g,' ');draft.t=T.value;paint()};nm.oninput=()=>{draft.n=nm.value};T.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$(el,'form').requestSubmit()}};paint();list();
  const say=(t,bad)=>{msg.textContent=t;msg.classList.toggle('bad',!!bad)};
  $(el,'form').onsubmit=async e=>{e.preventDefault();if(go.disabled)return;const t=T.value.replace(/\s+/g,' ').trim();if(t.length<2){say(WHY.empty,1);T.focus();return}
   go.disabled=true;go.textContent='Sticking…';say('');const at=el,q={t,n:nm.value.trim(),c:draft.c,site:$(el,'.site').value},a=await send(q);
   if(a.why){if(el===at){go.disabled=false;go.textContent='Stick it up';say(a.why,1)}else toast(a.why);return}
   if(!mine.concat(wall).some(n=>n.i===a.id)){mine.unshift({i:a.id,t,n:q.n||'Anonymous',c:q.c,d:Date.now()});mine=mine.slice(0,10);store.set('guest-mine',mine)}draft.t='';redraw();
   tone(520,0,.05,'triangle',.06);tone(780,.06,.09,'triangle',.05);if(el===at){T.value='';paint();list();$(el,'ul').scrollTop=0;go.disabled=false;go.textContent='Stick it up';say('It’s up on your wall. Everyone else sees it once it’s been checked.')}else toast('Your note is up. Everyone else sees it once it’s been checked.')};
  el.addEventListener('keydown',e=>e.stopPropagation());$(el,'.x').onclick=close;el.addEventListener('click',e=>{if(e.target===el)close()});
  document.body.appendChild(el);addEventListener('keydown',keys,true);if(matchMedia('(pointer:coarse)').matches)$(el,'.x').focus({preventScroll:true});else T.focus({preventScroll:true});tone(300,0,.05,'triangle',.05);load()}
 return{group:G,open,load,count:()=>wall.length};
}
