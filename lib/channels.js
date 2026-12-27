// What's on TV once the lost remote turns up. Each channel draws one 640x480 frame: (x, w, h, t = seconds on this channel)
const nug=new Image();nug.src='./nugget-shooter/nugget.webp';
const txt=(x,s,px,py,font,fill,al='center')=>{x.font=font;x.textAlign=al;x.fillStyle=fill;x.fillText(s,px,py)};
const crawl=(x,s,t,y,w)=>{x.font='30px VT323';x.textAlign='left';const m=x.measureText(s).width+60,o=(t*70)%m;for(let a=-o;a<w;a+=m)x.fillText(s,a,y)};

function weather(x,w,h,t){const p=Math.floor(t/7)%3;const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#1a2f8a');g.addColorStop(1,'#0a1240');x.fillStyle=g;x.fillRect(0,0,w,h);
 x.fillStyle='#e0862a';x.fillRect(0,36,w,52);txt(x,['LOCAL FORECAST','EXTENDED OUTLOOK','THE CARPET REPORT'][p],28,73,'36px Bungee','#fff','left');txt(x,'4:20 PM',w-24,72,'34px VT323','#ffe66b','right');
 if(p===0){[['BEDROOM','68°','PARTLY MESSY'],['HALLWAY','66°','CHANCE OF MOM'],['UNDER BED','51°','DENSE SOCKS'],['KITCHEN','72°','SMELLS GOOD']].forEach(([a,b,c],i)=>{const y=142+i*62;txt(x,a,40,y,'36px VT323','#cfe0ff','left');txt(x,b,330,y,'44px VT323','#ffe66b','left');txt(x,c,420,y,'32px VT323','#fff','left');x.fillStyle='rgba(255,255,255,.16)';x.fillRect(32,y+16,w-64,2)})}
 else if(p===1){[['SAT','CARTOONS','#ffd23f'],['SUN','HOMEWORK','#8fa3c8'],['MON','CANCELLED','#ff7a7a']].forEach(([d,s,c],i)=>{const cx=120+i*200;x.fillStyle='rgba(255,255,255,.1)';x.fillRect(cx-88,112,176,260);txt(x,d,cx,152,'36px Bungee','#fff');
   if(i===0){x.fillStyle=c;x.beginPath();x.arc(cx,232,38,0,7);x.fill();x.strokeStyle=c;x.lineWidth=6;for(let k=0;k<8;k++){const a=k*.785+t*.5;x.beginPath();x.moveTo(cx+Math.cos(a)*48,232+Math.sin(a)*48);x.lineTo(cx+Math.cos(a)*62,232+Math.sin(a)*62);x.stroke()}}
   else{x.fillStyle=c;for(const [a,b,r] of [[-26,8,24],[0,-8,32],[28,8,24]]){x.beginPath();x.arc(cx+a,226+b,r,0,7);x.fill()}if(i===1){x.fillStyle='#6fc0ff';for(let k=0;k<6;k++)x.fillRect(cx-40+k*16,258+((t*60+k*23)%46),4,12)}else{x.fillStyle='#ffe66b';if(Math.floor(t*2)%5<2){x.beginPath();x.moveTo(cx+4,250);x.lineTo(cx-14,286);x.lineTo(cx,284);x.lineTo(cx-10,316);x.lineTo(cx+18,276);x.lineTo(cx+4,278);x.fill()}}}
   txt(x,s,cx,352,'30px VT323','#fff')})}
 else{x.fillStyle='#24427a';x.fillRect(40,110,w-80,262);[[120,300,70,'SOCKS'],[300,220,96,'CRUMBS'],[500,310,60,'LEGO!']].forEach(([a,b,r,l],i)=>{const q=r+Math.sin(t*1.6+i)*6;for(const [k,c] of [[1,'#3fae4a'],[.68,'#f2c21b'],[.38,'#e23a2a']]){x.fillStyle=c;x.beginPath();x.ellipse(a,b,q*k,q*k*.66,.3,0,7);x.fill()}txt(x,l,a,b+8,'28px VT323','#fff')})}
 x.fillStyle='#0a0f2e';x.fillRect(0,h-76,w,40);x.fillStyle='#fff';crawl(x,'SOCK ADVISORY UNTIL FURTHER NOTICE   ***   VISIBILITY UNDER THE BED: ZERO   ***   MOM FRONT ARRIVING BY DINNER   ***',t,h-46,w)}

function infomercial(x,w,h,t){const c=t%16;const g=x.createRadialGradient(w/2,220,20,w/2,220,420);g.addColorStop(0,'#ffe66b');g.addColorStop(1,'#d8382b');x.fillStyle=g;x.fillRect(0,0,w,h);
 x.save();x.translate(w/2,230);x.rotate(t*.1);x.fillStyle='rgba(255,255,255,.2)';for(let i=0;i<14;i++){x.rotate(Math.PI/7);x.beginPath();x.moveTo(0,0);x.lineTo(-40,-520);x.lineTo(40,-520);x.fill()}x.restore();
 x.save();x.translate(w/2-120,236+Math.sin(t*3)*6);x.rotate(-.5+Math.sin(t*2.2)*.22);x.fillStyle='#8a5a2a';x.beginPath();x.roundRect(-13,20,26,150,12);x.fill();x.fillStyle='#c9ced6';x.fillRect(-5,-22,10,48);x.beginPath();x.roundRect(-48,-116,96,98,12);x.fill();x.fillStyle='#8a919c';for(let i=0;i<4;i++)x.fillRect(-32+i*19,-100,8,64);x.restore();
 x.lineJoin='round';x.strokeStyle='#14121a';x.lineWidth=10;x.textAlign='center';
 const line=(s,y,z,f)=>{x.font=z+'px Bungee';x.strokeText(s,w/2+(y>90&&y<330?130:0),y);x.fillStyle=f;x.fillText(s,w/2+(y>90&&y<330?130:0),y)};
 line('THE SPATULATOR 3000',74,40,'#fff');
 if(c<5){line('IT FLIPS!',170,44,'#ffe66b');if(c>1.5)line('IT FLOPS!',230,44,'#fff');if(c>3)line("IT'S A SPATULA!",290,30,'#2ee6ff')}
 else if(c<10){line('BUT WAIT!',180,42,'#fff');if(c>6.5)line('ORDER NOW,',236,34,'#ffe66b');if(c>7.5)line('GET ONE!',290,42,'#2ee6ff')}
 else{line('ONLY',160,36,'#fff');line('$19.95',240,64,Math.floor(t*3)%2?'#ffe66b':'#fff');line('or 4 easy naps',292,26,'#fff')}
 x.fillStyle='#14121a';x.fillRect(0,h-124,w,92);txt(x,'CALL 1-800-555-0142',w/2,h-82,'40px VT323','#ffe66b');txt(x,'batteries not included. spatula sold separately. do not flip people.',w/2,h-48,'22px VT323','#fff')}

function toonz(x,w,h,t){const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#5ec8ff');g.addColorStop(1,'#d9f4ff');x.fillStyle=g;x.fillRect(0,0,w,h);
 const hill=(c,sp,y,a,f)=>{x.fillStyle=c;x.beginPath();x.moveTo(0,h);for(let i=0;i<=w;i+=16)x.lineTo(i,y+Math.sin((i+t*sp)*f)*a);x.lineTo(w,h);x.fill()};
 x.fillStyle='#fff';for(let i=0;i<4;i++){const cx=((i*210-t*14)%840+840)%840-90;for(const [a,b,r] of [[0,0,24],[26,-10,30],[56,0,24]]){x.beginPath();x.arc(cx+a,90+i%2*34+b,r,0,7);x.fill()}}
 hill('#8fd16a',30,300,26,.009);hill('#5fae3a',70,340,14,.014);x.fillStyle='#c98a4a';x.fillRect(0,372,w,h);x.fillStyle='#a86a30';for(let i=0;i<9;i++){const px=((i*90-t*260)%810+810)%810-60;x.fillRect(px,392+i%3*14,46,6)}
 // the chase: a nugget, a very determined fork, and a rolling pin that comes round now and then
 const swap=Math.floor(t/9)%2,hop=Math.abs(Math.sin(t*7)),dx=Math.sin(t*.8)*26,dir=swap?-1:1;
 x.save();if(swap){x.translate(w,0);x.scale(-1,1)}
 const nx=430+dx,ny=374-hop*46;if(nug.complete&&nug.naturalWidth){const nh=150,nw=nh*nug.naturalWidth/nug.naturalHeight;x.save();x.translate(nx,ny);x.rotate(Math.sin(t*7)*.1);x.scale(1+.08*(1-hop),1-.08*(1-hop));x.drawImage(nug,-nw/2,-nh,nw,nh);x.restore()}
 const fx=170+Math.sin(t*1.3)*34,fy=374-Math.abs(Math.sin(t*6+1))*22;x.save();x.translate(fx,fy);x.rotate(.35+Math.sin(t*6)*.08);x.strokeStyle='#14121a';x.lineWidth=5;x.fillStyle='#d3d9e2';x.beginPath();x.roundRect(-11,-92,22,92,10);x.fill();x.stroke();x.beginPath();x.roundRect(-40,-136,80,56,20);x.fill();x.stroke();for(let i=0;i<4;i++){x.beginPath();x.roundRect(-40+i*23,-186,11,60,5);x.fill();x.stroke()}
 x.fillStyle='#fff';for(const e of [-15,15]){x.beginPath();x.arc(e,-110,12,0,7);x.fill();x.stroke()}x.fillStyle='#14121a';for(const e of [-11,19]){x.beginPath();x.arc(e,-108,5,0,7);x.fill()}x.lineWidth=6;x.beginPath();x.moveTo(-28,-130);x.lineTo(-6,-122);x.moveTo(28,-130);x.lineTo(6,-122);x.stroke();x.restore();
 x.fillStyle='rgba(255,255,255,.85)';for(let i=0;i<3;i++){const q=(t*3+i*.33)%1;x.globalAlpha=1-q;x.beginPath();x.arc(nx-60-q*70,366-q*16,8+q*14,0,7);x.fill()}x.globalAlpha=1;x.restore();
 x.lineJoin='round';x.strokeStyle='#14121a';x.lineWidth=9;x.textAlign='center';if(t%9<2.4){x.font='54px Bungee';x.strokeText('NUGGET & FORK',w/2,236);x.fillStyle='#ffd23f';x.fillText('NUGGET & FORK',w/2,236);txt(x,['"Dinner Guest"','"Fork in the Road"','"Tine After Tine"'][Math.floor(t/9)%3],w/2,276,'34px VT323','#14121a')}
 else if(t%9>7.6){x.font='60px Bungee';x.strokeText('BONK!',w/2,220);x.fillStyle='#ff3f8f';x.fillText('BONK!',w/2,220)}
 txt(x,'TOONZ',w-30,h-40,'30px Bungee','rgba(20,18,26,.55)','right')}

// the couch finals: two paddles that never miss by much
const P={x:320,y:200,vx:190,vy:120,a:200,b:200,sa:0,sb:0,last:0,cheer:0};
function pong(x,w,h,t){let dt=Math.min(.05,Math.max(0,t-P.last));if(t<P.last)dt=0;P.last=t;P.x+=P.vx*dt;P.y+=P.vy*dt;if(P.y<92||P.y>388){P.vy*=-1;P.y=Math.max(92,Math.min(388,P.y))}
 const go=(p,k)=>{const d=P.y+Math.sin(t*k)*30-p;return p+Math.max(-150*dt,Math.min(150*dt,d))};P.a=go(P.a,1.7);P.b=go(P.b,2.3);
 if(P.x<54&&P.vx<0){if(Math.abs(P.y-P.a)<44){P.vx=Math.min(420,-P.vx*1.06);P.vy+=(P.y-P.a)*3}else if(P.x<16){P.sb++;P.cheer=2;P.x=320;P.y=230;P.vx=190;P.vy=130}}
 if(P.x>w-54&&P.vx>0){if(Math.abs(P.y-P.b)<44){P.vx=-Math.min(420,P.vx*1.06);P.vy+=(P.y-P.b)*3}else if(P.x>w-16){P.sa++;P.cheer=2;P.x=320;P.y=230;P.vx=-190;P.vy=-130}}P.vy=Math.max(-260,Math.min(260,P.vy));P.cheer-=dt;
 x.fillStyle='#08180c';x.fillRect(0,0,w,h);x.fillStyle='#7dff9a';for(let y=88;y<396;y+=22)x.fillRect(w/2-2,y,4,12);x.fillRect(0,82,w,3);x.fillRect(0,396,w,3);x.fillRect(34,P.a-40,12,80);x.fillRect(w-46,P.b-40,12,80);x.fillRect(P.x-7,P.y-7,14,14);
 txt(x,'LEFT COUCH '+P.sa%10,40,62,'38px VT323','#7dff9a','left');txt(x,P.sb%10+' RIGHT COUCH',w-40,62,'38px VT323','#7dff9a','right');if(P.cheer>0)txt(x,'THE CROWD (jake) GOES WILD',w/2,250,'40px VT323','#fff');
 x.fillStyle='#7dff9a';crawl(x,'LIVE FROM THE BASEMENT   -   GAME 4,206 OF THE BEST-OF-9,999 SERIES   -   LOSER MOWS THE LAWN   -',t,h-38,w)}

// channel 64: scrambled. If you squint, somebody is telling you where to look next
const nz=document.createElement('canvas');nz.width=160;nz.height=120;const nx=nz.getContext('2d'),im=nx.createImageData(160,120);
function scrambled(x,w,h,t){const a=im.data;for(let i=0;i<a.length;i+=4){const v=Math.random()*150|0;a[i]=v;a[i+1]=v;a[i+2]=v*1.15;a[i+3]=255}nx.putImageData(im,0,0);x.imageSmoothingEnabled=false;x.drawImage(nz,0,0,w,h);x.imageSmoothingEnabled=true;
 const c=t%12,m=c<3?['DO NOT','TAPE OVER']:c<7?['KILL THE','LIGHTS']:c<10?['LOOK','BEHIND YOU']:null;if(m){x.save();for(const [o,k] of [[-7,'rgba(255,60,120,.75)'],[7,'rgba(46,230,255,.75)'],[0,'rgba(255,255,255,.95)']]){x.textAlign='center';x.font='86px "Permanent Marker"';x.fillStyle=k;m.forEach((l,i)=>x.fillText(l,w/2+o+Math.sin(t*9+i)*3,210+i*100))}x.restore()}
 const b=(t*120)%(h+80)-60;x.fillStyle='rgba(255,255,255,.12)';x.fillRect(0,b,w,46);txt(x,'CH 64',40,60,'44px VT323','#7dff9a','left')}

export const CHANNELS=[{n:4,name:'Local weather',draw:weather,c:0x7a9cff},{n:7,name:'Paid programming',draw:infomercial,c:0xffb04a},{n:12,name:'Toonz',draw:toonz,c:0x9fe0ff},{n:22,name:'Couch sports',draw:pong,c:0x7dff9a},{n:64,name:'???',draw:scrambled,c:0xbfcaff}];
export function osd(x,c,t){if(t<2.6&&c.n!==64)txt(x,'CH '+c.n,40,64,'48px VT323','#7dff9a','left')}
