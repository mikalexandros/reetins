// Minimal stand-in for supabase-js v2 (UMD global `supabase`), talking to server.js.
(function(){
  "use strict";
  const listeners = new Set(); // {table, event, filter:[col,val]|null, cb, ch}
  let es = null, open = false; const waiting = [];
  const delay = () => (window.__mockDelay || 0);
  function ensure(){
    if(es) return;
    es = new EventSource("/events");
    es.onopen = () => { open = true; waiting.splice(0).forEach(f => f()); };
    es.onmessage = ev => {
      const m = JSON.parse(ev.data);
      for(const l of [...listeners]){
        if(l.ch.closed || l.ch.paused) continue;
        if(l.table !== m.table) continue;
        if(l.event !== "*" && l.event !== m.eventType) continue;
        if(l.filter){
          if(m.eventType === "DELETE") continue; // real Supabase: DELETE not filterable
          const [c, v] = l.filter; if(String(m.new[c]) !== String(v)) continue;
        }
        const p = {schema:"public", table:m.table, eventType:m.eventType, new:m.new, old:m.old, commit_timestamp:new Date().toISOString()};
        setTimeout(() => l.cb(p), +(window.__mockRealtimeDelay || 30));
      }
    };
    es.onerror = () => { open = false; };
  }
  class Q {
    constructor(t){ this.q = {table:t, op:"select", filters:[], payload:null, single:null, ret:false}; }
    select(){ if(this.q.op !== "select") this.q.ret = true; return this; }
    insert(r){ this.q.op = "insert"; this.q.payload = r; return this; }
    upsert(r){ this.q.op = "upsert"; this.q.payload = r; return this; }
    update(r){ this.q.op = "update"; this.q.payload = r; return this; }
    delete(){ this.q.op = "delete"; return this; }
    eq(c, v){ this.q.filters.push([c, v]); return this; }
    in(){ return this; } order(){ return this; } limit(){ return this; } range(){ return this; }
    maybeSingle(){ this.q.single = "maybe"; return this; }
    single(){ this.q.single = "one"; return this; }
    then(ok, nee){
      if(window.__mockOffline) return Promise.resolve({data:null, error:{code:"NETWORK", message:"offline"}}).then(ok, nee);
      return fetch("/db?delay=" + delay(), {method:"POST", body:JSON.stringify(this.q)}).then(r => r.json()).then(ok, nee);
    }
  }
  class Channel {
    constructor(name){ this.name = name; this.mine = []; this.closed = false; }
    on(type, f, cb){
      if(type !== "postgres_changes") return this;
      let filter = null;
      if(f.filter){ const m = /^(\w+)=eq\.(.*)$/.exec(f.filter); if(m) filter = [m[1], m[2]]; }
      const l = {table:f.table, event:f.event || "*", filter, cb, ch:this};
      this.mine.push(l); listeners.add(l); return this;
    }
    subscribe(cb){
      ensure();
      const go = () => { if(!this.closed) setTimeout(() => cb && cb("SUBSCRIBED"), 50); };
      if(open) go(); else waiting.push(go);
      this.statusCb = cb;
      return this;
    }
  }
  const channels = new Set();
  window.supabase = {
    createClient(){
      return {
        from: t => new Q(t),
        rpc: (fn, args) => ({ then(ok, nee){
          if(window.__mockOffline) return Promise.resolve({data:null, error:{code:"NETWORK"}}).then(ok, nee);
          return fetch("/db", {method:"POST", body:JSON.stringify({op:"rpc", fn, args})}).then(r => r.json()).then(ok, nee);
        }}),
        channel(name){ const c = new Channel(name); channels.add(c); return c; },
        removeChannel(c){ c.closed = true; c.mine.forEach(l => listeners.delete(l)); channels.delete(c); return Promise.resolve("ok"); }
      };
    }
  };
  // Test hooks: simulate a dropped connection and recovery.
  window.__mock = {
    drop(){ for(const c of channels){ c.paused = true; c.statusCb && c.statusCb("CHANNEL_ERROR"); } },
    restore(){ for(const c of channels){ c.paused = false; c.statusCb && c.statusCb("SUBSCRIBED"); } },
    channels: () => channels.size
  };
})();
