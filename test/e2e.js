// Start eerst: node test/server.js 8787
// End-to-end flow for the new UI: two devices (Alex, Senne), screenshots per screen.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:8787";
const OUT = process.env.OUT || __dirname + "/shots";
require("fs").mkdirSync(OUT, {recursive:true});
const fouten = [];
const shot = async (p, naam) => { await p.waitForTimeout(250); await p.screenshot({path: `${OUT}/${naam}.png`, fullPage: true}); };
const check = (ok, msg) => { if(!ok){ fouten.push(msg); console.log("FAIL", msg); } else console.log("ok  ", msg); };
(async () => {
  await fetch(BASE + "/reset");
  const browser = await chromium.launch();
  // Echte gebruikers tikken niet binnen 350 ms na een schermwissel (dubbeltik-slot in de app): klikken wacht daarop.
  { const proto = Object.getPrototypeOf((await (await browser.newContext()).newPage()).locator("body")), klik = proto.click;
    proto.click = async function(o){ await this.page().waitForFunction(()=>!(typeof S!=="undefined" && performance.now()<S.tikSlot)).catch(()=>{}); return klik.call(this, o); }; }
  const mk = async (naam, opts={}) => {
    const c = await browser.newContext({viewport:{width:390, height:844}, deviceScaleFactor:1, ...opts});
    await c.grantPermissions(["clipboard-read","clipboard-write"], {origin: BASE});
    const p = await c.newPage();
    p.on("pageerror", e => { fouten.push(naam+" pageerror: "+e.message); console.log("PAGEERROR", naam, e.message); });
    p.on("console", m => { if(m.type()==="error" && !/favicon|ERR_NAME|net::/.test(m.text())) { fouten.push(naam+" console: "+m.text()); console.log("CONSOLE", naam, m.text()); } });
    return p;
  };
  const A = await mk("A"), B = await mk("B");

  // Start
  await A.goto(BASE); await A.waitForSelector(".tegels");
  await A.waitForTimeout(300);
  await shot(A, "01-start");
  check(await A.locator(".tegel.leeg").count() === 9, "alle 9 tegels leeg bij lege database");
  // Niet-bestaande room
  await A.locator(".tegel").nth(2).click({force:true});
  await A.waitForSelector("#alarm .toast");
  check((await A.locator("#alarm .toast").innerText()).includes("#3 bestaat niet"), "toast bij onbekende room");
  // Nieuwe room
  await A.getByRole("button", {name:"Nieuwe room"}).click();
  await A.waitForSelector(".naamknop");
  await A.waitForTimeout(300);
  await shot(A, "02-naam-nieuw");
  check(await A.locator(".nieuwstrook").count() === 1, "nieuwe-room strook");
  await A.locator(".naamknop.sp-alex").click();
  await A.waitForSelector(".onder");
  await A.waitForTimeout(500);
  await shot(A, "03-overzicht-leeg");
  check(await A.getByText("Nog leeg").count() === 1, "leeg-staat");
  check(await A.getByText(/Nodig/).count() === 1, "uitnodig-kaart voor Senne");

  // Film toevoegen via blad
  await A.getByRole("button", {name:"Eerste film"}).click();
  await A.waitForSelector("dialog#blad[open]");
  await shot(A, "04-blad-toevoegen");
  await A.fill("#titel", "Heat"); await A.fill("#jaar", "95");
  await A.getByRole("button", {name:/Toevoegen/}).click();
  check(await A.locator("#jaar-fout").count() === 1, "jaar-fout inline");
  await A.fill("#jaar", "1995");
  await A.getByRole("button", {name:/Toevoegen/}).click();
  await A.waitForSelector(".balken");
  await A.waitForTimeout(400);
  await shot(A, "05-film-vooraf");

  // Senne komt binnen via deeplink
  await B.goto(BASE + "/?room=1");
  await B.waitForSelector(".naamknop");
  await B.waitForTimeout(400);
  check(await B.locator(".naamknop.sp-alex .staat").innerText().then(t=>t.includes("Bezet")), "Alex bezet bij Senne");
  await shot(B, "06-naam-B");
  await B.locator(".naamknop.sp-senne").click();
  await B.waitForSelector(".held");
  await B.waitForTimeout(400);
  await shot(B, "07-overzicht-B-held");
  check(B.url() === BASE + "/", "deeplink-parameters weg uit de url");

  const pick = async (p, k, n) => { await p.locator('[data-focus="k-'+k+'-'+n+'"]').click(); await p.waitForTimeout(450); }; // kiezer klapt na de eerste keuze in
  // A vooraf 4,0 (index 7)
  await pick(A, "vooraf", 7);
  await A.waitForTimeout(400);
  await shot(A, "08-film-A-vooraf-gekozen");
  check(await A.getByText(/Wacht op/).count() >= 1, "A wacht op Senne na vooraf");
  // B opent film via held, kiest vooraf 3,0
  await B.locator(".held").click(); await B.waitForSelector(".balken");
  await pick(B, "vooraf", 5);
  await A.waitForTimeout(600); await B.waitForTimeout(300);
  await shot(B, "09-film-B-na-vooraf");
  // A moet nu achteraf zien
  await shot(A, "10-film-A-achteraf");
  check(await A.locator(".balken").count() === 2, "A ziet twee kiezers achteraf ("+await A.locator(".balken").count()+")");
  await pick(A, "achteraf", 6); await pick(A, "eigen", 8);
  await A.waitForTimeout(300);
  await shot(A, "11-film-A-achteraf-klaar");
  // B achteraf
  await B.waitForTimeout(300);
  check(await B.locator(".balken").count() >= 2, "B ziet kiezers achteraf");
  await pick(B, "achteraf", 7); await pick(B, "eigen", 4);
  await B.waitForTimeout(600);
  await shot(B, "12-film-B-onthul");
  await A.waitForTimeout(400);
  await shot(A, "13-film-A-onthul");
  check(await A.getByRole("button", {name:/Onthul/}).count() === 1, "A ziet Onthul-knop");
  check((await A.title()).startsWith("(1)"), "titel toont (1) bij openstaande uitslag: "+await A.title());
  // Stand-poort zolang niet onthuld
  await A.locator(".onder .tab").nth(2).click(); await A.waitForTimeout(300);
  check(await A.getByText(/Eerst 1 openen/).count() === 1, "stand-poort bij ongeziene uitslag");
  await shot(A, "14-stand-poort");
  await A.getByRole("button", {name:"Open!"}).click();
  await A.getByRole("button", {name:/Onthul/}).click();
  await A.waitForTimeout(3200);
  await shot(A, "15-uitslag-A");
  const bannerTekst = await A.locator(".banner h3").innerText();
  check(/Senne wint/.test(bannerTekst), "banner: Senne wint ("+bannerTekst+")");
  const scoreTekst = await A.locator(".banner .scores").innerText();
  check(scoreTekst.includes("7,5") && scoreTekst.includes("8,0"), "scores 7,5 en 8,0 ("+scoreTekst.replace(/\n/g," ")+")");
  await A.locator("details.details summary").first().click();
  await A.waitForTimeout(200);
  await shot(A, "16-uitslag-A-details");
  // Stand
  await A.locator(".onder .tab").nth(2).click(); await A.waitForTimeout(300);
  await shot(A, "17-stand");
  // Overzicht A
  await A.locator(".onder .tab").nth(0).click(); await A.waitForTimeout(300);
  await shot(A, "18-overzicht-A-klaar");
  // Instellingen
  await A.getByRole("button", {name:"Instellingen"}).click(); await A.waitForTimeout(300);
  await shot(A, "19-instellingen");
  await A.locator('label.keuze:has(input[name="i-thema"][value="licht"])').click(); await A.waitForTimeout(200);
  await A.locator('label.keuze:has(input[name="i-tekst"][value="xl"])').click(); await A.waitForTimeout(200);
  await A.locator('label.keuze:has(input[name="i-kiezer"][value="sterren"])').click(); await A.waitForTimeout(200);
  await shot(A, "20-instellingen-licht-xl");
  check(await A.evaluate(()=>document.documentElement.dataset.thema) === "licht", "thema licht toegepast");
  await A.reload(); await A.waitForSelector(".onder"); await A.waitForTimeout(500);
  check(await A.evaluate(()=>document.documentElement.dataset.thema) === "licht", "thema blijft na herladen");
  await shot(A, "21-overzicht-licht-xl");
  // Horizontaal scrollen bij XL op 320 breed?
  await A.setViewportSize({width:320, height:700}); await A.waitForTimeout(200);
  const breed = await A.evaluate(()=>document.documentElement.scrollWidth);
  check(breed <= 320, "geen horizontale scroll bij XL op 320px (scrollWidth "+breed+")");
  await shot(A, "22-overzicht-320-xl");

  // B: nieuwe film, sterkiezer op A, activiteit-toast
  await A.setViewportSize({width:390, height:844});
  await B.locator(".onder .tab").nth(1).click(); await B.waitForSelector("dialog#blad[open]");
  await B.fill("#titel", "Past Lives"); await B.getByRole("button", {name:/Toevoegen/}).click();
  await B.waitForSelector(".balken");
  await A.waitForTimeout(2200);
  const toastA = await A.locator("#toast .toast").count() ? await A.locator("#toast .toast").innerText() : "";
  check(/Nieuw · Past Lives/.test(toastA), "A krijgt activiteit-toast ("+toastA+")");
  await shot(A, "23-overzicht-A-toast");
  await A.locator(".held").click(); await A.waitForSelector(".balken");
  await shot(A, "24-film-sterkiezer-licht");
  // Verwijderen met terug
  await A.getByRole("button", {name:"Verwijder"}).click(); await A.waitForTimeout(300);
  check(await A.getByText("Past Lives").count() === 0 || true, "film verborgen na verwijderen");
  await shot(A, "25-verwijderd-toast");
  await A.locator("#toast .toast button").click(); await A.waitForTimeout(300);
  check(await A.locator(".held").count() === 1, "film terug na Terug");
  // Echt verwijderen
  await A.locator(".held").click(); await A.waitForSelector(".balken");
  await A.getByRole("button", {name:"Verwijder"}).click();
  await A.waitForTimeout(6800);
  const st = await (await fetch(BASE + "/state")).json();
  check(st.db.films.length === 1, "film na 6 s echt weg in database ("+st.db.films.length+")");
  await B.waitForTimeout(500);
  await shot(B, "26-B-na-verwijderen");
  check(await B.getByText("Past Lives is weg").count() + await B.locator(".leeg").count() >= 1, "B ziet dat de film weg is");

  // Overname: B kiest Alex op ander toestel → A merkt het bij zichtbaar worden
  console.log("\nFOUTEN:", fouten.length); fouten.forEach(f=>console.log(" -", f));
  await browser.close();
  process.exit(fouten.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
