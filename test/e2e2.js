// Start eerst: node test/server.js 8787
// Edge cases: claims, offline, direct reveal, wis/undo, keyboard, deep link to film, stats fixture, export, paste.
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:8787";
const OUT = process.env.OUT || __dirname + "/shots2";
fs.mkdirSync(OUT, {recursive:true});
const fouten = [];
const shot = async (p, naam) => { await p.waitForTimeout(250); await p.screenshot({path:`${OUT}/${naam}.png`, fullPage:false}); };
const check = (ok, msg) => { if(!ok){ fouten.push(msg); console.log("FAIL", msg); } else console.log("ok  ", msg); };
const post = (pad, body) => fetch(BASE+pad, {method:"POST", body:JSON.stringify(body)});
const F = ["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222","33333333-3333-4333-8333-333333333333","44444444-4444-4444-8444-444444444444"];
async function seed(){
  await fetch(BASE+"/reset");
  await post("/seed", {
    rooms:[{code:"1"}],
    claims:[{room:"1", naam:"alex", apparaat:"devA"}, {room:"1", naam:"senne", apparaat:"devB"}],
    films:[{id:F[0], room:"1", titel:"Oud", jaar:1990, door:"alex", ts:1000}, {id:F[1], room:"1", titel:"Midden", door:"senne", ts:2000},
           {id:F[2], room:"1", titel:"Nieuw", jaar:2020, door:"alex", ts:3000}, {id:F[3], room:"1", titel:"Open film", door:"senne", ts:4000}],
    invoer:[
      {film:F[0], speler:"alex", room:"1", vooraf:3, achteraf:3.5, eigen:4}, {film:F[0], speler:"senne", room:"1", vooraf:4, achteraf:4, eigen:3},
      {film:F[1], speler:"alex", room:"1", vooraf:2, achteraf:2, eigen:5}, {film:F[1], speler:"senne", room:"1", vooraf:1, achteraf:1.5, eigen:2},
      {film:F[2], speler:"alex", room:"1", vooraf:5, achteraf:4.5, eigen:3}, {film:F[2], speler:"senne", room:"1", vooraf:3, achteraf:3, eigen:4.5},
      {film:F[3], speler:"alex", room:"1", vooraf:2.5}, {film:F[3], speler:"senne", room:"1", vooraf:4}]
  });
}
(async () => {
  await seed();
  const browser = await chromium.launch();
  // Echte gebruikers tikken niet binnen 350 ms na een schermwissel (dubbeltik-slot in de app): klikken wacht daarop.
  { const proto = Object.getPrototypeOf((await (await browser.newContext()).newPage()).locator("body")), klik = proto.click;
    proto.click = async function(o){ await this.page().waitForFunction(()=>!(typeof S!=="undefined" && performance.now()<S.tikSlot)).catch(()=>{}); return klik.call(this, o); }; }
  const mk = async (naam, ls, opts={}) => {
    const c = await browser.newContext({viewport:{width:390, height:844}, acceptDownloads:true, ...opts});
    await c.addInitScript(o => { if(!sessionStorage.getItem("init")){ sessionStorage.setItem("init","1"); for(const [k,v] of Object.entries(o)) localStorage.setItem(k,v); } }, ls);
    const p = await c.newPage();
    p.on("pageerror", e => { fouten.push(naam+" pageerror: "+e.message); console.log("PAGEERROR", naam, e.message); });
    p.on("console", m => { if(m.type()==="error" && !/favicon|net::/.test(m.text())){ fouten.push(naam+" console: "+m.text()); console.log("CONSOLE", naam, m.text()); } });
    return {c, p};
  };
  const gezienA = JSON.stringify([F[0],F[1],F[2]]);
  const {c:cA, p:A} = await mk("A", {"reetins-apparaat":"devA","reetins-room":"1","reetins-me":"alex","reetins-gezien-1-alex":gezienA});
  const {p:B} = await mk("B", {"reetins-apparaat":"devB","reetins-room":"1","reetins-me":"senne"});
  await A.goto(BASE); await A.waitForSelector(".onder"); await A.waitForTimeout(600);
  await B.goto(BASE); await B.waitForSelector(".onder"); await B.waitForTimeout(600);
  await shot(A, "01-A-overzicht");
  // B heeft drie ongeziene uitslagen + open film
  check(await B.locator(".held").innerText().then(t=>/Open!/.test(t)), "B: held is een uitslag om te openen");
  check((await B.title()).startsWith("(4)"), "B: titel (4) → "+await B.title());

  // Stand-cijfers (A heeft alles gezien)
  await A.locator(".onder .tab").nth(2).click(); await A.waitForTimeout(300);
  const kop = await A.locator(".standkop").innerText();
  check(kop.includes("9,67") && kop.includes("7,50"), "stand-gemiddelden 9,67 / 7,50 ("+kop.replace(/\n/g," ")+")");
  const cellen = await A.locator("table.tabel").first().evaluate(t=>Object.fromEntries([...t.tBodies[0].rows].map(r=>[r.cells[0].innerText.trim(), [...r.cells].slice(1).map(c=>c.innerText.replace(/\(beter\)/,"").trim()).join(" ")])));
  const rij = n => n+" "+(cellen[n]||"?");
  check(rij("Winst").includes("1 2") || /Winst\s*1\s*2/.test(rij("Winst")), "Winst 1 / 2 ("+rij("Winst")+")");
  check(/9,67\s*7,33/.test(rij("Vooraf")), "Vooraf 9,67 / 7,33 ("+rij("Vooraf")+")");
  check(/9,67\s*7,67/.test(rij("Achteraf")), "Achteraf 9,67 / 7,67 ("+rij("Achteraf")+")");
  check(/4\s*4/.test(rij("Raak")), "Raak 4 / 4 ("+rij("Raak")+")");
  check(/0\s*1/.test(rij("Reeks")), "Reeks 0 / 1 ("+rij("Reeks")+")");
  check(/4,0\s*3,2/.test(rij("Gem. rating")), "Gem. rating 4,0 / 3,2 ("+rij("Gem. rating")+")");
  const smaak = await A.locator(".smaak").innerText();
  check(smaak.includes("59%") && smaak.includes("0× zelfde"), "Smaak 59%, 0× zelfde ("+smaak.replace(/\n/g," ")+")");
  const vorm = await A.locator(".vormrij i").evaluateAll(els=>els.map(e=>e.className));
  check(JSON.stringify(vorm)===JSON.stringify(["sp-senne","sp-alex","sp-senne"]), "Laatste 3: senne, alex, senne ("+vorm+")");
  await shot(A, "02-A-stand");
  // B: stand-poort
  await B.locator(".onder .tab").nth(2).click(); await B.waitForTimeout(300);
  check(await B.getByText("Eerst 3 openen").count()===1, "B: stand-poort 3");
  check(await B.locator("table").count()===0, "B: geen cijfers in de DOM achter de poort");

  // Export: A krijgt alle cijfers; open film alleen eigen waarde
  await A.getByRole("button",{name:"Instellingen"}).click(); await A.waitForTimeout(200);
  const [dl] = await Promise.all([A.waitForEvent("download"), A.getByRole("button",{name:"CSV"}).click()]);
  const csv = fs.readFileSync(await dl.path(), "utf8");
  const regels = csv.replace(/^﻿/,"").split("\r\n");
  check(regels.length===5 && regels[0].startsWith("titel;jaar"), "CSV: kop + 4 films");
  const open = regels.find(r=>r.startsWith('"Open film"'));
  check(open && open.includes(";2,5;") && !open.includes(";4;"), "CSV: open film alleen eigen vooraf ("+open+")");
  check(regels.find(r=>r.startsWith('"Oud"')).includes("9,5;10;"), "CSV: scores Oud 9,5 / 10");
  await A.getByRole("button",{name:"Terug"}).click(); await A.waitForTimeout(200);

  // Deeplink naar film: nieuwe context, Senne op een tweede apparaat? Nee: Alex op apparaat C (neemt over)
  const {c:cC, p:C} = await mk("C", {"reetins-apparaat":"devC"});
  await C.goto(BASE + "/?room=1&film=" + F[3]); await C.waitForSelector(".naamknop"); await C.waitForTimeout(300);
  await C.locator(".naamknop.sp-alex").click(); await C.waitForTimeout(300);
  check(await C.getByText("Toch Alex?").count()===1, "C: bevestiging bij bezette naam");
  await shot(C, "03-C-toch");
  await C.getByRole("button",{name:"Ik ben Alex"}).click();
  await C.waitForSelector(".filmkop"); await C.waitForTimeout(400);
  check(await C.locator(".filmkop h2").innerText()==="Open film", "C: deeplink opent de film na naam kiezen");
  // A merkt overname bij zichtbaar worden
  await A.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  await A.waitForTimeout(600);
  check(await A.locator(".naamknop").count()===2, "A: terug naar naam kiezen na overname");
  check(await A.locator("#toast .toast").innerText().then(t=>t.includes("Alex zit nu op een ander toestel")), "A: melding overname");
  await shot(A, "04-A-overgenomen");
  await cC.close();

  // A kiest Alex weer terug (bevestiging), dan offline/online
  await A.locator(".naamknop.sp-alex").click(); await A.waitForTimeout(300);
  await A.getByRole("button",{name:"Ik ben Alex"}).click(); await A.waitForSelector(".onder"); await A.waitForTimeout(500);
  await cA.setOffline(true); await A.waitForTimeout(400);
  check(await A.locator(".strook-fout").count()===1, "A: strook Geen verbinding offline");
  await shot(A, "05-A-offline");
  await cA.setOffline(false); await A.waitForTimeout(1200);
  check(await A.locator(".strook-fout").count()===0, "A: strook weg na online");

  // Wis + terug op de open film (A, vooraf 2,5 in vooraf-fase? beide vooraf in → achteraf-fase)
  await A.locator(".held").click(); await A.waitForSelector(".balken"); await A.waitForTimeout(300);
  check(await A.locator(".balken").count()===2, "A: achteraf-fase toont 2 kiezers (vooraf ingeklapt)");
  check(await A.locator(".rijkort").count()===1, "A: vooraf als korte rij");
  await shot(A, "06-A-achteraf");
  // Toetsenbord: pijlen tonen alleen een voorbeeld, spatie slaat op
  const achteraf = () => A.evaluate(id=>S.invoer[id+"_alex"] ? S.invoer[id+"_alex"].achteraf : null, F[3]);
  await A.locator('[data-focus="k-achteraf-0"]').focus();
  await A.keyboard.press("ArrowRight"); await A.waitForTimeout(300);
  await A.keyboard.press("ArrowRight"); await A.waitForTimeout(400);
  const foc = await A.evaluate(()=>document.activeElement && document.activeElement.dataset.focus);
  check(foc==="k-achteraf-1", "toetsenbord: focus blijft op de kiezer ("+foc+")");
  check(await achteraf()===null, "toetsenbord: pijlen slaan niets op ("+await achteraf()+")");
  await A.keyboard.press("Space"); await A.waitForTimeout(700);
  const waarde = await achteraf();
  check(waarde===1, "toetsenbord: spatie slaat achteraf 1 op ("+waarde+")");
  const foc2 = await A.evaluate(()=>document.activeElement && document.activeElement.dataset.focus);
  check(foc2==="k-eigen-0", "na eerste keuze: kiezer ingeklapt, focus naar Jouw rating ("+foc2+")");
  check(await A.locator(".rijkort").count()===2, "achteraf als korte rij na eerste keuze");
  await A.getByRole("button",{name:"Gok achteraf wijzigen"}).click(); await A.waitForTimeout(300);
  await A.getByRole("button",{name:"Wis gok"}).click(); await A.waitForTimeout(500);
  check(await A.evaluate(id=>S.invoer[id+"_alex"].achteraf, F[3])===null, "wis: achteraf leeg");
  await A.locator("#toast .toast button").click(); await A.waitForTimeout(500);
  check(await A.evaluate(id=>S.invoer[id+"_alex"].achteraf, F[3])===1, "wis-terug: achteraf 1 terug");
  // Potlood vooraf in achteraf-fase: geen Wis
  await A.getByRole("button",{name:"Gok vooraf wijzigen"}).click(); await A.waitForTimeout(300);
  check(await A.locator(".balken").count()===3, "potlood opent vooraf");
  check(await A.locator('.kiezer:has(#k-vooraf) .wisknop').count()===0, "vooraf: geen Wis in achteraf-fase");

  // Plak een poster
  await A.evaluate(async()=>{
    const c = document.createElement("canvas"); c.width=200; c.height=300; const x=c.getContext("2d"); x.fillStyle="#c33"; x.fillRect(0,0,200,300); x.fillStyle="#fff"; x.font="40px sans-serif"; x.fillText("POSTER",20,150);
    const blob = await new Promise(r=>c.toBlob(r,"image/png")); const dt = new DataTransfer(); dt.items.add(new File([blob],"p.png",{type:"image/png"}));
    document.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt, bubbles:true}));
  });
  await A.waitForTimeout(800);
  const st = await (await fetch(BASE+"/state")).json();
  check(st.db.posters.some(p=>p.film===F[3]), "plakken: poster opgeslagen");
  await shot(A, "07-A-poster-geplakt");

  // Direct onthullen: A zet "Direct", B en A vullen in → A op filmscherm ziet meteen de uitslag
  await A.evaluate(()=>zet("onthul","direct"));
  await A.locator('.kiezer:has(#k-eigen) .balken button').nth(6).click(); await A.waitForTimeout(400);
  await B.locator(".onder .tab").nth(0).click(); await B.waitForTimeout(200);
  await B.getByText("Open film").first().click(); await B.waitForSelector(".balken");
  await B.locator('.kiezer:has(#k-achteraf) .balken button').nth(4).click(); await B.waitForTimeout(300);
  await B.locator('.kiezer:has(#k-eigen) .balken button').nth(3).click();
  await A.waitForTimeout(1200);
  check(await A.locator(".banner").count()===1 && await A.getByRole("button",{name:/Onthul/}).count()===0, "direct: A ziet uitslag zonder knop");
  await A.waitForTimeout(2600);
  await shot(A, "08-A-direct-uitslag");
  // B kreeg "Uitslag!"-melding? B staat op het filmscherm → geen melding, wel Onthul-knop
  check(await B.getByRole("button",{name:/Onthul/}).count()===1, "B: Onthul-knop");

  // Contrast-thema + rustig
  await B.evaluate(()=>{ zet("thema","contrast"); zet("beweging","rustig"); });
  await B.locator(".onder .tab").nth(0).click(); await B.waitForTimeout(300);
  await shot(B, "09-B-contrast-overzicht");
  await B.getByText("Open film").first().click(); await B.waitForTimeout(300);
  await shot(B, "10-B-contrast-onthul");

  console.log("\nFOUTEN:", fouten.length); fouten.forEach(f=>console.log(" -", f));
  await browser.close();
  process.exit(fouten.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
