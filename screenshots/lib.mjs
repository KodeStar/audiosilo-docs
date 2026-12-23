// Shared helpers for the screenshot capture scripts.
import {spawnSync} from 'node:child_process';
import {copyFile, cp, mkdir, rm, rmdir} from 'node:fs/promises';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// All captures land directly in the docs static dir.
export const OUT_ROOT = path.resolve(here, '../static/img/screenshots');
export const CACHE = path.resolve(here, '.cache');
// Fixture files the capture and seed scripts read (fixtures/*.json).
export const FIXTURES = path.resolve(here, 'fixtures');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Time for the fixtures: an ISO timestamp `ms` before now, and the units to build `ms` from.
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();
// RFC 3339 without milliseconds (as the Bridge writes it), for the epoch time `ms`.
export const stamp = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

// A name as a file or URL slug ("The Slow Kitchen" -> "the-slow-kitchen").
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Where seed-podcasts.mjs writes the made-up directory's artwork for the podcast root
// `root` (beside it, so the library scan never sees it).
export const PODCAST_DIRECTORY = (root) => path.join(path.dirname(path.resolve(root)), 'podcast-directory');

// A content path as the API's `?path=` query.
export const pathQuery = (relPath) => `?path=${encodeURIComponent(relPath)}`;

// Read-along from the narration (Bridge Phase 3d): fixtures/gift-of-the-magi.readalong.epub
// is the ebook a real Bridge (audiosilo-bridge 4843882) wrote from the transcript of
// LibriVox's The Gift of the Magi (archive.org `giftofmagi`), byte for byte. run.sh seeds
// that recording into NARRATION_DIR (section 2g), never the library: withNarrationBook
// copies it in for a pass and removes it again, so no other shot shows it.
export const NARRATION_EPUB = path.join(FIXTURES, 'gift-of-the-magi.readalong.epub');
export const NARRATION_DIR = path.join(CACHE, 'narration');
export const NARRATION_BOOK = {author: 'O. Henry', title: 'The Gift of the Magi', path: 'O. Henry/The Gift of the Magi'};

// Runs `fn` while the seeded library (`library`, {id, root}: its id and its folder on disk)
// holds NARRATION_BOOK with no ebook: copied in from NARRATION_DIR and read by a scan of
// the library, as admin `token` through `api` (an apiClient). `fn` gets the admin list's
// book and `withEbook(fn2)`, which runs `fn2` while the book holds the narration EPUB where
// a Bridge writes it (`.audiosilo/readalong.epub`, read in by a rescan of the book) and
// removes it again after. Afterwards the book goes and the library is scanned again; a
// copy a stopped run left behind is replaced first.
export async function withNarrationBook(api, token, library, fn) {
  const src = path.join(NARRATION_DIR, NARRATION_BOOK.path);
  const dest = path.join(library.root, NARRATION_BOOK.path);
  if (!existsSync(src)) throw new Error(`no ${src}: run.sh seeds it (section 2g)`);
  const scan = async () => {
    await api(token, 'POST', `/admin/libraries/${library.id}/scan`);
    await waitForScans(api, token, 60000);
  };
  await rm(dest, {recursive: true, force: true});
  await cp(src, dest, {recursive: true});
  try {
    await scan();
    const list = await api(token, 'GET', `/admin/books?author=${encodeURIComponent(NARRATION_BOOK.author)}&limit=50`);
    // The author is metadata.json's (run.sh section 2g).
    const book = (list?.books ?? []).find((b) => b.path === NARRATION_BOOK.path);
    if (!book) throw new Error(`the scan did not index ${NARRATION_BOOK.title}`);
    const file = path.join(dest, '.audiosilo', 'readalong.epub');
    const rescan = () => api(token, 'POST', `/admin/libraries/${library.id}/book/rescan${pathQuery(book.path)}`);
    const withEbook = async (fn2) => {
      await mkdir(path.dirname(file), {recursive: true});
      await copyFile(NARRATION_EPUB, file);
      try {
        await rescan();
        return await fn2();
      } finally {
        await rm(file, {force: true});
        await rescan().catch(() => {});
      }
    };
    return await fn({book, withEbook});
  } finally {
    await rm(dest, {recursive: true, force: true});
    await rmdir(path.dirname(dest)).catch(() => {}); // the author's folder, once empty
    await scan().catch(() => {});
  }
}

// Every visited tab page (and every page further down a stack) stays mounted but
// hidden, so a test id or a button name can match several elements: always act on
// the visible one.
export const firstVisible = (locator) => locator.filter({visible: true}).first();
export const tid = (page, id) => firstVisible(page.getByTestId(id));

// The desktop Up next drawer starts closed in every capture context, so the shots
// that aren't about it keep the page's full width; the Up next shot opens it.
export const drawerClosed = () => {
  try {
    localStorage.setItem('audiosilo.upNext', JSON.stringify({drawerOpen: false}));
  } catch {
    /* storage blocked: the drawer opens, the shots are just narrower */
  }
};

// The signed-in player's connection id and token (the web player keeps the token in
// localStorage under audiosilo.token.<connection id>), for provisioning through the API.
export async function playerSession(page) {
  const session = await page.evaluate(() => {
    const prefix = 'audiosilo.token.';
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix));
    return key ? {cid: key.slice(prefix.length), token: localStorage.getItem(key)} : null;
  });
  if (!session?.token) throw new Error('no player token in localStorage');
  return session;
}

// The connect start screen, done once the probe card shows what it found. A served
// player that asks its own server on open has no address field; one that has the field
// gets the server's address typed and Continue pressed.
export async function probeServer(page, origin) {
  await tid(page, 'connect-start').waitFor({timeout: 15000});
  const field = firstVisible(page.getByRole('textbox', {name: 'Server address'}));
  if (await field.count()) {
    await field.fill(origin);
    await firstVisible(page.getByRole('button', {name: 'Continue', exact: true})).click({timeout: 8000});
  }
  await tid(page, 'probe-notice').waitFor({timeout: 15000});
}

// From the probe card: Sign in, by username and password.
export async function signInWithPassword(page, username, password) {
  await firstVisible(page.getByRole('button', {name: /^Sign in to /})).click({timeout: 8000});
  await tid(page, 'sign-in-step').waitFor({timeout: 8000});
  await firstVisible(page.getByRole('radio', {name: 'Username and password'})).click({timeout: 8000});
  await firstVisible(page.getByLabel('Username', {exact: true})).fill(username);
  await firstVisible(page.getByLabel('Password', {exact: true})).fill(password);
  await firstVisible(page.getByRole('button', {name: 'Sign in', exact: true})).click({timeout: 8000});
}

// The standard desktop capture context (retina, dark, motion-reduced) shared by
// the capture scripts. capture-web spreads it into its capture contexts
// (`newCaptureContext`), overriding the viewport where a shot needs it; its warm-up and
// demo-landing contexts are still built by hand.
export const DESKTOP_CONTEXT = {
  viewport: {width: 1440, height: 900},
  deviceScaleFactor: 2,
  colorScheme: 'dark',
  reducedMotion: 'reduce',
};

// The phone viewport (a large iPhone, in CSS pixels) every phone shot uses.
export const PHONE = {width: 430, height: 932};

// The work both LibriVox shots search for (the console's Add from LibriVox and the
// player's Find on LibriVox), so they show the same search: one with many recordings.
export const LIBRIVOX_QUERY = 'The Wind in the Willows';

// A seeded book to match for a shot that needs the community's view of a series: the
// seeded books carry no ASIN. This is the US ASIN of a recording of The Adventures of
// Sherlock Holmes the live catalogue files under that work (b-j-harrison-2014), so its
// series shows the books the seed lacks, each dated by its first release. The admin
// Series shot and the player's upcoming pass set it for their shots and revert it.
export const HOLMES_MATCH = {author: 'Sir Arthur Conan Doyle', title: 'Adventures of Sherlock Holmes', asin: 'B00OQT6ZJ6'};

// Makes the viewport as tall as the page (between min and max, at `width`, the desktop
// width unless given), so a long card or every card is in the shot; the caller restores
// DESKTOP_CONTEXT.viewport.
export const fitViewportToPage = async (p, min, max, settle = 800, width = DESKTOP_CONTEXT.viewport.width) => {
  const height = await p.evaluate(() => document.documentElement.scrollHeight);
  await p.setViewportSize({width, height: Math.min(Math.max(height, min), max)});
  await sleep(settle);
};

// Makes the viewport (at its width) tall enough to show `locator`'s last visible match
// down to its bottom plus `pad`, between min and max CSS pixels: for a player screen,
// which scrolls inside the page, so fitViewportToPage can't measure it. Measured twice,
// since a windowed list renders more rows in a taller viewport. The caller restores
// the viewport.
export const fitViewportTo = async (p, locator, {min = 900, max = 1800, pad = 32, settle = 800} = {}) => {
  for (let i = 0; i < 2; i++) {
    const box = await locator.filter({visible: true}).last().boundingBox();
    if (!box) return;
    const height = Math.round(Math.min(Math.max(box.y + box.height + pad, min), max));
    if (height === p.viewportSize().height) return;
    await p.setViewportSize({width: p.viewportSize().width, height});
    await sleep(settle);
  }
};

// Runs `fit` (one of the two above, bound to `p`), then `shot`, and restores
// DESKTOP_CONTEXT.viewport however the shot ends.
export const fitted = async (p, fit, shot) => {
  await fit();
  try {
    await shot();
  } finally {
    await p.setViewportSize(DESKTOP_CONTEXT.viewport);
  }
};

// Shows this machine's paths in a browser context (`ctx`) as a Docker install has them
// (the seeded library at /library, the data folder at /data, ...), so no shot names the
// capture machine's folders. `pairs` is [[real path, shown path], ...]. Every /api/
// answer that is JSON or text has each real path replaced by its shown one; a request's
// query values and JSON body strings that start with a shown path go to the server as
// the real one, so a folder typed or picked in its shown spelling still works. Range
// requests (audio) pass untouched. `text` is further [from, to] swaps made on answers
// only (the host's OS and architecture, say). `resolve` maps a host name the browser
// resolves itself (--host-resolver-rules) to the address the fetch, made from node,
// must use.
export async function showDockerPaths(ctx, pairs, text = [], resolve = {}) {
  const byReal = [...pairs].sort((a, b) => b[0].length - a[0].length);
  const byShown = [...pairs].sort((a, b) => b[1].length - a[1].length);
  const swaps = [...byReal, ...text];
  const toShown = (body) => swaps.reduce((t, [from, to]) => t.replaceAll(from, to), body);
  const toReal = (v) => {
    for (const [real, shown] of byShown) if (v === shown || v.startsWith(`${shown}/`)) return real + v.slice(shown.length);
    return v;
  };
  const deep = (v) => {
    if (typeof v === 'string') return toReal(v);
    if (Array.isArray(v)) return v.map(deep);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)]));
    return v;
  };
  await ctx.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const req = route.request();
      if (req.headers().range) return route.continue();
      const url = new URL(req.url());
      for (const [k, v] of [...url.searchParams]) url.searchParams.set(k, toReal(v));
      const overrides = {};
      if (resolve[url.hostname]) {
        overrides.headers = {...req.headers(), host: url.host};
        url.hostname = resolve[url.hostname];
      }
      overrides.url = url.toString();
      const body = req.postData();
      if (body && (req.headers()['content-type'] ?? '').includes('json')) {
        try {
          overrides.postData = JSON.stringify(deep(JSON.parse(body)));
        } catch {
          /* not JSON after all: sent as it is */
        }
      }
      const res = await route.fetch(overrides);
      if (!/json|text/.test(res.headers()['content-type'] ?? '')) return route.fulfill({response: res});
      return route.fulfill({response: res, body: toShown(await res.text())});
    },
  );
}

// Fills the console's sign-in form (already open on `p`) as admin and submits it.
export const submitSignIn = async (p, password) => {
  await p.getByLabel('Username', {exact: true}).fill('admin');
  await p.getByLabel('Password', {exact: true}).fill(password);
  await p.getByRole('button', {name: 'Sign in', exact: true}).click();
};

// A value as an SQL string literal, for the statements sqliteAt runs.
export const sqlQuote = (v) => `'${String(v).replaceAll("'", "''")}'`;

// A sqlite3 CLI runner for one database: waits out a busy writer, throws with
// sqlite3's own message, and returns its output.
export const sqliteAt = (db) => (sql) => {
  const r = spawnSync('sqlite3', [db], {input: `.timeout 15000\n${sql}\n`, encoding: 'utf8'});
  if (r.status !== 0) throw new Error(`sqlite3 ${db}: ${(r.stderr || r.error?.message || '').trim()}`);
  return r.stdout;
};

// The community people a shot shows (fixtures/people.json: a credited name in a role, the
// catalogue's CC0 description of them and their fanart.tv portrait URLs), written into a
// capture database for `fn` and removed again. They are the rows the server's people job
// (internal/metapeople) would store: the seeded LibriVox books have no ASIN for it to link
// their authors by. That job's own run, about 30 s after the last book change, clears rows
// it did not write, so `fn` is tried once more, with the rows written again, when it fails.
// The server fetches the portrait itself, so without a network the monogram shows.
const PEOPLE = JSON.parse(readFileSync(path.join(FIXTURES, 'people.json'), 'utf8'));
export async function withPerson(sqlite, name, fn) {
  const p = PEOPLE.find((x) => x.name === name);
  if (!p) throw new Error(`no person "${name}" in fixtures/people.json`);
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, ''); // names.MatchKey, for a plain ASCII name
  const {painted, engraved, flat} = p.portraits;
  const where = `person_id = ${sqlQuote(p.person_id)}`;
  const attempt = async () => {
    sqlite(`BEGIN;
      INSERT OR REPLACE INTO person_links (name_key, role, person_id, books)
        VALUES (${sqlQuote(key)}, ${sqlQuote(p.role)}, ${sqlQuote(p.person_id)}, 1);
      INSERT OR REPLACE INTO meta_person_portraits (person_id, painted, engraved, flat, description, fetched_at)
        VALUES (${[p.person_id, painted, engraved, flat, p.description].map(sqlQuote).join(', ')}, ${Date.now()});
      COMMIT;`);
    await fn(p);
  };
  try {
    await attempt().catch(attempt);
  } finally {
    sqlite(`DELETE FROM person_links WHERE ${where}; DELETE FROM meta_person_portraits WHERE ${where};`);
  }
}

// Fixture audio: ffmpeg(args) is true when ffmpeg ran and succeeded, and
// silence() writes silent mono audio, cheap to encode even when it is hours long.
export const ffmpeg = (args) =>
  spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {stdio: 'ignore'}).status === 0;
export const silence = (file, seconds, meta = {}, codec = ['-c:a', 'libmp3lame', '-b:a', '8k']) =>
  ffmpeg([
    '-f', 'lavfi', '-i', 'anullsrc=r=8000:cl=mono', '-t', String(seconds),
    ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]),
    ...codec, file,
  ]);

// A JSON client for a server's /api/v1 (or another `prefix` on `origin`):
// api(token, method, path, body?, headers?, signal?) returns the parsed body (null when empty
// or not JSON) and throws on a non-2xx, with the code as err.status.
export const apiClient = (origin, prefix = '/api/v1') => async (token, method, p, body, headers = {}, signal) => {
  const res = await fetch(`${origin}${prefix}${p}`, {
    method,
    signal,
    headers: {
      'content-type': 'application/json',
      ...(token ? {authorization: `Bearer ${token}`} : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const err = new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 120)}`);
    err.status = res.status;
    throw err;
  }
  return json;
};

// Waits until no library scans or waits in the job queue (scans run one at a time),
// asking through `api` (an apiClient) as admin `token`.
export const waitForScans = async (api, token, timeoutMs = 90000) => {
  const until = Date.now() + timeoutMs;
  await sleep(500);
  while (Date.now() < until) {
    const libs = (await api(token, 'GET', '/admin/libraries'))?.libraries ?? [];
    if (!libs.some((l) => l.scan?.running || l.scan?.queued)) return;
    await sleep(500);
  }
  throw new Error('scans still running after the timeout');
};

// Waits until every shown <img> on `p` whose src contains `srcPart` has loaded (and
// at least one is shown), rather than sleeping a fixed time for artwork. Gives up
// after `timeoutMs` with a note: the shot is still taken.
export const imagesLoaded = (p, srcPart, timeoutMs = 15000) =>
  p
    .waitForFunction(
      (part) => {
        const shown = [...document.images].filter((i) => i.src.includes(part) && i.getClientRects().length > 0);
        return shown.length > 0 && shown.every((i) => i.complete && i.naturalWidth > 0);
      },
      srcPart,
      {timeout: timeoutMs},
    )
    .then(
      () => true,
      () => {
        console.log(`  ! images with "${srcPart}" still loading after ${timeoutMs} ms`);
        return false;
      },
    );

// Raw Playwright PNGs at deviceScaleFactor 2 are large (a full desktop shot is
// ~0.5-1.3 MB); pngquant's lossy-palette pass shrinks them ~60% with no
// perceptible loss on UI captures. It's a deterministic transform run on every
// capture, so the committed PNG is the optimized one - this is part of
// generation, NOT a hand-edit of a captured file. Degrades gracefully when
// pngquant is absent (the shot is just left raw + a one-time warning).
let pngquant; // undefined = unchecked, true/false = availability
export function optimize(file) {
  if (pngquant === undefined) {
    pngquant = spawnSync('pngquant', ['--version'], {stdio: 'ignore'}).status === 0;
    if (!pngquant) console.log('  ! pngquant not found - screenshots left unoptimized (brew install pngquant)');
  }
  if (!pngquant) return;
  const r = spawnSync(
    'pngquant',
    ['--quality=65-90', '--strip', '--skip-if-larger', '--force', '--output', file, file],
    {stdio: 'ignore'},
  );
  // 0 = optimized; 98 = result would be larger (original kept); 99 = below the
  // quality floor (original kept). Anything else is a real failure worth noting.
  if (![0, 98, 99].includes(r.status)) {
    console.log(`  ! pngquant failed on ${path.basename(file)} (status ${r.status})`);
  }
}

// SHOTS_ONLY=<prefix>[,<prefix>...] limits a run to the screenshots whose path
// starts with one of them (e.g. SHOTS_ONLY=admin/, or
// SHOTS_ONLY=admin/activity,admin/people.png), so adding a few shots doesn't
// re-encode every other committed PNG. Unset = capture everything.
const ONLY = (process.env.SHOTS_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);

// Whether a run captures any of `relFiles` (SHOTS_ONLY, above): a capture script
// skips the steps whose shots it wouldn't keep. An undefined file is never wanted.
export function wanted(...relFiles) {
  return relFiles.some(
    (f) => typeof f === 'string' && (!ONLY.length || ONLY.some((prefix) => f.startsWith(prefix))),
  );
}

// `opts.clip` ({x, y, width, height} in CSS pixels) captures just that region (a
// bar along the bottom, say) instead of the whole viewport.
export async function shoot(page, relFile, opts = {}) {
  if (!wanted(relFile)) return;
  const file = path.join(OUT_ROOT, relFile);
  await mkdir(path.dirname(file), {recursive: true});
  await page.screenshot({path: file, ...(opts.clip ? {clip: opts.clip} : {})});
  optimize(file);
  console.log(`  ✓ ${relFile}`);
}

// Best-effort step wrapper: a single failed capture shouldn't kill the run -
// placeholders.mjs backfills anything missing afterwards. SHOTS_STRICT=1 makes a
// failed step fail the script instead (exit code 1), for a targeted run that
// must not fall back to an old image silently. run.sh leaves it unset, so its
// placeholder backfill still runs.
export async function step(name, fn) {
  try {
    await fn();
  } catch (e) {
    if (process.env.SHOTS_STRICT === '1') process.exitCode = 1;
    console.log(`  ✗ ${name}: ${String(e && e.message ? e.message : e).split('\n')[0]}`);
  }
}

// A clip around `boxes` (each from boundingBox()), `pad` CSS pixels wider on every
// side, never starting off the page.
export const around = (boxes, pad = 16) => {
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
  return {x, y, width: right - x, height: bottom - y};
};

// A household for a capture, made as its owner (`token`) through the player's own API
// (see README.md): a collection of theirs named `collection` holding `items` (rel paths
// in library `libraryId`; none without a name), and `members` ({name, kind, access}),
// each on "collections" given that collection. What a previous run left on the account
// (a collection or a member of the same name) is reused, so a rerun adds nobody and
// spends none of the server's self-service rate limit. Resolves to
// {collectionId, members: [{...member spec, id, username}]}.
export async function addHousehold(api, token, libraryId, {collection, items = [], members = []}) {
  let collectionId = null;
  if (collection) {
    const owned = ((await api(token, 'GET', '/me/collections'))?.collections ?? []).find(
      (c) => c.owned && c.name === collection,
    );
    collectionId = owned?.id ?? (await api(token, 'POST', '/me/collections', {name: collection})).collection.id;
    await api(token, 'PUT', `/me/collections/${collectionId}/items`, {
      items: items.map((p) => ({library_id: libraryId, path: p})),
    });
  }
  const existing = members.length ? ((await api(token, 'GET', '/me/household/members'))?.members ?? []) : [];
  const made = [];
  for (const m of members) {
    const shares = m.access === 'collections' && collectionId ? {collection_ids: [collectionId]} : {};
    let member = existing.find((x) => x.name === m.name);
    if (member) {
      if (shares.collection_ids) member = await api(token, 'PATCH', `/me/household/members/${member.id}`, shares);
    } else {
      ({member} = await api(token, 'POST', '/me/household/members', {name: m.name, kind: m.kind, access: m.access, ...shares}));
    }
    made.push({...m, id: member.id, username: member.username});
  }
  return {collectionId, members: made};
}
