# Reetins

Voorspel-duel voor films tussen Alex en Senne. Eén bestand: `index.html`, gehost via GitHub Pages.

- **Rooms** zijn genummerd 1 tot 9. "Nieuwe room maken" pakt het laagste vrije nummer; zijn alle
  negen bezet, dan wordt de oudste lege room (zonder films, ouder dan een dag) hergebruikt.
- **Database**: Supabase-project `reetins` (regio Frankfurt). Schema en rechten staan in
  [`supabase/schema.sql`](supabase/schema.sql). De sleutel in `index.html` is de publieke
  (publishable) sleutel; wat wel en niet mag regelen de constraints en RLS in de database.
- **Live**: films, invoer en posters komen via Supabase Realtime direct binnen op het andere apparaat.

Lokaal draaien: open `index.html` in een browser, of `python3 -m http.server` in deze map.
