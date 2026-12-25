# LeagueOfStats

A self-hosted League of Legends stats tracker for the accounts you and your friends play on, in the spirit of
[your_spotify](https://github.com/Yooooomi/your_spotify): it polls the Riot API, keeps every game
locally, and shows your history as dashboards. For personal use, with a Riot Personal API Key.

## Quick start

```sh
bun install

# Look around with generated data (3 fake accounts, ~1,300 games), no key needed:
bun run demo            # then open http://localhost:3000

# Track real accounts:
cp .env.example .env    # put your RIOT_API_KEY in it
bun run dev             # UI on http://localhost:5173, API on :3000
```

Then add accounts in **Settings** with their Riot ID (`Name#TAG`). The server is detected
automatically. History is fetched in the background; the Settings page shows the progress.

For a long-running install on your machine, `bun run build && bun run start` serves everything on
one port. To host it, see [Deploy on Coolify](#deploy-on-coolify).

## Deploy on Coolify

`docker-compose.yml` is written for Coolify's **Docker Compose** build pack.

1. Push this repository to GitHub (a private repository is fine: connect it through Coolify's
   GitHub App or a deploy key).
2. In Coolify: **New resource → Application**, pick the repository and branch, set the build pack
   to **Docker Compose** and the compose file to `/docker-compose.yml`.
3. **Environment Variables**: set `RIOT_API_KEY` (Coolify will not deploy without it). The admin
   account is generated on the first deploy: `SERVICE_USER_BASICAUTH` and `SERVICE_PASSWORD_BASICAUTH`
   hold its username and password (sign in, then change them in **Settings › Profile**). The
   other variables have defaults (see `.env.example`).
4. **Domain**: with a wildcard domain on the server, Coolify generates one. Otherwise, set it in the
   `leagueofstats` service's **Domains** field, ending with the container port:
   `https://stats.example.com:3000`.
5. **Behind Cloudflare's proxy** (the orange cloud), also set `CLIENT_IP_HEADER` to `cf-connecting-ip`,
   so that wrong sign-ins are counted per visitor and not per Cloudflare server.
6. **Deploy**. The container turns healthy once `/api/health` answers; then open the domain, sign
   in as the admin, and add your accounts in **Settings**.

The database lives in the `leagueofstats-data` volume (`/data/leagueofstats.sqlite`), which
redeploys keep; back it up like any volume. SQLite means one container: don't scale the service
to several replicas. A development key expires daily: paste the new one into `RIOT_API_KEY` and
restart.

The same file runs anywhere Docker Compose does (`docker compose up -d --build` with a `.env`
next to it). It publishes no port: put your own reverse proxy in front, or add
`ports: ["3000:3000"]` for a quick local try.

## The Riot API key

Register a **personal** product on [developer.riotgames.com](https://developer.riotgames.com) to
get a Personal API Key: it does not expire and allows 20 requests/second and 100 requests/2 minutes,
which is plenty for a group of friends. There is no limit on how many accounts the app follows: each
one costs a few requests per poll, and the rate limiter spreads them out, so very many accounts only
make each round slower. A development key works too, but expires every 24 hours; when it does, the
app pauses, and you restart it with the new key.

Backfilling history costs 2 requests per game (match + timeline), about 1,500 games an hour.

## What it tracks

| Source | Kept |
| --- | --- |
| match-v5 matches + timelines | Every game, raw JSON (gzipped) plus extracted stats: KDA, CS, gold, damage, vision, items, every purchase (time, sold or not), runes and stat shards, role quest (the item in its slot, done or not, when), lane opponent, gold/CS/XP at 10 and 15 minutes, kill positions, pings, ability casts, multikills, damage by type, wards (bought, destroyed, guarded) and vision score against the lane opponent, a few challenges (skillshots, scuttles, snowballs, unseen recalls…) |
| league-v4 | Rank snapshots after each ranked game (and every 6 h), which gives the LP history and LP per game; the ranks of everyone in a ranked game that just ended (9 requests), kept with it |
| champion-mastery-v4 | Mastery, once a day |
| spectator-v5 | The game an account is in right now; scouting it asks league-v4 and champion-mastery-v4 about the ten players (cached 15 minutes, never stored) |
| Data Dragon | Champion, ability, item, rune and spell names and icons |
| CommunityDragon | Game art: the maps, and the ping, objective, scuttle crab and augment icons, loaded by the browser; what Arena's augments do and what each rune counts, read once a day by the server |

Riot only gives the *current* rank and mastery, so their history starts the day you start tracking.
That goes for the other players of a game too: their ranks are read once a ranked game is over (within
a day at most) and kept, and cannot be found again for older games.
LP per game is only shown when two snapshots bracket exactly that game; it is never guessed.

## Pages

- **Dashboard**: win rate, games and time played, KDA, streaks, games per day/week, rolling win
  rate, LP, progress over time (CS/min, gold lead at 10, damage/min, vision/min, deaths, kill
  participation, pings per game, as a rolling mean per account; point at a game's dot to see it), top champions, roles, when you play, vision
  (score, wards placed, bought and destroyed per game, against your lane opponent), pings per game,
  recent matches, live game.
- **Live game**: when an account is in a game, its scout shows the ten players with their rank,
  mastery on their champion, spells and runes, the games your accounts already played with or
  against them, and your record with or against each champion.
- **Matches** and **match detail**: scoreboard (with each team's towers, dragons, grubs, heralds and
  barons as icons), team gold lead, you against your lane opponent,
  build order, skill order, rune page, pings (the player's by type, and every player's total),
  objectives (each tower and inhibitor by name), kill map, damage by type, and every end-of-game
  stat of the ten players. A badge
  gives each player's biggest multikill in the game, in the list too. The player shown also has
  their lead over the lane opponent at 10 and 15 minutes, their feats in that game beside the best
  player's, what their kills were made of, and what killed them. Pointing
  at an item (or tapping it) shows what it did on that game's patch.
  A game is split in tabs: **Overview** (the client's overview, lane and scoreboards), **Performance**
  (below), **Player** (feats, kills, deaths, build, and what each rune did, what each item dealt in kills) and **Compare**
  (damage, pings and all stats). The players at the top choose whose game they show, and the next
  game opens on the same tab. A champion's page works the same way.
  The scoreboards show each player's **rank** and the average of each team, as they were right after
  a ranked game. For the other games but Arena, and those played before that existed, a button asks Riot for the
  ranks the players have today (members need the live scout permission; it steps aside when Riot's
  limit is nearly reached, so the sync always goes on).
  An **Arena** game has its own overview: every small team (six of three today, any size works) in the
  order they finished, with augments instead of runes, and the player's gold next to the others'. Its
  place replaces victory or defeat everywhere, kill participation and teammates count the real team,
  and its games stay out of the CS and vision averages. Live, Riot does not tell who plays with whom.
  The overview draws a game as the client does, on Summoner's Rift and in ARAM: the team gold lead,
  a strip per team with its kills and objectives, and the map with every champion kill or every
  building destroyed. The map follows the pointer on the chart: it shows what had happened by that
  minute, with that minute's own events standing out, and the chart tells who took what in portraits
  and icons. The list of objectives follows too, and pointing at one shows its moment on the map.
  A click, a tap or the arrow keys keep a minute until the next click, with a pin on the chart to say
  which one. Picking champions keeps only their kills and deaths. Your team is always blue, as in the
  game. Every map zooms in (buttons, double click, pinch, Ctrl or ⌘ and the wheel) and is dragged around.
- **Champions**: sortable stats per champion; each champion has its own page with your average lead
  over the lane opponent (CS, gold and XP at 10 minutes, gold at 15), lane matchups, and its
  **feats**: 35 things counted in the spirit of the Eternals (which Riot's API does not give), with the
  total, the average and the best game of each. **How you kill** splits your damage in each kill
  between basic attacks, passive and abilities (with or without assists), **What kills you** ranks
  what hurt the most before your deaths: enemy abilities, enemy champions, or kinds of damage. Both
  need timelines; about a fifth of the damage is items, runes and hits Riot leaves unnamed, shown as
  such. Season milestone and grades sit beside the mastery.
- **Performance**, a tab of each champion and each game: a grade from S+ to D- overall and for combat,
  income and map control, a radar, and each measure next to the other players' (same role, or same
  champion once 20 of their games are stored). On a champion, every measure is a curve over the last 10,
  20 or 50 games: click a point to pin its game. On a game, any of the ten players can be graded, next to
  their usual game when they are followed. Riot's API gives neither grades nor averages, so both come
  from the games stored here: a grade says how many of the others' games were beaten, and B is an
  average one. Only full Summoner's Rift games count: ranked, draft and blind.
- **Feats**: the same over every champion, with the accounts side by side (per game, in total or their
  best game) and your nemeses, the enemy champions that kill you the most, in all or per game against
  them. Point at a feat (or tap it) for what Riot counts under it. Older games lack some counts: they
  are left out of the averages instead of counting as zero.
- **Ranked**: rank and crest per account, LP over time, LP per game.
- **Activity**: a calendar of the year, sessions, win rate by game of the session (tilt), win rate
  after a win or a loss.
- **Teammates**: who you play with and your win rate together, champions you meet.
- **Items**: the finished items you build (how often, win rate, when), your first item, boots and
  starting items, how fast you finish your 1st, 2nd and 3rd item, and win rate by first item timing.
  Arena is left out; purchase times need a timeline.
  Its **Impact** tab, also on each champion's page, is made of approximations: Riot does not send what
  an item does. It compares your games with an item to similar ones without it (same player, champion,
  mode and number of finished items), and marks with ≈ the gaps luck can explain. It also estimates the
  damage each item deals in your kills, and so does each game's Player tab: Riot leaves most of that
  damage unnamed, so an item only counts in the kills where little else its owner had could explain it.
- **Runes**: keystones (how often, win rate), your most used rune pages, what each rune does per game
  (healing, damage, time to fill a Legend rune…) with your best game, trees, every other rune and the
  stat shards of each row. Arena is left out.
- **Recap**: a year in numbers: games, hours, win rate, games per month, top champions, records
  (each opens its game), streaks, totals, main role, favourite hour and day, pings by type (Riot
  counts them since 2023), vision and wards on Summoner's Rift, abilities cast and the ones you cast
  most (with their icon and name), multikills and damage by type,
  your team's objectives, blue and red side, surrenders, champions played, summoner levels gained,
  players met, ARAM snowballs, rank journey, the people you played with most and the items you
  built most. It picks a year instead of the date range. The match page lists each player's pings
  too. ARAM: Mayhem games are not in Riot's public API, so they are not counted.
- **Map**: where you get kills and die, grouped into hexagonal zones (size for how many, color for the
  share of kills) or as single points; a single game starts as points. The zones and totals count
  every kill and death in the filters (the database places each one in its zone); the points view
  shows the newest 4,000.

The filter bar (date range, accounts, queue, role, champions) applies to every page and lives in the
URL, so any view can be bookmarked. Its account picker starts with every account ticked: untick the
ones to leave out, or keep "only this one". In the sidebar, a click on an account keeps only that
one, and Ctrl, Cmd or Shift-click adds it to (or takes it out of) the selection. Pick one or several champions in its champion picker (most
played first, with a search), or from a champion's own page: every page then shows only the games
on those champions. The recap swaps the date range for a year.

Drag across a time chart (games per day or week, win rate trend, LP, progress) to zoom in on that
period: every page then shows only its games, and the filter bar shows the period instead of the
range. Double-click a chart, click "Zoom out" or the period's × to go back to the range. On the match
page, dragging across the gold or lane chart zooms that chart only.

A game played by several tracked accounts together is one game: it shows as one row with a line
per account, and games, wins and time played count it once. Per-player averages (KDA, CS, damage)
still count each account's own line.

## Users

Everyone signs in with a username and password. The first account is the **admin**: it is created
from `ADMIN_USERNAME` / `ADMIN_PASSWORD` on the first start (on Coolify, the generated
`SERVICE_USER_BASICAUTH` / `SERVICE_PASSWORD_BASICAUTH`), or, when those are empty, by the first
person to open the app. The admin adds and removes League accounts, invites people, and decides
what each member may do.

Settings is split in tabs, each at its own address so a link or a reload keeps it: **Accounts**,
**Requests**, **Users**, **Permissions** and **Server** (the Riot key, the match queue and the rate
limits) for the admin, **Profile** (username, password, language and date format) for everyone. A
member sees only the tabs they can use.

**Settings › Permissions** is a grid of the members against what they may do; a change applies at
once (the server checks it on every request, and the member's pages follow within a minute):

| Permission | Lets a member | New members |
| --- | --- | --- |
| Ask to follow | ask the admin to follow a player (see below) | yes |
| Add players | add players without asking; each one, even one already followed, is shared with them | no |
| Invite | make invitation links sharing accounts they see themselves; taking it away cancels their unused links | no |
| Colors | change the color of the accounts they see, unless locked | yes |
| Sync | check for new games right away | yes |
| Live scout | open the scout of a live game (it calls Riot for the ten players) | yes |

Seeing the accounts shared with someone is never taken away, and the admin can always do everything.
Removing accounts, sharing them, reset links and the notes stay the admin's.

Each League account has one color, the same for everyone, on every chart and list. It is one of
eight palette colors (they adapt to the light and dark themes) or any custom color, picked in
**Settings › Accounts**. Anyone the account is shared with can change it (with the Colors
permission), unless the admin locked it. The admin can also keep a private **note** on each account: members never see it, not even
through the API.

Members can **ask the admin to follow a player**: in Settings they enter a Riot ID (and the server,
or let it be detected) with an optional message, and see whether it is waiting, approved or
declined (up to 5 waiting at once). The admin sees the requests in **Settings › Requests**,
with a count on the Settings link. Approving adds the account (or reuses it if it is already
followed) and shares it with whoever asked; declining or removing a request changes nothing else.

People join by invitation: in **Settings › Users**, the admin (or, in **Settings › Invitations**, a
member allowed to invite, among the accounts they see) picks which League accounts the person will see and makes a link (it works once, for 7 days, and can be revoked); the person opens it and
chooses their own username and password, so the admin never knows it. A forgotten password works the
same way, with a reset link valid 24 hours. The admin can change later which accounts each person
sees. Everyone else sees only those accounts, on every page and in the API, and can change their own
username and password.

Passwords are hashed with Argon2id. A session is a random token in an HttpOnly, SameSite=Lax cookie
that lasts 30 days from the last visit; the database keeps only SHA-256 hashes of sessions and links. Ten wrong passwords
for a username lock it for 15 minutes, and thirty from one address block that address; whoever is
already signed in stays so. A password change signs that person out of their other browsers and
cancels a reset link still waiting. An invitation only ever gives the accounts its author still sees.
The browser is told to run only the app's own scripts, to load images only from Riot's Data Dragon
and CommunityDragon, and never to show the app inside another site: an image from a new host has to
be allowed in `server/src/api/app.ts`. The demo needs no sign-in and cannot be changed; its first account is always in a made-up game, so the live scout has something to show.

## Display

The interface follows the browser's language (English or French, English otherwise); the sidebar
and **Settings › Profile** can pin one. The language also switches champion, item, rune and spell
names to Riot's own data in that language. Settings › Profile also sets the date format (day/month,
month/day, year-month-day) and the clock (24 h or 12 h). These choices are kept per browser.
Translations live in `web/src/i18n/`: a new language is one more file with the same keys as
`en.tsx`, plus an entry in `LANGUAGES` (`shared/src/riot.ts`).

## How it works

```
shared/   types and constants used by both sides (queues, servers, rank ladder)
server/   Bun + Hono + Drizzle on SQLite
  src/riot/     Riot client with a per-host rate limiter, Data Dragon cache
  src/sync/     the poll loop (live game, new games, rank, mastery) and the fetch worker (queue, backfill)
  src/ingest/   raw JSON -> stats tables
  src/api/      the JSON API the UI reads: app.ts (what runs on every request), context.ts (the guards),
                routes/ (one file per area) and queries/ (one per subject)
web/      React + Vite + Tailwind + Recharts
  src/pages/    one file per page; match/ and settings/ have one per section or tab
  src/charts/   the charts and the map
  src/lib/      API hooks, filters, and the statistics worked out in the browser
```

The raw match and timeline JSON is the source of truth. To compute something new from games you
already have, change `server/src/ingest/extract.ts` and raise `EXTRACT_VERSION` in
`server/src/ingest/upgrade.ts`: on its next start the server rebuilds the stats of every stored game
in the background. `bun run --filter './server' reextract` does the same by hand.

The items' damage in kills relies on a table measured over stored games,
`server/src/ingest/itemDamageTable.ts`. When a season brings new items, wait for a few hundred games
with them, run `bun run --filter './server' measure-items`, and raise `EXTRACT_VERSION`. Until then,
fights with an unknown item have no estimate.

To change the database schema, edit `server/src/db/schema.ts` and run `bun run db:generate`;
migrations apply when the server starts.

## Scripts

| Command | Does |
| --- | --- |
| `bun run dev` | API with reload + Vite UI |
| `bun run demo` | Generates `data/demo.sqlite` and serves it (never touches your real database) |
| `bun run build` / `bun run start` | Builds the UI, then serves UI + API on `PORT` |
| `bun run test` | Server tests |
| `bun run typecheck` | Types in every package |

Configuration is in `.env.example`.

## License

[GNU AGPL-3.0](LICENSE). You can use, change and share this code. If you run a modified version
that other people use over a network, you must offer them its source under the same license: the
footer links to the source, so point `SOURCE_URL` in `web/src/components/LegalNotice.tsx` at your
fork.

LeagueOfStats isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games
or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all
associated properties are trademarks or registered trademarks of Riot Games, Inc.
