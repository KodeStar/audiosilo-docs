// The public demo cannot report unknown ASINs or hold a folder past the
// console's listing limits. Use the same binary in a fresh data directory with
// a reachable loopback metadata service whose intake is closed and whose
// works/match finds nothing. The private database also keeps the large-library
// and 10,000-file fixtures out of other shots, and gives the console states a
// fresh server shows (STATE_SHOTS): an admin still on the password the log
// printed, a marketplace never chosen, and the invite notices for an https link.
import {spawn} from 'node:child_process';
import {constants as fsc} from 'node:fs';
import {cp, link, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {once} from 'node:events';
import {
  CACHE, DESKTOP_CONTEXT, HOUR, apiClient, around, pathQuery, shoot, showDockerPaths, silence, sleep, sqliteAt, sqlQuote, submitSignIn,
  waitForScans, wanted,
} from './lib.mjs';

const carol = 'Charles Dickens/A Christmas Carol';
const bookPath = `${carol} (ISBN 9780141324524)`;
const asin = 'B00C14ROL1';
const isbn = '9780141324524';
// An ASIN that is not a B0 one (older Audible titles carry their ISBN-10), for
// the unknown-ASIN row whose Add it carries that ASIN to the community form.
const otherASIN = '0141324523';
// The shots of a fresh server's console states (captureLibraryReport's `states`).
const STATE_SHOTS = [
  'admin/book-match-add-it.png', 'admin/settings-marketplace-offer.png',
  'admin/invite-certificate-selfsigned.png', 'admin/invite-certificate-address.png', 'setup/account-printed.png',
];
// The Folders page totals at most this many items (folders, then audio files)
// of one folder: the console's TOTALLED.
const FOLDER_CAP = 10_000;

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

export async function captureFolders(browser) {
  if (wanted('admin/folders.png')) await capturePrivateLibrary(browser, {folders: true});
}

export async function captureLibraryReport(browser) {
  const report = wanted('admin/settings-metadata.png', 'admin/health-unknown-asin.png', 'admin/health-unknown-asin-other.png');
  const states = wanted(...STATE_SHOTS);
  const background = wanted('admin/library-source-background.png');
  if (report || states || background) await capturePrivateLibrary(browser, {report, states, background});
}

async function capturePrivateLibrary(browser, {folders, report, states, background}) {
  if (!process.env.SERVER_BIN) throw new Error('the private library capture needs SERVER_BIN from run.sh');
  const dir = await mkdtemp(path.join(CACHE, 'report-'));
  const library = path.join(dir, 'archive');
  const data = path.join(dir, 'data');
  let sawReport = false;
  const requests = [];
  const meta = http.createServer(async (req, res) => {
    requests.push([req.method, req.url]);
    if (req.url === '/healthz') return res.writeHead(200).end();
    if (req.method === 'POST' && req.url === '/api/v1/intake/unknown-asins') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      sawReport = JSON.parse(Buffer.concat(chunks)).asins?.join(',') === asin;
      return res.writeHead(sawReport ? 404 : 400, {'content-type': 'application/json'}).end('{}');
    }
    // A match search finds no work, so the match dialog offers Add it.
    if (req.method === 'GET' && req.url.startsWith('/api/v1/works/match')) {
      return res.writeHead(200, {'content-type': 'application/json'}).end('{"results":[]}');
    }
    res.writeHead(404, {'content-type': 'application/json'}).end('{}');
  });
  let child, exited, context;
  try {
    const service = await listen(meta);
    const reserve = http.createServer();
    const origin = await listen(reserve);
    await new Promise((resolve) => reserve.close(resolve));
    await mkdir(data);
    await mkdir(library);
    if (folders) {
      // Keep the original tree, cover and opening tracks. One encoded second
      // supplies every extra part without copying its audio or running ffmpeg again.
      await cp(path.join(CACHE, 'library'), library, {recursive: true, mode: fsc.COPYFILE_FICLONE});
      const clip = path.join(dir, 'part.m4a');
      if (!silence(clip, 1, {}, ['-c:a', 'aac'])) throw new Error('could not encode the folder fixture');
      for (let n = 1; n <= FOLDER_CAP + 1; n++) {
        await link(clip, path.join(library, carol, `Part ${String(n).padStart(5, '0')}.m4a`));
      }
    } else {
      await cp(path.join(CACHE, 'library', carol), path.join(library, bookPath), {recursive: true});
    }
    if (background) {
      for (const book of ['Jack London/The Scarlet Plague', 'Sun Tzu/The Art of War', 'Lewis Carroll/Through the Looking-Glass']) {
        await cp(path.join(CACHE, 'library', book), path.join(library, book), {recursive: true});
      }
    }
    await writeFile(path.join(data, 'config.yaml'), [
      'bind: ' + JSON.stringify(new URL(origin).host),
      'tls: {mode: "off"}', 'update_check: false', 'name: Hearthside',
      'metadata:', '  base_url: ' + JSON.stringify(service),
      'libraries:', folders ? '  - name: Books' : '  - name: Archive', '    root: ' + JSON.stringify(library),
    ].join('\n') + '\n');
    child = spawn(process.env.SERVER_BIN, ['--data', data], {stdio: ['ignore', 'pipe', 'pipe']});
    exited = once(child, 'close');
    let password, log = '';
    const read = (buf) => {
      log = (log + buf).slice(-20000);
      password ||= /Admin password\s*:\s*(\S+)/.exec(log)?.[1];
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    for (const until = Date.now() + 30000; ; await sleep(200)) {
      if (password && await fetch(origin + '/healthz').then((r) => r.ok, () => false)) break;
      if (child.exitCode !== null || Date.now() > until) throw new Error('private capture server did not start');
    }
    const api = apiClient(origin);
    const {token} = await api(null, 'POST', '/auth/login', {username: 'admin', password});
    await api(token, 'PUT', '/admin/setup', {finished: true, dismissed: true});
    await waitForScans(api, token);
    const [archive] = (await api(token, 'GET', '/admin/libraries')).libraries;
    context = await browser.newContext(DESKTOP_CONTEXT);
    await showDockerPaths(context, [[library, folders ? '/library' : '/archive'], [data, '/data']]);
    const page = await context.newPage();
    await page.goto(origin + '/admin/');
    await submitSignIn(page, password);
    await page.locator('h1.display').first().waitFor();

    if (folders) {
      await page.goto(`${origin}/admin/library/folders?library=${archive.id}&folder=${encodeURIComponent(carol)}`);
      const files = page.getByRole('region', {name: 'Audio files in this folder'});
      const cap = FOLDER_CAP.toLocaleString('en');
      await files.getByText(new RegExp(`${cap} files · [^·]+ · \\d`)).waitFor();
      await files.getByText(`Totals cover the first ${cap} items in this folder.`).waitFor();
      await files.getByText('Showing the first 500 audio files.').waitFor();
      await page.getByAltText('A Christmas Carol', {exact: true}).evaluate((img) => img.decode());
      await shoot(page, 'admin/folders.png');
    }

    if (report) {
      const book = (await api(token, 'GET', '/admin/books?limit=20')).books.find((b) => b.path === bookPath);
      if (!book) throw new Error('A Christmas Carol was not indexed');
      await api(token, 'PATCH', `/admin/libraries/${archive.id}/book${pathQuery(book.path)}`,
        {set: {asin, isbn}});
      await api(token, 'PATCH', '/admin/settings', {metadata: {report_unknown: true}});
      // Wait for the declined report and the scheduler's next daily tick, so
      // Settings shows the attempt and its retry rather than a pending run.
      const settled = (status) => sawReport && status?.state === 'not_offered' &&
        Math.abs(Date.parse(status.next_run_at) - Date.parse(status.last_run_at) - 24 * HOUR) <= HOUR + 1000;
      for (const until = Date.now() + 15000; ; await sleep(200)) {
        const status = (await api(token, 'GET', '/admin/settings')).metadata.report_status;
        if (settled(status)) break;
        if (Date.now() > until) throw new Error(`the metadata fixture saw ${JSON.stringify(requests)}, report status ${JSON.stringify(status)}`);
      }
      // Upcoming releases' Check now, asked through its route (the button's toast
      // would cover the card): the row then shows that check's last-check line.
      const upcoming = async () => (await api(token, 'GET', '/admin/settings')).metadata.upcoming_status;
      const before = (await upcoming())?.last_run_at;
      await api(token, 'POST', '/admin/upcoming/check');
      for (const until = Date.now() + 60000; ; await sleep(500)) {
        const status = await upcoming();
        if (status?.last_run_at && status.last_run_at !== before) {
          // A failed check would show its error in red instead of the last-check line.
          if (status.last_success_at !== status.last_run_at) {
            throw new Error(`the upcoming releases check failed: ${JSON.stringify(status)}`);
          }
          break;
        }
        if (Date.now() > until) throw new Error(`the upcoming releases check did not run: ${JSON.stringify(status)}`);
      }
      // Match new books when they are added, on as on a new install (this
      // config.yaml has no auto_match, so it reads off). Switched on after the
      // scan, it starts at the last book, so no automatic run follows.
      await api(token, 'PATCH', '/admin/settings', {metadata: {auto_match: true}});
      await page.setViewportSize({width: 1440, height: 1260});
      await page.goto(origin + '/admin/server?topic=metadata');
      await page.getByRole('switch', {name: 'Match new books when they are added', checked: true}).waitFor();
      await page.getByText('No automatic run yet.').waitFor();
      await page.getByTestId('upcoming-run').filter({hasText: /^Last checked/}).waitFor();
      await page.getByRole('button', {name: 'Check now', exact: true}).waitFor();
      await page.getByTestId('report-run').filter({hasText: /tried again about a week after that attempt/}).waitFor();
      await page.getByText(/Responding.*ms/).waitFor();
      const settings = page.getByTestId('report-run').locator('xpath=ancestor::section[1]');
      const settingsBox = await settings.boundingBox();
      await shoot(page, 'admin/settings-metadata.png', {
        clip: {x: 0, y: 0, width: page.viewportSize().width, height: settingsBox.y + settingsBox.height + 16},
      });
      // Off again, so the background capture's seeded books start no automatic run.
      await api(token, 'PATCH', '/admin/settings', {metadata: {auto_match: false}});
      if (wanted('admin/health-unknown-asin.png')) {
        const issues = await api(token, 'GET', '/admin/books?issue=unknown_asin');
        if (!issues.books.some((b) => b.path === bookPath && b.isbn === isbn && b.asin === asin)) {
          throw new Error('the Health example does not have both book identifiers');
        }
        await page.goto(origin + '/admin/health/issues?issue=unknown_asin');
        const row = page.getByRole('listitem').filter({hasText: bookPath});
        await row.getByText(new RegExp(asin)).waitFor();
        await page.locator('#issue-heading').evaluate((el) => el.scrollIntoView({block: 'start'}));
        await page.mouse.wheel(0, -24);
        await shoot(page, 'admin/health-unknown-asin.png');
      }
      if (wanted('admin/health-unknown-asin-other.png')) {
        // The same book with an ASIN that is not a B0 one, held unknown as the
        // report holds one (its row first, then the edit, which the list reads).
        sqliteAt(path.join(data, 'audiosilo.db'))(`INSERT OR REPLACE INTO unknown_asin_reports(asin, checked_at, unknown)
          VALUES (${sqlQuote(otherASIN)}, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 1);`);
        await api(token, 'PATCH', `/admin/libraries/${archive.id}/book${pathQuery(bookPath)}`, {set: {asin: otherASIN}});
        await page.goto(origin + '/admin/health/issues?issue=unknown_asin');
        const row = page.getByRole('listitem').filter({hasText: bookPath});
        await row.getByText(new RegExp(otherASIN)).waitFor();
        await row.getByRole('link', {name: /^Add .+ to the community database/}).waitFor();
        await page.mouse.move(0, 0);
        // A narrow margin: the list's footer line sits just under the row.
        await shoot(page, 'admin/health-unknown-asin-other.png', {clip: around([await row.boundingBox()], 6)});
      }
    }
    if (states) await captureStates(browser, {api, token, origin, password, page, archive, library, data});
    if (background) {
      // The real PATCH waits for up to 20 seconds. Seed library index rows
      // directly, as the listening-history fixture does, so this capture need
      // not generate and probe tens of thousands of separate audio files.
      sqliteAt(path.join(data, 'audiosilo.db'))(`
        WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n + 1 FROM seq WHERE n < 250000)
        INSERT INTO books(library_id, rel_path, path_key, indexed_at, title, author)
        SELECT ${archive.id}, 'Recordings/Lecture ' || n, 'Recordings/Lecture ' || n,
          strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Lecture ' || n, 'University Archive' FROM seq;`);
      await page.setViewportSize({width: 1120, height: 560});
      await page.goto(origin + '/admin/library/libraries');
      await page.getByRole('button', {name: 'Actions for Archive'}).click();
      await page.getByRole('menuitem', {name: 'Edit library...'}).click();
      const dialog = page.getByRole('dialog', {name: 'Edit Archive'});
      await dialog.getByLabel('Book details come from', {exact: true}).selectOption('path');
      const [saved] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith('/admin/libraries/' + archive.id) &&
          res.request().method() === 'PATCH', {timeout: 60000}),
        dialog.getByRole('button', {name: 'Save changes'}).click(),
      ]);
      const result = await saved.json();
      if (!result.resolving) throw new Error('the library did not report a background update: ' + JSON.stringify(result));
      await page.getByText(/Its books are switching to the new source in the background/).waitFor({timeout: 35000});
      await shoot(page, 'admin/library-source-background.png');
    }
  } finally {
    try {
      if (context) {
        for (const page of context.pages()) await page.waitForLoadState('networkidle', {timeout: 3000}).catch(() => {});
        await context.unrouteAll({behavior: 'wait'});
        await context.close();
      }
    } finally {
      if (child && child.exitCode === null) {
        child.kill('SIGTERM');
        await exited;
      }
      meta.closeAllConnections();
      if (meta.listening) await new Promise((resolve) => meta.close(resolve));
      await rm(dir, {recursive: true, force: true});
    }
  }
}

// The console states of a fresh server (STATE_SHOTS), on the private server
// capturePrivateLibrary started.
async function captureStates(browser, {api, token, origin, password, page, archive, library, data}) {
  if (wanted('admin/book-match-add-it.png')) {
    // A book with only an ISBN, which the community database doesn't know: the
    // match dialog finds nothing and offers Add it, which carries the ISBN.
    // (Its folder name already gives the ISBN; the report's shots set an ASIN.)
    const at = `/admin/libraries/${archive.id}/book${pathQuery(bookPath)}`;
    await api(token, 'PATCH', at, {set: {isbn}}).catch(() => {});
    await api(token, 'PATCH', at, {revert: ['asin']}).catch(() => {});
    const {book} = await api(token, 'GET', at);
    if (book?.asin || book?.isbn !== isbn) throw new Error(`the dialog's book has ${JSON.stringify([book?.asin, book?.isbn])}`);
    await page.goto(`${origin}/admin/library/book?library=${archive.id}&path=${encodeURIComponent(bookPath)}&match=1`);
    const dialog = page.getByRole('dialog', {name: 'Match with community metadata'});
    await dialog.getByText('This book is not in the community database yet. It still plays as normal.').waitFor({timeout: 20000});
    await dialog.getByRole('link', {name: /^Add .+ to the community database/}).waitFor();
    // The dialog focuses its close button on opening: no focus ring in the shot.
    await page.evaluate(() => document.activeElement?.blur());
    await page.mouse.move(0, 0);
    await sleep(600);
    await shoot(page, 'admin/book-match-add-it.png', {clip: around([await dialog.boundingBox()], 0)});
    await page.keyboard.press('Escape');
  }

  if (wanted('setup/account-printed.png')) {
    // The admin still signs in with the password the server printed, so the
    // account step asks for a new one. The flow is reopened at its first step.
    await page.goto(`${origin}/admin/setup?step=account`);
    await page.getByRole('heading', {level: 1, name: 'Your account', exact: true}).waitFor({timeout: 20000});
    await page.getByText('Your password came from the server log', {exact: true}).waitFor();
    await page.mouse.move(0, 0);
    await sleep(600);
    await shoot(page, 'setup/account-printed.png');
  }

  // The invite notices for an https link. The server answers on plain http at
  // a loopback address, so the invite's link and the server's certificate mode
  // are the ones a server reached at that address would answer.
  const invite = async (name, link, selfSigned, file) => {
    if (!wanted(file)) return;
    const created = '**/api/v1/admin/users/*/authcode';
    const settings = '**/api/v1/admin/settings';
    await page.route(created, async (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      const res = await r.fetch();
      const body = await res.json();
      const url = new URL(body.invite_url);
      body.invite_url = link + url.pathname + url.search + url.hash;
      body.external_https = false;
      await r.fulfill({response: res, json: body});
    });
    if (selfSigned) {
      await page.route(settings, async (r) => {
        if (r.request().method() !== 'GET') return r.fallback();
        const res = await r.fetch();
        const body = await res.json();
        body.network = {...body.network, tls_mode: 'selfsigned'};
        await r.fulfill({response: res, json: body});
      });
    }
    try {
      await page.goto(origin + '/admin/people');
      await page.locator('h1.display').first().waitFor();
      await page.getByRole('button', {name: 'Invite someone', exact: true}).first().click({timeout: 8000});
      await page.getByLabel('Their name', {exact: true}).fill(name);
      await page.getByRole('button', {name: 'Create invite', exact: true}).click();
      const dialog = page.getByRole('dialog', {name: `Invite ready for ${name}`});
      await dialog.waitFor({timeout: 15000});
      await dialog.getByText('Their browser will warn about the certificate', {exact: true}).waitFor();
      await page.mouse.move(0, 0);
      await sleep(800);
      // From Share down to the invite link, the dialog's width. Under two
      // notices the link is below the dialog's fold: scrolled into view, Share
      // is cut by the dialog's scrolling body, so the shot starts under it.
      const linkField = dialog.locator('#invite-link');
      await linkField.scrollIntoViewIfNeeded();
      await sleep(300);
      const box = await dialog.boundingBox();
      const bodyTop = await linkField.evaluate((el) => {
        for (let n = el.parentElement; n; n = n.parentElement) {
          if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n.getBoundingClientRect().top;
        }
        return 0;
      });
      const share = await dialog.getByRole('button', {name: 'Share', exact: true}).boundingBox();
      const top = share.y - 20 >= bodyTop ? share.y - 20 : share.y + share.height + 4;
      const link = await linkField.boundingBox();
      await shoot(page, file, {clip: {x: box.x, y: top, width: box.width, height: link.y + link.height + 20 - top}});
      await page.keyboard.press('Escape');
      await sleep(400);
    } finally {
      await page.unroute(created);
      if (selfSigned) await page.unroute(settings);
    }
  };
  await invite('Uncle Ray', 'https://audiobooks.example.org:8443', true, 'admin/invite-certificate-selfsigned.png');
  await invite('Aunt Mae', 'https://192.168.1.20:8443', false, 'admin/invite-certificate-address.png');

  if (wanted('admin/settings-marketplace-offer.png')) {
    // A browser in Britain, on a server whose marketplace was never chosen:
    // Settings offers the United Kingdom store.
    const context = await browser.newContext({...DESKTOP_CONTEXT, locale: 'en-GB', timezoneId: 'Europe/London'});
    try {
      await showDockerPaths(context, [[library, '/archive'], [data, '/data']]);
      const p = await context.newPage();
      await p.goto(origin + '/admin/');
      await submitSignIn(p, password);
      await p.locator('h1.display').first().waitFor();
      await p.goto(origin + '/admin/server?topic=metadata');
      const card = p.getByRole('region', {name: 'Matching', exact: true});
      await card.getByText(/^No marketplace chosen yet\. Nearest to you:/).waitFor({timeout: 15000});
      await card.scrollIntoViewIfNeeded();
      await p.mouse.move(0, 0);
      await sleep(600);
      await shoot(p, 'admin/settings-marketplace-offer.png', {clip: around([await card.boundingBox()])});
    } finally {
      await context.close();
    }
  }
}
