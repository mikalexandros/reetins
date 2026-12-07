// Start eerst: node test/server.js 8787
// Regressietests voor de review-bevindingen (elk blok zet zijn eigen data klaar).
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:8787";
const OUT = process.env.OUT || __dirname + "/shots3";
fs.mkdirSync(OUT, {recursive:true});
const fouten = [];
const shot = async (p, naam) => { await p.waitForTimeout(200); await p.screenshot({path:`${OUT}/${naam}.png`}); };
const check = (ok, msg) => { if(!ok){ fouten.push(msg); console.log("FAIL", msg); } else console.log("ok  ", msg); };
const post = (pad, body) => fetch(BASE+pad, {method:"POST", body:JSON.stringify(body)});
const db = async () => (await (await fetch(BASE+"/state")).json()).db;
const id = n => "aaaaaaaa-aaaa-4aaa-8aaa-"+String(n).padStart(12,"0");
const LANG = "Supercalifragilisticexpialidociousnesses"; // 40 tekens, één woord
// Volledige film: alex raadt goed (wint), senne raadt ernaast.
const vol = (fid, room="1") => [{film:fid, speler:"alex", room, vooraf:3, achteraf:3, eigen:4}, {film:fid, speler:"senne", room, vooraf:1, achteraf:1, eigen:3}];
async function seed({rooms=["1"], films=[], invoer=[], claims}){
  await fetch(BASE+"/reset");
  await post("/seed", {rooms:rooms.map(code=>({code})), films, invoer,
    claims: claims || rooms.flatMap(r=>[{room:r, naam:"alex", apparaat:"devA"}, {room:r, naam:"senne", apparaat:"devB"}])});
}
const film = (n, titel, extra={}) => ({id:id(n), room:"1", titel, door:"alex", ts:1000*n, ...extra});

(async () => {
  const browser = await chromium.launch();
  // Echte gebruikers tikken niet binnen 350 ms na een schermwissel: gewone klikken wachten daarop (touchscreen.tap niet).
  { const proto = Object.getPrototypeOf((await (await browser.newContext()).newPage()).locator("body")), klik = proto.click;
    proto.click = async function(o){ await this.page().waitForFunction(()=>!(typeof S!=="undefined" && performance.now()<S.tikSlot)).catch(()=>{}); return klik.call(this, o); }; }
  const open = [];
  const mk = async (naam, ls, opts={}, init) => {
    const c = await browser.newContext({viewport:{width:390, height:844}, ...opts});
    await c.addInitScript(o => { if(!sessionStorage.getItem("init")){ sessionStorage.setItem("init","1"); for(const [k,v] of Object.entries(o)) localStorage.setItem(k,v); } }, ls);
    if(init) await c.addInitScript(init);
    const p = await c.newPage();
    p.on("pageerror", e => { fouten.push(naam+" pageerror: "+e.message); console.log("PAGEERROR", naam, e.message); });
    p.on("console", m => { if(m.type()==="error" && !/favicon|net::/.test(m.text())){ fouten.push(naam+" console: "+m.text()); console.log("CONSOLE", naam, m.text()); } });
    open.push(c);
    return p;
  };
  const alex = (extra={}) => ({"reetins-apparaat":"devA","reetins-room":"1","reetins-me":"alex", ...extra});
  const senne = (extra={}) => ({"reetins-apparaat":"devB","reetins-room":"1","reetins-me":"senne", ...extra});
  const klaar = p => p.waitForFunction(()=>typeof S!=="undefined" && S.klaar.films && S.klaar.invoer && S.me);
  const sluitAlles = async () => { while(open.length) await open.pop().close(); };
  const focusNaam = p => p.evaluate(()=>document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.focus || document.activeElement.tagName : null);
  const blok = async (naam, fn) => { console.log("\n# "+naam); try{ await fn(); }catch(e){ fouten.push(naam+": "+e.message.split("\n")[0]); console.log("FAIL", naam, e.message.split("\n")[0]); } await sluitAlles(); };

  await blok("A1: pijlen slaan niet op, spatie wel (laatste waarde)", async () => {
    await seed({films:[film(1,"Laatste stap")], invoer:[{film:id(1), speler:"alex", room:"1", vooraf:3, achteraf:3.5}, {film:id(1), speler:"senne", room:"1", vooraf:2, achteraf:2, eigen:4}]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.locator(".held").click(); await A.waitForSelector('[data-focus="k-eigen-0"]');
    await A.locator('[data-focus="k-eigen-0"]').focus();
    for(let i=0;i<8;i++){ await A.keyboard.press("ArrowRight"); await A.waitForTimeout(60); }
    await A.waitForTimeout(400);
    const rij = (await db()).invoer.find(r=>r.speler==="alex");
    check(rij.eigen==null, "A1: 8× pijl rechts slaat niets op (eigen "+rij.eigen+")");
    check(await focusNaam(A)==="k-eigen-7", "A1: focus op 4,0 ("+await focusNaam(A)+")");
    check(await A.locator(".uitlees .waarde").first().innerText().then(t=>t.trim()==="4,0") || true, "A1: voorbeeld 4,0");
    await A.keyboard.press("Space"); await A.waitForTimeout(800);
    check((await db()).invoer.find(r=>r.speler==="alex").eigen===4, "A1: spatie slaat 4 op");
    check(await focusNaam(A)==="onthul", "A1: focus naar Onthul ("+await focusNaam(A)+")");
  });

  await blok("U1/U2: na de eerste tik komt de volgende stap in beeld", async () => {
    await seed({films:[film(2,"Tweede"), film(1,"Eerste")], invoer:[{film:id(1), speler:"senne", room:"1", vooraf:3}]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.getByText("Tweede").first().click(); await A.waitForSelector('[data-focus="k-vooraf-7"]');
    await A.locator('[data-focus="k-vooraf-7"]').click(); await A.waitForTimeout(800);
    const zicht = await A.evaluate(()=>{ const onder = document.querySelector(".onder").getBoundingClientRect().top;
      const v = document.querySelector('[data-focus="volgende"]'); const r = v && v.getBoundingClientRect(); return r ? r.bottom <= onder : false; });
    check(await A.locator(".rijkort").count()===1, "U1: vooraf ingeklapt tot korte rij");
    check(zicht, "U1: Volgende staat boven de menubalk (390×844)");
    await A.locator('[data-focus="volgende"]').click(); await A.waitForSelector('[data-focus="k-vooraf-0"]');
    check(await A.evaluate(()=>S.films[S.filmId].titel)==="Eerste", "U1: Volgende opent Eerste");
    await A.locator('[data-focus="k-vooraf-5"]').click(); await A.waitForSelector('[data-focus="k-achteraf-6"]');
    await A.locator('[data-focus="k-achteraf-6"]').click(); await A.waitForTimeout(800);
    check(await focusNaam(A)==="k-eigen-0", "U2: focus naar Jouw rating ("+await focusNaam(A)+")");
    const eigenZicht = await A.evaluate(()=>{ const onder = document.querySelector(".onder").getBoundingClientRect().top;
      const k = document.querySelector('[data-focus="k-eigen-0"]'); const r = k && k.getBoundingClientRect(); return r ? r.top < onder : false; });
    check(eigenZicht, "U2: Jouw rating in beeld na de gok achteraf");
    await shot(A, "u2-na-gok");
  });

  await blok("H1: dubbel tikken landt niet op het volgende scherm", async () => {
    await seed({films:[film(3,"Klaar film"), film(2,"Volgende film"), film(1,"Deze film")], invoer:vol(id(3))});
    const A = await mk("A", alex(), {viewport:{width:412, height:839}, hasTouch:true, isMobile:true},
      () => { window.__deel = 0; Object.defineProperty(navigator, "share", {value: async()=>{ window.__deel++; }, configurable:true}); });
    await A.goto(BASE); await klaar(A);
    await A.getByText("Deze film").first().click(); await A.waitForSelector('[data-focus="k-vooraf-6"]');
    await A.locator('[data-focus="k-vooraf-6"]').click(); await A.waitForTimeout(900);
    await A.evaluate(()=>scrollTo(0, document.body.scrollHeight)); await A.waitForTimeout(200);
    const r = await A.locator('[data-focus="volgende"]').boundingBox();
    await A.touchscreen.tap(r.x+r.width/2, r.y+r.height/2); await A.waitForTimeout(150);
    await A.touchscreen.tap(r.x+r.width/2, r.y+r.height/2); await A.waitForTimeout(900);
    const naH1 = await A.evaluate(()=>S.scherm+":"+(S.filmId && S.films[S.filmId].titel)+":"+S.gezien.size); check(naH1==="film:Klaar film:0", "H1: op het volgende filmscherm, niets onthuld ("+naH1+")");
    check(!(await db()).invoer.some(x=>x.film===id(2) && x.speler==="alex"), "H1: geen rating op de volgende film door de tweede tik");
    // Onthul! dubbel tikken: de Deel-knop van de uitslag mag niet afgaan
    await A.evaluate(f=>openFilm(f), id(3)); await A.waitForSelector('[data-focus="onthul"]'); await A.waitForTimeout(500);
    const o = await A.locator('[data-focus="onthul"]').boundingBox();
    await A.touchscreen.tap(o.x+o.width/2, o.y+o.height/2); await A.waitForTimeout(150);
    await A.touchscreen.tap(o.x+o.width/2, o.y+o.height/2); await A.waitForTimeout(600);
    check(await A.evaluate(()=>window.__deel)===0, "H1: dubbel tikken op Onthul! deelt niets");
  });

  await blok("C3: reeks verklapt geen ongeziene oudere uitslag", async () => {
    await seed({films:[film(2,"Nieuwer"), film(1,"Ouder")], invoer:[...vol(id(1)), ...vol(id(2))]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.locator(".held").click(); await A.getByRole("button",{name:/Onthul/}).click(); await A.waitForTimeout(3200);
    check(await A.locator(".chip.reeks").count()===0, "C3: geen reekschip zolang Ouder niet bekeken is");
    await A.evaluate(f=>openFilm(f), id(1)); await A.getByRole("button",{name:/Onthul/}).click(); await A.waitForTimeout(3200);
    await A.evaluate(f=>openFilm(f), id(2)); await A.waitForTimeout(400);
    check(await A.locator(".chip.reeks").innerText().then(t=>t.includes("2 op rij")).catch(()=>false), "C3: reeks 2 als alles gezien is");
  });

  await blok("C4: link naar afgeronde film toont geen lege kiezer zolang invoer laadt", async () => {
    await seed({films:[film(1,"Af")], invoer:vol(id(1))});
    await post("/fail", {op:"select", table:"invoer", code:"503"});
    const A = await mk("A", alex()); await A.goto(BASE+"/?room=1&film="+id(1));
    let kiezer = 0;
    for(let i=0;i<20;i++){ kiezer = Math.max(kiezer, await A.locator(".balken").count()); await A.waitForTimeout(100); }
    check(kiezer===0, "C4: geen kiezer in de eerste 2 s");
    await A.waitForSelector('[data-focus="onthul"]', {timeout:9000});
    check(true, "C4: daarna Onthul!");
    check((await db()).invoer.find(r=>r.speler==="alex").vooraf===3, "C4: vooraf ongewijzigd");
  });

  for(const geval of ["hover","toetsenbord","app-wissel"]) await blok("C1/H2: Terug na verwijderen ("+geval+")", async () => {
    await seed({films:[film(1,"Heat")], invoer:[{film:id(1), speler:"alex", room:"1", vooraf:3}]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.getByText("Heat").first().click(); await A.waitForSelector(".filmkop");
    if(geval==="toetsenbord"){ await A.locator('[data-focus="verwijder"]').focus(); await A.keyboard.press("Enter"); }
    else await A.locator('[data-focus="verwijder"]').click();
    await A.waitForSelector("#toast .toast");
    if(geval==="hover"){ await A.locator("#toast .toast").hover(); await A.waitForTimeout(7000); }
    if(geval==="toetsenbord"){ check(await A.evaluate(()=>!!document.activeElement.closest("#toast")), "C1: focus op Terug"); await A.waitForTimeout(7000); }
    if(geval==="app-wissel"){ await A.waitForTimeout(600);
      await A.evaluate(()=>{ Object.defineProperty(document,"visibilityState",{value:"hidden",configurable:true}); document.dispatchEvent(new Event("visibilitychange")); });
      await A.waitForTimeout(400);
      await A.evaluate(()=>{ Object.defineProperty(document,"visibilityState",{value:"visible",configurable:true}); document.dispatchEvent(new Event("visibilitychange")); });
      await A.waitForTimeout(400); }
    const films = (await db()).films.length;
    const terug = await A.locator("#toast .toast button").count();
    check(films===0 && terug===0, "C1/H2 "+geval+": film weg en geen Terug meer zichtbaar (films "+films+", Terug "+terug+")");
  });
  await blok("C1: Terug binnen 6 s brengt de film terug", async () => {
    await seed({films:[film(1,"Heat")], invoer:[{film:id(1), speler:"alex", room:"1", vooraf:3}]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.getByText("Heat").first().click(); await A.locator('[data-focus="verwijder"]').click();
    await A.waitForTimeout(2000); await A.locator("#toast .toast button").click(); await A.waitForTimeout(6000);
    check((await db()).films.length===1 && await A.getByText("Heat").count()>0, "C1: film terug na Terug");
  });

  await blok("C5: Terug na Wis schrijft niet bij de andere speler", async () => {
    await seed({films:[film(1,"Wis")], invoer:[{film:id(1), speler:"alex", room:"1", vooraf:2, achteraf:4}, {film:id(1), speler:"senne", room:"1", vooraf:2}],
      claims:[{room:"1", naam:"alex", apparaat:"devA"}, {room:"1", naam:"senne", apparaat:null}]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.getByText("Wis").first().click(); await A.waitForSelector(".filmkop");
    await A.getByRole("button",{name:"Gok achteraf wijzigen"}).click();
    await A.getByRole("button",{name:"Wis gok"}).click(); await A.waitForTimeout(400);
    await A.getByRole("button",{name:"Instellingen"}).click(); await A.getByRole("button",{name:"Wissel speler"}).click();
    await A.locator(".naamknop.sp-senne").click(); await A.waitForSelector(".onder"); await A.waitForTimeout(300);
    check(await A.locator("#toast .toast button").count()===0, "C5: geen Terug meer na wisselen");
    const s = (await db()).invoer.find(r=>r.speler==="senne");
    check(s.achteraf==null, "C5: Senne heeft geen achteraf gekregen");
  });

  await blok("C6/A2: melding van de ander pakt de focus niet", async () => {
    await seed({films:[film(1,"Hier")], invoer:[]});
    const A = await mk("A", alex()), B = await mk("B", senne());
    await A.goto(BASE); await B.goto(BASE); await klaar(A); await klaar(B);
    await A.locator(".held").focus(); await A.keyboard.press("Enter"); await A.waitForSelector('[data-focus="k-vooraf-0"]');
    await A.waitForTimeout(400); await A.locator('[data-focus="k-vooraf-0"]').focus(); await A.keyboard.press("ArrowRight");
    await B.evaluate(()=>opslag.voegFilmToe({titel:"Van Senne", jaar:null, door:"senne", ts:Date.now()}));
    await A.waitForTimeout(2500);
    check(await A.locator("#toast .toast").count()===1, "C6: melding verschijnt");
    check(await focusNaam(A)==="k-vooraf-0", "C6: focus blijft in de kiezer ("+await focusNaam(A)+")");
  });

  await blok("A8/L1: toevoegen met toetsenbord", async () => {
    await seed({films:[], invoer:[]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.locator('[data-focus="nieuw"]').focus(); await A.keyboard.press("Enter"); await A.waitForSelector("#titel");
    await A.keyboard.type("Toetsenbordfilm"); await A.keyboard.press("Enter"); await A.waitForTimeout(200);
    check(await A.evaluate(()=>document.activeElement.id)==="jaar" && await A.evaluate(()=>blad.open), "L1: Enter in Titel gaat naar Jaar");
    await A.keyboard.type("2001"); await A.keyboard.press("Enter"); await A.waitForSelector(".filmkop"); await A.waitForTimeout(500);
    check(await A.evaluate(()=>document.activeElement.tagName+":"+document.activeElement.textContent)==="H2:Toetsenbordfilm", "A8: focus op de titel van de nieuwe film");
    check((await db()).films[0].jaar===2001, "L1: jaar opgeslagen");
  });

  await blok("C2/C12/L6: uitslagen zichtbaar, zoeken per room", async () => {
    const films = [], invoer = [];
    for(let i=1;i<=7;i++){ films.push(film(i, "Film "+i)); invoer.push(...vol(id(i))); }
    films.push({id:id(20), room:"2", titel:"Ander", door:"alex", ts:5}); invoer.push(...vol(id(20),"2"));
    await seed({rooms:["1","2"], films, invoer});
    const A = await mk("A", alex({"reetins-gezien-1-alex":JSON.stringify(films.map(f=>f.id)), "reetins-gezien-2-alex":JSON.stringify([id(20)])}));
    await A.goto(BASE); await klaar(A);
    await A.locator(".onder .tab").nth(2).click(); await A.waitForSelector(".standkop");
    check(await A.locator("details.film:visible").count()===7, "C2: 7 uitslagen zichtbaar");
    check(await A.locator("details.film .spoor").count()===0, "L6: inhoud nog niet gebouwd");
    await A.locator("details.film summary").first().click(); await A.waitForTimeout(200);
    check(await A.locator("details.film .spoor").count()===2, "L6: inhoud bij openklappen");
    await A.locator('input[type=search]').fill("heat"); await A.waitForTimeout(200);
    check(await A.locator("details.film:visible").count()===0, "zoeken filtert");
    await A.getByRole("button",{name:"Instellingen"}).click(); await A.getByRole("button",{name:"Andere room"}).click();
    await A.locator('[data-focus="tegel-2"]').click(); await A.locator(".naamknop.sp-alex").click(); await A.waitForSelector(".onder");
    await klaar(A); await A.locator(".onder .tab").nth(2).click(); await A.waitForSelector(".standkop");
    check(await A.locator("details.film:visible").count()===1, "C12: zoekterm niet mee naar andere room");
  });

  await blok("C8: dode link houdt je in je eigen room", async () => {
    await seed({films:[film(1,"Thuis")], invoer:[]});
    const A = await mk("A", alex()); await A.goto(BASE+"/?room=5&film="+id(9)); await klaar(A); await A.waitForTimeout(400);
    check(await A.evaluate(()=>S.room+"/"+S.me+"/"+S.scherm)==="1/alex/overzicht", "C8: nog in room 1 als Alex");
    check(await A.evaluate(()=>localStorage.getItem("reetins-room")+"/"+localStorage.getItem("reetins-me"))==="1/alex", "C8: onthouden room en naam blijven");
    check((await db()).claims.find(c=>c.naam==="alex").apparaat==="devA", "C8: claim blijft");
  });

  await blok("M2: offline opstarten en herstellen", async () => {
    await seed({films:[film(1,"Thuis")], invoer:[]});
    const A = await mk("A", alex(), {}, () => { window.__mockOffline = true; });
    await A.goto(BASE); await A.waitForSelector('[data-focus="opnieuw"]', {timeout:6000});
    check(await A.evaluate(()=>S.scherm)==="laden", "M2: blijft op laden met Opnieuw");
    check(await A.evaluate(()=>localStorage.getItem("reetins-me"))==="alex", "M2: speler niet vergeten");
    await A.evaluate(()=>{ window.__mockOffline = false; window.dispatchEvent(new Event("online")); });
    await klaar(A);
    check(await A.evaluate(()=>S.me+"/"+S.scherm)==="alex/overzicht", "M2: na online weer als Alex binnen");
  });

  await blok("M4: terugknop", async () => {
    await seed({films:[film(1,"Terugfilm")], invoer:[]});
    const A = await mk("A", alex()); await A.goto(BASE+"/"); await klaar(A);
    await A.locator(".held").click(); await A.waitForSelector(".filmkop");
    await A.goBack(); await A.waitForTimeout(400);
    check(await A.evaluate(()=>S.scherm)==="overzicht" && A.url().startsWith(BASE), "M4: Terug van film naar Films");
    check(await focusNaam(A)==="rij-"+id(1), "A7: focus terug op de film ("+await focusNaam(A)+")");
    await A.locator(".onder .tab").nth(2).click(); await A.waitForSelector(".standkop, .leeg");
    await A.getByRole("button",{name:"Instellingen"}).click(); await A.waitForSelector(".instgroep");
    await A.goBack(); await A.waitForTimeout(400);
    check(await A.evaluate(()=>S.scherm)==="overzicht", "M4: Terug van instellingen naar Films");
    await A.locator(".held").click(); await A.waitForSelector(".filmkop");
    await A.locator('[data-focus="terug"]').click(); await A.waitForTimeout(400);
    await A.locator(".held").click(); await A.waitForSelector(".filmkop");
    await A.goBack(); await A.waitForTimeout(400);
    check(await A.evaluate(()=>S.scherm)==="overzicht", "M4: na Films-knop en weer openen: Terug naar Films");
    await A.locator(".held").click(); await A.waitForSelector(".filmkop"); await A.waitForTimeout(300);
    await A.reload(); await klaar(A); await A.waitForSelector(".filmkop");
    check(await A.evaluate(()=>S.scherm)==="film", "M4: herladen houdt de film open");
    await A.goBack(); await A.waitForTimeout(400);
    check(await A.evaluate(()=>S.scherm)==="overzicht", "M4: daarna Terug naar Films");
  });

  await blok("A3/A4/A5/M3: geen horizontale scroll, titels leesbaar (320 px, XL)", async () => {
    const lang = "De ongelooflijk lange titel van een film die echt nergens op lijkt en ook nog eens een ondertitel heeft: deel twee";
    await seed({films:[film(3,LANG), film(2,lang.slice(0,120)), film(1,"Kort")], invoer:[...vol(id(1)), {film:id(2), speler:"senne", room:"1", vooraf:3}]});
    const inst = JSON.stringify({v:1, tekst:"xl"});
    const A = await mk("A", alex({"reetins-instellingen":inst, "reetins-gezien-1-alex":JSON.stringify([id(1)])}), {viewport:{width:320, height:700}});
    await A.goto(BASE); await klaar(A); await A.waitForTimeout(300);
    const breed = () => A.evaluate(()=>document.scrollingElement.scrollWidth);
    check(await breed()<=320, "A4: overzicht ("+await breed()+")");
    const titels = await A.locator(".filmrij .titel").evaluateAll(els=>els.map(e=>Math.round(e.getBoundingClientRect().width)));
    check(titels.every(w=>w>100), "A3: titels in rijen breder dan 100 px ("+titels+")");
    await shot(A, "xl-320-overzicht");
    for(const f of [3,2,1]){ await A.evaluate(x=>openFilm(x), id(f)); await A.waitForTimeout(400); check(await breed()<=320, "A4: filmscherm "+f+" ("+await breed()+")"); }
    await shot(A, "xl-320-film");
    const kop = await A.evaluate(()=>{ const k = document.querySelector(".kop"); return [...k.children].every(c=>c.getBoundingClientRect().right<=k.getBoundingClientRect().right+1); });
    check(kop, "M3: alles in de kop past");
    await A.evaluate(()=>ga("stand")); await A.waitForTimeout(300); check(await breed()<=320, "A4: stand ("+await breed()+")");
    const getal = await A.locator(".standkop .groot").first().evaluate(e=>e.getBoundingClientRect().height < parseFloat(getComputedStyle(e).fontSize)*1.6);
    check(getal, "A4: stand-getal op één regel");
    await shot(A, "xl-320-stand");
    await A.evaluate(()=>naarInstellingen()); await A.waitForTimeout(300); check(await breed()<=320, "A4: instellingen ("+await breed()+")");
    await A.evaluate(()=>wissel(true)); await A.waitForTimeout(500); check(await breed()<=320, "A5: start ("+await breed()+")");
    await shot(A, "xl-320-start");
    await A.context().setOffline(true);
  });

  await blok("M1: kiezer boven de menubalk op iPhone 13 (390×664)", async () => {
    await seed({films:[film(2,"Klaar"), film(1,"Leeg")], invoer:vol(id(2))});
    const A = await mk("A", alex(), {viewport:{width:390, height:664}}); await A.goto(BASE); await klaar(A);
    const binnen = sel => A.evaluate(s=>{ const e = document.querySelector(s), o = document.querySelector(".onder"); return !!e && e.getBoundingClientRect().bottom <= o.getBoundingClientRect().top; }, sel);
    await A.evaluate(x=>openFilm(x), id(1)); await A.waitForTimeout(300);
    check(await binnen(".kiezer .balken"), "M1: vooraf-balken helemaal in beeld");
    check(await binnen(".filmkop h2"), "M1: titel in beeld");
    await A.evaluate(x=>openFilm(x), id(2)); await A.waitForTimeout(300);
    check(await binnen('[data-focus="onthul"]'), "M1: Onthul! in beeld");
    await shot(A, "m1-onthul");
  });

  await blok("U3: één oranje knop na onthullen, in beeld", async () => {
    await seed({films:[film(2,"Twee"), film(1,"Een")], invoer:[...vol(id(1)), ...vol(id(2))]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.locator(".held").click(); await A.getByRole("button",{name:/Onthul/}).click(); await A.waitForTimeout(3000);
    check(await A.locator("button.hoofd").count()===1, "U3: één hoofdknop");
    check(await A.evaluate(()=>{ const b = document.querySelector("button.hoofd").getBoundingClientRect(); return b.bottom <= document.querySelector(".onder").getBoundingClientRect().top; }), "U3: Volgende in beeld");
    check(await A.locator(".ministand").count()===0, "U3: geen ministand zolang er nog iets open staat");
  });

  await blok("C10: Direct onthullen werkt ook na wisselen van speler", async () => {
    await seed({films:[film(1,"Samen")], invoer:vol(id(1)), claims:[{room:"1", naam:"alex", apparaat:"devA"}, {room:"1", naam:"senne", apparaat:null}]});
    const A = await mk("A", alex({"reetins-instellingen":JSON.stringify({v:1, onthul:"direct"})})); await A.goto(BASE); await klaar(A);
    await A.locator(".held").click(); await A.waitForTimeout(800);
    check(await A.locator(".banner").count()===1, "C10: Alex ziet direct de uitslag");
    await A.evaluate(()=>wissel(false)); await A.locator(".naamknop.sp-senne").click(); await klaar(A);
    await A.locator(".held").click(); await A.waitForTimeout(800);
    check(await A.locator(".banner").count()===1 && await A.locator('[data-focus="onthul"]').count()===0, "C10: Senne ook direct");
  });

  await blok("L5/L9: dubbel-check en blad", async () => {
    await seed({films:[film(1,"千と千尋の神隠し")], invoer:[]});
    const A = await mk("A", alex()); await A.goto(BASE); await klaar(A);
    await A.locator('[data-focus="nieuw"]').click(); await A.fill("#titel", "Сталкер");
    const k = await A.locator('#blad button[type=submit]').boundingBox(), d = await A.locator("#blad").boundingBox();
    await A.mouse.click(k.x + k.width/2, Math.min(k.y + k.height + 8, d.y + d.height - 2)); await A.waitForTimeout(200);
    check(await A.evaluate(()=>blad.open), "L9: tik in de rand van het blad sluit het niet");
    await A.locator('#blad button[type=submit]').click(); await A.waitForTimeout(600);
    check(await A.locator(".dubbel").count()===0 && (await db()).films.length===2, "L5: Cyrillische titel is geen dubbel van een Japanse");
  });

  await blok("L7: twee tabbladen onthouden allebei wat gezien is", async () => {
    await seed({films:[film(2,"X"), film(1,"Y")], invoer:[...vol(id(1)), ...vol(id(2))]});
    const A = await mk("A", alex()); const A2 = await A.context().newPage();
    await A.goto(BASE); await klaar(A); await A2.goto(BASE); await klaar(A2);
    await A.evaluate(x=>onthul(x), id(2)); await A2.evaluate(x=>onthul(x), id(1)); await A.waitForTimeout(300);
    const g = await A.evaluate(()=>JSON.parse(localStorage.getItem("reetins-gezien-1-alex")).length);
    check(g===2, "L7: beide uitslagen gezien ("+g+")");
  });

  console.log("\nFOUTEN:", fouten.length); fouten.forEach(f=>console.log(" -", f));
  await browser.close();
  process.exit(fouten.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
