// The bedroom posters. Each draws one print: (x, w, h, fit). Every brand, band and event on them is made up.
const rnd=s=>()=>((s=s*16807%2147483647)/2147483647);
const rough=(x,w,h,r,n,c)=>{x.save();x.fillStyle=c;for(let i=0;i<n;i++)x.fillRect(r()*w,r()*h,1+r()*2,1+r()*2);x.restore()};
const creases=(x,w,h)=>{x.save();for(const [a,b,c,d] of [[w/2,0,w/2,h],[0,h/2,w,h/2]]){x.strokeStyle='rgba(255,255,255,.2)';x.lineWidth=1.5;x.beginPath();x.moveTo(a,b);x.lineTo(c,d);x.stroke();x.strokeStyle='rgba(0,0,0,.16)';x.beginPath();x.moveTo(a+1.5,b+1.5);x.lineTo(c+1.5,d+1.5);x.stroke()}x.restore()};
// halftone dots inside whatever is clipped: big at y0, gone at y1
const dots=(x,x0,x1,y0,y1,c,s=9)=>{x.fillStyle=c;const n=Math.abs(y1-y0),d=Math.sign(y1-y0);for(let i=0,k=0;i<n;i+=s*.7,k++){const q=(1-i/n)*s*.62;for(let a=x0+(k%2)*s*.5;a<x1;a+=s){x.beginPath();x.arc(a,y0+d*i,q,0,7);x.fill()}}};

// a two-ink silkscreen for a skate contest in an empty pool
export function skate(x,w,h,fit){const r=rnd(5),S=w/420;x.save();x.scale(S,S);const H=h/S;
 x.fillStyle='#f3e3c1';x.fillRect(0,0,420,H);
 x.save();x.beginPath();x.arc(258,236,128,0,7);x.clip();x.fillStyle='#ff5a36';x.fillRect(100,90,320,300);dots(x,120,400,372,220,'#c92f2a',9);x.restore();
 x.strokeStyle='#f3e3c1';x.lineWidth=5;for(let i=0;i<5;i++){x.beginPath();x.moveTo(110,300+i*15);x.lineTo(410,300+i*15);x.stroke()}
 // the pool
 x.fillStyle='#0f6f7c';x.beginPath();x.moveTo(0,352);x.lineTo(92,352);x.bezierCurveTo(100,446,226,470,420,418);x.lineTo(420,H);x.lineTo(0,H);x.fill();
 x.save();x.clip();dots(x,0,420,352,470,'#0b4f5c',10);x.strokeStyle='rgba(243,227,193,.35)';x.lineWidth=2;for(let i=1;i<6;i++){x.beginPath();x.moveTo(92-i*2,352+i*24);x.bezierCurveTo(100,446+i*24,226,470+i*24,420,418+i*24);x.stroke()}x.restore();
 x.fillStyle='#f3e3c1';x.fillRect(0,340,98,14);x.fillStyle='#12222b';for(let i=0;i<8;i++)x.fillRect(4+i*12,344,8,6);
 // the skater, one solid ink shape: knees up, one hand on the board, one in the sky
 x.save();x.translate(206,232);x.rotate(-.42);x.fillStyle='#12222b';x.strokeStyle='#12222b';x.lineJoin=x.lineCap='round';
 const limb=(pts,lw)=>{x.lineWidth=lw;x.beginPath();pts.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.stroke()};
 x.lineWidth=9;x.beginPath();x.moveTo(-84,58);x.quadraticCurveTo(-70,72,-52,72);x.lineTo(52,72);x.quadraticCurveTo(72,72,84,56);x.stroke();
 for(const a of [-42,44]){x.beginPath();x.arc(a,85,9,0,7);x.fill()}
 limb([[-4,14],[-46,18],[-38,62]],25);limb([[6,14],[50,20],[40,62]],25);x.beginPath();x.roundRect(-60,56,38,16,7);x.fill();x.beginPath();x.roundRect(26,56,40,16,7);x.fill();
 limb([[0,8],[10,-46]],40);limb([[4,-52],[-44,-34],[-64,48]],14);limb([[20,-54],[62,-74],[86,-116]],14);x.beginPath();x.arc(88,-122,9,0,7);x.fill();
 x.beginPath();x.arc(20,-88,21,0,7);x.fill();x.beginPath();x.moveTo(-2,-92);x.quadraticCurveTo(-6,-118,24,-112);x.lineTo(46,-104);x.lineTo(54,-92);x.lineTo(30,-94);x.fill();
 x.strokeStyle='#ff5a36';x.lineWidth=3;x.beginPath();x.moveTo(-20,-14);x.lineTo(-10,-40);x.moveTo(-36,26);x.lineTo(-34,46);x.stroke();x.restore();
 // lettering: the same words twice, a hair out of register, like a cheap print run
 x.textAlign='center';for(const [o,c] of [[4,'#ff5a36'],[0,'#12222b']]){x.fillStyle=c;x.font='74px Bungee';fit(x,'SUMMER',360);x.fillText('SUMMER',210+o,82+o)}
 x.fillStyle='#f3e3c1';x.font='44px Bungee';fit(x,'SESSION 05',340);x.fillText('SESSION 05',214,H-62);
 x.font='24px "Permanent Marker"';fit(x,'the empty pool behind the Snack Shack',370);x.fillText('the empty pool behind the Snack Shack',212,H-30);x.font='17px VT323';x.fillText('BRING YOUR OWN BAND-AIDS  ·  NO KOOKS',212,H-10);
 rough(x,420,H,r,1500,'rgba(243,227,193,.5)');x.restore();creases(x,w,h)}

// the wedge car every kid drew: sunset, chrome, a grid that goes on forever
export function car(x,w,h,fit){const S=w/340;x.save();x.scale(S,S);const H=h/S,Y=286,r=rnd(9);
 let g=x.createLinearGradient(0,0,0,Y);g.addColorStop(0,'#150a34');g.addColorStop(.55,'#6d1f79');g.addColorStop(1,'#ff6a4d');x.fillStyle=g;x.fillRect(0,0,340,Y);
 for(let i=0;i<70;i++){x.fillStyle=`rgba(255,255,255,${.3+r()*.6})`;const s=r()<.1?2.4:1.2;x.fillRect(r()*340,r()*150,s,s)}
 g=x.createLinearGradient(0,120,0,270);g.addColorStop(0,'#ffe36b');g.addColorStop(1,'#ff3f7f');x.save();x.beginPath();x.arc(170,216,82,0,7);x.clip();x.fillStyle=g;x.fillRect(80,120,190,190);x.fillStyle='#8a2a78';for(let i=0;i<7;i++)x.fillRect(80,206+i*13,190,1.5+i*1.2);x.restore();
 x.fillStyle='#2a0f45';x.beginPath();x.moveTo(0,Y);[[0,250],[34,222],[60,244],[92,206],[128,250],[150,Y]].forEach(p=>x.lineTo(...p));x.fill();x.beginPath();x.moveTo(340,Y);[[340,232],[312,210],[286,238],[258,216],[222,262],[206,Y]].forEach(p=>x.lineTo(...p));x.fill();
 x.fillStyle='#0d0722';x.fillRect(0,Y,340,H-Y);x.strokeStyle='#ff4fb8';x.lineWidth=1.4;for(let i=-14;i<=14;i++){x.beginPath();x.moveTo(170+i*13,Y);x.lineTo(170+i*78,H);x.stroke()}for(let i=0;i<10;i++){const y=Y+i*i*2.4;x.beginPath();x.moveTo(0,y);x.lineTo(340,y);x.stroke()}
 // side view, nose to the right
 x.save();x.translate(20,300);x.fillStyle='rgba(0,0,0,.55)';x.beginPath();x.ellipse(150,68,150,10,0,0,7);x.fill();
 const body=()=>{x.beginPath();x.moveTo(4,50);x.lineTo(6,24);x.lineTo(24,16);x.lineTo(74,8);x.quadraticCurveTo(108,-18,142,-18);x.lineTo(166,-14);x.lineTo(214,16);x.lineTo(288,36);x.quadraticCurveTo(300,42,296,54);x.lineTo(262,60);x.arc(236,58,27,.05,Math.PI,true);x.lineTo(92,62);x.arc(66,58,27,.05,Math.PI,true);x.lineTo(10,60);x.closePath()};
 g=x.createLinearGradient(0,-20,0,64);g.addColorStop(0,'#fff6f0');g.addColorStop(.3,'#ff5a4a');g.addColorStop(.62,'#c4122a');g.addColorStop(1,'#4a0618');x.fillStyle=g;body();x.fill();x.save();body();x.clip();x.fillStyle='rgba(255,255,255,.5)';x.beginPath();x.moveTo(0,28);x.lineTo(300,44);x.lineTo(300,47);x.lineTo(0,33);x.fill();
 x.fillStyle='#1a0a22';for(let i=0;i<6;i++){x.beginPath();x.moveTo(98+i*9,24);x.lineTo(104+i*9,24);x.lineTo(98+i*9,44);x.lineTo(92+i*9,44);x.fill()}x.restore();
 x.fillStyle='#120820';x.beginPath();x.moveTo(98,8);x.quadraticCurveTo(118,-11,142,-12);x.lineTo(148,-11);x.lineTo(142,12);x.closePath();x.fill();x.beginPath();x.moveTo(154,-10);x.lineTo(164,-8);x.lineTo(200,14);x.lineTo(149,13);x.fill();x.strokeStyle='rgba(120,220,255,.9)';x.lineWidth=2;x.beginPath();x.moveTo(166,-4);x.lineTo(188,11);x.stroke();
 x.strokeStyle='#2a0512';x.lineWidth=1.6;x.beginPath();x.moveTo(148,14);x.lineTo(152,56);x.moveTo(206,18);x.lineTo(202,54);x.stroke();x.fillStyle='#c4122a';x.fillRect(4,2,12,18);x.fillRect(-8,-4,48,7);
 x.fillStyle='#fff7c8';x.beginPath();x.moveTo(262,31);x.lineTo(286,38);x.lineTo(284,43);x.lineTo(258,37);x.fill();x.fillStyle='#ff2a3a';x.fillRect(4,28,5,10);
 for(const c of [66,236]){x.fillStyle='#08060c';x.beginPath();x.arc(c,58,23,0,7);x.fill();x.fillStyle='#d9dce6';x.beginPath();x.arc(c,58,14,0,7);x.fill();x.fillStyle='#2a2734';for(let k=0;k<5;k++){x.save();x.translate(c,58);x.rotate(k*1.2566+.3);x.beginPath();x.ellipse(0,-8,3,4.6,0,0,7);x.fill();x.restore()}x.fillStyle='#c4122a';x.beginPath();x.arc(c,58,3,0,7);x.fill()}x.restore();
 // chrome letters
 x.textAlign='center';x.save();x.transform(1,0,-.16,1,16,0);x.font='72px Bungee';fit(x,'TURBO',286);x.lineJoin='round';x.lineWidth=10;x.strokeStyle='#12062a';x.strokeText('TURBO',170,84);g=x.createLinearGradient(0,30,0,86);g.addColorStop(0,'#fff');g.addColorStop(.42,'#7fd0ff');g.addColorStop(.52,'#24306a');g.addColorStop(.56,'#ff9ad0');g.addColorStop(1,'#fff3c8');x.fillStyle=g;x.fillText('TURBO',170,84);x.restore();
 x.fillStyle='#ffe36b';x.font='21px "Permanent Marker"';fit(x,'0 to grounded in 4.2 seconds',300);x.fillText('0 to grounded in 4.2 seconds',170,H-16);x.restore();creases(x,w,h)}

// a tour poster for a band whose whole joke is that they are quiet
export function band(x,w,h,fit){const S=w/560;x.save();x.scale(S,S);const H=h/S,r=rnd(21);
 x.fillStyle='#e9dfc9';x.fillRect(0,0,560,H);x.fillStyle='#17151b';x.beginPath();x.moveTo(0,0);x.lineTo(560,0);x.lineTo(560,118);for(let i=28;i>=0;i--)x.lineTo(i*20,112+r()*14);x.fill();
 x.textAlign='center';x.fillStyle='#e9dfc9';x.font='30px Bungee';x.fillText('THE',78,48);x.font='66px Bungee';fit(x,'LOUD NOTHINGS',420);x.fillText('LOUD NOTHINGS',316,76);x.fillStyle='#d8392f';x.fillRect(34,62,88,7);x.font='19px "Permanent Marker"';x.fillText('shh.',78,92);
 // a wall of speakers, with one very small thing plugged into it
 const cab=(a,b,s)=>{x.fillStyle='#17151b';x.beginPath();x.roundRect(a,b,s,s,6);x.fill();for(const [p,q] of [[.28,.3],[.72,.3],[.28,.72],[.72,.72]]){x.fillStyle='#38343f';x.beginPath();x.arc(a+s*p,b+s*q,s*.19,0,7);x.fill();x.strokeStyle='#5d5766';x.lineWidth=2;for(const k of [.14,.09])x.beginPath(),x.arc(a+s*p,b+s*q,s*k,0,7),x.stroke();x.fillStyle='#17151b';x.beginPath();x.arc(a+s*p,b+s*q,s*.05,0,7);x.fill()}};
 for(let c=0;c<5;c++)for(let k=0;k<2;k++)if(!(c===2))cab(26+c*104,136+k*102,98);
 x.fillStyle='#d8392f';x.fillRect(234,136,98,200);x.save();x.beginPath();x.rect(234,136,98,200);x.clip();for(let i=0;i<18;i++){x.save();x.translate(283,262);x.rotate(i*.349);x.fillStyle='rgba(255,220,150,.32)';x.beginPath();x.moveTo(0,0);x.lineTo(-14,-190);x.lineTo(14,-190);x.fill();x.restore()}x.restore();
 // a mouse at a microphone
 x.fillStyle='#17151b';x.strokeStyle='#17151b';x.lineCap='round';x.beginPath();x.ellipse(272,300,17,25,0,0,7);x.fill();x.beginPath();x.arc(274,262,16,0,7);x.fill();for(const [a,b] of [[258,247],[288,244]]){x.beginPath();x.arc(a,b,11,0,7);x.fill();x.fillStyle='#d8392f';x.beginPath();x.arc(a,b,5,0,7);x.fill();x.fillStyle='#17151b'}
 x.beginPath();x.moveTo(284,258);x.lineTo(301,267);x.lineTo(284,273);x.fill();x.lineWidth=4;x.beginPath();x.moveTo(262,318);x.quadraticCurveTo(236,336,246,308);x.stroke();x.lineWidth=5;x.beginPath();x.moveTo(284,290);x.lineTo(304,284);x.stroke();x.lineWidth=4;x.beginPath();x.moveTo(313,334);x.lineTo(313,280);x.stroke();x.beginPath();x.ellipse(309,271,6,9,-.6,0,7);x.fill();x.fillRect(300,331,28,4);x.fillStyle='#fff';x.beginPath();x.arc(281,259,3.4,0,7);x.fill();
 x.fillStyle='#d8392f';x.save();x.translate(280,H-38);x.rotate(-.015);x.fillRect(-262,-19,524,38);x.fillStyle='#fff6e2';x.font='27px "Permanent Marker"';fit(x,'WORLD TOUR 2005 · one night only · my garage',500);x.fillText('WORLD TOUR 2005 · one night only · my garage',0,9);x.restore();
 rough(x,560,H,r,1700,'rgba(233,223,201,.35)');x.restore();creases(x,w,h)}
