# Reetins: nog te doen bij overzetten naar GitHub

- [ ] Supabase-project aanmaken (er was er geen) met tabellen `rooms` (code van 1 tot 4 cijfers als sleutel), `films` en `invoer` (beide met kolom `room`); CHECK-constraints voor 0,5–5 in stappen van 0,5; migratie in de repo.
- [ ] In `index.html` het object `opslag` vervangen door Supabase (`init`, `roomBestaat`, `maakRoom`, `abonneer`, `voegFilmToe`, `bewaarPoster`, `bewaarInvoer`). Realtime of polling voor live updates.
- [ ] Posters (nu verkleinde JPEG als data-URL in collectie `posters`) verhuizen naar Supabase Storage; `bewaarPoster` aanpassen.
- [ ] Onthouden room en "uitslag bekeken" staan nu in localStorage per apparaat; eventueel naar de database.
- [ ] URL en publieke sleutel in één configuratieregel bovenaan.
- [ ] Row Level Security instellen (nu: iedereen met de sleutel leest en schrijft).
- [ ] Optioneel: verborgen waarden pas via serverfunctie leveren.
- [ ] Opsplitsen in `index.html`, `style.css`, `app.js`.
- [ ] Hosten met GitHub Pages.
- [ ] Eigen testscript (nu Playwright met gesimuleerde opslag) in de repo zetten.
