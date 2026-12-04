// The public demo cannot report unknown ASINs or hold a folder past the
// console's listing limits. Use the same binary in a fresh data directory with
// a reachable loopback metadata service whose intake is closed. The private
// database also keeps the large-library and 10,000-file fixtures out of other shots.
import {spawn} from 'node:child_process';
import {constants as fsc} from 'node:fs';
import {cp, link, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {once} from 'node:events';
import {
  CACHE, DESKTOP_CONTEXT, HOUR, apiClient, pathQuery, shoot, showDockerPaths, silence, sleep, sqliteAt, submitSignIn, waitForScans, wanted,
} from './lib.mjs';

const carol = 'Charles Dickens/A Christmas Carol';
const bookPath = `${carol} (ISBN 9780141324524)`;
const asin = 'B00C14ROL1';
const isbn = '9780141324524';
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
  const report = wanted('admin/settings-metadata.png', 'admin/health-unknown-asin.png');
  const background = wanted('admin/library-source-background.png');
  if (report || background) await capturePrivateLibrary(browser, {report, background});
}

async function capturePrivateLibrary(browser, {folders, report, background}) {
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
    }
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
