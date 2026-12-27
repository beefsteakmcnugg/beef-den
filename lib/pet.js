// The virtual pet on the TV stand. It lives in this browser and keeps its own clock: come back tomorrow and it will be hungry.
// It never dies. Ignore it for a week and it moves in with grandma until you say sorry.
const KEY='den-pet',MIN=60e3,HOUR=36e5;
const G={egg:['......OOOO......','....OOWWWWOO....','...OWWWWWWWWO...','..OWWPPWWWWWWO..','..OWWPPWWWPPWO..','.OWWWWWWWWPPWWO.','.OWWWWWWWWWWWWO.','.OWWWWPPWWWWWWO.','.OWWWWPPWWWWWWO.','.OWWWWWWWWWPPWO.','..OWWWWWWWWPPO..','..OWWPPWWWWWWO..','...OWWWWWWWWO...','....OOWWWWOO....','......OOOO......'],
 baby:['................','................','................','................','......OOOO......','....OOWWWWOO....','...OWWWWWWWWO...','..OWWWWWWWWWWO..','..OWOWWWWWWOWO..','..OWOWWWWWWOWO..','..OWWWWPPWWWWO..','..OWWWWWWWWWWO..','...OWWWWWWWWO...','....OOOOOOOO....','................'],
 kid:['................','..O..........O..','..OO........OO..','...OOOOOOOOOO...','.OOWWWWWWWWWWOO.','OPPOWPPWWWWWOPPO','.OOWPPOWWWOWWOO.','..OWWWOWWWOWWO..','..OWOOOOOOOOWO..','..OWOPOPPOPOWO..','..OWOOOOOOOOWO..','...OWWWWWWWWO...','...OWWOOOOWWO...','...OOO....OOO...','................'],
 big:['.OO..........OO.','.OWO........OWO.','..OWOOOOOOOOWO..','.OOWWWWWWWWWWOO.','OPPOWWPPPWWWOPPO','.OOWOWPPPWWOWOO.','..OWOWWPWWWOWO..','.OWWWWWWWWWWWWO.','.OWOOOOOOOOOOWO.','.OWOPPOPPOPPOWO.','.OWOOOOWWOOOOWO.','.OWPPWWWWWWPPWO.','.OWPPPWWWWPPPWO.','..OWWOOOOOOWWO..','..OOOO....OOOO..']};
const fresh=()=>({born:Date.now(),stage:'egg',food:4,fun:4,poop:0,care:0,seen:Date.now(),tick:Date.now(),gone:false});
let P=null;try{P=JSON.parse(localStorage.getItem(KEY))}catch(e){}if(!P||!P.stage)P=null;
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(P))}catch(e){}};
// a baby needs something every half minute or so; a grown one every few hours
const pace=()=>P.stage==='baby'?28e3:P.stage==='kid'?25*MIN:4*HOUR;
function live(){if(!P||P.gone)return;const now=Date.now();if(P.stage==='egg'){P.tick=now;if(now-P.born>12e3){P.stage='baby';P.food=1;P.fun=2;P.tick=now;return 'hatch'}return}
 if(now-P.seen>7*24*HOUR){P.gone=true;save();return 'gone'}
 let n=Math.min(12,Math.floor((now-P.tick)/pace()));if(n<1)return;P.tick=now;while(n--){const r=Math.random();if(r<.42)P.food=Math.max(0,P.food-1);else if(r<.8)P.fun=Math.max(0,P.fun-1);else P.poop=Math.min(3,P.poop+1)}save();return 'need'}
export const petNeeds=()=>{if(!P)return true;live();return P.gone||P.food<2||P.fun<2||P.poop>0};

export function makePet({tone,secret,toast}){
 let el=null,cv,x,msg='',msgT=0,act=null,back=null,timer=0;
 const say=(m,ms=2600)=>{msg=m;msgT=performance.now()+ms};
 const beep=(...n)=>n.forEach((f,i)=>tone(f,i*.09,.08,'square',.04));
 const grow=()=>{P.care++;if(P.stage==='baby'&&P.care>=5){P.stage='kid';P.care=0;act={k:'grow',t:performance.now()};say('IT GREW UP!',4000);beep(523,659,784,1047,784,1047);secret('pet')}else if(P.stage==='kid'&&P.care>=14){P.stage='big';act={k:'grow',t:performance.now()};say('LOOK AT IT NOW!',4000);beep(392,523,659,784,1047,1319)}save()};
 const DO={feed(){if(P.food>=4)return say('IT IS FULL'),beep(220,196);P.food++;act={k:'feed',t:performance.now()};beep(660,660,880);grow()},
  play(){if(P.fun>=4)return say('IT WANTS A NAP'),beep(220,196);P.fun=Math.min(4,P.fun+1);act={k:'play',t:performance.now()};beep(784,988,784,988,1175);grow()},
  clean(){if(!P.poop)return say('ALREADY SPOTLESS'),beep(220,196);P.poop=0;act={k:'clean',t:performance.now()};beep(1175,988,784);grow()}};
 function press(k){if(!P){P=fresh();save();say('AN EGG!');beep(523,784);return}
  if(P.gone){P={...P,gone:false,seen:Date.now(),tick:Date.now(),food:2,fun:1,poop:0};save();say('OK. IT FORGIVES YOU.',4000);beep(523,659,784);return}
  if(P.stage==='egg'){act={k:'wig',t:performance.now()};P.born-=2500;say('IT WIGGLED');beep(440,494);return}
  if(act&&performance.now()-act.t<900)return;DO[k]()}
 const spr=(rows,ox,oy,s,flip)=>rows.forEach((r,j)=>[...r].forEach((c,i)=>{if(c==='.')return;x.fillStyle=c==='O'?'#1c2a14':c==='P'?'#5a7340':'#c9dba0';x.fillRect(ox+(flip?r.length-1-i:i)*s,oy+j*s,s,s)}));
 function draw(){if(!el)return;const now=performance.now(),e=live();if(e==='hatch'){say('HELLO!',3000);beep(784,988,1319);save()}else if(e==='need')beep(988,988);
  x.fillStyle='#aebf86';x.fillRect(0,0,192,192);x.fillStyle='rgba(28,42,20,.05)';for(let i=0;i<192;i+=6){x.fillRect(i,0,1,192);x.fillRect(0,i,192,1)}
  x.fillStyle='#1c2a14';x.font='22px VT323';x.textAlign='center';const t=now/1000;
  if(!P){spr(G.egg,48,40,6);x.fillText('PRESS ANY BUTTON',96,170)}
  else if(P.gone){x.font='20px VT323';['GONE TO LIVE','WITH GRANDMA.','SHE FEEDS ME.','','PRESS TO SAY','SORRY'].forEach((l,i)=>x.fillText(l,96,44+i*24))}
  else{const a=act&&now-act.t<1500?act:null,q=a?(now-a.t)/1500:0,sad=P.stage!=='egg'&&(P.food<1||P.fun<1);
   for(let i=0;i<4;i++){x.fillStyle=i<P.food?'#1c2a14':'rgba(28,42,20,.18)';x.beginPath();x.roundRect(10+i*12,9,9,12,3);x.fill();x.fillStyle=i<P.fun?'#1c2a14':'rgba(28,42,20,.18)';const hx=140+i*12;x.fillRect(hx,11,4,6);x.fillRect(hx+5,11,4,6);x.fillRect(hx+1,15,7,4);x.fillRect(hx+3,19,3,2)}
   let oy=52,ox=48+Math.sin(t*.8)*20,flip=Math.cos(t*.8)<0;if(P.stage==='egg'){ox=48+(a?Math.sin(now*.05)*5:0);flip=false}else oy-=Math.floor(t*2.4)%2*6;if(sad){ox=48;oy=58}
   if(a&&a.k==='play'){oy-=Math.abs(Math.sin(q*12))*22;flip=Math.floor(q*8)%2}if(!(a&&a.k==='grow'&&Math.floor(q*14)%2))spr(G[P.stage],Math.round(ox/6)*6,Math.round(oy/6)*6,6,flip);
   x.fillStyle='#1c2a14';if(a&&a.k==='feed'&&q<.7){x.fillRect(22,96+q*30,24-q*20,10);x.fillRect(28,90+q*30,12-q*8,22)}if(a&&a.k==='clean')x.fillRect(q*200,40,8,120);
   for(let i=0;i<P.poop;i++){const px=20+i*62;x.fillRect(px+6,142,6,4);x.fillRect(px+3,146,12,5);x.fillRect(px,151,18,6)}
   x.font='22px VT323';const need=P.stage==='egg'?'IT NEEDS A MINUTE':P.poop?'UH OH.':P.food<2?'HUNGRY!':P.fun<2?'BORED!':'';x.fillText(now<msgT?msg:need,96,182)}
  timer=requestAnimationFrame(draw)}
 function close(){if(!el)return;cancelAnimationFrame(timer);if(P&&!P.gone){P.seen=Date.now();save()}el.remove();el=null;removeEventListener('keydown',keys,true);back?.focus?.({preventScroll:true})}
 const keys=e=>{if(!el)return;if(e.key==='Escape'){close();e.stopImmediatePropagation();e.preventDefault()}else if('123'.includes(e.key)&&e.key.length===1)press(['feed','play','clean'][+e.key-1])
  else if(e.key==='Tab'){const q=[...el.querySelectorAll('button')],i=q.indexOf(document.activeElement);q[(i+(e.shiftKey?q.length-1:1))%q.length].focus();e.preventDefault()}};
 return {open(){if(el)return;back=document.activeElement;el=document.createElement('div');el.className='toybox';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Virtual pet');
   el.innerHTML='<div class="egg"><div class="brand">BEEFLING</div><canvas width="192" height="192" aria-label="The pet\'s screen"></canvas><div class="bt"><button data-k="feed">Feed</button><button data-k="play">Play</button><button data-k="clean">Clean</button></div></div><button class="shut" type="button">Put it down</button>';
   document.body.appendChild(el);cv=el.querySelector('canvas');x=cv.getContext('2d');el.addEventListener('click',e=>{const k=e.target.dataset?.k;if(k)press(k);else if(e.target===el||e.target.classList.contains('shut'))close()});addEventListener('keydown',keys,true);el.querySelector('button').focus({preventScroll:true});draw()},close}}
