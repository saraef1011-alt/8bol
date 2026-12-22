export class Room {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.clients = new Map(); this.state = { players: [], balls: [], turn: 0, status: "waiting", groups: {}, winner: null }; }
  async fetch(req) {
    const pair = new WebSocketPair(); const [client, server] = Object.values(pair);
    server.accept(); const id = crypto.randomUUID(); this.clients.set(id, server);
    server.send(JSON.stringify({type:"state", state:this.state, id}));
    server.addEventListener("message", e => this.message(id, e.data));
    server.addEventListener("close", () => { this.clients.delete(id); this.broadcast({type:"presence", id, online:false}); });
    return new Response(null, {status:101, webSocket:client});
  }
  message(id, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === "join") {
      if (!this.state.players.some(p => p.id === id) && this.state.players.length < 2) this.state.players.push({id, name:String(m.name||"بازیکن").slice(0,20), online:true});
      if (this.state.players.length === 2) this.state.status = "playing";
      this.broadcast({type:"state",state:this.state});
    } else if (m.type === "shot" && this.state.status === "playing" && this.state.players[this.state.turn]?.id === id) {
      this.broadcast({type:"shot", shot:m.shot, by:id});
    } else if (m.type === "sync" && this.state.players.some(p=>p.id===id)) {
      this.broadcast({type:"sync", balls:m.balls, turn:m.turn, groups:m.groups, winner:m.winner});
    } else if (m.type === "chat") {
      this.broadcast({type:"chat", name:this.state.players.find(p=>p.id===id)?.name||"بازیکن", text:String(m.text||"").slice(0,300)});
    } else if (m.type === "rematch") {
      this.state = {players:this.state.players, balls:[], turn:0, status:"playing", groups:{}, winner:null};
      this.broadcast({type:"rematch",state:this.state});
    }
  }
  broadcast(data) { const s=JSON.stringify(data); for (const ws of this.clients.values()) try { ws.send(s); } catch {} }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/ai" && request.method === "POST") {
      if (!env.AI) return Response.json({reply:"هوش مصنوعی هنوز در تنظیمات Cloudflare فعال نشده است."},{status:503});
      const body = await request.json();
      const messages = [{role:"system",content:"تو مربی و حریف دوستانه بازی بیلیارد ۸ توپ هستی. فارسی پاسخ بده، قوانین استاندارد را توضیح بده و در چت محترمانه و کوتاه باش."},{role:"user",content:String(body.message||"").slice(0,1000)}];
      const result = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {messages, max_tokens:220});
      return Response.json({reply:result.response||"الان نتونستم پاسخ بدم."});
    }
    if (url.pathname.startsWith("/ws/")) {
      const room = url.pathname.split("/").pop().replace(/[^a-zA-Z0-9_-]/g,"").slice(0,32);
      const id = env.ROOMS.idFromName(room || "quick-match");
      return env.ROOMS.get(id).fetch(request);
    }
    if (url.pathname === "/api/health") return Response.json({ok:true, service:"8bol"});
    return env.ASSETS.fetch(request);
  }
};