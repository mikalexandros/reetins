// Mock Supabase for testing Reetins offline: in-memory tables, PostgREST-ish ops, SSE realtime.
// Usage: node test/server.js [port] [path/to/index.html]   (default: ../index.html)
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = +process.argv[2] || 8787;
const HTML = process.argv[3] || path.join(__dirname, "..", "index.html");
const MOCK = path.join(__dirname, "mock-supabase.js");

// Table definitions: primary key and allowed columns. EXTRA columns can be enabled via /config (simulates migrations).
const BASE = {
  rooms:   {pk:["code"], cols:["code","ts"]},
  claims:  {pk:["room","naam"], cols:["room","naam","apparaat","ts"]},
  films:   {pk:["id"], cols:["id","room","titel","jaar","door","ts"]},
  posters: {pk:["film"], cols:["film","room","data"]},
  invoer:  {pk:["film","speler"], cols:["film","speler","room","vooraf","achteraf","eigen"]},
};
let DEF = JSON.parse(JSON.stringify(BASE));
let EXTRA_TABLES = {}; // name -> {pk, cols, grants}
const GRANTS = { rooms:["select"], claims:["select","insert","update"], films:["select","insert","delete"],
  posters:["select","insert","update"], invoer:["select","insert","update"] };
let grants = JSON.parse(JSON.stringify(GRANTS));
let db = {}; for(const t in DEF) db[t] = [];
let failNext = null; // {op, table, code} to simulate an error once
const clients = new Set();
const log = [];

function reset(){ DEF = JSON.parse(JSON.stringify(BASE)); grants = JSON.parse(JSON.stringify(GRANTS)); db = {}; for(const t in DEF) db[t] = []; failNext = null; }
const now = () => Date.now();
const key = (t, r) => DEF[t].pk.map(k => String(r[k])).join("|");
const err = (code, message) => ({data:null, error:{code, message}});
const half = v => v == null || (typeof v === "number" && v >= 0.5 && v <= 5 && v*2 === Math.round(v*2));

function check(t, r){
  if(t === "invoer") for(const k of ["vooraf","achteraf","eigen"]) if(k in r && !half(r[k])) return "23514";
  if(t === "films"){
    if(!r.titel || !String(r.titel).trim() || String(r.titel).trim().length > 120) return "23514";
    if(r.jaar != null && (r.jaar < 1888 || r.jaar > 2100)) return "23514";
    if(!["alex","senne"].includes(r.door)) return "23514";
    if(!db.rooms.some(x => x.code === r.room)) return "23503";
  }
  if(t === "claims" && !["alex","senne"].includes(r.naam)) return "23514";
  if((t === "posters" || t === "invoer") && !db.films.some(f => f.id === r.film && f.room === r.room)) return "23503";
  if(t === "posters" && !(String(r.data).startsWith("data:image/") && String(r.data).length <= 250000)) return "23514";
  for(const [c, fn] of Object.entries((DEF[t].checks)||{})) if(c in r && !fn(r[c])) return "23514";
  return null;
}
function defaults(t, r){
  const o = {};
  for(const c of DEF[t].cols) o[c] = null;
  if(t === "films"){ o.id = crypto.randomUUID(); o.ts = now(); }
  if(t === "rooms" || t === "claims") o.ts = now();
  for(const [c, v] of Object.entries(DEF[t].defaults || {})) o[c] = typeof v === "function" ? v() : v;
  return Object.assign(o, r);
}
function broadcast(table, eventType, nw, old){
  const msg = "data: " + JSON.stringify({table, eventType, new: nw || {}, old: old || {}}) + "\n\n";
  for(const c of clients) c.write(msg);
}
function match(r, filters){ return filters.every(([c, v]) => String(r[c]) === String(v)); }

function run(q){
  const {table:t, op, filters = [], payload, single, ret} = q;
  log.push({t:now(), table:t, op, filters, payload: payload && JSON.stringify(payload).slice(0, 200)});
  if(op === "rpc") return rpc(q.fn, q.args);
  if(!DEF[t]) return err("42P01", "relation does not exist: " + t);
  if(failNext && failNext.table === t && failNext.op === op){ const c = failNext.code; failNext = null; return err(c, "simulated failure"); }
  const g = grants[t] || [];
  const need = op === "upsert" ? ["insert","update"] : [op];
  if(!need.every(n => g.includes(n))) return err("42501", "permission denied for table " + t);
  if(payload){
    const rows = Array.isArray(payload) ? payload : [payload];
    for(const r of rows) for(const c of Object.keys(r)) if(!DEF[t].cols.includes(c))
      return err("PGRST204", "Could not find the '" + c + "' column of '" + t + "' in the schema cache");
  }
  for(const [c] of filters) if(!DEF[t].cols.includes(c)) return err("42703", "column " + c + " does not exist");
  let out = [];
  if(op === "select"){
    out = db[t].filter(r => match(r, filters)).map(r => ({...r}));
  } else if(op === "insert" || op === "upsert"){
    const rows = Array.isArray(payload) ? payload : [payload];
    for(const r0 of rows){
      const k = DEF[t].pk.every(c => c in r0) ? key(t, r0) : null;
      const idx = k == null ? -1 : db[t].findIndex(x => key(t, x) === k);
      if(idx >= 0 && op === "insert") return err("23505", "duplicate key");
      if(idx >= 0){
        const merged = {...db[t][idx], ...r0};
        const c = check(t, merged); if(c) return err(c, "check failed");
        const old = db[t][idx]; db[t][idx] = merged; out.push({...merged});
        broadcast(t, "UPDATE", merged, old);
      } else {
        const row = defaults(t, r0);
        const c = check(t, row); if(c) return err(c, "check failed");
        db[t].push(row); out.push({...row});
        broadcast(t, "INSERT", row, null);
      }
    }
  } else if(op === "update"){
    for(const r of db[t]) if(match(r, filters)){
      const merged = {...r, ...payload};
      const c = check(t, merged); if(c) return err(c, "check failed");
      Object.assign(r, payload); out.push({...r}); broadcast(t, "UPDATE", r, null);
    }
  } else if(op === "delete"){
    const gone = db[t].filter(r => match(r, filters));
    db[t] = db[t].filter(r => !match(r, filters));
    for(const r of gone){
      out.push({...r});
      const pkOnly = {}; DEF[t].pk.forEach(c => pkOnly[c] = r[c]);
      broadcast(t, "DELETE", null, pkOnly);
      if(t === "films") for(const ct of ["posters","invoer", ...Object.keys(EXTRA_TABLES).filter(n => EXTRA_TABLES[n].cascadeFilm)]){
        const g2 = db[ct].filter(x => x.film === r.id);
        db[ct] = db[ct].filter(x => x.film !== r.id);
        for(const x of g2){ const pk = {}; DEF[ct].pk.forEach(c => pk[c] = x[c]); broadcast(ct, "DELETE", null, pk); }
      }
      if(t === "rooms") for(const ct of Object.keys(db)) if(ct !== "rooms" && DEF[ct].cols.includes("room")) db[ct] = db[ct].filter(x => x.room !== r.code);
    }
  } else return err("400", "unknown op " + op);
  if(op !== "select" && !ret) out = null;
  if(single === "one"){ if(!out || out.length !== 1) return err("PGRST116", "expected one row"); return {data: out[0], error: null}; }
  if(single === "maybe"){ if(out && out.length > 1) return err("PGRST116", "multiple rows"); return {data: out && out[0] || null, error: null}; }
  return {data: out, error: null};
}
function rpc(fn, args){
  if(fn === "nieuwe_room"){
    let c = null;
    for(let n = 1; n <= 9; n++) if(!db.rooms.some(r => r.code === String(n))){ c = String(n); break; }
    if(!c){
      const empty = db.rooms.filter(r => !db.films.some(f => f.room === r.code) && r.ts < now() - 86400000).sort((a,b) => a.ts - b.ts)[0];
      if(!empty) return {data: null, error: null};
      c = empty.code; run({table:"rooms", op:"delete", filters:[["code", c]]});
    }
    db.rooms.push({code: c, ts: now()});
    return {data: c, error: null};
  }
  if(DEF.__rpc && DEF.__rpc[fn]) return DEF.__rpc[fn](args);
  return err("PGRST202", "function not found " + fn);
}

function body(req){ return new Promise(ok => { let b = ""; req.on("data", d => b += d); req.on("end", () => ok(b ? JSON.parse(b) : {})); }); }
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  try{
    if(u.pathname === "/" || u.pathname === "/index.html"){
      let html = fs.readFileSync(HTML, "utf8");
      html = html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js[^"]*"[^>]*><\/script>/, '<script src="/mock-supabase.js"></script>');
      res.writeHead(200, {"content-type":"text/html; charset=utf-8", "cache-control":"no-store"}); return res.end(html);
    }
    if(u.pathname === "/mock-supabase.js"){ res.writeHead(200, {"content-type":"text/javascript", "cache-control":"no-store"}); return res.end(fs.readFileSync(MOCK)); }
    if(u.pathname === "/events"){
      res.writeHead(200, {"content-type":"text/event-stream", "cache-control":"no-store", connection:"keep-alive"});
      res.write(": hi\n\n"); clients.add(res); req.on("close", () => clients.delete(res)); return;
    }
    if(u.pathname === "/db" && req.method === "POST"){
      const q = await body(req);
      const delay = +(u.searchParams.get("delay") || 0);
      const r = run(q);
      if(delay) await new Promise(ok => setTimeout(ok, delay));
      res.writeHead(200, {"content-type":"application/json"}); return res.end(JSON.stringify(r));
    }
    // Test control endpoints
    if(u.pathname === "/reset"){ reset(); res.writeHead(200); return res.end("ok"); }
    if(u.pathname === "/state"){ res.writeHead(200, {"content-type":"application/json"}); return res.end(JSON.stringify({db, def: Object.fromEntries(Object.entries(DEF).filter(([k]) => !k.startsWith("__")).map(([k, v]) => [k, {pk: v.pk, cols: v.cols}])), grants})); }
    if(u.pathname === "/log"){ res.writeHead(200, {"content-type":"application/json"}); return res.end(JSON.stringify(log.slice(-300))); }
    if(u.pathname === "/fail" && req.method === "POST"){ failNext = await body(req); res.writeHead(200); return res.end("ok"); }
    if(u.pathname === "/seed" && req.method === "POST"){
      const s = await body(req);
      for(const t in s){ if(!db[t]) continue; for(const r of s[t]) db[t].push(defaults(t, r)); }
      res.writeHead(200); return res.end("ok");
    }
    if(u.pathname === "/migrate" && req.method === "POST"){
      // {addCols:{films:["notitie"]}, grants:{films:["update"]}, tables:{name:{pk,cols,grants,cascadeFilm}}}
      const m = await body(req);
      for(const [t, cs] of Object.entries(m.addCols || {})) for(const c of cs) if(!DEF[t].cols.includes(c)){ DEF[t].cols.push(c); db[t].forEach(r => r[c] = null); }
      for(const [t, gs] of Object.entries(m.grants || {})) grants[t] = [...new Set([...(grants[t] || []), ...gs])];
      for(const [t, d] of Object.entries(m.tables || {})){ DEF[t] = {pk: d.pk, cols: d.cols}; db[t] = db[t] || []; grants[t] = d.grants || ["select"]; EXTRA_TABLES[t] = d; }
      res.writeHead(200); return res.end("ok");
    }
    res.writeHead(404); res.end("not found");
  }catch(e){ res.writeHead(500); res.end(String(e && e.stack || e)); }
});
server.listen(PORT, () => console.log("mock supabase on http://localhost:" + PORT));
