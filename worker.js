const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const clean=(v,n=32)=>String(v??"").replace(/[^\p{L}\p{N}_ -]/gu,"").trim().slice(0,n);
export class Room {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.sockets=new Map();this.state=null;this.ready=this.load();}
  async load(){this.state=await this.ctx.storage.get("state")||{code:"",players:[],spectators:[],balls:[],turn:0,phase:"waiting",groups:{},winner:null,history:[],activeShotBy:null,createdAt:Date.now(),updatedAt:Date.now()};}
  async save(){this.state.updatedAt=Date.now();await this.ctx.storage.put("state",this.state);}
  async fetch(req){
    await this.ready;
    if(req.method==="GET"&&new URL(req.url).pathname.endsWith("/state"))return json(this.publicState());
    if(req.headers.get("Upgrade")!=="websocket")return new Response("WebSocket required",{status:426});
    const pair=new WebSocketPair(),client=pair[0],server=pair[1],url=new URL(req.url);
    const token=clean(url.searchParams.get("token"),80)||crypto.randomUUID(),name=clean(url.searchParams.get("name"),22)||"بازیکن",watch=url.searchParams.get("watch")==="1";
    server.accept();server.serializeAttachment({token,name,watch});this.sockets.set(token,server);
    let p=this.state.players.find(x=>x.token===token);
    if(!watch&&!p){if(this.state.players.length<2){p={token,name,online:true,joinedAt:Date.now()};this.state.players.push(p);}else this.state.spectators.push({token,name,online:true});}
    if(p){p.name=name;p.online=true;}else if(watch){let s=this.state.spectators.find(x=>x.token===token);if(!s)this.state.spectators.push({token,name,online:true});else s.online=true;}
    if(this.state.players.length===2&&this.state.phase==="waiting")this.state.phase="playing";
    await this.save();server.send(JSON.stringify({type:"welcome",token,state:this.publicState(),you:token}));
    this.broadcast({type:"state",state:this.publicState()});
    server.addEventListener("message",e=>this.message(token,e.data));
    server.addEventListener("close",()=>this.disconnect(token));
    server.addEventListener("error",()=>this.disconnect(token));
    return new Response(null,{status:101,webSocket:client});
  }
  publicState(){return {...this.state,players:this.state.players.map(p=>({...p})),spectators:this.state.spectators.length};}
  broadcast(m,except=null){const data=JSON.stringify(m);for(const [id,ws] of this.sockets){if(id===except)continue;try{ws.send(data);}catch{this.sockets.delete(id);}}}
  async disconnect(token){this.sockets.delete(token);if(this.state.activeShotBy===token)this.state.activeShotBy=null;const p=this.state.players.find(x=>x.token===token);if(p)p.online=false;const s=this.state.spectators.find(x=>x.token===token);if(s)s.online=false;await this.save();this.broadcast({type:"presence",token,online:false,state:this.publicState()});}
  async message(token,raw){
    let m;try{m=JSON.parse(raw);}catch{return;}if(!m||typeof m.type!=="string")return;
    const player=this.state.players.find(p=>p.token===token),isPlayer=!!player;
    if(m.type==="chat"){const text=String(m.text||"").trim().slice(0,400);if(!text)return;const msg={id:crypto.randomUUID(),type:"chat",token,name:player?.name||"تماشاگر",text,at:Date.now()};this.state.history.push(msg);this.state.history=this.state.history.slice(-100);await this.save();this.broadcast(msg);return;}
    if(m.type==="private"){const text=String(m.text||"").trim().slice(0,300),to=clean(m.to,80);if(!text||!to)return;const target=this.sockets.get(to);if(target)try{target.send(JSON.stringify({type:"private",from:player?.name||"بازیکن",text,at:Date.now()}));}catch{}return;}
    if(m.type==="sticker"){const sticker=String(m.sticker||"").slice(0,12);if(["🎱","👏","🔥","😂","😎","👍","💥","🏆"].includes(sticker))this.broadcast({type:"sticker",name:player?.name||"تماشاگر",sticker});return;}
    if(m.type==="shot"&&isPlayer&&this.state.phase==="playing"&&!this.state.activeShotBy&&this.state.players[this.state.turn]?.token===token){
      const dx=Number(m.shot?.dx),dy=Number(m.shot?.dy);if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.hypot(dx,dy)>1800)return;
      this.state.activeShotBy=token;
      this.state.history.push({type:"shot",by:token,shot:{dx,dy},at:Date.now()});this.state.history=this.state.history.slice(-100);await this.save();this.broadcast({type:"shot",by:token,shot:{dx,dy},turn:this.state.turn});return;
    }
    if(m.type==="sync"&&isPlayer){
      // Only the player who initiated the current shot may publish its settled snapshot.
      if(this.state.activeShotBy!==token||!Array.isArray(m.balls)||m.balls.length!==16)return;
      const cleanBalls=[];
      for(const b of m.balls){
        const x=Number(b.x),y=Number(b.y),vx=Number(b.vx),vy=Number(b.vy),n=Number(b.n);
        if(![x,y,vx,vy,n].every(Number.isFinite)||n<0||n>15||!Number.isInteger(n)||Math.abs(x)>2000||Math.abs(y)>1200||Math.abs(vx)>100||Math.abs(vy)>100)return;
        cleanBalls.push({x,y,vx,vy,n,alive:!!b.alive});
      }
      this.state.balls=cleanBalls;
      if(Number.isInteger(m.turn))this.state.turn=Math.max(0,Math.min(1,m.turn));
      if(m.winner!==undefined)this.state.winner=m.winner===null?null:clean(m.winner,30);
      if(m.groups&&typeof m.groups==="object")this.state.groups={0:m.groups[0]||null,1:m.groups[1]||null};
      this.state.activeShotBy=null;
      this.state.phase=this.state.winner?"finished":"playing";
      await this.save();this.broadcast({type:"state",state:this.publicState()},token);return;
    }
    if(m.type==="rematch"&&isPlayer&&this.state.players[0]?.token===token){this.state.balls=[];this.state.activeShotBy=null;this.state.turn=0;this.state.phase=this.state.players.length===2?"playing":"waiting";this.state.groups={};this.state.winner=null;await this.save();this.broadcast({type:"rematch",state:this.publicState()});return;}
    if(m.type==="result"&&isPlayer&&this.state.phase!=="finished"){const winner=clean(m.winner,22);if(winner){this.state.winner=winner;this.state.phase="finished";await this.save();this.broadcast({type:"result",winner});}}
  }
}
export class Matchmaker {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.queue=[];this.sockets=new Map();this.ready=this.load();}
  async load(){this.queue=await this.ctx.storage.get("queue")||[];}
  async save(){await this.ctx.storage.put("queue",this.queue);}
  async fetch(req){
    await this.ready;if(req.headers.get("Upgrade")!=="websocket")return json({queued:this.queue.length});
    const pair=new WebSocketPair(),client=pair[0],server=pair[1],u=new URL(req.url),token=clean(u.searchParams.get("token"),80),name=clean(u.searchParams.get("name"),22)||"بازیکن";
    if(!token)return json({error:"token required"},400);server.accept();this.sockets.set(token,server);
    server.addEventListener("message",e=>{let m;try{m=JSON.parse(e.data)}catch{return;}if(m.type==="cancel")this.remove(token);});
    server.addEventListener("close",()=>{this.remove(token);this.sockets.delete(token);});
    this.queue=this.queue.filter(x=>x.token!==token);const opponent=this.queue.shift();
    if(opponent){await this.save();const code="M"+crypto.randomUUID().replace(/-/g,"").slice(0,9).toUpperCase();const msg={type:"matched",room:code};try{server.send(JSON.stringify(msg));}catch{}try{this.sockets.get(opponent.token)?.send(JSON.stringify(msg));}catch{}}
    else{this.queue.push({token,name,at:Date.now()});await this.save();server.send(JSON.stringify({type:"queued",position:this.queue.length}));}
    return new Response(null,{status:101,webSocket:client});
  }
  async remove(token){this.queue=this.queue.filter(x=>x.token!==token);await this.save();}
}
export class Profiles {
  constructor(ctx,env){this.ctx=ctx;this.env=env;}
  async fetch(req){
    const u=new URL(req.url),id=clean(u.searchParams.get("id"),80);
    if(u.pathname.endsWith("/leaderboard")){const all=await this.ctx.storage.get("profiles")||{};return json(Object.values(all).sort((a,b)=>b.rating-a.rating).slice(0,30));}
    if(!id)return json({error:"profile id required"},400);
    const all=await this.ctx.storage.get("profiles")||{};
    if(req.method==="GET")return json(all[id]||{id,name:"بازیکن",rating:1000,wins:0,losses:0,games:0,createdAt:Date.now()});
    if(req.method==="POST"){const body=await req.json().catch(()=>({}));const old=all[id]||{id,rating:1000,wins:0,losses:0,games:0,createdAt:Date.now()};old.name=clean(body.name,22)||old.name;old.rating=Number.isFinite(Number(body.rating))?Math.max(100,Math.min(5000,Number(body.rating))):old.rating;old.wins=Number.isFinite(Number(body.wins))?Math.max(0,Number(body.wins)):old.wins;old.losses=Number.isFinite(Number(body.losses))?Math.max(0,Number(body.losses)):old.losses;old.games=Number.isFinite(Number(body.games))?Math.max(0,Number(body.games)):old.games;old.updatedAt=Date.now();all[id]=old;await this.ctx.storage.put("profiles",all);return json(old);}
    return json({error:"method not allowed"},405);
  }
}

export class Lobby {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.sessions=new Map();this.players=new Map();this.pending=new Map();}
  send(id,type,data){const ws=this.sessions.get(id);if(ws?.readyState===1)try{ws.send(JSON.stringify({type,data}))}catch{}}
  list(){return [...this.players.values()].map(p=>({id:p.id,name:p.name,status:p.status||"ready",avatar:"🎱",lastSeen:p.lastSeen||Date.now()}))}
  update(){const data=JSON.stringify({type:"playerListUpdate",data:this.list()});for(const ws of this.sessions.values())if(ws.readyState===1)try{ws.send(data)}catch{}}
  async fetch(req){
    if(req.headers.get("Upgrade")!=="websocket")return json({ok:true,online:this.players.size});
    const u=new URL(req.url),id=clean(u.searchParams.get("token"),80),name=clean(u.searchParams.get("name"),22)||"بازیکن";
    if(!id)return json({error:"token required"},400);
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();
    const old=this.sessions.get(id);if(old&&old.readyState===1)try{old.close(4001,"reconnected")}catch{}
    this.sessions.set(id,server);this.players.set(id,{id,name,status:"ready",lastSeen:Date.now()});
    server.send(JSON.stringify({type:"welcome",data:{id}}));server.send(JSON.stringify({type:"playerListUpdate",data:this.list()}));this.update();
    server.addEventListener("message",e=>this.message(id,e.data));
    server.addEventListener("close",()=>this.disconnect(id,server));
    server.addEventListener("error",()=>this.disconnect(id,server));
    return new Response(null,{status:101,webSocket:client});
  }
  disconnect(id,ws){
    if(this.sessions.get(id)!==ws)return;
    this.sessions.delete(id);this.players.delete(id);
    const incoming=this.pending.get(id);if(incoming){this.pending.delete(id);const challenger=this.players.get(incoming.fromId);if(challenger){challenger.status="ready";this.send(incoming.fromId,"gameRequestCancelled",{reason:"بازیکن قطع شد"})}}
    for(const [target,req] of this.pending){if(req.fromId===id){this.pending.delete(target);const receiver=this.players.get(target);if(receiver)receiver.status="ready";this.send(target,"gameRequestCancelled",{reason:"بازیکن قطع شد"})}}
    this.update();
  }
  async message(id,raw){
    let m;try{m=JSON.parse(raw)}catch{return}
    const d=m.data||{},p=this.players.get(id);if(!p)return;
    p.lastSeen=Date.now();
    if(m.type==="heartbeat"||m.type==="ping"){this.send(id,"pong");return}
    if(m.type==="setStatus"){const allowed=["ready","searching","playing"];if(allowed.includes(d.status)){p.status=d.status;this.update()}return}
    if(m.type==="updateName"){p.name=clean(d.name,22)||p.name;this.update();return}
    if(m.type==="requestGame"){
      const targetId=String(d.targetId||""),target=this.players.get(targetId);
      if(!target||!this.sessions.has(targetId))return this.send(id,"gameRequestError",{message:"این بازیکن دیگر آنلاین نیست"});
      if(targetId===id)return this.send(id,"gameRequestError",{message:"نمی‌توانی به خودت درخواست بدهی"});
      if(target.status!=="ready"||p.status!=="ready")return this.send(id,"gameRequestError",{message:"یکی از بازیکنان در حال بازی یا جست‌وجوی حریف است"});
      this.pending.set(targetId,{fromId:id,fromName:p.name,at:Date.now()});p.status="requesting";target.status="requested";
      this.send(targetId,"gameRequest",{fromId:id,fromName:p.name});this.send(id,"requestSent",{targetId,targetName:target.name});this.update();return;
    }
    if(m.type==="acceptGame"){
      const req=this.pending.get(id);if(!req||req.fromId!==String(d.fromId||""))return this.send(id,"gameRequestError",{message:"درخواست بازی منقضی شده است"});
      const challenger=this.players.get(req.fromId);if(!challenger||!this.sessions.has(req.fromId))return this.send(id,"gameRequestError",{message:"بازیکن درخواست‌دهنده آفلاین شد"});
      this.pending.delete(id);const room="L"+crypto.randomUUID().replace(/-/g,"").slice(0,9).toUpperCase();
      p.status="playing";challenger.status="playing";
      this.send(id,"gameMatched",{room,opponent:challenger.name});this.send(req.fromId,"gameMatched",{room,opponent:p.name});this.update();return;
    }
    if(m.type==="rejectGame"){
      const req=this.pending.get(id);if(!req||req.fromId!==String(d.fromId||""))return;
      this.pending.delete(id);p.status="ready";const challenger=this.players.get(req.fromId);if(challenger){challenger.status="ready";this.send(req.fromId,"gameRejected",{byName:p.name})}this.update();return;
    }
  }
}

export default {
 async fetch(request,env){
  const u=new URL(request.url);
  if(u.pathname==="/api/health")return json({ok:true,service:"8bol",features:["rooms","matchmaking","profiles","leaderboard","workers-ai"]});
  if(u.pathname==="/api/ai"&&request.method==="POST"){
   if(!env.AI)return json({reply:"Workers AI در این حساب فعال نیست."},503);
   const b=await request.json().catch(()=>({})),mode=b.mode==="shot"?"shot":"chat";
   const prompt=mode==="shot"?"برای وضعیت بیلیارد زیر یک ضربه پیشنهاد بده. فقط JSON معتبر با کلیدهای dx و dy و عدد بین -120 تا 120 بده. وضعیت: "+JSON.stringify(b.state||{}):String(b.message||"").slice(0,1200);
   const history=Array.isArray(b.messages)?b.messages.slice(-12).filter(x=>x&&["user","assistant"].includes(x.role)&&typeof x.content==="string").map(x=>({role:x.role,content:x.content.slice(0,1200)})):[{role:"user",content:String(b.message||"").slice(0,1200)}];const messages=[{role:"system",content:mode==="shot"?"You are a pool 8-ball strategy engine. Return only JSON with numeric dx and dy.":"تو مربی دوستانه بیلیارد ۸ توپ هستی. فارسی پاسخ بده، کوتاه و دقیق و محترمانه."},...(mode==="shot"?[{role:"user",content:prompt}]:history)];
   try{const result=await env.AI.run("@cf/google/gemma-4-26b-a4b-it",{messages,max_tokens:mode==="shot"?80:240,chat_template_kwargs:{enable_thinking:false}});if(mode==="shot"){const raw=result.response||"{}";const match=raw.match(/\{[\s\S]*\}/);const shot=match?JSON.parse(match[0]):{dx:40,dy:0};let dx=Math.max(-120,Math.min(120,Number(shot.dx)||0)),dy=Math.max(-120,Math.min(120,Number(shot.dy)||0));if(Math.hypot(dx,dy)<8){dx=65;dy=18;}return json({shot:{dx,dy}});}return json({reply:result.response||"پاسخی دریافت نشد."});}catch{return json({reply:"فعلاً پاسخ هوشمند در دسترس نیست."},502);}
  }
  if(u.pathname==="/api/profile"||u.pathname==="/api/leaderboard"){const id=env.PROFILES.idFromName("global-profiles");return env.PROFILES.get(id).fetch(request);}
  if(u.pathname==="/api/lobby"){const id=env.LOBBY.idFromName("global-lobby");return env.LOBBY.get(id).fetch(request);}
  if(u.pathname==="/api/match"){const id=env.MATCHMAKER.idFromName("global-queue");return env.MATCHMAKER.get(id).fetch(request);}
  if(u.pathname.startsWith("/ws/")){const code=clean(u.pathname.split("/").pop(),32);if(!code)return json({error:"invalid room"},400);const id=env.ROOMS.idFromName(code);return env.ROOMS.get(id).fetch(request);}
  return env.ASSETS.fetch(request);
 }
};
