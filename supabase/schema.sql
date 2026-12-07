-- Reetins database (Supabase project "reetins").
-- Rooms 1-9, two players (alex, senne), films, posters and ratings.
-- No login: the publishable key in index.html is public, so the rules live in constraints and RLS.
-- To rebuild from scratch: run this file in the Supabase SQL editor of an empty project.

create table public.rooms (
  code text primary key check (code ~ '^[1-9]$'),
  ts   bigint not null default (extract(epoch from now()) * 1000)::bigint
);

-- Which device has claimed which name in a room.
create table public.claims (
  room     text not null references public.rooms(code) on delete cascade,
  naam     text not null check (naam in ('alex','senne')),
  apparaat text check (char_length(apparaat) <= 64),
  ts       bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (room, naam)
);

create table public.films (
  id    uuid primary key default gen_random_uuid(),
  room  text not null references public.rooms(code) on delete cascade,
  titel text not null check (char_length(btrim(titel)) between 1 and 120),
  jaar  smallint check (jaar between 1888 and 2100),
  door  text not null check (door in ('alex','senne')),
  ts    bigint not null default (extract(epoch from now()) * 1000)::bigint,
  unique (id, room)
);
create index films_room_idx on public.films(room);

-- Poster as a small JPEG data URL, one per film. (film, room) must match the film's room.
create table public.posters (
  film uuid primary key,
  room text not null,
  data text not null check (data like 'data:image/%' and char_length(data) <= 250000),
  foreign key (film, room) references public.films(id, room) on delete cascade
);
create index posters_room_film_idx on public.posters(room, film);

-- One row per film and player: prediction before, prediction after, own rating.
create table public.invoer (
  film     uuid not null,
  speler   text not null check (speler in ('alex','senne')),
  room     text not null,
  vooraf   real check (vooraf   is null or (vooraf   between 0.5 and 5 and vooraf   * 2 = round(vooraf   * 2))),
  achteraf real check (achteraf is null or (achteraf between 0.5 and 5 and achteraf * 2 = round(achteraf * 2))),
  eigen    real check (eigen    is null or (eigen    between 0.5 and 5 and eigen    * 2 = round(eigen    * 2))),
  primary key (film, speler),
  foreign key (film, room) references public.films(id, room) on delete cascade
);
create index invoer_room_film_idx on public.invoer(room, film);

-- Access: anyone with the app can read, add and update. Only films can be deleted (posters and ratings cascade).
-- Rooms are only created through nieuwe_room() below.
alter table public.rooms   enable row level security;
alter table public.claims  enable row level security;
alter table public.films   enable row level security;
alter table public.posters enable row level security;
alter table public.invoer  enable row level security;

revoke all on public.rooms, public.claims, public.films, public.posters, public.invoer from anon, authenticated;
grant select                 on public.rooms                                  to anon, authenticated;
grant select, insert         on public.films                                  to anon, authenticated;
grant select, insert, update on public.claims, public.posters, public.invoer  to anon, authenticated;
grant delete                 on public.films                                  to anon, authenticated;

create policy rooms_lezen   on public.rooms   for select to anon, authenticated using (true);
create policy claims_lezen  on public.claims  for select to anon, authenticated using (true);
create policy claims_maken  on public.claims  for insert to anon, authenticated with check (true);
create policy claims_wijzig on public.claims  for update to anon, authenticated using (true) with check (true);
create policy films_lezen   on public.films   for select to anon, authenticated using (true);
create policy films_maken   on public.films   for insert to anon, authenticated with check (true);
create policy films_wis     on public.films   for delete to anon, authenticated using (true);
create policy posters_lezen on public.posters for select to anon, authenticated using (true);
create policy posters_maken on public.posters for insert to anon, authenticated with check (true);
create policy posters_wijzig on public.posters for update to anon, authenticated using (true) with check (true);
create policy invoer_lezen  on public.invoer  for select to anon, authenticated using (true);
create policy invoer_maken  on public.invoer  for insert to anon, authenticated with check (true);
create policy invoer_wijzig on public.invoer  for update to anon, authenticated using (true) with check (true);

-- Hands out a room number: the lowest free 1-9. If all nine are taken, it reuses the oldest
-- room without films that is at least a day old (its name claims go with it).
-- Returns null when nothing is free.
create or replace function public.nieuwe_room() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  perform pg_advisory_xact_lock(hashtext('reetins_nieuwe_room')); -- one at a time: never twice the same number
  select n::text into c from generate_series(1, 9) n
    where not exists (select 1 from rooms r where r.code = n::text)
    order by n limit 1;
  if c is null then
    select r.code into c from rooms r
      where not exists (select 1 from films f where f.room = r.code)
        and r.ts < (extract(epoch from now() - interval '1 day') * 1000)::bigint
      order by r.ts limit 1;
    if c is null then return null; end if;
    delete from rooms where code = c;
  end if;
  insert into rooms(code) values (c);
  return c;
end $$;
revoke all on function public.nieuwe_room() from public, anon, authenticated;
grant execute on function public.nieuwe_room() to anon, authenticated;

-- Live updates for the screens that follow the other player.
alter publication supabase_realtime add table public.films, public.invoer, public.posters;
