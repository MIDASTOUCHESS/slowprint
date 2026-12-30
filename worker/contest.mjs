import { CONFIG, projectDecode, projectEncode } from '../config/settings.js';

const reply = (data, status=200) => Response.json(data, {
  status, headers: {'cache-control':'no-store', 'x-content-type-options':'nosniff'}
});

export function month(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Europe/Warsaw', year:'numeric', month:'2-digit'
  }).formatToParts(date);
  const part = type => parts.find(x=>x.type===type).value;
  return part('year')+'-'+part('month');
}

async function readEntry(request) {
  const reader = request.body.getReader();
  const buffer = new Uint8Array(16384);
  let length = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    if (length + value.length > buffer.length) {
      await reader.cancel();
      throw Error('Oversize');
    }
    buffer.set(value,length);
    length += value.length;
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,length)));
}

// Accept a design for jury review only. No price, production status or STL from the client.
export function validate(data, edition) {
  const {accepted,code,email,title}=data;
  if (data.edition!==edition || accepted!==true ||
      typeof email!=='string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof title!=='string' || title.trim().length<3 || title.length>80 ||
      /[\x00-\x1f\x7f]/.test(title+email) || typeof code!=='string') throw Error('Invalid entry');
  const p = projectDecode(code);
  if (projectEncode(p)!==code ||
      !CONFIG.printMaterials.includes(p.materialId) ||
      !Object.values(p.colors).every(c=>CONFIG.printColors.includes(c)) ||
      ![p.w,p.d,p.h].every((v,i)=>v>0 && v<=CONFIG.bed[i]) ||
      p.wall<=0 || p.floor<=0 || p.floor>=p.h || p.wall*2>=Math.min(p.w,p.d))
    throw Error('Invalid design');
  return [edition,email.toLowerCase(),title.trim(),code];
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    if(url.pathname!=='/api/contest') return env.ASSETS.fetch(request);
    const edition = month(new Date());
    const rulesUrl = env.CONTEST_RULES;
    const active = Boolean(env.CONTEST_DB && env.CONTEST_LIMIT &&
      env.CONTEST_EDITION===edition && /^\/[a-zA-Z0-9_-][a-zA-Z0-9._/-]*$/.test(rulesUrl) &&
      !rulesUrl.includes('..'));
    if(request.method==='GET') return reply(active?{active,edition,rulesUrl}:{active:false});
    if(request.method!=='POST') return reply({ok:false},405);
    if(!active) return reply({ok:false},403);
    if(request.headers.get('Origin')!==url.origin ||
       request.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')
      return reply({ok:false},403);
    try {
      const limit = await env.CONTEST_LIMIT.limit({key:request.headers.get('CF-Connecting-IP') || 'unknown'});
      if (!limit.success) return reply({ok:false},429);
      let fields;
      try { fields = validate(await readEntry(request),edition); }
      catch { return reply({ok:false},400); }
      const result = await env.CONTEST_DB.prepare(
        'INSERT INTO contest_entries (edition,email,title,code,rules_url) VALUES (?,?,?,?,?) ON CONFLICT(edition,email) DO NOTHING'
      ).bind(...fields,rulesUrl).run();
      if(!result.success) return reply({ok:false},503);
      return result.meta.changes===1 ? reply({ok:true},201) : reply({ok:false},409);
    } catch { return reply({ok:false},503); }
  }
};
