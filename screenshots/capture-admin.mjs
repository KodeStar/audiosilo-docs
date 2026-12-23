// Captures the admin-console + public server-page documentation screenshots.
// Requires a running server (run.sh) and env:
//   AS_ORIGIN       server origin (default http://127.0.0.1:8790)
//   ADMIN_PASSWORD  the first-run admin password (parsed from the log by run.sh)
//   MIRROR_ORIGIN   optional: a third server in metadata mirror mode with a seeded
//                   local copy (run.sh starts it when it built the meta artifact)
//   MIRROR_PASSWORD that server's first-run admin password
//
// Before capturing it provisions a little demo state through the admin API
// (a listener account, an invite, a share, some listening progress, one
// metadata edit, a scan schedule and skip rules on the seeded library) so the
// console looks lived-in. Three more listeners sign in with a password (and one
// of them also plays through a personal API key) and keep saving progress in the
// background while the shots are taken, which is what makes real listening
// sessions (Activity, Live now, Sessions, Devices); those
// screens are captured last, once each listener has a few minutes of listening.
// It also names the server and adds a trusted proxy through PATCH
// /admin/settings, so the top bar and Server > Settings show values, makes a
// manual and a scheduled backup, and adds two notification destinations (a
// webhook to a receiver this script runs on 127.0.0.1, which checks every
// request's signature, and an ntfy topic at an address that never answers). For
// the Health shots, after the other admin shots, it
// builds a small "Inbox" library under .cache/inbox (INBOX_DIR overrides) whose
// files produce one of each issue - an empty file, a damaged m4b, two copies of
// one book, a folder of two hour-long books, a long book without chapters, an
// ALAC file - and adds it through the API; that needs ffmpeg on PATH for the
// generated audio (without it those few issues are just missing). The support
// shots come last: the overview's support card needs the accounts backdated in
// the capture database (sqlite3 on PATH). The console
// (admin-ui) is driven through its real UI
// with role/label selectors that use the exact English labels from
// audiosilo-server/admin-ui/src/i18n/locales/en.json - if a label changes there,
// change it here too.
import {createHash, createHmac, timingSafeEqual} from 'node:crypto';
import {constants as fsc} from 'node:fs';
import http from 'node:http';
import {cp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {restoreSeriesAsin, revertCaptureAsin} from './book-edits.mjs';
import {captureFolders, captureLibraryReport} from './library-report.mjs';
import {
  CACHE,
  DAY,
  HOLMES_MATCH,
  LIBRIVOX_QUERY,
  MIN,
  PHONE,
  addHousehold,
  apiClient,
  around,
  fitViewportTo,
  fitViewportToPage,
  fitted,
  isoAgo,
  pathQuery,
  showDockerPaths,
  silence,
  sleep,
  shoot,
  sqlQuote,
  sqliteAt,
  stamp,
  step,
  submitSignIn,
  tid,
  waitForScans,
  wanted,
  withNarrationBook,
  withPerson,
  DESKTOP_CONTEXT,
} from './lib.mjs';

const ORIGIN = (process.env.AS_ORIGIN || 'http://127.0.0.1:8790').replace(/\/$/, '');
const ADMIN = `${ORIGIN}/admin`;

// The books list in the server's order (by author), with one author's books in
// title order. The server breaks an author tie by row id, which follows the
// scan, so without this Jack London's two books traded listeners between runs.
const byAuthorThenTitle = (books) => {
  const firstAt = new Map();
  books.forEach((b, i) => firstAt.has(b.author) || firstAt.set(b.author, i));
  return [...books].sort((a, b) => firstAt.get(a.author) - firstAt.get(b.author) || a.title.localeCompare(b.title));
};
const PASSWORD = process.env.ADMIN_PASSWORD;
const MIRROR_ORIGIN = (process.env.MIRROR_ORIGIN || '').replace(/\/$/, '');
const MIRROR_PASSWORD = process.env.MIRROR_PASSWORD || '';
const INBOX_DIR = path.resolve(process.env.INBOX_DIR || path.join(CACHE, 'inbox'));
const WEB_DIR = process.env.WEB_DIR ? path.resolve(process.env.WEB_DIR) : '';
// The console shows this machine's folders as a Docker install has them (lib.mjs
// showDockerPaths); anything else under .cache reads as under /srv.
const SHOWN = [
  [path.join(CACHE, 'library'), '/library'],
  [path.join(CACHE, 'podcasts'), '/podcasts'],
  [INBOX_DIR, '/inbox'],
  [path.join(CACHE, 'data'), '/data'],
  [path.join(CACHE, 'mirror-data'), '/data'],
  ...(WEB_DIR ? [[WEB_DIR, '/app/web']] : []),
  [CACHE, '/srv'],
];
const SHOWN_HOST = [['"os":"darwin"', '"os":"linux"'], ['"arch":"arm64"', '"arch":"amd64"']];
const shownPath = (real) => {
  const hit = SHOWN.find(([r]) => real === r || real.startsWith(`${r}/`));
  return hit ? hit[1] + real.slice(hit[0].length) : real;
};
if (!PASSWORD) {
  console.error('capture-admin: ADMIN_PASSWORD is required');
  process.exit(1);
}

// ── Provision demo state via the API ────────────────────────────────────────
const api = apiClient(ORIGIN);

const DB = path.join(CACHE, 'data', 'audiosilo.db');
const sqlite = sqliteAt(DB);

let inviteCode = '';
let samId = null;
let library = null; // the seeded library ({id, name, root, ...})
let firstBook = null; // the first book of GET /admin/books ({library_id, path, ...})
// Named, so People > Devices lists it as the admin's tablet (it sends no app
// header, so it also shows how an app from before the header reads).
const login = await api(null, 'POST', '/auth/login', {username: 'admin', password: PASSWORD, device_name: 'Kitchen tablet'});
const token = login.token;
console.log('  ✓ admin login');

// A fresh server sends its admin to the first-run flow on the first console
// visit of every browser session; the flow has shots of its own
// (capture-setup.mjs), so this server is marked set up. Finished and dismissed,
// as an upgraded server is, so the Overview shows no "Finish setting up" card.
// (A server from before the flow has no such route.)
// Only a 404 (no such route) is let pass: any other failure stops the run, since
// every console shot would then show the setup flow instead.
const markSetUp = (client, tok) =>
  client(tok, 'PUT', '/admin/setup', {finished: true, dismissed: true}).catch((e) => {
    if (e.status !== 404) throw e;
    console.log('  ! this server has no first-run setup to mark done');
  });
await markSetUp(api, token);

await step('provision listener + share', async () => {
  const libs = await api(token, 'GET', '/admin/libraries');
  library = (libs.libraries || libs || [])[0] ?? null;
  const libId = library?.id;

  let sam;
  try {
    sam = await api(token, 'POST', '/admin/users', {username: 'sam', role: 'user'});
  } catch {
    const users = await api(token, 'GET', '/admin/users');
    sam = (users.users || []).find((u) => u.username === 'sam');
  }
  samId = sam?.user?.id ?? sam?.id ?? null;
  if (samId && libId) {
    await api(token, 'POST', '/admin/library-access', {user_id: samId, library_id: libId}).catch(() => {});
  }
  if (libId) {
    // A little listening so the overview's "Listening now" and the person
    // cards have something to show.
    const books = byAuthorThenTitle((await api(token, 'GET', `/libraries/${libId}/books?limit=3`))?.books ?? []);
    for (const [i, frac] of [[0, 0.42], [1, 0.77]]) {
      const b = books[i];
      if (!b) continue;
      const dur = b.duration || 3600;
      await api(token, 'PUT', `/libraries/${libId}/progress${pathQuery(b.rel_path)}`, {
        position: dur * frac,
        duration: dur,
        updated_at: isoAgo((i + 1) * MIN),
        version: Date.now(),
      }).catch(() => {});
    }
  }
  if (samId) {
    const inv = await api(token, 'POST', `/admin/users/${samId}/authcode`, {}).catch(() => null);
    // The mint response carries the code as a plain string field: {"auth_code": "XXXX-..."}.
    inviteCode = (typeof inv?.auth_code === 'string' && inv.auth_code) || inv?.code || '';
  }
  if (libId) {
    const share = await api(token, 'POST', '/admin/shares', {name: 'Carroll classics'}).catch(() => null);
    const shareId = share?.share?.id ?? share?.id;
    if (shareId) {
      await api(token, 'POST', `/admin/shares/${shareId}/paths`, {library_id: libId, path: 'Lewis Carroll'}).catch(() => {});
      if (samId) await api(token, 'POST', '/admin/share-access', {user_id: samId, share_id: shareId}).catch(() => {});
    }
  }
  console.log('  ✓ provisioned (sam, invite, share)');
});

await step('provision a metadata edit', async () => {
  // The first book by title: its page, its folder and the match dialog are
  // captured below. One edit gives its Details card an "Edited" marker.
  firstBook = (await api(token, 'GET', '/admin/books?limit=1'))?.books?.[0] ?? null;
  if (!firstBook) throw new Error('no indexed books');
  await api(
    token,
    'PATCH',
    `/admin/libraries/${firstBook.library_id}/book${pathQuery(firstBook.path)}`,
    {set: {narrator: 'LibriVox volunteers'}},
  );
  // One Lewis Carroll book with the author written "Surname, Given", so Library >
  // Authors shows a merge suggestion.
  const carroll = (await api(token, 'GET', `/admin/books?author=${encodeURIComponent('Lewis Carroll')}&limit=1`))?.books?.[0];
  if (carroll) {
    await api(
      token,
      'PATCH',
      `/admin/libraries/${carroll.library_id}/book${pathQuery(carroll.path)}`,
      {set: {author: 'Carroll, Lewis'}},
    );
  }
  console.log('  ✓ provisioned (narrator edit on the first book, a reversed author)');
});

await step('provision scan settings', async () => {
  if (!library) throw new Error('no library');
  // A schedule shows on the library card ("Every 6 hours · next in ..."); new
  // skip rules queue a rescan (trigger "change"), which lands in the history.
  await api(token, 'PATCH', `/admin/libraries/${library.id}`, {
    scan_schedule: 'every:6h',
    ignore_patterns: ['# Publisher samples and bonus material', '*.sample.mp3', 'Extras/'],
  });
  await waitForScans(api, token);
  console.log('  ✓ provisioned (schedule + skip rules on the seeded library)');
});

await step('provision server settings', async () => {
  // A name shows in the top bar of every shot and on Settings > General; a
  // trusted proxy (a bare address, which the server stores as a /32 range)
  // gives Settings > Network & HTTPS a value. Both apply at once, no restart.
  await api(token, 'PATCH', '/admin/settings', {
    general: {name: 'Hearthside'},
    network: {trusted_proxies: ['10.0.0.2']},
  });
  console.log('  ✓ provisioned (server name, a trusted proxy)');
});

// ── Backups and notifications ───────────────────────────────────────────────
// A manual backup now, and a scheduled one a couple of minutes from now (the
// schedule is put back to daily:03:00 before the Backups shot), so the list
// shows both kinds. Two notification destinations: a webhook to a receiver this
// script runs on 127.0.0.1 (it checks each request's signature, so "Send test"
// arrives and the row reads "Last sent"), and an ntfy topic at a TEST-NET address
// (192.0.2.0/24 is never assigned), so its deliveries time out and the row shows
// how a failure reads. Nothing is sent outside this machine.
const HOOK_SECRET = 'hearthside-docs-secret';
const hookBodies = [];
const hook = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const ts = req.headers['x-audiosilo-timestamp'] ?? '';
    const want = 'sha256=' + createHmac('sha256', HOOK_SECRET).update(`${ts}.`).update(body).digest('hex');
    const got = String(req.headers['x-audiosilo-signature'] ?? '');
    const ok = got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
    hookBodies.push({event: req.headers['x-audiosilo-event'], ok, body: body.toString()});
    console.log(`  · webhook ${req.headers['x-audiosilo-event']}: signature ${ok ? 'verified' : 'WRONG'}`);
    res.writeHead(ok ? 204 : 401).end();
  });
});
await new Promise((resolve) => hook.listen(0, '127.0.0.1', resolve));
const HOOK_URL = `http://127.0.0.1:${hook.address().port}/api/webhook/audiosilo-hearthside`;

// "HH:MM" of the server's (this machine's) local time `minutes` from now.
const clockIn = (minutes) => {
  const d = new Date(Date.now() + minutes * 60000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const backupsDone = async (want) => {
  for (let i = 0; i < 120; i++) {
    const env = await api(token, 'GET', '/admin/backups');
    if (!env.status.running && want(env)) return env;
    await sleep(1000);
  }
  throw new Error('backups never settled');
};

await step('provision backups', async () => {
  await api(token, 'POST', '/admin/backups');
  await backupsDone((env) => env.backups.some((b) => b.kind === 'manual'));
  await api(token, 'PATCH', '/admin/settings', {backups: {schedule: `daily:${clockIn(2)}`}});
  console.log('  ✓ provisioned (a manual backup; a scheduled one is due in two minutes)');
});

await step('provision notification destinations', async () => {
  const webhook = await api(token, 'POST', '/admin/notifications', {
    kind: 'webhook',
    name: 'Home Assistant',
    url: HOOK_URL,
    secret: HOOK_SECRET,
    events: ['book_added', 'scan_failed', 'library_unavailable', 'update_available', 'backup_failed'],
  });
  await api(token, 'POST', '/admin/notifications', {
    kind: 'ntfy',
    name: 'My phone',
    url: 'http://192.0.2.20/hearthside-alerts',
    events: ['scan_failed', 'library_unavailable', 'new_device', 'backup_failed'],
  });
  const test = await api(token, 'POST', `/admin/notifications/${webhook.id}/test`);
  if (!test.ok) throw new Error(`the test to the local webhook failed: ${test.error}`);
  console.log('  ✓ provisioned (a webhook that answers, an ntfy topic that never does)');
});

// ── Listening activity: real sessions from progress saves ───────────────────
// The server derives listening sessions from the progress saves players make: a
// device's second save on a book a few seconds after its first adds listened
// time (the position advance, capped by the server time between the saves),
// so listening can't be faked faster than real time. Each listener signs in like
// a player, names its app in X-AudioSilo-Client, saves twice 15 s apart now (so
// Live now and the overview have sessions), then keeps saving every 15 s. The
// Activity shots wait until LISTEN_MINUTES (default 8) have passed, so the
// charts and totals have twenty-odd minutes of listening to show. Nora
// stops 3 minutes before then (Live now reads a session as playing for 150 s
// after its last save), so Live now shows her as paused; she listens on an
// AudioSilo Apple Watch (its app id and platform), so Live now and Sessions read
// her session as the watch's downloaded AAC copy. Theo's device fetches
// a transcoded stream first, so his session counts as transcoded, and he has a
// personal API key that was never used. Maya also plays a book on her living
// room speaker through a personal API key of hers (KEY_LISTENER): a script that
// sends no app header, so Activity names its app as a Personal API key.
const HEARTBEAT_MS = 15000;
// Nora's last save, before the Activity shots: past the server's 150 s playing window.
const PAUSE_EARLY_MS = 3 * MIN;
const LISTEN_MS = Number(process.env.LISTEN_MINUTES || 8) * 60000;
let listenUntil = 0;
const LISTENERS = [
  {username: 'maya', device: "Maya's iPhone", client: 'AudioSilo/1.4.2 (ios)', speed: 1.25, at: 0.31},
  {username: 'theo', device: 'Pixel 8', client: 'AudioSilo/1.4.2 (android)', speed: 1, at: 0.58, transcode: true},
  {username: 'nora', device: "Nora's Apple Watch", client: 'audiosilo-watch/2.6.0 (watchos)', speed: 1, at: 0.12, pauseEarly: true},
];
const KEY_LISTENER = {username: 'maya', device: 'Living room speaker', speed: 1, at: 0.4, deviceId: 'maya-speaker'};
let mayaId = null;
let heartbeats = null;
// Maya's household (see README.md): a kid on a collection maya shares with them and a
// grown-up on everything maya can listen to, so People shows a household block and a
// member's page has the household access to show.
const MEMBERS = [
  {name: 'Ivy', kind: 'kid', access: 'collections'},
  {name: 'Dan', kind: 'grownup', access: 'all'},
];
const MEMBER_COLLECTION = {name: "Ivy's books", books: 2};
let memberId = null; // the kid's account

const saveProgress = async (l) => {
  const now = Date.now();
  if (l.last) l.pos = Math.min(l.book.duration, l.pos + ((now - l.last) / 1000) * l.speed);
  l.last = now;
  l.saved = (l.saved ?? 0) + 1;
  await api(
    l.token,
    'PUT',
    `/libraries/${library.id}/progress${pathQuery(l.book.rel_path)}`,
    {
      position: l.pos,
      duration: l.book.duration,
      playback_speed: l.speed,
      updated_at: new Date(now).toISOString(),
      version: now,
      device_id: l.deviceId ?? `${l.username}-device`,
    },
    l.client ? {'x-audiosilo-client': l.client} : {},
  );
};

await step('provision listening sessions', async () => {
  if (!library) throw new Error('no library');
  listenUntil = Date.now() + LISTEN_MS;
  // Books 0 and 1 carry the admin's own progress (above); the listeners take the next ones.
  const books = byAuthorThenTitle((await api(token, 'GET', `/libraries/${library.id}/books?limit=12`))?.books ?? [])
    .filter((b) => b.duration > 0);
  if (books.length < 7) throw new Error(`only ${books.length} books to listen to`);
  for (const [i, l] of LISTENERS.entries()) {
    let user;
    try {
      user = await api(token, 'POST', '/admin/users', {username: l.username, password: 'listening-demo', role: 'user'});
    } catch {
      user = (await api(token, 'GET', '/admin/users')).users.find((u) => u.username === l.username);
    }
    l.id = user?.user?.id ?? user?.id;
    await api(token, 'POST', '/admin/library-access', {user_id: l.id, library_id: library.id}).catch(() => {});
    const session = await api(null, 'POST', '/auth/login', {
      username: l.username,
      password: 'listening-demo',
      device_name: l.device,
    });
    l.token = session.token;
    l.book = books[2 + i];
    l.pos = l.book.duration * l.at;
  }
  mayaId = LISTENERS[0].id;

  // A transcoded stream from Theo's device: the mark lasts 10 minutes, so his
  // session on the book is recorded as transcoded.
  const theo = LISTENERS.find((l) => l.transcode);
  const chapters = await api(theo.token, 'GET', `/libraries/${library.id}/chapters${pathQuery(theo.book.rel_path)}`);
  const file = (chapters?.chapters ?? chapters ?? [])[0]?.file_path || theo.book.rel_path;
  const abort = new AbortController();
  const stream = await fetch(
    `${ORIGIN}/api/v1/libraries/${library.id}/stream?path=${encodeURIComponent(file)}&transcode=1`,
    {headers: {authorization: `Bearer ${theo.token}`, 'x-audiosilo-client': theo.client}, signal: abort.signal},
  ).catch(() => null);
  if (stream?.body) await stream.body.getReader().read().catch(() => {});
  abort.abort();
  if (!stream?.ok) console.log(`  ! transcoded stream not available (${stream?.status ?? 'no response'})`);
  await api(theo.token, 'POST', '/auth/tokens', {label: 'Home Assistant'}).catch(() => {});
  // books[5] is the one maya finished (below), so her speaker plays books[6].
  try {
    const key = await api(LISTENERS[0].token, 'POST', '/auth/tokens', {label: KEY_LISTENER.device});
    const book = books[6];
    LISTENERS.push(Object.assign(KEY_LISTENER, {token: key.token, book, pos: book.duration * KEY_LISTENER.at}));
  } catch (e) {
    console.log(`  ! maya's speaker key not provisioned: ${e.message}`);
  }

  for (const l of LISTENERS) await saveProgress(l);
  await sleep(HEARTBEAT_MS);
  for (const l of LISTENERS) await saveProgress(l);

  // Maya finished another book: an admin's edit, as People's progress menu makes it.
  const done = books[5];
  await api(
    token,
    'PATCH',
    `/admin/libraries/${library.id}/progress${pathQuery(done.rel_path)}&user_id=${mayaId}`,
    {finished: true, started_at: isoAgo(9 * DAY).slice(0, 10)},
  );

  heartbeats = setInterval(() => {
    for (const l of LISTENERS) {
      if (l.pauseEarly && Date.now() > listenUntil - PAUSE_EARLY_MS) continue;
      saveProgress(l).catch((e) => console.log(`  ! heartbeat for ${l.device}: ${e.message}`));
    }
  }, HEARTBEAT_MS);

  // Maya's household last and on its own, only for the shots that show it (each member
  // spends the server's self-service rate limit): a server without household members,
  // or a refusal, costs those two shots (people.png, person-member.png) their new
  // images, never the listening above.
  if (wanted('admin/people.png', 'admin/person-member.png')) {
    try {
      // A collection of maya's for Ivy, then the two members.
      const household = await addHousehold(api, LISTENERS[0].token, library.id, {
        collection: MEMBER_COLLECTION.name,
        items: books.slice(0, MEMBER_COLLECTION.books).map((b) => b.rel_path),
        members: MEMBERS,
      });
      memberId = household.members.find((m) => m.kind === 'kid')?.id ?? null;
    } catch (e) {
      console.log(`  ! maya's household not provisioned: ${e.message}`);
    }
  }
  console.log(`  ✓ provisioned (maya, theo and nora listening${KEY_LISTENER.token ? ", maya's speaker key too" : ''}${memberId ? "; maya's household" : ''})`);
});

// ── Capture ────────────────────────────────────────────────────────────────
const browser = await chromium.launch();
const ctx = await browser.newContext(DESKTOP_CONTEXT);
await showDockerPaths(ctx, SHOWN, SHOWN_HOST);
const page = await ctx.newPage();

// Opens a console route and waits for it to render: by default its page
// heading (the h1.display every screen's PageHead and the overview greeting
// render); `ready` names something else for the screens without one (Library >
// Books, a book's page). `origin` is this run's server unless another is named.
const open = async (p, route, ready = (pg) => pg.locator('h1.display').first(), origin = ORIGIN) => {
  await p.goto(`${origin}/admin${route}`, {waitUntil: 'networkidle', timeout: 45000});
  await ready(p).waitFor({timeout: 15000});
  // Covers arrive after the page renders, in batches (POST /admin/covers).
  await sleep(1500);
};
const bookRoute = (b) => `/library/book?library=${b.library_id}&path=${encodeURIComponent(b.path)}`;
// A seeded book by its author (null: any) and a piece of its title (or path);
// undefined when none.
const bookBy = async (author, title) =>
  ((await api(token, 'GET', `/admin/books?${author ? `author=${encodeURIComponent(author)}&` : ''}limit=200`))?.books ?? [])
    .find((b) => `${b.title} ${b.path}`.includes(title));
// The seeded Call of the Wild, whose .audiosilo folder run.sh fills (section 2b).
const callOfTheWild = async () => {
  const book = await bookBy('Jack London', 'Call of the Wild');
  if (!book) throw new Error('no seeded Call of the Wild');
  return book;
};
await step('sign-in page', async () => {
  await page.goto(`${ADMIN}/`, {waitUntil: 'networkidle', timeout: 45000});
  await page.getByRole('heading', {name: 'Admin sign in'}).waitFor({timeout: 15000});
  await sleep(800);
  await shoot(page, 'admin/login.png');
});

// Signs in as admin from the console's sign-in form (already open on `p`).
const signIn = async (p, password) => {
  await submitSignIn(p, password);
  await p.locator('h1.display').first().waitFor({timeout: 15000});
};

await step('sign in', async () => {
  await signIn(page, PASSWORD);
  await sleep(1500);
});

await step('overview', async () => {
  if (!wanted('admin/overview.png')) return;
  const addresses = {away: 'https://books.example.org', home: 'http://hearthside.local:8080'};
  const route = '**/api/v1/addresses';
  await page.route(route, (r) => r.fulfill({json: addresses}));
  try {
    await open(page, '/');
    const card = page.getByRole('region', {name: 'Server', exact: true});
    await card.getByText(addresses.away, {exact: true}).waitFor();
    await card.getByText(addresses.home, {exact: true}).waitFor();
    // The admin still signs in with the password the server printed: the
    // overview's reminder to replace it is part of the shot.
    await page.getByText('Your password came from the server log', {exact: true}).waitFor();
    await fitted(page, () => fitViewportTo(page, card), () => shoot(page, 'admin/overview.png'));
  } finally {
    await page.unroute(route);
  }
});

await step('command palette', async () => {
  await open(page, '/');
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Search books, people, settings, or type a command').waitFor({timeout: 8000});
  await sleep(600);
  await shoot(page, 'admin/palette.png');
  await page.keyboard.press('Escape');
  await sleep(400);
});

await step('command palette search', async () => {
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder('Search books, people, settings, or type a command');
  await input.waitFor({timeout: 8000});
  await input.fill('alice');
  // A real hit (capitalised title or name), not just the lowercase
  // "Search all books for “alice”" fallback that shows at once.
  await page.getByRole('option').filter({hasText: /Alice/}).first().waitFor({timeout: 8000}).catch(() => {});
  await sleep(1200); // book thumbnails
  await shoot(page, 'admin/palette-search.png');
  await page.keyboard.press('Escape');
  await sleep(400);
});

await step('books', async () => {
  await open(page, '/library', (p) => p.getByRole('heading', {name: 'Recently added'}));
  await shoot(page, 'admin/books.png');
});

await step('books table', async () => {
  await open(page, '/library?view=table', (p) => p.getByRole('table', {name: 'All books'}));
  await shoot(page, 'admin/books-table.png');
});

await step('a book page', async () => {
  if (!firstBook) throw new Error('no book was provisioned');
  // The book page's h1 is the hero title, not h1.display: wait for its Details card.
  await open(page, bookRoute(firstBook), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
  await sleep(1000); // the hero's full-size cover and its tint
  await shoot(page, 'admin/book.png');
});

// ── Chapter renames waiting for their chapters ──────────────────────────────
// A Christmas Carol's second and third staves renamed, each at a start a few
// seconds into its file where no chapter starts now: what renames made before
// the files were re-encoded with moved chapter marks look like. The seeded
// files stay as they are, so the renames go straight into the capture
// database's chapter_overrides (the rows a click on a chapter title saves) and
// are removed after the shot.
const STAVES = ['Stave Two: The First of the Three Spirits', 'Stave Three: The Second of the Three Spirits'];
await step('book: dormant chapter renames', async () => {
  if (!wanted('admin/book-dormant-renames.png')) return;
  const book = await bookBy('Charles Dickens', 'Christmas Carol');
  if (!book) throw new Error('no seeded A Christmas Carol');
  const detail = await api(token, 'GET', `/admin/libraries/${book.library_id}/book${pathQuery(book.path)}`);
  const inFiles = (detail.chapters ?? []).filter((c) => c.file_path.startsWith(`${book.path}/`)).slice(1, 3);
  if (inFiles.length < 2) throw new Error('A Christmas Carol needs three chapters in files of its folder');
  const rows = inFiles.map((c, i) => ({
    file: c.file_path.slice(book.path.length + 1),
    startMS: Math.round((c.start + 4.5 + i) * 1000),
    title: STAVES[i],
  }));
  sqlite(rows.map((r) => `INSERT OR REPLACE INTO chapter_overrides (library_id, path, file, start_ms, title, updated_by, updated_at)
    VALUES (${book.library_id}, ${sqlQuote(book.path)}, ${sqlQuote(r.file)}, ${r.startMS}, ${sqlQuote(r.title)},
      (SELECT id FROM users WHERE username = 'admin'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-30 days'));`).join('\n'));
  try {
    await open(page, bookRoute(book), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    const card = page.locator('section[aria-labelledby="chapters-title"]');
    await card.getByText('2 chapter renames are waiting for their chapters', {exact: true}).waitFor({timeout: 15000});
    await card.scrollIntoViewIfNeeded();
    await sleep(800);
    await shoot(page, 'admin/book-dormant-renames.png', {clip: around([await card.boundingBox()])});
  } finally {
    sqlite(rows.map((r) => `DELETE FROM chapter_overrides WHERE library_id = ${book.library_id} AND path = ${sqlQuote(book.path)}
      AND file = ${sqlQuote(r.file)} AND start_ms = ${r.startMS};`).join('\n'));
  }
});

// ── A Re-read still going when its answer is due ────────────────────────────
// On a slow share the server answers Read the files again with 202
// {"still_reading": true} once the read outlasts the request, and the read goes
// on. The seeded library answers in milliseconds, so the book's Re-read runs for
// real and its answer reaches the console as a slow share's would.
await step('book: re-read still going', async () => {
  if (!wanted('admin/book-still-reading.png')) return;
  if (!firstBook) throw new Error('no book was provisioned');
  const route = '**/api/v1/admin/libraries/*/book/rescan?**';
  await page.route(route, async (r) => {
    await r.fetch(); // the real Re-read; only its answer is replaced
    await r.fulfill({status: 202, json: {still_reading: true}});
  });
  try {
    await open(page, bookRoute(firstBook), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    await page.getByRole('button', {name: 'More book actions'}).click();
    await page.getByRole('menuitem', {name: 'Read the files again'}).click();
    await page.getByText(/^Still reading “/).waitFor({timeout: 15000});
    await page.mouse.move(0, 0);
    await sleep(600);
    await shoot(page, 'admin/book-still-reading.png');
  } finally {
    await page.unroute(route);
  }
});

await step('match with community metadata', async () => {
  if (!firstBook) throw new Error('no book was provisioned');
  await open(page, bookRoute(firstBook), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
  // "Compare with community" once the book has an ASIN or ISBN.
  await page
    .getByRole('button', {name: /^(Match with community metadata|Compare with community)$/})
    .click({timeout: 8000});
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({timeout: 8000});
  // Candidates from meta.audiosilo.app, or (offline) the dialog's own message.
  await dialog
    .getByRole('radiogroup', {name: 'Possible matches'})
    .or(dialog.getByText(/isn't answering|Nothing in the community database matches|is off on this server/))
    .first()
    .waitFor({timeout: 20000})
    .catch(() => {});
  await sleep(800);
  await shoot(page, 'admin/book-match.png');
  await page.keyboard.press('Escape');
  await sleep(600);
});

await step('authors', async () => {
  await open(page, '/library/authors');
  await shoot(page, 'admin/authors.png');
});

// Jack London's tile opens Books filtered to him, headed by his portrait and description
// (withPerson). He has two seeded books, and no other step changes his name on them.
await step("an author's books", async () => {
  if (!wanted('admin/books-author.png')) return;
  await withPerson(sqlite, 'Jack London', async ({name, description}) => {
    await open(page, '/library/authors');
    await page.getByRole('link', {name: new RegExp(`^${name}`)}).first().click({timeout: 8000});
    await page.getByText(description, {exact: true}).waitFor({timeout: 15000});
    await page.waitForFunction(
      (n) => [...document.querySelectorAll('section')].some((s) =>
        s.querySelector('h2')?.textContent === n && s.querySelector('img')?.naturalWidth > 0),
      name,
      {timeout: 15000},
    ).catch(() => console.log('  ! no portrait (fanart.tv may be unreachable)'));
    await page.mouse.move(0, 0);
    await sleep(1500);
    await shoot(page, 'admin/books-author.png');
  });
});

// A matched book for the Series shot (HOLMES_MATCH): the Sherlock Holmes card shows the
// books it lacks as dashed gaps.

await step('series', async () => {
  if (!wanted('admin/series.png')) return;
  const holmes = await bookBy(HOLMES_MATCH.author, HOLMES_MATCH.title);
  const edit = holmes ? `/admin/libraries/${holmes.library_id}/book${pathQuery(holmes.path)}` : '';
  const shelf = page.getByRole('list', {name: 'Books of Sherlock Holmes', exact: true});
  // A failed ASIN edit starts no chapter check to wait on: it is reverted at once.
  let edited = false;
  try {
    if (edit) {
      await api(token, 'PATCH', edit, {set: {asin: HOLMES_MATCH.asin}});
      edited = true;
    }
    else console.log(`  ! no "${HOLMES_MATCH.title}": the series shot shows no gaps`);
    // Taller, so the Sherlock Holmes card's shelf (the second card) fits.
    await page.setViewportSize({width: 1440, height: 1400});
    await open(page, '/library/series');
    await sleep(2000); // community series gaps load as each card scrolls into view
    // The spines take their cover colours, which the server reads in the background
    // shortly after a scan, and from the cover fans' thumbnails just loaded: load the
    // page again so the spines have them.
    await open(page, '/library/series');
    if (edit) await shelf.locator('.spine-date').first().waitFor({timeout: 20000}).catch(() => {
      console.log('  ! no dated gap showed (the live catalogue may be unreachable)');
    });
    await sleep(2000);
    await shoot(page, 'admin/series.png');
  } finally {
    try {
      if (edited) await restoreSeriesAsin(api, token, edit);
      else if (edit) await revertCaptureAsin(api, token, edit);
    } finally {
      await page.setViewportSize(DESKTOP_CONTEXT.viewport);
    }
  }
});

await step('folders', () => captureFolders(browser));

await step('libraries', async () => {
  await open(page, '/library/libraries');
  await shoot(page, 'admin/libraries.png');
});

await step('add library with the folder picker', async () => {
  await page.getByRole('button', {name: 'Add library', exact: true}).click({timeout: 8000});
  const dialog = page.getByRole('dialog', {name: 'Add a library'});
  await dialog.waitFor({timeout: 8000});
  // Start the picker in the seeded library's folder, so it lists its author
  // folders rather than the capture machine's filesystem root.
  if (library?.root) await dialog.getByLabel('Folder', {exact: true}).fill(shownPath(library.root));
  await dialog.getByRole('button', {name: 'Browse', exact: true}).click();
  await dialog.getByRole('list', {name: 'Folders on the server'}).waitFor({timeout: 8000});
  // Choosing a folder fills the empty Name field from the folder's name.
  await dialog.getByRole('button', {name: 'Choose Lewis Carroll'}).click({timeout: 4000}).catch(() => {});
  await sleep(800);
  await shoot(page, 'admin/library-add.png');
  await page.keyboard.press('Escape');
  await sleep(600);
});

await step('add a podcast library', async () => {
  if (!wanted('admin/library-add-podcasts.png')) return;
  await page.getByRole('button', {name: 'Add library', exact: true}).click({timeout: 8000});
  const dialog = page.getByRole('dialog', {name: 'Add a library'});
  await dialog.waitFor({timeout: 8000});
  // Kind = Podcasts swaps the copy and placeholders and hides the book-only fields.
  await dialog.getByLabel('Kind', {exact: true}).selectOption('podcasts');
  // The dialog opens with focus on its close button; click the title so no focus ring shows.
  await dialog.getByRole('heading', {name: 'Add a library'}).click();
  await sleep(800);
  await shoot(page, 'admin/library-add-podcasts.png');
  await page.keyboard.press('Escape');
  await sleep(600);
});

await step('folder detection', async () => {
  const name = library?.name || 'Books';
  await page.getByRole('button', {name: `Actions for ${name}`}).click({timeout: 8000});
  await page.getByRole('menuitem', {name: 'Folder detection...'}).click({timeout: 8000});
  const dialog = page.getByRole('dialog', {name: `Folder detection in ${name}`});
  await dialog.getByRole('list', {name: 'Folders'}).waitFor({timeout: 8000});
  // One level down, so the shot shows folders detected as books.
  await dialog.getByText('Lewis Carroll', {exact: true}).first().click({timeout: 4000}).catch(() => {});
  await sleep(1500);
  await shoot(page, 'admin/detection.png');
  await page.keyboard.press('Escape');
  await sleep(600);
});

await step('people', async () => {
  // People shows maya's household as a block: without it the shot keeps its previous image.
  if (wanted('admin/people.png') && !memberId) throw new Error("maya's household was not provisioned");
  await open(page, '/people');
  await shoot(page, 'admin/people.png');
});

await step('a person (Access tab)', async () => {
  if (!samId) throw new Error('sam was not provisioned');
  // Listening is the default tab; the Access tab is ?tab=access.
  await open(page, `/people/user/${samId}?tab=access`);
  await page.getByRole('tab', {name: 'Access'}).waitFor({timeout: 8000});
  await shoot(page, 'admin/person.png');
});

await step("a person's devices and calendar link", async () => {
  if (!wanted('admin/person-devices.png')) return;
  const theo = LISTENERS.find((listener) => listener.username === 'theo');
  if (!theo?.token) throw new Error('Theo was not provisioned');
  await api(theo.token, 'POST', '/me/upcoming/calendar', {});
  // Use the same backdating as the listening history: the console labels a
  // link by its relative age, so show when an established link was made.
  sqlite(`UPDATE tokens SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')
    WHERE kind = 'feed' AND user_id = ${Number(theo.id)} AND revoked = 0;`);
  await open(page, `/people/user/${theo.id}?tab=devices`);
  await page.getByText(/a link made 3 days ago/).waitFor();
  await page.getByRole('button', {name: 'End API keys and calendar link'}).waitFor();
  await shoot(page, 'admin/person-devices.png');
});

await step("a household member's page (Access tab)", async () => {
  if (!wanted('admin/person-member.png')) return;
  if (!memberId) throw new Error('no household member was provisioned');
  await open(page, `/people/user/${memberId}?tab=access`);
  await shoot(page, 'admin/person-member.png');
});

await step('invite someone', async () => {
  await open(page, '/people');
  await page.getByRole('button', {name: 'Invite someone', exact: true}).first().click({timeout: 8000});
  await page.getByLabel('Their name', {exact: true}).fill('Uncle Ray');
  await page.getByRole('button', {name: 'Create invite', exact: true}).click();
  await page.getByRole('dialog', {name: 'Invite ready for Uncle Ray'}).waitFor({timeout: 15000});
  await sleep(800);
  await shoot(page, 'admin/invite.png');
  await page.getByRole('button', {name: 'Done', exact: true}).click().catch(() => page.keyboard.press('Escape'));
  await sleep(600);
});

await step('invites', async () => {
  await open(page, '/people/invites');
  await shoot(page, 'admin/invites.png');
});

await step('server settings', async () => {
  await open(page, '/server');
  await page.getByLabel('Server name', {exact: true}).waitFor({timeout: 8000});
  await page.getByRole('switch', {name: 'Check for new versions'}).waitFor({timeout: 8000}).catch(() => {});
  await sleep(600);
  await shoot(page, 'admin/settings.png');
});

await step('server settings: network & https', async () => {
  // Taller, so both cards (HTTPS and Network) fit.
  await page.setViewportSize({width: 1440, height: 1100});
  try {
    await open(page, '/server?topic=network');
    await page.getByLabel('Listen address', {exact: true}).waitFor({timeout: 8000});
    await sleep(800); // the certificate row reads the system status
    await shoot(page, 'admin/settings-network.png');
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

await step('library source and metadata report', () => captureLibraryReport(browser));

await step('overview on a phone', async () => {
  const phone = await browser.newContext({
    ...DESKTOP_CONTEXT,
    viewport: {width: 400, height: 860},
    colorScheme: 'light',
    storageState: await ctx.storageState(), // carries the signed-in session
  });
  const p4 = await phone.newPage();
  await open(p4, '/');
  await shoot(p4, 'admin/overview-phone.png');
  await phone.close();
});

// ── Health: an Inbox library whose files produce one of each issue ─────────
// Built after the shots above so the Books screens keep showing only the seeded
// library. Everything lands under INBOX_DIR (gitignored .cache); the seeded
// library is only read (copy-on-write clones where the filesystem supports it).
let inbox = null;

await step('provision an Inbox library with issues', async () => {
  await rm(INBOX_DIR, {recursive: true, force: true});
  const dir = (...p) => path.join(INBOX_DIR, ...p);
  const put = async (rel, data) => {
    await mkdir(path.dirname(dir(rel)), {recursive: true});
    await writeFile(dir(rel), data);
  };
  // Likely duplicates: one seeded book twice (identical audio), one copy without its cover.
  if (library?.root) {
    const src = path.join(library.root, 'Sun Tzu', 'The Art of War');
    const opts = {recursive: true, mode: fsc.COPYFILE_FICLONE};
    await cp(src, dir('Sun Tzu', 'The Art of War'), opts);
    await cp(src, dir('Sun Tzu', 'The Art of War (second copy)'), {
      ...opts,
      filter: (f) => !f.endsWith('cover.jpg'),
    });
  }
  // Files that couldn't be read: an empty file, and an m4b that stops after its
  // header (ffprobe: "moov atom not found").
  await put('Unknown Author/The Lost Chapter/The Lost Chapter.mp3', Buffer.alloc(0));
  const ftyp = Buffer.from('00000018667479704d344220000000004d34422069736f6d', 'hex');
  await put('Unknown Author/The Damaged Book/The Damaged Book.m4b', Buffer.concat([ftyp, Buffer.alloc(4096)]));
  // Skipped by the skip rules below (never indexed).
  await put('Extras/Interview.mp3', Buffer.alloc(0));
  let generated = true;
  await mkdir(dir('Anthologies', 'Collected Stories'), {recursive: true});
  await mkdir(dir('Lectures', 'A Long Lecture'), {recursive: true});
  await mkdir(dir('Folk Tales'), {recursive: true});
  // Folder may hold several books: two parts, each over an hour, different titles.
  generated = silence(dir('Anthologies', 'Collected Stories', '01 - The Clockmaker.mp3'), 3700,
    {album: 'The Clockmaker', artist: 'Ada Wren'}) && generated;
  generated = silence(dir('Anthologies', 'Collected Stories', '02 - The Lighthouse Keeper.mp3'), 3700,
    {album: 'The Lighthouse Keeper', artist: 'Ada Wren'}) && generated;
  // Long books without chapters: two and a half hours, no chapter marks.
  generated = silence(dir('Lectures', 'A Long Lecture', 'A Long Lecture.mp3'), 9000,
    {album: 'A Long Lecture', artist: 'Prof. Hal Morrow'}) && generated;
  // Converted to play in browsers: Apple Lossless.
  generated = silence(dir('Folk Tales', 'Folk Tales.m4a'), 30, {album: 'Folk Tales'}, ['-c:a', 'alac']) && generated;
  if (!generated) console.log('  ! ffmpeg missing or failed - some Health issues will be absent');

  const created = await api(token, 'POST', '/admin/libraries', {
    name: 'Inbox',
    root: INBOX_DIR,
    scan_schedule: 'daily:03:00',
    ignore_patterns: ['# Bonus material', 'Extras/', '*.sample.mp3'],
  });
  inbox = created?.library ?? created;
  await waitForScans(api, token);
  // One ignored book, so the cards and the list show "Show ignored".
  const folk = (await api(token, 'GET', `/admin/books?library_id=${inbox.id}&issue=no_cover&limit=50`))
    ?.books?.find((b) => b.path.startsWith('Folk Tales'));
  if (folk) {
    await api(token, 'POST', '/admin/issues/ignore', {
      kind: 'no_cover',
      books: [{library_id: folk.library_id, path: folk.path}],
    });
  }
  console.log('  ✓ provisioned (Inbox library with one of each issue)');
});

// An older server allowed extra folders on a library grant. Stage its stored
// rules after Inbox exists and remove them before the next capture.
await step('shares', async () => {
  if (!wanted('admin/shares.png')) return;
  const {shares} = await api(token, 'GET', '/admin/shares');
  const grant = shares.find((s) => s.whole_library_id === library.id);
  if (!grant || !inbox) throw new Error('the Books grant and the Inbox library are required');
  const former = sqlite(`.bail on
    BEGIN;
    INSERT INTO shares(name, description, read_only, created_at)
      VALUES ('Library: Fiction', 'Whole library', 0, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')) RETURNING id;
    INSERT INTO share_paths(share_id, library_id, path)
      VALUES (last_insert_rowid(), ${library.id}, 'Jack London');
    INSERT INTO share_paths(share_id, library_id, path)
      VALUES (${grant.id}, ${inbox.id}, 'Folk Tales');
    COMMIT;`).trim();
  try {
    await open(page, '/people/shares');
    const nav = page.getByRole('navigation', {name: 'Shares'});
    await nav.getByText('Folder share (Fiction)', {exact: true}).waitFor();
    await nav.getByText(/Whole library · Inbox › Folk Tales/).waitFor();
    await shoot(page, 'admin/shares.png');
  } finally {
    sqlite(`PRAGMA foreign_keys = ON;
      BEGIN;
      DELETE FROM share_paths WHERE share_id = ${grant.id} AND library_id = ${inbox.id} AND path = 'Folk Tales';
      DELETE FROM shares WHERE id = ${former};
      COMMIT;`);
  }
});

// A probe that runs out of time needs a slow disk, so the Inbox's empty file is
// stored as a timed-out read for this shot (the scanner's probe_failed code with
// ffprobe's time-out message, which the console reads as a time-out) and put back
// right after: the category still counts two files.
const LOST_CHAPTER = 'Unknown Author/The Lost Chapter';
const TIMED_OUT = 'ffprobe timed out after 30s';
await step('health issues', async () => {
  if (!wanted('admin/health-issues.png')) return;
  if (!inbox) throw new Error('the Inbox library is required');
  const where = `library_id = ${Number(inbox.id)} AND rel_path = '${LOST_CHAPTER}'`;
  const stored = sqlite(
    `SELECT 'scan_error = ' || quote(scan_error) || ', scan_error_detail = ' || quote(scan_error_detail) FROM books WHERE ${where};`,
  ).trim();
  if (!stored) throw new Error('The Lost Chapter is not indexed');
  sqlite(`UPDATE books SET scan_error = 'probe_failed', scan_error_detail = '${TIMED_OUT}' WHERE ${where};`);
  try {
    await open(page, '/health/issues?issue=scan_error');
    const list = page.getByRole('list', {name: "Files that couldn't be read"});
    const row = list.getByRole('listitem').filter({hasText: 'The Lost Chapter'});
    await row.getByText(/took too long to read as audio/).waitFor({timeout: 8000});
    await row.getByRole('button', {name: 'Details', exact: true}).click();
    await row.getByText(TIMED_OUT).waitFor({timeout: 8000});
    await page.mouse.move(0, 0);
    await fitted(page, () => fitViewportToPage(page, 900, 1800), () => shoot(page, 'admin/health-issues.png'));
  } finally {
    sqlite(`UPDATE books SET ${stored} WHERE ${where};`);
  }
});

await step('match automatically', async () => {
  // A run over every unmatched book (the seeded ones and the Inbox's), reviewed
  // but never applied, so the other shots keep their books as they are. The
  // marketplace is the UK store's, so the dialog shows which ASINs are UK ones.
  await api(token, 'PATCH', '/admin/settings', {metadata: {region: 'uk'}});
  await open(page, '/health/issues?issue=unmatched');
  await page.getByRole('button', {name: 'Find matches', exact: true}).click({timeout: 8000});
  // Offline, every book fails and the run stops: there is nothing to review.
  await page.getByRole('button', {name: 'Review and apply'}).waitFor({timeout: 90000});
  await page.getByRole('button', {name: 'Review and apply'}).click();
  const dialog = page.getByRole('dialog', {name: 'Review matches'});
  await dialog.getByRole('listitem').first().waitFor({timeout: 8000});
  await sleep(1500); // the book covers
  await shoot(page, 'admin/health-bulk-match.png');
  await page.keyboard.press('Escape');
  await sleep(600);
  await api(token, 'PATCH', '/admin/settings', {metadata: {region: ''}});
});

await step('health duplicates', async () => {
  await open(page, '/health/issues?issue=duplicate&across=1');
  const pair = page.getByRole('region', {name: 'The Art of War', exact: true}).first();
  await pair.getByText(library?.name || 'Books', {exact: true}).waitFor({timeout: 8000});
  await pair.getByText(inbox?.name || 'Inbox', {exact: true}).waitFor({timeout: 8000});
  // The page's scroll-padding already clears the sticky navigation; the extra
  // 140 px keeps the category cards' foot above the heading, and the first
  // pair, down to They're different books, still fits below it.
  await page.locator('#issue-heading').evaluate((el) => el.scrollIntoView({block: 'start'}));
  await page.mouse.wheel(0, -140);
  await sleep(1200);
  await shoot(page, 'admin/health-duplicates.png');
});

await step('health jobs', async () => {
  // Taller than the other shots, so the newest scan's log fits under the cards.
  await page.setViewportSize({width: 1440, height: 980});
  try {
    await open(page, '/health/jobs');
    await page.getByRole('button', {name: 'Log', exact: true}).first().click({timeout: 8000});
    await page.getByRole('button', {name: 'Hide log', exact: true}).waitFor({timeout: 8000});
    await sleep(1000);
    await shoot(page, 'admin/health-jobs.png');
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

await step('edit library (scan settings)', async () => {
  if (!wanted('admin/library-edit.png')) return;
  const name = inbox?.name || library?.name || 'Books';
  await open(page, '/library/libraries');
  await page.getByRole('button', {name: `Actions for ${name}`}).click({timeout: 8000});
  await page.getByRole('menuitem', {name: 'Edit library...'}).click({timeout: 8000});
  const dialog = page.getByRole('dialog', {name: `Edit ${name}`});
  try {
    // Tall enough for the whole form, down to the Read-along from the narration
    // switch under Book details come from.
    await page.setViewportSize({width: 1280, height: 1400});
    await dialog.getByText(/Read-along from the narration/).scrollIntoViewIfNeeded();
    await shoot(page, 'admin/library-edit.png', {clip: around([await dialog.boundingBox()])});
  } finally {
    await page.keyboard.press('Escape');
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

// ── Server ops: System, About and Logs ─────────────────────────────────────
// After the Inbox library, so System lists two library folders and the log has
// its scans. The update card shows whatever GitHub answers (a local build reads
// as a development build); a check is asked for first, so it isn't "Not checked
// yet" on a run that reaches here within a minute of the server starting.
await step('scheduled backup', async () => {
  // The scheduled backup provisioned above, then the schedule back to 03:00, so
  // System and Backups show the usual next run.
  await backupsDone((env) => env.backups.some((b) => b.kind === 'scheduled')).catch((e) =>
    console.log(`  ! no scheduled backup: ${e.message}`),
  );
  await api(token, 'PATCH', '/admin/settings', {backups: {schedule: 'daily:03:00'}});
});

await step('health: system', async () => {
  await page.setViewportSize({width: 1440, height: 1100});
  try {
    await open(page, '/health/system');
    await page.getByText('Database', {exact: true}).waitFor({timeout: 15000});
    await sleep(1000);
    await shoot(page, 'admin/system.png');
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

// Mirror mode's local copy on Health > System, from the third server run.sh
// starts in metadata mirror mode with the meta artifact it built already in
// place as the copy (so nothing is downloaded): the community metadata row and
// the copy's panel under it, clipped.
await step('health: system in mirror mode', async () => {
  if (!wanted('admin/system-mirror.png')) return;
  if (!MIRROR_ORIGIN || !MIRROR_PASSWORD) {
    console.log('  - admin/system-mirror.png skipped: no mirror-mode server (run.sh starts one when it builds the meta artifact and the server takes the seeded copy)');
    return;
  }
  // The seeded copy opens in the background after start (state "opening", a
  // few seconds). Any other state but ready means the server refused it and
  // is after a real one ("empty", then a check half a minute after start, which
  // run.sh's dead proxy fails): stop at once, with its metadata switched off.
  // So does a ready copy with a newer schema than the server reads: Health would
  // show it as Needs attention.
  const mapi = apiClient(MIRROR_ORIGIN);
  const {token: mtoken} = await mapi(null, 'POST', '/auth/login', {username: 'admin', password: MIRROR_PASSWORD});
  await markSetUp(mapi, mtoken);
  for (const until = Date.now() + 30000; ; await sleep(500)) {
    const m = await mapi(mtoken, 'GET', '/admin/meta/mirror');
    if (m.state === 'ready' && !m.schema_newer) break;
    if (m.state !== 'opening' || m.schema_newer || Date.now() > until) {
      await mapi(mtoken, 'PATCH', '/admin/settings', {metadata: {enabled: false}}).catch(() => {});
      if (m.schema_newer) {
        throw new Error(`the seeded copy's schema ${m.schema_version} is newer than this server reads: set MIRROR_META (see README.md)`);
      }
      throw new Error(`the seeded local copy isn't answering: ${JSON.stringify(m)}`);
    }
  }
  const mctx = await browser.newContext(DESKTOP_CONTEXT);
  await showDockerPaths(mctx, SHOWN, SHOWN_HOST);
  try {
    const mp = await mctx.newPage();
    await open(mp, '/', (pg) => pg.getByLabel('Username', {exact: true}), MIRROR_ORIGIN);
    await signIn(mp, MIRROR_PASSWORD);
    const row = mp.locator('li').filter({has: mp.getByText('Data version', {exact: true})}).first();
    await open(mp, '/health/system', () => row, MIRROR_ORIGIN);
    await row.scrollIntoViewIfNeeded();
    const box = await row.boundingBox();
    if (!box) throw new Error('no community metadata row');
    const pad = 16;
    await shoot(mp, 'admin/system-mirror.png', {
      clip: {x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + 2 * pad, height: box.height + 2 * pad},
    });
  } finally {
    await mctx.close();
  }
});

await step('server: about', async () => {
  await api(token, 'POST', '/admin/update/check').catch((e) => console.log(`  ! update check: ${e.message}`));
  await open(page, '/server/about');
  await page.getByRole('button', {name: 'Check now', exact: true}).waitFor({timeout: 8000}).catch(() => {});
  await sleep(800);
  await shoot(page, 'admin/about.png');
});

await step('server: logs', async () => {
  await open(page, '/server/logs');
  const panel = page.getByRole('log', {name: 'Server log'});
  await panel.locator('.lv').first().waitFor({timeout: 15000});
  await sleep(1000);
  await shoot(page, 'admin/logs.png');
});

// ── Backups, notifications, the bell, events and the audit log ──────────────────────
await step('settings: backups', async () => {
  await page.setViewportSize({width: 1440, height: 1240});
  try {
    await open(page, '/server?topic=backups');
    await page.getByRole('list', {name: 'Backups'}).waitFor({timeout: 15000});
    await sleep(800);
    await shoot(page, 'admin/settings-backups.png');

    // The restore confirmation, with the word typed but never confirmed.
    await page.getByRole('button', {name: 'Restore...', exact: true}).first().click({timeout: 8000});
    const dialog = page.getByRole('dialog', {name: 'Restore this backup?'});
    await dialog.waitFor({timeout: 8000});
    await dialog.getByRole('textbox').fill('restore');
    await sleep(600);
    await shoot(page, 'admin/backup-restore.png');
    await page.keyboard.press('Escape');
    await sleep(600);
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

await step('settings: notifications', async () => {
  await page.setViewportSize({width: 1440, height: 1500});
  try {
    await open(page, '/server?topic=notifications');
    await page.getByRole('list', {name: 'Where to send alerts'}).waitFor({timeout: 15000});
    await page.getByRole('heading', {name: 'What to send'}).waitFor({timeout: 8000});
    await sleep(800);
    await shoot(page, 'admin/settings-notifications.png');
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

await step('settings: import', async () => {
  // Step 1 only: the empty connect form needs no Audiobookshelf to reach.
  await open(page, '/server?topic=import');
  await page.getByLabel('Audiobookshelf address').waitFor({timeout: 15000});
  await sleep(800);
  await shoot(page, 'admin/settings-import.png');
});

await step('settings: modules', async () => {
  // Before the stand-in Bridge pairs, so the card says it needs one; the
  // module stays off (nothing here turns it on).
  if (!wanted('admin/settings-modules.png')) return;
  await page.setViewportSize({width: 1440, height: 1100});
  try {
    await open(page, '/server?topic=modules');
    await page.getByRole('switch', {name: 'Enable Contributions'}).waitFor({timeout: 15000});
    await page.getByRole('switch', {name: 'Enable Podcasts'}).waitFor({timeout: 8000});
    // Each module card (Contributions, Podcasts) says it needs one.
    await page.getByText('Needs a Bridge', {exact: true}).first().waitFor({timeout: 8000});
    await sleep(800);
    await shoot(page, 'admin/settings-modules.png');
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

await step('the notifications bell', async () => {
  // New books (both libraries' first scans) and the listeners' sign-ins are in
  // the feed by now.
  await open(page, '/');
  await page.getByRole('button', {name: /^Notifications/}).click({timeout: 8000});
  await page.getByRole('dialog', {name: 'Notifications'}).getByRole('list').waitFor({timeout: 8000});
  await sleep(800);
  await shoot(page, 'admin/bell.png');
  await page.keyboard.press('Escape');
  await sleep(400);
});

await step('server: events', async () => {
  // The whole feed the bell shows the start of (See all).
  await open(page, '/server/events');
  await page.getByRole('region', {name: 'Events'}).waitFor({timeout: 15000});
  await sleep(800);
  await shoot(page, 'admin/events.png');
});

await step('server: audit log', async () => {
  await open(page, '/server/audit');
  await page.getByRole('region', {name: 'Audit log'}).waitFor({timeout: 15000});
  await sleep(800);
  await shoot(page, 'admin/audit.png');
});

// ── A generated description (Bridge Phase 1c) ────────────────────────────────
// run.sh seeds The Call of the Wild's .audiosilo folder with a description.json
// and the bridge.json a generate job writes, so its Community card shows the
// Description part with the description and its Generated on this server mark.
// Before the stand-in Bridge is paired, so the card has no Characters and recaps
// part beside it (and no Write a description offer: the book has one already).
await step('book: generated description', async () => {
  if (!wanted('admin/book-description.png')) return;
  const book = await callOfTheWild();
  await open(page, bookRoute(book), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
  const part = page.locator('section[aria-labelledby="describe-title"]');
  await part.getByText(/^Generated on this server/).waitFor({timeout: 15000});
  const card = part.locator('xpath=..');
  await card.scrollIntoViewIfNeeded();
  await sleep(800);
  await shoot(page, 'admin/book-description.png', {clip: around([await card.boundingBox()])});
});

// ── Edit chapter times ──────────────────────────────────────────────────────
// Folk Tales is Apple Lossless, so the browser asks the server to convert the
// preview. Hold four real streams on the long lecture with separate credentials
// until the editor shows its busy response. All the streams end after the shot.
await step('book: edit chapters', async () => {
  if (!wanted('admin/book-chapters-edit.png')) return;
  if (!inbox) throw new Error('the Inbox library was not provisioned');
  const books = (await api(token, 'GET', `/admin/books?library_id=${inbox.id}&limit=100`)).books;
  const folk = books.find((b) => b.path.startsWith('Folk Tales'));
  const lecture = books.find((b) => b.path.endsWith('A Long Lecture'));
  if (!folk || !lecture) throw new Error('the editor needs Folk Tales and A Long Lecture');
  const detail = await api(token, 'GET', `/admin/libraries/${inbox.id}/book${pathQuery(lecture.path)}`);
  await open(page, bookRoute(folk), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
  const card = page.locator('section[aria-labelledby="chapters-title"]');
  const holds = new AbortController();
  const listener = await api(null, 'POST', '/auth/login', {
    username: 'admin', password: PASSWORD, device_name: 'Reading room',
  });
  try {
    await card.getByRole('button', {name: 'Edit chapters'}).click();
    await card.getByRole('button', {name: 'Add a chapter after chapter 1'}).click();
    await card.getByRole('textbox', {name: 'Title of chapter 2'}).fill('The woodcutter');
    for (let i = 0; i < 4; i++) {
      // Each session has two slots. Distinct start times keep both streams
      // alive on that token instead of replacing its earlier identical ask.
      const streamToken = i < 2 ? token : listener.token;
      const start = i % 2 === 0 ? 0 : 300;
      const stream = await fetch(`${ORIGIN}/api/v1/libraries/${inbox.id}/stream${pathQuery(detail.files[0].path)}&transcode=1&t=${start}`, {
        headers: {authorization: `Bearer ${streamToken}`}, signal: holds.signal,
      });
      if (!stream.ok) throw new Error(`could not open listener stream ${i + 1}: HTTP ${stream.status}`);
      await stream.body.getReader().read();
    }
    await card.getByRole('button', {name: 'Play 5 s'}).click();
    const stop = card.getByRole('button', {name: 'Stop trying again'});
    await stop.waitFor({timeout: 12000});
    await card.getByText('The server is busy. Trying again in a moment.').waitFor();
    await stop.focus();
    await card.scrollIntoViewIfNeeded();
    await shoot(page, 'admin/book-chapters-edit.png', {clip: around([await card.boundingBox()])});
    await stop.click();
  } finally {
    holds.abort();
    await api(listener.token, 'POST', '/auth/logout');
    await card.getByRole('button', {name: 'Cancel', exact: true}).click();
    await page.getByRole('button', {name: 'Discard changes'}).click();
  }
});

// ── A recorded community match ──────────────────────────────────────────────
// The Hound of the Baskervilles is matched as the match dialog does it (the first
// candidate whose recording has an ASIN) and unlinked afterwards, so later shots
// see it unmatched. Before the stand-in Bridge is paired: no Characters part.
await step('book: recorded community match', async () => {
  if (!wanted('admin/book-community-match.png')) return;
  const book = await bookBy('Sir Arthur Conan Doyle', 'Hound of the Baskervilles');
  if (!book) throw new Error('no seeded Hound of the Baskervilles');
  const at = `/admin/libraries/${book.library_id}/book${pathQuery(book.path)}`;
  const {candidates = []} = await api(token, 'GET', `/admin/libraries/${book.library_id}/book/match${pathQuery(book.path)}`);
  const pick = candidates
    .flatMap((c) => (c.recordings ?? []).filter((r) => r.asins?.length).map((r) => ({work: c.work_id, recording: r.id, asin: r.asins[0]})))
    .at(0);
  if (!pick) throw new Error('no candidate with an ASIN (is meta.audiosilo.app reachable?)');
  try {
    await api(token, 'PATCH', at, {
      source: 'community',
      set: {asin: pick.asin},
      match: {work_id: pick.work, recording_id: pick.recording},
    });
    await open(page, bookRoute(book), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    const card = page.locator('[aria-labelledby="community-title"]').first();
    await card.getByRole('button', {name: 'Unlink'}).waitFor({timeout: 15000});
    await card.scrollIntoViewIfNeeded();
    await sleep(800);
    await shoot(page, 'admin/book-community-match.png', {clip: around([await card.boundingBox()])});
  } finally {
    await revertCaptureAsin(api, token, at, {unlink: true});
  }
});

// ── The Bridge: Settings > Bridge before and after pairing ──────────────────────
// The Bridge is a separate program, so a stand-in plays its part here through
// the server's own Bridge routes, as the real one would: it trades the code the
// Connect a bridge dialog shows for a bridge token, sends a heartbeat with each
// library's mapping (the seeded library mapped and writable at the server's own
// root path, the default mapping; any other library mapped but read-only), then
// claims a bridge.verify job the admin queued and reports it done with the sizes
// the server gave for the sample book. Its heartbeat offers sidecars.generate too,
// with the cost figures a Bridge with an agent signed in sends, so the status card
// shows the agent rows and the next step can shoot the generate action. Nothing is
// written into a library. After the audit log shot, so the Bridge's audit entries
// stay out of it.
//
// Phase 2b: it also offers sidecars.contribute and meta.correct, and once the
// server's reply accepts a setup block it sends its setup checklist, as a Bridge
// does: first with the budget not yet reviewed and a GitHub refresh pending (the Setup
// card's shot), then with both done, so it can contribute. The other library is
// read-only for it, so the libraries step stays undone, as a real Bridge would
// report it. Then the Contributions module is turned on (after the modules shot,
// which shows it off), which the generate dialog's contribute switch and the
// contributing generate job of the story step need.
const BRIDGE_CLIENT = {'x-audiosilo-client': 'AudioSilo Bridge/0.2.0 (linux)'};
// The stand-in's token and last heartbeat, for the later Bridge steps.
let bridgeToken = null;
let bridgeStatus = null;
// The later Bridge steps' shots: each needs the stand-in paired here first.
const GENERATE_SHOTS = ['admin/book-generate.png', 'admin/generate-dialog.png'];
// The stand-in's GitHub account, once it is signed in.
const BRIDGE_GITHUB_LOGIN = 'shelf-keeper';
// The stand-in's setup checklist (Phase 2b), as the Bridge builds it.
const standInSetup = (libraries, {budget, github}) => {
  const missing = libraries.filter((l) => !(l.mapped && l.writable)).map((l) => l.library_id);
  return {
    items: [
      {id: 'paired', done: true, required: true},
      {id: 'libraries', done: libraries.length > 0 && missing.length === 0, required: true,
        detail: `${libraries.length - missing.length} of ${libraries.length} libraries writable`,
        ...(missing.length ? {library_ids: missing} : {})},
      {id: 'asr', done: true, required: true, detail: 'worker'},
      {id: 'agent', done: true, required: false, detail: 'claude'},
      {id: 'budget', done: budget, required: true, detail: '$100 a month'},
      {id: 'github', done: github, required: false, detail: github ? BRIDGE_GITHUB_LOGIN
        : `signed in as ${BRIDGE_GITHUB_LOGIN}, but the sign-in couldn't be refreshed; the Bridge tries again every minute`},
      {id: 'audible', done: false, required: false},
    ],
    can_contribute: github,
    github_login: BRIDGE_GITHUB_LOGIN,
    ...(!github && {github_state: 'unrefreshed'}),
    agent_credential: 'group',
  };
};
const STORY_SHOTS = ['admin/book-story.png', 'admin/book-story-recaps.png', 'admin/generate-waiting-sharing.png'];
const DETECT_SHOTS = ['admin/health-detect-chapters.png', 'admin/detect-chapters-dialog.png',
  'admin/book-detect-chapters.png', 'admin/book-chapters-working.png', 'admin/book-chapters-generated.png'];
const READALONG_SHOTS = ['admin/readalong-dialog.png', 'admin/book-readalong.png'];
const LIBRIVOX_SHOTS = ['admin/librivox.png'];
const NARRATION_SHOTS = ['admin/book-readalong-narration.png', 'admin/book-hero-narration.png'];
// The stand-in's heartbeat. The server keeps a heartbeat it just saved as the
// current one, so the next GET /server sees it at once.
const standInHeartbeat = (status) => api(bridgeToken, 'PUT', '/bridge/status', status, BRIDGE_CLIENT);
await step('settings: bridge', async () => {
  if (!wanted('admin/settings-bridge.png', 'admin/bridge-pair.png', 'admin/bridge-setup.png', 'admin/bridge-jobs-cancelled.png',
    'admin/settings-bridge-paired.png', ...GENERATE_SHOTS, ...STORY_SHOTS, ...DETECT_SHOTS,
    ...READALONG_SHOTS, ...NARRATION_SHOTS, ...LIBRIVOX_SHOTS)) return;
  const info = await api(null, 'GET', '/server');
  if (!info?.capabilities || !('bridge' in info.capabilities)) throw new Error('this server build has no Bridge');
  try {
    await open(page, '/server?topic=bridge');
    const connect = page.getByRole('button', {name: /^Connect a bridge$/i});
    await connect.waitFor({timeout: 15000});
    await sleep(800);
    await shoot(page, 'admin/settings-bridge.png');

    // The code is shown once, in the dialog: the stand-in reads it from the
    // environment-variable block, as someone copying both would.
    await connect.click();
    const dialog = page.getByRole('dialog', {name: /^Connect a bridge$/i});
    await dialog.getByText(/^Waiting for the bridge\.\.\.$/i).waitFor({timeout: 8000});
    await sleep(800);
    await shoot(page, 'admin/bridge-pair.png');
    const env = await dialog.locator('pre').innerText();
    const code = /AUDIOSILO_BRIDGE_PAIR_CODE=(\S+)/.exec(env)?.[1];
    if (!code) throw new Error('no pairing code in the dialog');
    const paired = await api(null, 'POST', '/bridge/pair', {code}, BRIDGE_CLIENT);
    const bridge = paired.token;
    // The page's status poll (every 3 s while a code waits) closes the dialog.
    await dialog.waitFor({state: 'hidden', timeout: 15000});

    // The first heartbeat's answer lists the libraries; the second reports them.
    const status = {
      version: '0.2.0', kinds: ['bridge.verify', 'sidecars.generate', 'sidecars.contribute', 'meta.correct'],
      libraries: [],
      // One ASR worker (Phase 1b): a Mac transcribing on Metal, heard from just now.
      workers: [{name: 'Mac Studio', version: '0.2.0', platform: 'darwin/arm64, mlx-whisper (metal)',
        last_seen: new Date(Date.now() - 20_000).toISOString()}],
      ui_url: 'http://192.168.1.10:8091',
      estimates: {sidecars: {
        asr_seconds_per_audio_hour: 840, agent_usd_per_audio_hour: 1.6, agent_usd_per_ebook: 4.1, samples: 6,
        agent_backend: 'claude', agent_ready: true, subscription: true, can_contribute: true,
        monthly_budget_usd: 100, month_spent_usd: 23.4,
      }},
    };
    const first = await api(bridge, 'PUT', '/bridge/status', status, BRIDGE_CLIENT);
    const libs = first.libraries;
    const acceptsSetup = (first.accepts ?? []).includes('setup');
    const seeded = libs.find((l) => l.id === library?.id) ?? libs[0];
    if (!seeded) throw new Error('the server has no library');
    const sample = await api(bridge, 'GET', `/bridge/libraries/${seeded.id}/book`, undefined, BRIDGE_CLIENT);
    status.libraries = libs.map((l) =>
      l.id === seeded.id
        ? {library_id: l.id, mount_path: l.root, mapped: true, writable: true, checked_path: sample.path, error: ''}
        : {library_id: l.id, mount_path: l.root, mapped: true, writable: false, checked_path: '',
           error: 'mapped, but not writable here: permission denied'},
    );
    if (acceptsSetup) status.setup = standInSetup(status.libraries, {budget: false, github: false});
    await api(bridge, 'PUT', '/bridge/status', status, BRIDGE_CLIENT);
    bridgeToken = bridge;
    bridgeStatus = status;

    // Verify the seeded library, as the Verify button does, and run it to done.
    await api(token, 'POST', '/admin/bridge/jobs', {kind: 'bridge.verify', library_id: seeded.id});
    const job = await api(bridge, 'GET', '/bridge/jobs/next?wait=5&kind=bridge.verify', undefined, BRIDGE_CLIENT);
    if (!job) throw new Error('the verify job was not handed out');
    await api(bridge, 'PATCH', `/bridge/jobs/${job.id}`, {
      attempt: job.attempts, state: 'running', progress: {step: 'stat', message: 'Comparing the files', total: sample.files.length},
    }, BRIDGE_CLIENT);
    await api(bridge, 'PATCH', `/bridge/jobs/${job.id}`, {
      attempt: job.attempts,
      state: 'done',
      progress: {step: 'writable', message: "Checking the book's folder can be written"},
      result: {
        library_id: seeded.id,
        mount_path: seeded.root,
        path: sample.path,
        files: sample.files.map((f) => ({path: f.path, size: f.size, expected_size: f.size, ok: true})),
        writable: true,
        elapsed_ms: 640,
      },
    }, BRIDGE_CLIENT);

    // A shot that fails below must not skip what the later steps need (the
    // second setup heartbeat, the Contributions module on): its error is thrown
    // once those are done, so the step still reports it and that shot keeps its
    // previous image.
    let shotError = null;
    const tryShot = async (fn) => {
      try {
        await fn();
      } catch (e) {
        shotError ??= e;
      }
    };

    if (acceptsSetup) {
      // The Setup card, at the top of the page while a required step is to do.
      if (wanted('admin/bridge-setup.png')) {
        await tryShot(async () => {
          await open(page, '/server?topic=bridge');
          const setupCard = page.locator('[aria-labelledby="bridge-setup-title"]');
          await setupCard.getByText('2 of 4 required steps done').waitFor({timeout: 15000});
          await setupCard.getByText(/Sign-in couldn't be refreshed: the Bridge keeps trying/).waitFor();
          await setupCard.getByText("Kept to the Bridge's group").waitFor();
          await fitted(page, () => fitViewportToPage(page, 900, 1600, 300), async () => {
            await setupCard.scrollIntoViewIfNeeded();
            await sleep(800);
            await shoot(page, 'admin/bridge-setup.png', {clip: around([await setupCard.boundingBox()])});
          });
        });
      }
      // Budget reviewed and signed in to GitHub on the Bridge's page.
      status.setup = standInSetup(status.libraries, {budget: true, github: true});
      await api(bridge, 'PUT', '/bridge/status', status, BRIDGE_CLIENT);
    }

    await tryShot(async () => {
      await open(page, '/server?topic=bridge');
      await page.getByRole('list', {name: 'Jobs'}).getByText('Done', {exact: true}).waitFor({timeout: 15000});
      await fitViewportToPage(page, 900, 2400, 1000);
      await shoot(page, 'admin/settings-bridge-paired.png');
    });

    if (wanted('admin/bridge-jobs-cancelled.png')) {
      await tryShot(async () => {
        await api(token, 'POST', '/admin/bridge/jobs', {kind: 'bridge.verify', library_id: seeded.id});
        const claim = await api(bridge, 'GET', '/bridge/jobs/next?wait=5&kind=bridge.verify', undefined, BRIDGE_CLIENT);
        if (!claim) throw new Error('the second Verify job was not handed out');
        const route = `/bridge/jobs/${claim.id}`;
        await api(bridge, 'PATCH', route, {attempt: claim.attempts, state: 'running',
          progress: {step: 'stat', message: 'Comparing the files', total: sample.files.length}}, BRIDGE_CLIENT);
        await api(token, 'POST', `/admin${route}/cancel`);
        // The server records a late failure of a cancelled claim as Cancelled.
        await api(bridge, 'PATCH', route, {attempt: claim.attempts, state: 'failed'}, BRIDGE_CLIENT);
        // A cancellation of the server's own: a share the stand-in is filing when the
        // Contributions module goes off is asked to stop at its next report, with the
        // server's reason, and its failure then ends it as Cancelled. The module is
        // on only for this (the modules shot before shows it off); it is turned on
        // again below.
        await api(token, 'PATCH', '/admin/settings', {modules: {contributions: true}});
        await api(token, 'POST', '/admin/bridge/jobs', {kind: 'sidecars.contribute', library_id: seeded.id,
          path: 'Jack London/The Scarlet Plague', params: {}});
        const share = await api(bridge, 'GET', '/bridge/jobs/next?wait=5&kind=sidecars.contribute', undefined, BRIDGE_CLIENT);
        if (!share) throw new Error('the share job was not handed out');
        const shareRoute = `/bridge/jobs/${share.id}`;
        // The progress a real Bridge's share reports (generate/contributejob.go).
        const contributing = {attempt: share.attempts, state: 'running',
          progress: {step: 'sharing', message: 'Sharing with the community'}};
        await api(bridge, 'PATCH', shareRoute, contributing, BRIDGE_CLIENT);
        await api(token, 'PATCH', '/admin/settings', {modules: {contributions: false}});
        await api(bridge, 'PATCH', shareRoute, contributing, BRIDGE_CLIENT);
        await api(bridge, 'PATCH', shareRoute, {attempt: share.attempts, state: 'failed'}, BRIDGE_CLIENT);
        await open(page, '/server?topic=bridge');
        const card = page.locator('[aria-labelledby="bridge-jobs-title"]');
        await card.getByLabel('Show jobs').selectOption('cancelled');
        await card.getByText(/Last step: Comparing the files/).waitFor({timeout: 15000});
        await card.getByText('Its module was turned off.', {exact: true}).waitFor({timeout: 15000});
        await card.scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        await shoot(page, 'admin/bridge-jobs-cancelled.png', {clip: around([await card.boundingBox()])});
      });
    }

    // The Contributions module on, now that the Bridge can contribute.
    await api(token, 'PATCH', '/admin/settings', {modules: {contributions: true}});
    if (shotError) throw shotError;
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

// ── Generate characters and recaps (Bridge Phase 1a) ─────────────────────────
// With the stand-in Bridge offering sidecars.generate (its heartbeat sent again
// first, so it is online), a seeded book's Community card shows the Characters
// and recaps part with its action, and the action opens the confirmation with
// the estimate the server costs from the heartbeat's figures. Nothing is queued:
// the dialog is closed, never submitted.
await step('bridge: generate characters and recaps', async () => {
  if (!wanted(...GENERATE_SHOTS)) return;
  if (!bridgeToken || !bridgeStatus) throw new Error('no stand-in Bridge was paired');
  if (!firstBook) throw new Error('no book was provisioned');
  await standInHeartbeat(bridgeStatus);
  const generateAction = (p) => p.getByRole('button', {name: /^(Generate characters and recaps|Regenerate)$/});

  if (wanted('admin/book-generate.png')) {
    await open(page, bookRoute(firstBook), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    await generateAction(page).waitFor({timeout: 15000});
    const card = page.locator('section[aria-labelledby="generate-title"]').locator('xpath=..');
    await card.scrollIntoViewIfNeeded();
    await sleep(800);
    await shoot(page, 'admin/book-generate.png', {clip: around([await card.boundingBox()])});
  }

  if (!wanted('admin/generate-dialog.png')) return;
  // The dialog opens on Through the Looking-Glass, book 2 of Alice (capture-web.mjs's
  // series edits), so it lists the series with book 1 still to generate, the choices
  // and the sentence. Taller, so the whole dialog fits.
  const glass = await bookBy('Lewis Carroll', 'Looking-Glass');
  if (!glass) throw new Error('no seeded Through the Looking-Glass');
  await page.setViewportSize({width: DESKTOP_CONTEXT.viewport.width, height: 1200});
  try {
    await open(page, bookRoute(glass), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    const action = generateAction(page);
    await action.waitFor({timeout: 15000});
    await action.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({timeout: 8000});
    // The estimate has loaded once its facts show. The series list comes in the same
    // answer, so a missing one means Looking-Glass is no longer book 2 of Alice.
    await dialog.getByText('Reads', {exact: true}).waitFor({timeout: 15000});
    if (!(await dialog.getByRole('region', {name: /^Series: /}).isVisible())) {
      throw new Error('no series list in the dialog (is Looking-Glass book 2 of Alice?)');
    }
    await sleep(800);
    await shoot(page, 'admin/generate-dialog.png');
    await page.keyboard.press('Escape');
    await sleep(400);
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

// ── Characters and recaps on the book page (Bridge Phase 1e) ─────────────────
// The Call of the Wild has the characters and recaps run.sh seeds into its
// .audiosilo folder, and no community match, so its Characters and recaps card
// shows them with the Generated on this server mark and their date. A generate
// job for it that contributed both (the stand-in can contribute) is run to done
// first, as a Bridge would report it, so the card also links each dimension's
// community issue, "Contributed, waiting for review". Nothing is written into the
// library: the files are run.sh's. Then the Recaps tab with its first chapter
// opened (the rest stay closed). The viewport is made as tall as the page.
await step('book: characters and recaps', async () => {
  if (!wanted(...STORY_SHOTS)) return;
  if (!bridgeToken || !bridgeStatus) throw new Error('no stand-in Bridge was paired');
  const book = await callOfTheWild();
  await standInHeartbeat(bridgeStatus);
  await api(token, 'POST', '/admin/bridge/jobs', {
    kind: 'sidecars.generate', library_id: book.library_id, path: book.path,
    params: {source: 'auto', contribute: 'issue'},
  });
  const job = await api(bridgeToken, 'GET', '/bridge/jobs/next?wait=5&kind=sidecars.generate', undefined, BRIDGE_CLIENT);
  if (!job || job.path !== book.path) throw new Error('the generate job was not handed out');
  if (wanted('admin/generate-waiting-sharing.png')) {
    const message = "the server couldn't be asked whether this book is still to be shared - the book tries again by itself in a minute";
    await api(bridgeToken, 'PATCH', `/bridge/jobs/${job.id}`, {
      attempt: job.attempts, state: 'needs_attention', error: message,
      progress: {step: 'contributing', stage: 'contributing', source: 'audio',
        park: {code: 'share_unconfirmed', message, retry_at: stamp(Date.now() + MIN)}},
    }, BRIDGE_CLIENT);
    await open(page, bookRoute(book), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    const section = page.locator('section[aria-labelledby="generate-title"]');
    await section.getByText(/^Waiting to confirm this book/).waitFor();
    const community = section.locator('xpath=..');
    await community.getByText(/^Generated on this server/).first().waitFor();
    await community.scrollIntoViewIfNeeded();
    await shoot(page, 'admin/generate-waiting-sharing.png', {clip: around([await community.boundingBox()])});
    await api(bridgeToken, 'PATCH', `/bridge/jobs/${job.id}`, {
      attempt: job.attempts, state: 'running', progress: {step: 'contributing', stage: 'contributing'},
    }, BRIDGE_CLIENT);
  }
  await api(bridgeToken, 'PATCH', `/bridge/jobs/${job.id}`, {
    attempt: job.attempts,
    state: 'done',
    result: {
      characters: 12, recaps: 7, description: true, cost_usd: 3.4,
      contributed: {
        characters: 'https://github.com/KodeStar/audiosilo-meta/issues/1207',
        recaps: 'https://github.com/KodeStar/audiosilo-meta/issues/1208',
      },
    },
  }, BRIDGE_CLIENT);

  try {
    await open(page, bookRoute(book), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    const card = page.locator('#characters-and-recaps');
    await card.getByText('Contributed, waiting for review').waitFor({timeout: 15000});
    await card.getByText('Generated on this server', {exact: true}).waitFor({timeout: 8000});
    // As tall as the page, so the whole card (Show all included) is in the viewport.
    const shootCard = async (file) => {
      await fitViewportToPage(page, 1500, 4000);
      await card.scrollIntoViewIfNeeded();
      await shoot(page, file, {clip: around([await card.boundingBox()])});
    };
    await shootCard('admin/book-story.png');

    if (wanted('admin/book-story-recaps.png')) {
      await card.getByRole('tab', {name: /^Recaps/}).click();
      await card.getByRole('button', {name: 'Through chapter 1', exact: true}).click({timeout: 8000});
      // Its text is in once the row reads expanded.
      await card.getByRole('button', {name: 'Through chapter 1', exact: true, expanded: true})
        .waitFor({timeout: 8000});
      await shootCard('admin/book-story-recaps.png');
    }
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

// ── Detect chapters (Bridge Phase 1d) ────────────────────────────────────────
// Detect chapters on the Inbox's A Long Lecture (2.5 h, no chapter marks), then
// the stand-in runs the job as a Bridge would. The fixture's audio is silence, so
// the chapters.json it writes is the fixture's own list, laid over the file the
// server indexed. No later shot shows the Inbox, so none sees it
// writable or the found chapters.
const LECTURE_TITLES = ['Introduction', 'Part One: Keeping Time', 'Part Two: The Clockmakers',
  'Part Three: Longitude', 'Part Four: Railway Time', 'Afterword'];
// Each chapter's share of the file but the last, which runs to the end.
const LECTURE_SHARES = [0.04, 0.22, 0.2, 0.24, 0.22];
await step('bridge: detect chapters', async () => {
  if (!wanted(...DETECT_SHOTS)) return;
  if (!bridgeToken || !bridgeStatus) throw new Error('no stand-in Bridge was paired');
  if (!inbox) throw new Error('the Inbox library was not provisioned');
  const status = {
    ...bridgeStatus,
    kinds: [...bridgeStatus.kinds, 'chapters.detect'],
    libraries: bridgeStatus.libraries.map((l) =>
      l.library_id === inbox.id ? {...l, mapped: true, writable: true, checked_path: '', error: ''} : l),
  };
  await standInHeartbeat(status);

  const lecture = (await api(token, 'GET', `/admin/books?library_id=${inbox.id}&issue=no_chapters&limit=50`))
    ?.books?.find((b) => b.path.endsWith('A Long Lecture'));
  if (!lecture) throw new Error('no A Long Lecture under Long books without chapters');
  const chaptersCard = page.locator('section[aria-labelledby="chapters-title"]');
  if (wanted('admin/book-detect-chapters.png')) {
    await open(page, bookRoute(lecture), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    await chaptersCard.getByRole('button', {name: 'Detect chapters'}).waitFor();
    await chaptersCard.scrollIntoViewIfNeeded();
    await shoot(page, 'admin/book-detect-chapters.png', {clip: around([await chaptersCard.boundingBox()])});
  }
  await open(page, '/health/issues?issue=no_chapters');
  const list = page.getByRole('list', {name: 'Long books without chapters'});
  // The lecture's own row, so the job queued is the one the stand-in writes for.
  const detect = list.getByRole('listitem').filter({hasText: lecture.title || 'A Long Lecture'})
    .getByRole('button', {name: 'Detect chapters'});
  await detect.waitFor({timeout: 15000});
  await detect.click();
  const dialog = page.getByRole('dialog', {name: 'Detect chapters'});
  await dialog.getByText('None: no agent is used').waitFor({timeout: 8000});
  await dialog.getByText(/^About /).first().waitFor({timeout: 15000}); // the transcription time
  await sleep(800);
  await shoot(page, 'admin/detect-chapters-dialog.png');
  await dialog.getByRole('button', {name: 'Detect chapters'}).click();
  await dialog.waitFor({state: 'hidden', timeout: 15000});

  // The stand-in's run.
  const job = await api(bridgeToken, 'GET', '/bridge/jobs/next?wait=5&kind=chapters.detect', undefined, BRIDGE_CLIENT);
  if (!job) throw new Error('the chapters.detect job was not handed out');
  if (job.library_id !== inbox.id || job.path !== lecture.path) {
    throw new Error(`the chapters.detect job is for ${job.path}, not ${lecture.path}`);
  }
  await api(bridgeToken, 'PATCH', `/bridge/jobs/${job.id}`, {
    attempt: job.attempts, state: 'running',
    progress: {step: 'chapter_detecting', stage: 'chapter_detecting', source: 'audio',
      message: 'Finding the chapters in the narration', done: 0, total: 1},
  }, BRIDGE_CLIENT);
  if (wanted('admin/health-detect-chapters.png')) {
    await open(page, '/health/issues?issue=no_chapters');
    await list.getByText('Finding the chapters in the narration', {exact: false}).first().waitFor();
    await fitted(page, () => fitViewportToPage(page, 1040, 1800), async () => {
      await page.evaluate(() => window.scrollTo(0, 0));
      await shoot(page, 'admin/health-detect-chapters.png');
    });
  }
  if (wanted('admin/book-chapters-working.png')) {
    await open(page, bookRoute(lecture), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    await chaptersCard.getByText('Finding the chapters in the narration', {exact: false}).first().waitFor();
    await chaptersCard.scrollIntoViewIfNeeded();
    await shoot(page, 'admin/book-chapters-working.png', {clip: around([await chaptersCard.boundingBox()])});
  }
  const detail = await api(token, 'GET',
    `/admin/libraries/${inbox.id}/book?path=${encodeURIComponent(lecture.path)}`);
  const file = detail?.files?.[0];
  if (!file || detail.files.length !== 1) throw new Error('A Long Lecture is not one file');
  const total = Math.round((file.duration || detail.book.duration) * 1000);
  const chapters = [];
  let start = 0;
  for (const [i, title] of LECTURE_TITLES.entries()) {
    const length = i < LECTURE_SHARES.length ? Math.round(total * LECTURE_SHARES[i]) : total - start;
    chapters.push({title, start_ms: start, length_ms: length});
    start += length;
  }
  const at = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const folder = path.join(INBOX_DIR, lecture.path, '.audiosilo');
  await mkdir(folder, {recursive: true});
  const json = (v) => JSON.stringify(v, null, 2) + '\n';
  await writeFile(path.join(folder, 'chapters.json'), json({
    version: 1, generator: 'audiosilo-bridge', generated_at: at, from: 'narration',
    files: [{path: path.posix.basename(file.path), size: file.size, duration_ms: total}],
    chapters,
  }));
  await writeFile(path.join(folder, 'bridge.json'), json({
    generator: 'audiosilo-bridge', version: '0.2.0', kind: 'chapters.detect', job_id: job.id,
    generated_at: at, source: 'audio', work_id: '',
    inputs: [{path: file.path, size: file.size, mod_time: Math.floor(Date.now() / 1000)}],
    chapters: {job_id: job.id, generated_at: at, from: 'narration', chapters: chapters.length},
  }));
  const rescan = await api(bridgeToken, 'POST', '/bridge/rescan',
    {library_id: inbox.id, path: lecture.path, mode: 'attachments'}, BRIDGE_CLIENT);
  if (!rescan?.attachments?.chapters) throw new Error('the server did not take the chapters.json');
  await api(bridgeToken, 'PATCH', `/bridge/jobs/${job.id}`, {
    attempt: job.attempts, state: 'done',
    progress: {step: 'done', stage: 'done', source: 'audio', message: 'Finished', done: 1, total: 1},
    result: {library_id: inbox.id, path: lecture.path, chapters: chapters.length,
      files: ['chapters.json', 'bridge.json'], source: 'audio'},
  }, BRIDGE_CLIENT);

  await open(page, bookRoute(lecture), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
  const card = page.locator('section[aria-labelledby="chapters-title"]');
  await card.getByText('Found in the narration on this server.').waitFor({timeout: 15000});
  await card.scrollIntoViewIfNeeded();
  await sleep(800);
  await shoot(page, 'admin/book-chapters-generated.png', {clip: around([await card.boundingBox()])});
});

// ── Make a read-along (Bridge Phase 3c-1) ────────────────────────────────────
// A Christmas Carol has the EPUB run.sh copies beside its audio (section 2d), so
// its page shows the Read-along card once the stand-in offers readalong.align.
// The confirmation is shot and submitted, then the stand-in runs the job as a
// Bridge would: it reads the book's files and lengths and its ebook from the
// Bridge's book route, hashes the EPUB, and writes .audiosilo/readalong.json.
// The stand-in aligns nothing, so the map it writes is its head alone (what the
// server checks and the card shows: the EPUB's sha256, the book's files with the
// server's lengths, the coverage) with no sections; the player's read-along shots
// use a real map on another book (run.sh section 2e). The file is removed again
// after the shot, so no other capture sees it.
await step('bridge: make a read-along', async () => {
  if (!wanted(...READALONG_SHOTS)) return;
  if (!bridgeToken || !bridgeStatus) throw new Error('no stand-in Bridge was paired');
  const carol = await bookBy('Charles Dickens', 'Christmas Carol');
  if (!carol) throw new Error('no seeded A Christmas Carol');
  if (!carol.ebook) throw new Error('A Christmas Carol has no ebook (run.sh section 2d)');
  const root = library?.id === carol.library_id ? library.root : null;
  if (!root) throw new Error('A Christmas Carol is not in the seeded library');
  const folder = path.join(root, carol.path, '.audiosilo');
  const mapFile = path.join(folder, 'readalong.json');
  const rescan = () => api(bridgeToken, 'POST', '/bridge/rescan',
    {library_id: carol.library_id, path: carol.path, mode: 'attachments'}, BRIDGE_CLIENT);
  // A map an earlier run left behind would turn Make into Make again.
  await rm(mapFile, {force: true});
  await rescan();
  await standInHeartbeat({...bridgeStatus, kinds: [...bridgeStatus.kinds, 'readalong.align']});

  try {
    await open(page, bookRoute(carol), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    const card = page.locator('[aria-labelledby="readalong-title"]');
    const make = card.getByRole('button', {name: 'Make read-along', exact: true});
    await make.waitFor({timeout: 15000});
    await make.click();
    const dialog = page.getByRole('dialog', {name: 'Make a read-along'});
    await dialog.getByText('None: no agent is used').waitFor({timeout: 15000});
    await dialog.getByText(/^Up to /).waitFor({timeout: 15000}); // the transcription time
    await sleep(800);
    await shoot(page, 'admin/readalong-dialog.png');
    await dialog.getByRole('button', {name: 'Make read-along'}).click();
    await dialog.waitFor({state: 'hidden', timeout: 15000});

    // The stand-in's run.
    const job = await api(bridgeToken, 'GET', '/bridge/jobs/next?wait=5&kind=readalong.align', undefined, BRIDGE_CLIENT);
    if (!job || job.path !== carol.path) throw new Error('the readalong.align job was not handed out');
    await api(bridgeToken, 'PATCH', `/bridge/jobs/${job.id}`, {
      attempt: job.attempts, state: 'running',
      progress: {step: 'readalong_aligning', stage: 'readalong_aligning', source: 'audio',
        message: 'Lining up the ebook with the narration', done: 0, total: 1},
    }, BRIDGE_CLIENT);
    const info = await api(bridgeToken, 'GET',
      `/bridge/libraries/${carol.library_id}/book${pathQuery(carol.path)}`, undefined, BRIDGE_CLIENT);
    const ebook = info?.book?.ebook;
    if (!ebook) throw new Error('the Bridge book route names no ebook (a server before Phase 3c?)');
    const sha256 = createHash('sha256').update(await readFile(path.join(root, ebook.path))).digest('hex');
    const files = info.files.map((f) => ({
      path: path.posix.relative(carol.path, f.path),
      duration: Math.round(f.duration * 1000) / 1000,
    }));
    if (files.some((f) => !(f.duration > 0))) throw new Error('the server has no length for a file');
    const coverage = {text: 0.996, audio: 0.987};
    await mkdir(folder, {recursive: true});
    await writeFile(mapFile, JSON.stringify({
      format: 'audiosilo-readalong/v1',
      ebook: {file: path.posix.basename(ebook.path), sha256},
      audio: {duration: Math.round(files.reduce((t, f) => t + f.duration, 0) * 100) / 100, files},
      granularity: 'sentence',
      generator: {name: 'audiosilo-bridge', version: '0.5.0', aligner: 'whisper-words/1', asr: 'whisper-large-v3-turbo'},
      generated_at: stamp(Date.now() - 2 * DAY),
      coverage,
      sections: [],
      audio_gaps: [],
    }) + '\n');
    const read = await rescan();
    if (!read?.attachments?.readalong) throw new Error('the server did not take the readalong.json');
    await api(bridgeToken, 'PATCH', `/bridge/jobs/${job.id}`, {
      attempt: job.attempts, state: 'done',
      progress: {step: 'done', stage: 'done', source: 'audio', message: 'Finished', done: 1, total: 1},
      result: {library_id: carol.library_id, path: carol.path, file: 'readalong.json', coverage,
        sections: 7, spans: 1650, audio_gaps: 1, heal_windows: 4, transcribed: false, ebook_sha256: sha256},
    }, BRIDGE_CLIENT);

    await open(page, bookRoute(carol), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
    await card.getByText(/^Ready: lines up/).waitFor({timeout: 15000});
    await card.getByText('the transcript was reused').waitFor({timeout: 15000});
    await card.scrollIntoViewIfNeeded();
    await sleep(800);
    await shoot(page, 'admin/book-readalong.png', {clip: around([await card.boundingBox()])});
  } finally {
    await rm(mapFile, {force: true});
    await rescan().catch(() => {});
  }
});

// ── Read-along from the narration (Bridge Phase 3d) ─────────────────────────
// NARRATION_BOOK (The Gift of the Magi, run.sh section 2g) copied into the library for
// this step (withNarrationBook), the library's switch turned on, and the stand-in offering
// readalong.align with readalong_narration (so the Bridge's features list it) and
// reporting that it holds the book's transcript for 20 more days: the book, with no ebook
// and no read-along, offers Make read-along on its Read-along card. Then it holds the
// ebook a real Bridge wrote from its narration, and its hero shows the Ebook · From the
// narration chip. Nothing is queued; the switch, the transcripts report and the
// heartbeat go back afterwards, and the book leaves the library again.
await step('bridge: read-along from the narration', async () => {
  if (!wanted(...NARRATION_SHOTS)) return;
  if (!bridgeToken || !bridgeStatus) throw new Error('no stand-in Bridge was paired');
  if (!library?.root) throw new Error('no seeded library');
  await withNarrationBook(api, token, library, async ({book, withEbook}) => {
    await api(token, 'PATCH', `/admin/libraries/${library.id}`, {readalong_from_narration: true});
    await standInHeartbeat({
      ...bridgeStatus, kinds: [...bridgeStatus.kinds, 'readalong.align'], readalong_narration: true,
    });
    await api(bridgeToken, 'PUT', '/bridge/transcripts', {
      books: [{library_id: book.library_id, path: book.path, until: stamp(Date.now() + 20 * DAY)}],
    }, BRIDGE_CLIENT);
    try {
      const card = page.locator('[aria-labelledby="readalong-title"]');
      await open(page, bookRoute(book), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
      await card.getByText(/^No ebook and no read-along yet/).waitFor({timeout: 15000});
      await card.getByRole('button', {name: 'Make read-along', exact: true}).waitFor({timeout: 15000});
      await card.scrollIntoViewIfNeeded();
      await sleep(800);
      await shoot(page, 'admin/book-readalong-narration.png', {clip: around([await card.boundingBox()])});

      if (wanted('admin/book-hero-narration.png')) {
        await withEbook(async () => {
          await open(page, bookRoute(book), (p) => p.getByRole('heading', {name: 'Details', exact: true}));
          await page.getByText(/From the narration/).first().waitFor({timeout: 15000});
          await page.evaluate(() => window.scrollTo(0, 0));
          await sleep(800);
          const title = await page.getByRole('heading', {level: 1}).first().boundingBox();
          await shoot(page, 'admin/book-hero-narration.png', {
            clip: {x: 0, y: 0, width: DESKTOP_CONTEXT.viewport.width, height: Math.min(900, title.y + title.height + 170)},
          });
        });
      }
    } finally {
      await api(bridgeToken, 'PUT', '/bridge/transcripts', {books: []}, BRIDGE_CLIENT).catch(() => {});
      await standInHeartbeat(bridgeStatus).catch(() => {});
      await api(token, 'PATCH', `/admin/libraries/${library.id}`, {readalong_from_narration: false}).catch(() => {});
    }
  });
});

// ── Add from LibriVox ────────────────────────────────────────────────────────
// With the stand-in Bridge offering librivox.fetch (so the Bridge's features list
// librivox), Library > LibriVox searches the live community metadata (the demo
// server's default lookup, so it needs the network) for a work with many LibriVox
// recordings and opens it beside the results. Nothing is added: no job is queued,
// so no book gains a match. The player's Find on LibriVox is capture-web.mjs's.
await step('bridge: add from LibriVox', async () => {
  if (!wanted(...LIBRIVOX_SHOTS)) return;
  if (!bridgeToken || !bridgeStatus) throw new Error('no stand-in Bridge was paired');
  const status = {...bridgeStatus, kinds: [...bridgeStatus.kinds, 'librivox.fetch']};
  await standInHeartbeat(status);
  const info = await api(token, 'GET', '/server');
  if (!info?.bridge?.features?.includes('librivox')) throw new Error('this server build has no librivox.fetch');

  await open(page, '/library/librivox');
  await page.getByLabel('Title or author').fill(LIBRIVOX_QUERY);
  const hit = page.getByRole('list', {name: 'Search results'})
    .getByRole('button', {name: new RegExp(`^${LIBRIVOX_QUERY}`)}).first();
  await hit.waitFor({timeout: 30000});
  await hit.click();
  const recordings = page.getByRole('list', {name: 'Recordings'});
  await recordings.getByText(/^Read by /).first().waitFor({timeout: 30000});
  await recordings.getByRole('button', {name: /^Add/}).first().waitFor({timeout: 15000});
  await sleep(800);
  await shoot(page, 'admin/librivox.png');
});

await step('webhook deliveries', async () => {
  // What the local receiver got: every signature must check out.
  if (!hookBodies.length) throw new Error('the webhook received nothing');
  const bad = hookBodies.filter((h) => !h.ok);
  if (bad.length) throw new Error(`${bad.length} webhook signature(s) didn't verify`);
  const sample = hookBodies.find((h) => h.event === 'book_added') ?? hookBodies[0];
  console.log(`  ✓ ${hookBodies.length} webhook deliveries verified; a ${sample.event} body: ${sample.body}`);
});

// ── Activity: captured last, after a few minutes of listening ───────────────
if (heartbeats && Date.now() < listenUntil) {
  console.log(`  … listening for ${Math.ceil((listenUntil - Date.now()) / 1000)} s more before the Activity shots`);
  await sleep(listenUntil - Date.now());
}

await step('activity overview', async () => {
  // Taller, so the stat tiles, the hours chart and both heatmaps fit.
  await page.setViewportSize({width: 1440, height: 1240});
  try {
    await open(page, '/activity');
    await page.getByRole('heading', {name: 'Listening hours per day'}).waitFor({timeout: 15000});
    await sleep(1000);
    await shoot(page, 'admin/activity.png');
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

// The Apps in use card, with maya's speaker key as its own Personal API key row.
await step('activity: apps in use', async () => {
  if (!wanted('admin/activity-apps.png')) return;
  if (!KEY_LISTENER.token) throw new Error("maya's speaker key was not provisioned");
  await open(page, '/activity');
  const card = page.locator('[aria-labelledby="apps-title"]');
  await card.getByText('Personal API key', {exact: true}).waitFor({timeout: 15000});
  await card.scrollIntoViewIfNeeded();
  await sleep(800);
  await shoot(page, 'admin/activity-apps.png', {clip: around([await card.boundingBox()])});
});

await step('activity: live now', async () => {
  await open(page, '/activity/live');
  await page.getByText('Playing', {exact: true}).first().waitFor({timeout: 15000});
  await page.getByText('Watch download · AAC', {exact: true}).waitFor({timeout: 15000});
  await sleep(800);
  await shoot(page, 'admin/activity-live.png');
});

await step('activity: sessions', async () => {
  await open(page, '/activity/sessions');
  await page.getByRole('table').waitFor({timeout: 15000});
  await page.getByText('Watch download · AAC', {exact: true}).first().waitFor({timeout: 15000});
  await shoot(page, 'admin/activity-sessions.png');
});

await step('activity: year in listening', async () => {
  await page.setViewportSize({width: 1440, height: 1100});
  try {
    await open(page, '/activity/year');
    await page.getByText('Book of the year', {exact: true}).waitFor({timeout: 15000});
    await sleep(1000);
    await shoot(page, 'admin/activity-year.png');
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

await step('people: devices', async () => {
  await open(page, '/people/devices');
  await page.getByText('This device', {exact: true}).waitFor({timeout: 15000});
  await shoot(page, 'admin/devices.png');
});

await step("a person's Listening tab", async () => {
  if (!mayaId) throw new Error('maya was not provisioned');
  await page.setViewportSize({width: 1440, height: 1100});
  try {
    await open(page, `/people/user/${mayaId}`);
    await page.getByRole('heading', {name: 'Recent sessions'}).waitFor({timeout: 15000});
    await sleep(1000);
    await shoot(page, 'admin/person-listening.png');
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

// ── The support card: captured after every other console shot ──────────────
// The Overview's support card shows once the server's first real account is 30
// days old, and the capture server is minutes old. So this step backdates the
// accounts in the capture database (run.sh's .cache/data, a throwaway copy, as
// capture-web's year of listening is) and runs after every other console shot,
// so none of them shows the card. Needs the sqlite3 CLI on PATH.
await step('support card', async () => {
  sqlite(`UPDATE users SET created_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-40 days') WHERE is_demo = 0;`);
  if (!(await api(token, 'GET', '/admin/support'))?.show) throw new Error('the server says the card is not due');
  // Tall enough that the overview's side column, the card at its foot, needs no scroll.
  await page.setViewportSize({width: 1440, height: 2400});
  try {
    await open(page, '/');
    const card = page.locator('section[aria-labelledby="support-heading"]');
    await card.waitFor({timeout: 15000});
    await page.mouse.move(0, 0);
    await sleep(500);
    await shoot(page, 'admin/support-card.png', {clip: around([await card.boundingBox()])});
  } finally {
    await page.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
});

await step('account menu', async () => {
  await open(page, '/');
  const trigger = page.getByRole('button', {name: 'Account menu', exact: true});
  await trigger.click();
  const item = page.getByRole('menuitem', {name: 'Support AudioSilo', exact: true});
  await item.waitFor({timeout: 8000});
  await page.mouse.move(0, 0);
  await sleep(500);
  const menu = page.getByRole('menu').first();
  await shoot(page, 'admin/account-menu.png', {
    clip: around([await trigger.boundingBox(), await menu.boundingBox()]),
  });
  await page.keyboard.press('Escape');
});

await step('about: update notice', async () => {
  // The capture server is a local build ("dev"), which never has an update to
  // offer. Its own GET /admin/system answer is shown as a Docker server one
  // release behind would see it, so the Updates card shows the notice and its
  // sponsor line. The release is the real latest one: from the server's update
  // check in "server: about", or, when GitHub refused that (its unauthenticated
  // limit is 60 requests an hour), asked here, with GITHUB_TOKEN when it is set.
  const latest = async () => {
    const res = await fetch('https://api.github.com/repos/KodeStar/audiosilo-server/releases/latest', {
      headers: process.env.GITHUB_TOKEN ? {authorization: `Bearer ${process.env.GITHUB_TOKEN}`} : {},
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const r = await res.json();
    return {version: r.tag_name, name: r.name, url: r.html_url, published_at: r.published_at};
  };
  const release = (await api(token, 'GET', '/admin/update'))?.latest ?? (await latest());
  const route = '**/api/v1/admin/system';
  await page.route(route, async (r) => {
    const res = await r.fetch();
    const sys = await res.json();
    sys.update = {...sys.update, latest: release, comparable: true, update_available: true, error: '', install: 'docker'};
    await r.fulfill({response: res, json: sys});
  });
  try {
    await open(page, '/server/about');
    const card = page.locator('[aria-labelledby="update-title"]');
    await card.getByText('Sponsor on GitHub', {exact: true}).waitFor({timeout: 15000});
    await page.mouse.move(0, 0);
    await sleep(500);
    await shoot(page, 'admin/update-notice.png', {clip: around([await card.boundingBox()])});
  } finally {
    await page.unroute(route);
  }
});

if (heartbeats) clearInterval(heartbeats);

// ── Public pages ────────────────────────────────────────────────────────────
await step('connect page', async () => {
  const p2 = await ctx.newPage();
  const url = inviteCode ? `${ORIGIN}/connect#code=${inviteCode}` : `${ORIGIN}/connect`;
  await p2.goto(url, {waitUntil: 'networkidle', timeout: 45000});
  await sleep(2500); // fragment codes auto-redeem into the QR + buttons view
  await shoot(p2, 'server/connect-page.png');
  await p2.close();
});

// The same invite opened on a phone: the page reads the user agent (connect.js isPhone),
// so this context is an iPhone's. It leads with getting the app and the web player, and
// shows no QR code. Redeeming spends no use, so the same code works again here.
await step('connect page on a phone', async () => {
  if (!wanted('server/phone-connect-invite.png')) return;
  if (!inviteCode) throw new Error('no invite code was minted');
  const phone = await browser.newContext({
    ...DESKTOP_CONTEXT,
    viewport: PHONE,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  try {
    const p3 = await phone.newPage();
    await p3.goto(`${ORIGIN}/connect#code=${inviteCode}`, {waitUntil: 'networkidle', timeout: 45000});
    await p3.locator('#phone-lead').waitFor({state: 'visible', timeout: 15000});
    // Tall enough for the whole page (the store links end it), never shorter than a phone.
    await fitViewportToPage(p3, PHONE.height, 1600, 800, PHONE.width);
    await shoot(p3, 'server/phone-connect-invite.png');
  } finally {
    await phone.close();
  }
});

await ctx.close();
await browser.close();
hook.closeAllConnections();
hook.close();
console.log('capture-admin: done.');
