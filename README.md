# Reetins

Voorspel-duel voor films tussen Alex en Senne. Eén bestand: `index.html`, gehost via GitHub Pages.

- **Spel**: per film gok je vooraf en achteraf welke rating de ander geeft, en geef je je eigen rating
  (0,5 tot 5). Per gok 10 punten, min 2 per ster ernaast. De uitslag komt pas als alle zes waarden binnen zijn.
- **Rooms** zijn genummerd 1 tot 9. "Nieuwe room" pakt het laagste vrije nummer; zijn alle
  negen bezet, dan wordt de oudste lege room (zonder films, ouder dan een dag) hergebruikt.
- **Links**: `?room=N` opent een room, `?room=N&film=<id>` meteen een film (gebruikt door Deel en Por).
- **Instellingen** (tekstgrootte, letter, ruimte, thema, kleur en avatar per speler, beweging,
  trillen, geluid, kiezer, uitslag direct of met knop) staan per apparaat in `localStorage`
  onder `reetins-instellingen`.
- **Database**: Supabase-project `reetins` (regio Frankfurt). Schema en rechten staan in
  [`supabase/schema.sql`](supabase/schema.sql). De sleutel in `index.html` is de publieke
  (publishable) sleutel; wat wel en niet mag regelen de constraints en RLS in de database.
- **Live**: films, invoer en posters komen via Supabase Realtime direct binnen op het andere apparaat.

Lokaal draaien: open `index.html` in een browser, of `python3 -m http.server` in deze map.

Testen zonder Supabase: `node test/server.js 8787` start een nagebootste database (in het geheugen,
met live-updates) en serveert de app op http://localhost:8787. `node test/e2e.js` en `node test/e2e2.js`
spelen met Playwright twee apparaten na en maken schermafdrukken in `test/shots*/`. `node test/e2e3.js`
test de randgevallen uit de review (dubbel tikken, terugknop, offline starten, 320 px met XL-tekst, …).
