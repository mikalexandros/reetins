# Reetins: nog te doen bij overzetten naar GitHub

- [ ] Supabase-project aanmaken (er was er geen) met tabellen `films` en `invoer`; CHECK-constraints voor 0,5–5 in stappen van 0,5; migratie in de repo.
- [ ] In `index.html` het object `opslag` vervangen door Supabase (alleen `init`, `abonneer`, `voegFilmToe`, `bewaarInvoer`). Realtime of polling voor live updates.
- [ ] Posters (nu verkleinde JPEG als data-URL in collectie `posters`) verhuizen naar Supabase Storage; `bewaarPoster` aanpassen.
- [ ] "Uitslag bekeken" staat nu in localStorage per apparaat; eventueel naar de database.
- [ ] URL en publieke sleutel in één configuratieregel bovenaan.
- [ ] Row Level Security instellen (nu: iedereen met de sleutel leest en schrijft).
- [ ] Optioneel: verborgen waarden pas via serverfunctie leveren.
- [ ] Opsplitsen in `index.html`, `style.css`, `app.js`.
- [ ] Hosten met GitHub Pages.
- [ ] Eigen testscript (nu Playwright met gesimuleerde opslag) in de repo zetten.
