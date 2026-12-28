(()=>{"use strict";
const $=id=>document.getElementById(id),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),uid=()=>{let x=localStorage.getItem("8bol-id");if(!x){x=crypto.randomUUID();localStorage.setItem("8bol-id",x)}return x};
const me=uid();let soundEnabled=true,audioContext=null,lobbyWs=null,lobbyRetry=null,incomingRequest=null,remoteShot=false;let aiMessages=[];try{aiMessages=JSON.parse(localStorage.getItem("8bol-ai-history")||"[]");if(!Array.isArray(aiMessages))aiMessages=[]}catch{aiMessages=[]}let name=localStorage.getItem("8bol-name")||"بازیکن",room="",ws=null,matchWs=null,seat=0,mode="local",watch=false,players=[],groups={0:null,1:null},turn=0,phase="lobby",winner="",balls=[],drag=null,aim=null,animating=false,ballInHand=false,shotTaken=false,firstContact=null,potted=[],foul="",railAfterContact=false,history=[],profile=null,aiBusy=false;
const cv=$("table"),ctx=cv.getContext("2d"),W=1200,H=660,R=14.5,rail=48,pockets=[[42,42],[600,32],[1158,42],[42,618],[600,628],[1158,618]];
const palette={1:"#f4d21e",2:"#2456c5",3:"#d93435",4:"#71359a",5:"#ef7d22",6:"#198650",7:"#74201f",8:"#111111",9:"#f4d21e",10:"#2456c5",11:"#d93435",12:"#71359a",13:"#ef7d22",14:"#198650",15:"#74201f"};
const sleep=t=>new Promise(r=>setTimeout(r,t));
function playTone(freq=260,duration=.06,wave="sine"){if(!soundEnabled)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!audioContext)audioContext=new AC();if(audioContext.state==="suspended")audioContext.resume();const o=audioContext.createOscillator(),g=audioContext.createGain();o.type=wave;o.frequency.value=freq;g.gain.setValueAtTime(.035,audioContext.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+duration);o.connect(g);g.connect(audioContext.destination);o.start();o.stop(audioContext.currentTime+duration)}catch{}}
function toast(t){$("toast").textContent=t;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2600)}
function setup(){balls=[{n:0,x:300,y:330,vx:0,vy:0,alive:true}];const order=[1,9,2,10,8,3,11,4,12,5,13,6,14,7,15];let k=0;for(let row=0;row<5;row++)for(let col=0;col<=row;col++){let n=order[k++];balls.push({n,x:850+row*25.2,y:330+(col-row/2)*29.2,vx:0,vy:0,alive:true});}groups={0:null,1:null};turn=0;winner="";phase=mode==="local"?"playing":"waiting";ballInHand=false;foul="";history=[];draw();updateHud()}
function ballColor(n){return n===0?"#f8f5e9":palette[n]}
function drawBall(b){
 if(!b.alive)return;
 const speed=Math.hypot(b.vx||0,b.vy||0),angle=b.angle||0;
 ctx.save();
 // Soft contact shadow and subtle motion trail.
 ctx.globalAlpha=Math.min(.22,speed/28);
 if(speed>2){ctx.strokeStyle="#d7f5df";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(b.x-(b.vx||0)*1.8,b.y-(b.vy||0)*1.8);ctx.lineTo(b.x,b.y);ctx.stroke()}
 ctx.globalAlpha=1;
 ctx.shadowColor="#00180eaa";ctx.shadowBlur=10;ctx.shadowOffsetY=5;
 const base=ctx.createRadialGradient(b.x-6,b.y-8,1,b.x+2,b.y+3,R+3);
 base.addColorStop(0,"#ffffff");base.addColorStop(.12, b.n===0?"#fffef4":ballColor(b.n));
 base.addColorStop(.72,ballColor(b.n));base.addColorStop(1,"#171b18");
 ctx.beginPath();ctx.arc(b.x,b.y,R,0,Math.PI*2);ctx.fillStyle=base;ctx.fill();
 ctx.shadowColor="transparent";ctx.shadowBlur=0;ctx.shadowOffsetY=0;
 ctx.save();ctx.translate(b.x,b.y);ctx.rotate(angle);
 if(b.n>8){ctx.save();ctx.beginPath();ctx.arc(0,0,R-1,0,Math.PI*2);ctx.clip();ctx.fillStyle="#fffdf3";ctx.fillRect(-R,-6,R*2,12);ctx.restore()}
 // Fine specular rim and directional rolling highlight.
 ctx.beginPath();ctx.arc(0,0,R-1,0,Math.PI*2);ctx.strokeStyle="#ffffffb8";ctx.lineWidth=.8;ctx.stroke();
 const shine=ctx.createRadialGradient(-6,-8,0,-5,-6,9);
 shine.addColorStop(0,"#ffffff");shine.addColorStop(.32,"#ffffff99");shine.addColorStop(1,"#ffffff00");
 ctx.fillStyle=shine;ctx.beginPath();ctx.arc(-5,-6,9,0,Math.PI*2);ctx.fill();
 if(b.n>0){
   ctx.beginPath();ctx.arc(0,0,6.6,0,Math.PI*2);ctx.fillStyle="#fffdf4";ctx.fill();
   ctx.fillStyle="#171717";ctx.font="bold 8px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(b.n),0,.4);
 }else{
   ctx.beginPath();ctx.arc(0,0,3.2,0,Math.PI*2);ctx.fillStyle="#d8d5c9";ctx.fill();
 }
 ctx.restore();ctx.restore();
}
function draw(){
 ctx.clearRect(0,0,W,H);
 // Premium felt with layered light falloff.
 const felt=ctx.createLinearGradient(0,0,0,H);
 felt.addColorStop(0,"#087b4b");felt.addColorStop(.48,"#05633d");felt.addColorStop(1,"#03472f");
 ctx.fillStyle=felt;ctx.fillRect(0,0,W,H);
 const glow=ctx.createRadialGradient(W*.48,H*.42,30,W*.48,H*.42,W*.72);
 glow.addColorStop(0,"#ffffff0d");glow.addColorStop(1,"#00190e30");
 ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
 // Subtle felt weave; deterministic so it never flickers.
 ctx.save();ctx.globalAlpha=.12;ctx.strokeStyle="#b9e8c9";ctx.lineWidth=.45;
 for(let y=58;y<H-58;y+=9){ctx.beginPath();ctx.moveTo(58,y);ctx.lineTo(W-58,y);ctx.stroke()}
 ctx.globalAlpha=.08;ctx.strokeStyle="#001d12";
 for(let x=58;x<W-58;x+=11){ctx.beginPath();ctx.moveTo(x,58);ctx.lineTo(x,H-58);ctx.stroke()}
 ctx.restore();
 // Cushion rails and polished inner edge.
 ctx.strokeStyle="#b5e3c2";ctx.lineWidth=4;ctx.strokeRect(rail,rail,W-rail*2,H-rail*2);
 ctx.strokeStyle="#d4b77a";ctx.lineWidth=2;ctx.strokeRect(rail+5,rail+5,W-(rail+5)*2,H-(rail+5)*2);
 ctx.strokeStyle="#ffffff25";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(W*.25,rail+8);ctx.lineTo(W*.25,H-rail-8);ctx.stroke();
 // Diamond sights on both long rails.
 for(let x=120;x<W-100;x+=120){for(const y of [rail/2,H-rail/2]){ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillStyle="#e9d4a0";ctx.fillRect(-3,-3,6,6);ctx.restore()}}
 // Pocket mouths with deep centers and metallic lips.
 for(const [x,y] of pockets){
   const rim=ctx.createRadialGradient(x-5,y-6,3,x,y,31);
   rim.addColorStop(0,"#010805");rim.addColorStop(.72,"#020906");rim.addColorStop(.86,"#171d17");rim.addColorStop(1,"#b28a52");
   ctx.fillStyle=rim;ctx.beginPath();ctx.arc(x,y,29,0,Math.PI*2);ctx.fill();
   ctx.beginPath();ctx.arc(x,y,23,0,Math.PI*2);ctx.fillStyle="#020604";ctx.fill();
 }
 // Balls are sorted so the cue ball's highlight stays crisp.
 balls.forEach(drawBall);
 if(drag&&aim){
   const dx=drag.x-aim.x,dy=drag.y-aim.y,len=Math.hypot(dx,dy)||1;
   ctx.save();ctx.setLineDash([8,8]);ctx.strokeStyle="#fff9d9";ctx.lineWidth=2;
   ctx.beginPath();ctx.moveTo(drag.x,drag.y);ctx.lineTo(drag.x+dx*2.3,drag.y+dy*2.3);ctx.stroke();
   // Cue stick: tapered wood shaft, dark butt and a small chalk tip.
   ctx.setLineDash([]);ctx.lineCap="round";
   const ux=dx/len,uy=dy/len,start=drag.x-ux*30,end=drag.x-ux*(90+Math.min(90,len*.7));
   ctx.strokeStyle="#24180f";ctx.lineWidth=10;ctx.beginPath();ctx.moveTo(start-ux*8,drag.y-uy*8);ctx.lineTo(end,drag.y-uy*(90+Math.min(90,len*.7)));ctx.stroke();
   ctx.strokeStyle="#c58b4d";ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(start,drag.y);ctx.lineTo(end+ux*12,drag.y-uy*(90+Math.min(90,len*.7)));ctx.stroke();
   ctx.strokeStyle="#f1d8a2";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(start,drag.y);ctx.lineTo(start-ux*12,drag.y+uy*12);ctx.stroke();
   ctx.restore();
 }
 if(ballInHand){ctx.fillStyle="#fff";ctx.font="bold 17px Tahoma";ctx.textAlign="center";ctx.fillText("توپ سفید را در محل دلخواه قرار بده",W/2,28)}
}
function moving(){return balls.some(b=>b.alive&&Math.hypot(b.vx,b.vy)>.12)}
function physicsFrame(){let active=balls.filter(b=>b.alive);for(let i=0;i<active.length;i++){let b=active[i];b.x+=b.vx;b.y+=b.vy;b.angle=(b.angle||0)+Math.hypot(b.vx,b.vy)/R;b.vx*=.989;b.vy*=.989;if(Math.abs(b.vx)<.035)b.vx=0;if(Math.abs(b.vy)<.035)b.vy=0;
 if(b.x<R+rail||b.x>W-rail-R){if(firstContact!==null)railAfterContact=true;b.vx*=-.91;b.x=clamp(b.x,R+rail,W-rail-R)}if(b.y<R+rail||b.y>H-rail-R){if(firstContact!==null)railAfterContact=true;b.vy*=-.91;b.y=clamp(b.y,R+rail,H-rail-R)}
 for(let j=i+1;j<active.length;j++){let o=active[j],dx=o.x-b.x,dy=o.y-b.y,d=Math.hypot(dx,dy);if(d>0&&d<R*2){let nx=dx/d,ny=dy/d,rel=(b.vx-o.vx)*nx+(b.vy-o.vy)*ny;if(rel>0){if(rel>2)playTone(220+Math.min(420,rel*12),.025,"sine");b.vx-=rel*nx;b.vy-=rel*ny;o.vx+=rel*nx;o.vy+=rel*ny;if(b.n===0&&firstContact===null)firstContact=o.n;if(o.n===0&&firstContact===null)firstContact=b.n}let overlap=R*2-d;b.x-=nx*overlap*.5;b.y-=ny*overlap*.5;o.x+=nx*overlap*.5;o.y+=ny*overlap*.5}}
 for(let [px,py] of pockets)if(b.alive&&Math.hypot(b.x-px,b.y-py)<25){b.alive=false;playTone(520,.12,"sine");if(b.n===0)foul="توپ سفید وارد سوراخ شد";else potted.push(b.n)}
 }draw();if(moving())requestAnimationFrame(physicsFrame);else finishShot()}
function startShot(dx,dy){remoteShot=false;if(phase!=="playing"||winner||ballInHand||animating||moving()||mode!=="local"&&seat!==turn)return;let cue=balls.find(b=>b.n===0&&b.alive);if(!cue)return;let len=Math.hypot(dx,dy);if(len<5)return;let power=clamp(len*.115,2,19);playTone(155,.09,"triangle");cue.vx=dx/len*power;cue.vy=dy/len*power;firstContact=null;potted=[];foul="";railAfterContact=false;shotTaken=true;if(ws?.readyState===1)ws.send(JSON.stringify({type:"shot",shot:{dx,dy}}));if(mode==="local"||mode==="ai"){}else updateHud();if(!animating){animating=true;requestAnimationFrame(physicsFrame)}}
function finishShot(){animating=false;if(!shotTaken)return;const group=groups[turn],own=group==="solid"?potted.some(n=>n>=1&&n<=7):group==="stripe"?potted.some(n=>n>=9&&n<=15):potted.length>0;const eight=balls.find(b=>b.n===8);if(firstContact===null)foul=foul||"توپ سفید به هیچ توپی برخورد نکرد";else if(group&&firstContact!==8&&((group==="solid"&&firstContact>7)||(group==="stripe"&&firstContact<9)))foul=foul||"اولین برخورد با توپ گروه خودت نبود";else if(group&&firstContact===8&&balls.some(b=>b.alive&&(group==="solid"?b.n>=1&&b.n<=7:b.n>=9&&b.n<=15)))foul=foul||"هنوز توپ‌های گروهت باقی مانده‌اند";if(!foul&&potted.length===0&&!railAfterContact)foul="پس از برخورد، هیچ توپی به باند نرسید";
if(potted.includes(8)){let remaining=balls.some(b=>b.alive&&(group==="solid"?b.n>=1&&b.n<=7:group==="stripe"?b.n>=9&&b.n<=15:false));if(group&&!remaining&&!foul)winner=String(turn);else{winner=String(1-turn);foul="توپ ۸ زودتر از موعد وارد سوراخ شد"}}
if(!group&&firstContact===8&&!foul)foul="در شروع بازی نباید توپ ۸ اولین برخورد باشد";if(!group&&!foul){let n=potted.find(n=>n!==8);if(n){groups[turn]=n<=7?"solid":"stripe";groups[1-turn]=n<=7?"stripe":"solid"}}
if(foul){ballInHand=true;turn=1-turn;toast("خطا: "+foul)}else if(!winner&&!own)turn=1-turn;
if(winner){phase="finished";toast("برنده: "+(Number(winner)===seat?"شما":"حریف"));saveResult(Number(winner)===seat);lobbySend("setStatus",{status:"ready"})}else if(mode==="ai"&&turn===1){setTimeout(aiTurn,650)}
shotTaken=false;updateHud();draw();if(ws?.readyState===1&&!remoteShot)ws.send(JSON.stringify({type:"sync",balls,turn,groups,winner}));remoteShot=false;}
function pos(e){const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height}}
cv.addEventListener("pointerdown",e=>{let p=pos(e);if(ballInHand&&mode==="local"||ballInHand&&seat===turn){let c=balls.find(b=>b.n===0);if(c&&p.x>rail+R&&p.x<W-rail-R&&p.y>rail+R&&p.y<H-rail-R&&!balls.some(b=>b!==c&&b.alive&&Math.hypot(b.x-p.x,b.y-p.y)<R*2)){c.x=p.x;c.y=p.y;c.alive=true;ballInHand=false;draw();return}}if(phase!=="playing"||winner||mode!=="local"&&seat!==turn||ballInHand)return;let c=balls.find(b=>b.n===0&&b.alive);if(c&&Math.hypot(p.x-c.x,p.y-c.y)<R+12){drag={x:c.x,y:c.y};aim=p;cv.setPointerCapture(e.pointerId)}});
cv.addEventListener("pointermove",e=>{if(drag){aim=pos(e);draw()}});cv.addEventListener("pointerup",e=>{if(drag){let p=pos(e);startShot(drag.x-p.x,drag.y-p.y);drag=aim=null;draw()}});
function updateHud(){ $("turn").textContent=winner?"پایان بازی":phase==="waiting"?"در انتظار حریف":turn===seat||mode==="local"?"نوبت شما":"نوبت حریف";$("turn").className=turn===seat?"turn mine":"turn";$("group0").textContent=groups[0]==="solid"?"توپ‌های ساده":groups[0]==="stripe"?"توپ‌های راه‌راه":"آزاد";$("group1").textContent=groups[1]==="solid"?"توپ‌های ساده":groups[1]==="stripe"?"توپ‌های راه‌راه":"آزاد";$("status").textContent=foul|| (ballInHand?"توپ در دست؛ روی میز جای‌گذاری کن":winner?"برنده: "+(Number(winner)===seat?"شما":"حریف"):"برای ضربه، توپ سفید را به عقب بکش و رها کن.");$("p1").textContent=players[0]?.name||"شما";$("p2").textContent=players[1]?.name||(mode==="ai"?"حریف هوشمند":"منتظر بازیکن");}
function appendChat(name,text,kind="chat"){let d=document.createElement("div");d.className="chat-message "+kind;d.textContent=name+": "+text;$("chatlog").append(d);$("chatlog").scrollTop=$("chatlog").scrollHeight}
function sendChat(){let i=$("chatinput"),t=i.value.trim();if(!t)return;if(ws?.readyState===1)ws.send(JSON.stringify({type:"chat",text:t}));else appendChat(name,t);i.value=""}
function sendSticker(s){if(ws?.readyState===1)ws.send(JSON.stringify({type:"sticker",sticker:s}));else appendChat(name,s,"sticker")}

function lobbySend(type,data={}){if(lobbyWs?.readyState===1)lobbyWs.send(JSON.stringify({type,data}))}
function renderLobby(list){
 const box=$("lobby-list");if(!box)return;
 const others=(Array.isArray(list)?list:[]).filter(p=>p?.id&&p.id!==me);
 $("lobby-count").textContent=String(others.length);
 box.innerHTML="";
 if(!others.length){box.innerHTML='<div class="lobby-empty">فعلاً بازیکن دیگری آنلاین نیست. می‌توانی مسابقهٔ سریع را امتحان کنی.</div>';return}
 for(const p of others){
  const row=document.createElement("div");row.className="lobby-player";
  const av=document.createElement("div");av.className="lobby-avatar";av.textContent=p.avatar||"🎱";
  const info=document.createElement("div");info.className="lobby-info";
  const nm=document.createElement("div");nm.className="lobby-name";nm.textContent=p.name||"بازیکن";
  const st=document.createElement("div");st.className="lobby-status";st.textContent=({ready:"🟢 آمادهٔ بازی",requesting:"📨 در انتظار پاسخ",requested:"📩 دعوت دریافت کرده",searching:"🔎 دنبال حریف",playing:"🎮 در حال مسابقه"}[p.status]||"آنلاین");
  info.append(nm,st);
  const btn=document.createElement("button");btn.className="lobby-request";btn.textContent=p.status==="ready"?"درخواست بازی":"مشغول";
  btn.disabled=p.status!=="ready";
  btn.onclick=()=>{lobbySend("requestGame",{targetId:p.id});btn.disabled=true;btn.textContent="ارسال شد"};
  row.append(av,info,btn);box.append(row);
 }
}
function showGameRequest(d){
 incomingRequest=d;
 $("request-name").textContent=d.fromName||"بازیکن";
 $("request-modal").hidden=false;
}
function connectLobby(){
 if(lobbyWs&&[WebSocket.OPEN,WebSocket.CONNECTING].includes(lobbyWs.readyState))return;
 const url=(location.protocol==="https:"?"wss://":"ws://")+location.host+"/api/lobby?token="+encodeURIComponent(me)+"&name="+encodeURIComponent(name);
 try{lobbyWs=new WebSocket(url)}catch{return}
 lobbyWs.onopen=()=>{$("connection").textContent="لابی آنلاین";if(lobbyRetry){clearTimeout(lobbyRetry);lobbyRetry=null}};
 lobbyWs.onmessage=e=>{
  let m;try{m=JSON.parse(e.data)}catch{return}const d=m.data||{};
  if(m.type==="welcome"){}
  if(m.type==="playerListUpdate")renderLobby(d);
  if(m.type==="gameRequest")showGameRequest(d);
  if(m.type==="gameMatched"){ $("request-modal").hidden=true;toast("حریف پیدا شد؛ میز در حال آماده‌سازی است");lobbySend("setStatus",{status:"playing"});connect(d.room)}
  if(m.type==="requestSent")toast("درخواست بازی برای "+(d.targetName||"بازیکن")+" ارسال شد");
  if(m.type==="gameRejected")toast((d.byName||"بازیکن")+" درخواست را نپذیرفت");
  if(m.type==="gameRequestError")toast(d.message||"ارسال درخواست ناموفق بود");
  if(m.type==="gameRequestCancelled")toast(d.reason||"درخواست لغو شد");
 };
 lobbyWs.onclose=()=>{$("connection").textContent="اتصال لابی قطع شد؛ اتصال مجدد…";if(!lobbyRetry)lobbyRetry=setTimeout(()=>{lobbyWs=null;connectLobby()},2200)};
 lobbyWs.onerror=()=>{$("connection").textContent="خطای اتصال لابی"};
}
function leaveToLobby(){
 if(ws){ws.onclose=null;ws.close();ws=null}
 room="";watch=false;mode="local";seat=0;phase="lobby";winner="";lobbySend("setStatus",{status:"ready"});setup();$("connection").textContent="لابی آنلاین";toast("به لابی برگشتی");
}
function connect(code,watchMode=false){if(ws)ws.close();room=code;localStorage.setItem("8bol-room",code);watch=watchMode;mode="online";phase="waiting";const token=me;ws=new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host+"/ws/"+encodeURIComponent(code)+"?token="+encodeURIComponent(token)+"&name="+encodeURIComponent(name)+"&watch="+(watch?1:0));$("roomcode").value=code;ws.onopen=()=>{$("connection").textContent="در حال بازی";lobbySend("setStatus",{status:"playing"})};ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}if(m.type==="welcome"){seat=(m.state.players||[]).findIndex(p=>p.token===token);if(watch)seat=-1;else if(seat<0)seat=-1;applyState(m.state);$("chatlog").innerHTML="";(m.state.history||[]).filter(x=>x.type==="chat").forEach(x=>appendChat(x.name,x.text))}if(m.type==="state")applyState(m.state);if(m.type==="shot"&&m.by!==token){remoteShot=true;turn=m.turn===undefined?turn:m.turn;let s=m.shot,c=balls.find(b=>b.n===0&&b.alive);if(c){let l=Math.hypot(s.dx,s.dy)||1,p=clamp(l*.115,2,19);c.vx=s.dx/l*p;c.vy=s.dy/l*p;firstContact=null;potted=[];foul="";railAfterContact=false;shotTaken=true;if(!animating){animating=true;requestAnimationFrame(physicsFrame)}}}if(m.type==="chat")appendChat(m.name,m.text);if(m.type==="private")appendChat("پیام خصوصی از "+m.from,m.text,"private");if(m.type==="sticker")appendChat(m.name,m.sticker,"sticker");if(m.type==="rematch"){remoteShot=false;balls=m.state.balls||[];setup();phase="playing";turn=0}if(m.type==="result"){winner=m.winner;phase="finished";updateHud()}};ws.onclose=()=>{$("connection").textContent="قطع اتصال؛ تلاش برای اتصال مجدد";if(mode==="online")setTimeout(()=>{if(room&&!ws||ws?.readyState===3)connect(room,watch)},2500)};ws.onerror=()=>{$("connection").textContent="خطای اتصال"}}
function applyState(s){players=s.players||[];phase=s.phase==="break"?"playing":s.phase||"waiting";turn=s.turn||0;if(Array.isArray(s.balls)&&s.balls.length)balls=s.balls;groups=s.groups||groups;winner=s.winner||"";if(winner){phase="finished";lobbySend("setStatus",{status:"ready"})}updateHud();draw()}
function newRoom(){let c="P"+crypto.randomUUID().replace(/-/g,"").slice(0,7).toUpperCase();connect(c);toast("اتاق خصوصی ساخته شد: "+c)}
function quickMatch(){if(matchWs)matchWs.close();mode="online";lobbySend("setStatus",{status:"searching"});$("connection").textContent="در صف مسابقه سریع...";matchWs=new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host+"/api/match?token="+encodeURIComponent(me)+"&name="+encodeURIComponent(name));matchWs.onmessage=e=>{let m=JSON.parse(e.data);if(m.type==="queued")toast("در صف مسابقه هستی؛ جایگاه "+m.position);if(m.type==="matched"){toast("حریف پیدا شد!");lobbySend("setStatus",{status:"playing"});connect(m.room)}};matchWs.onerror=()=>toast("اتصال صف مسابقه ناموفق بود")}
async function aiTurn(){if(mode!=="ai"||turn!==1||winner||aiBusy)return;aiBusy=true;try{if(ballInHand){let cue=balls.find(b=>b.n===0);cue.x=300;cue.y=330;cue.alive=true;cue.vx=cue.vy=0;ballInHand=false;}let r=await fetch("/api/ai",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({mode:"shot",state:{balls:balls.filter(b=>b.alive).map(b=>({n:b.n,x:Math.round(b.x),y:Math.round(b.y)})),group:groups[1],turn}})});let d=await r.json(),s=d.shot||{dx:-70,dy:15};let cue=balls.find(b=>b.n===0&&b.alive);if(cue){let l=Math.hypot(s.dx,s.dy)||1,p=clamp(l*.115,2,19);cue.vx=s.dx/l*p;cue.vy=s.dy/l*p;firstContact=null;potted=[];foul="";railAfterContact=false;shotTaken=true;animating=true;requestAnimationFrame(physicsFrame)}}catch{toast("حریف هوشمند فعلاً در دسترس نیست")}finally{aiBusy=false}}
async function askAI(){let i=$("aiinput"),t=i.value.trim();if(!t)return;const add=(n,v,k)=>{let el=document.createElement("div");el.className="chat-message "+k;el.textContent=n+": "+v;$("ailog").append(el);$("ailog").scrollTop=$("ailog").scrollHeight};add("شما",t,"ai-user");aiMessages.push({role:"user",content:t});aiMessages=aiMessages.slice(-30);i.value="";try{let r=await fetch("/api/ai",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({messages:aiMessages.slice(-12)})});let d=await r.json();let answer=d.reply||"پاسخی دریافت نشد";aiMessages.push({role:"assistant",content:answer});aiMessages=aiMessages.slice(-30);localStorage.setItem("8bol-ai-history",JSON.stringify(aiMessages));add("دستیار هوشمند",answer,"ai")}catch{add("دستیار","اتصال برقرار نشد","ai")}}
async function persistName(){try{await fetch("/api/profile?id="+encodeURIComponent(me),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name})});loadProfile();leaderboard()}catch{}}
async function loadProfile(){try{let r=await fetch("/api/profile?id="+encodeURIComponent(me));profile=await r.json();let hist=JSON.parse(localStorage.getItem("8bol-history")||"[]");$("history").textContent=hist.length+" بازی ثبت‌شده در این مرورگر";$("rating").textContent=profile.rating??1000;$("wins").textContent=profile.wins??0;$("losses").textContent=profile.losses??0}catch{}}
async function saveResult(win){try{let p=profile||{rating:1000,wins:0,losses:0,games:0};p.wins=(p.wins||0)+(win?1:0);p.losses=(p.losses||0)+(win?0:1);p.games=(p.games||0)+1;p.rating=Math.max(100, (p.rating||1000)+(win?20:-15));let r=await fetch("/api/profile?id="+encodeURIComponent(me),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name,...p})});profile=await r.json();loadProfile();let h=JSON.parse(localStorage.getItem("8bol-history")||"[]");h.unshift({room,win,at:Date.now()});localStorage.setItem("8bol-history",JSON.stringify(h.slice(0,20)));$("history").textContent=h.length+" بازی"}catch{}}
async function leaderboard(){try{let r=await fetch("/api/leaderboard"),a=await r.json();$("leaders").innerHTML="";a.forEach((p,i)=>{let d=document.createElement("div");d.className="leader";d.textContent=(i+1)+". "+p.name+" — "+p.rating;$("leaders").append(d)})}catch{}}
function init(){ $("username").textContent=name;setup();$("ailog").innerHTML="";aiMessages.forEach(m=>{let el=document.createElement("div");el.className="chat-message "+(m.role==="assistant"?"ai":"ai-user");el.textContent=(m.role==="assistant"?"دستیار هوشمند":"شما")+": "+m.content;$("ailog").append(el)});loadProfile();leaderboard();$("quick").onclick=quickMatch;$("create").onclick=newRoom;$("join").onclick=()=>{let c=$("roomcode").value.trim();if(c)connect(c);else toast("کد اتاق را بنویس")};$("watch").onclick=()=>{let c=$("roomcode").value.trim();if(c)connect(c,true);else toast("کد اتاق را بنویس")};$("ai-mode").onclick=()=>{mode="ai";seat=0;players=[{name:name},{name:"حریف هوشمند"}];setup();phase="playing";turn=0;toast("بازی با حریف هوشمند شروع شد")};$("reset").onclick=()=>{if(ws?.readyState===1)ws.send(JSON.stringify({type:"rematch"}));setup();if(mode==="online")phase="waiting"};$("send").onclick=sendChat;$("chatinput").onkeydown=e=>{if(e.key==="Enter")sendChat()};$("aisend").onclick=askAI;$("aiinput").onkeydown=e=>{if(e.key==="Enter")askAI()};document.querySelectorAll("[data-sticker]").forEach(b=>b.onclick=()=>sendSticker(b.dataset.sticker));$("rename").onclick=()=>{let n=prompt("نام بازیکن",name);if(n&&n.trim()){name=n.trim().slice(0,22);localStorage.setItem("8bol-name",name);$("username").textContent=name;lobbySend("updateName",{name});persistName();toast("نام ذخیره شد")}};$("copyroom").onclick=async()=>{if(!room)return toast("ابتدا وارد اتاق شو");await navigator.clipboard.writeText(location.origin+"/?room="+encodeURIComponent(room));toast("لینک دعوت کپی شد")};$("private").onclick=()=>{let target=players.find(p=>p.token&&p.token!==me);if(!target)return toast("بازیکن آنلاین دیگری نیست");let msg=prompt("پیام خصوصی برای "+target.name);if(msg&&ws?.readyState===1)ws.send(JSON.stringify({type:"private",to:target.token,text:msg}))};$("connection").textContent="آماده";connectLobby();$("leave-game").onclick=leaveToLobby;$("accept-request").onclick=()=>{if(incomingRequest){lobbySend("acceptGame",{fromId:incomingRequest.fromId});$("request-modal").hidden=true;toast("در حال اتصال به مسابقه…");incomingRequest=null}};$("reject-request").onclick=()=>{if(incomingRequest)lobbySend("rejectGame",{fromId:incomingRequest.fromId});$("request-modal").hidden=true;incomingRequest=null};$("sound").onclick=()=>{soundEnabled=!soundEnabled;$("sound").textContent=soundEnabled?"🔊 صدا روشن":"🔇 صدا خاموش";if(soundEnabled)playTone(440,.07)};updateHud()}
init();persistName();const invite=new URLSearchParams(location.search).get("room");$("roomcode").value=invite||localStorage.getItem("8bol-room")||"";if(invite)connect(invite);
})();