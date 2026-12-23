/* Връзка между телефона и екрана на Кабинета (Cloudflare Worker + Durable Object).
   Препраща кратки съобщения в „стая“ с дълъг случаен код. Не записва нищо. */
import { DurableObject } from 'cloudflare:workers';

const ORIGINS = ['https://ioptics-bg.com', 'https://www.ioptics-bg.com'];
const MAX_PHONES = 4, MAX_MSG = 4096;

export default {
  async fetch(req, env) {
    const u = new URL(req.url), m = u.pathname.match(/^\/r\/([A-Za-z0-9_-]{22,40})$/), role = u.searchParams.get('role');
    if (!m || (role !== 'tv' && role !== 'phone')) return new Response('Kabinet relay', { status: u.pathname === '/' ? 200 : 404 });
    const o = req.headers.get('Origin') || '';
    if (!ORIGINS.includes(o) && !(env.ALLOW_LOCAL === '1' && /^http:\/\/localhost(:\d+)?$/.test(o))) return new Response('Forbidden', { status: 403 });
    if ((req.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    return env.ROOM.getByName(m[1]).fetch(req);
  }
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  open(tag, except) { return this.ctx.getWebSockets(tag).filter(w => w !== except && w.readyState === 1); }
  send(list, msg) { const s = typeof msg === 'string' ? msg : JSON.stringify(msg); for (const w of list) { try { w.send(s); } catch (e) {} } }
  async fetch(req) {
    const role = new URL(req.url).searchParams.get('role');
    const [client, server] = Object.values(new WebSocketPair());
    const old = this.open(role);
    // Новият екран замества стария; при твърде много телефони отпада най-старият.
    if (role === 'tv') old.forEach(w => w.close(4000, 'replaced'));
    else if (old.length >= MAX_PHONES) {
      old.sort((a, b) => a.deserializeAttachment() - b.deserializeAttachment()).slice(0, old.length - MAX_PHONES + 1).forEach(w => w.close(4000, 'replaced'));
    }
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment(Date.now());
    if (role === 'tv') {
      const n = this.open('phone').length;
      this.send([server], { t: 'phones', n });
      this.send(this.open('phone'), { t: 'tv', on: true });
    } else {
      this.send([server], { t: 'tv', on: this.open('tv').length > 0 });
      this.send(this.open('tv'), { t: 'phones', n: this.open('phone').length });
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > MAX_MSG) { ws.close(1009, 'too big'); return; }
    this.send(this.open(this.ctx.getTags(ws)[0] === 'tv' ? 'phone' : 'tv'), msg);
  }
  webSocketClose(ws) { this.left(ws); try { ws.close(); } catch (e) {} }
  webSocketError(ws) { this.left(ws); }
  left(ws) {
    if (this.ctx.getTags(ws)[0] === 'tv') { if (!this.open('tv', ws).length) this.send(this.open('phone'), { t: 'tv', on: false }); }
    else this.send(this.open('tv'), { t: 'phones', n: this.open('phone', ws).length });
  }
}
