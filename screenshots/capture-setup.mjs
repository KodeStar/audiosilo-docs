// Captures the first-run setup screenshots: the --setup page (the account, then
// its hand-over to the console) and every step of the admin console's "Set up
// your server" flow, then the Overview's "Finish setting up" card. Requires the
// --setup server run.sh starts (a fresh data dir, no admin yet) and env:
//   SETUP_URL    that server's one-time wizard URL (http://127.0.0.1:<port>/setup#token=...)
//   SETUP_BOOKS  optional: where to build the books folder the flow adds
//                (default .cache/setup/Audiobooks; rebuilt on every run)
//   SETUP_HOST   optional: the name the browser uses for the server (default
//                audiosilo.local, mapped to 127.0.0.1 inside the browser only),
//                so the address step treats it as a home-network address and
//                offers it as the home address, as it would on a real LAN
//
// The books folder is four tiny books of generated silence (ffmpeg on PATH) laid
// out as Author / Series / N - Title, whose tags are poor or missing (a generic
// "Track 01" title, an author written surname first, no tags at all), so the
// naming step shows the two sources disagreeing and suggests the folders. The
// flow is driven through its real UI with the exact English labels of the
// server's admin-ui/src/i18n/locales/en.json (setup.*): a renamed button there
// needs the same rename here. Every step is continued except the Bridge step
// (no Bridge, so Skip), which leaves the Overview card one step to list; the
// phone step comes last and ends the flow with Finish setup. The browser
// says it is in Britain (locale en-GB), so the metadata step preselects the
// United Kingdom marketplace the way a real admin's browser would. Run once
// per fresh --setup server: the account it makes closes the wizard.
//
// Two permission shots make the books folder unreadable (chmod 0) for a moment
// and restore its mode afterwards: setup/folder-unreadable.png (step 2's Check
// folder) and admin/library-offline.png (the library's card after a rescan,
// shot here because this capture owns that books folder).
import {chmod, mkdir, rm, stat} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {
  CACHE, DESKTOP_CONTEXT, around, fitViewportToPage, shoot, showDockerPaths, silence, sleep, step, submitSignIn, wanted,
} from './lib.mjs';
import {SHOTS as MANIFEST} from './manifest.mjs';

const SETUP_URL = process.env.SETUP_URL || '';
const BOOKS = path.resolve(process.env.SETUP_BOOKS || path.join(CACHE, 'setup', 'Audiobooks'));
const HOST = process.env.SETUP_HOST || 'audiosilo.local';
// The flow shows this machine's folders as a Docker install has them (lib.mjs
// showDockerPaths): the books at /library, the data folder at /data.
const SHOWN_BOOKS = '/library';
const SHOWN = [
  [BOOKS, SHOWN_BOOKS],
  [path.join(CACHE, 'setup-data'), '/data'],
  ...(process.env.WEB_DIR ? [[path.resolve(process.env.WEB_DIR), '/app/web']] : []),
  [CACHE, '/srv'],
];
const PASSWORD = 'hearthside-setup';
if (!wanted(...MANIFEST.filter((s) => s.capture === 'setup').map((s) => s.file))) {
  console.log('capture-setup: no setup shots wanted, skipped.');
  process.exit(0);
}
if (!SETUP_URL) {
  console.error('capture-setup: SETUP_URL is required (run.sh starts the --setup server)');
  process.exit(1);
}

// The wizard's URL with the browser's name for the server.
const wizard = new URL(SETUP_URL);
wizard.hostname = HOST;

// ── The books folder ────────────────────────────────────────────────────────
// Each book: its folder under BOOKS and the tags its two files carry.
const FIXTURE = [
  // Tagged well, apart from the series the folders know.
  {dir: ['Arthur Conan Doyle', 'Sherlock Holmes', '1 - A Study in Scarlet'],
    tags: {album: 'A Study in Scarlet', artist: 'Arthur Conan Doyle', composer: 'David Clarke'}},
  // Tagged another way: the album as a shop sells it, the author surname first.
  {dir: ['Arthur Conan Doyle', 'Sherlock Holmes', '2 - The Sign of the Four'],
    tags: {album: 'The Sign of Four (Unabridged)', artist: 'Doyle, Arthur Conan', composer: 'David Clarke'}},
  // Only a generic track title.
  {dir: ['L. Frank Baum', 'Oz', '1 - The Wonderful Wizard of Oz'], tags: {title: 'Track 01'}},
  // No tags at all.
  {dir: ['Jane Austen', 'Pride and Prejudice'], tags: {}},
];
await step('build the setup books folder', async () => {
  await rm(BOOKS, {recursive: true, force: true});
  let ok = true;
  for (const b of FIXTURE) {
    const folder = path.join(BOOKS, ...b.dir);
    await mkdir(folder, {recursive: true});
    for (const n of [1, 2]) ok = silence(path.join(folder, `0${n}.mp3`), 4, b.tags) && ok;
  }
  if (!ok) throw new Error('ffmpeg missing or failed: the folder and naming steps will find nothing');
  console.log(`  ✓ books folder (${FIXTURE.length} books) at ${BOOKS}`);
});

// ── Capture ────────────────────────────────────────────────────────────────
const browser = await chromium.launch({args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`]});
// en-GB: the metadata step's marketplace is preselected from the browser's language.
const ctx = await browser.newContext({...DESKTOP_CONTEXT, locale: 'en-GB'});
await showDockerPaths(ctx, SHOWN, [['"os":"darwin"', '"os":"linux"'], ['"arch":"arm64"', '"arch":"amd64"']], {[HOST]: '127.0.0.1'});
const page = await ctx.newPage();

// Makes the viewport as tall as the page (between min and max) for one shot.
const tall = async (file, min = 900, max = 2400) => {
  await fitViewportToPage(page, min, max, 600);
  await shoot(page, file);
  await page.setViewportSize(DESKTOP_CONTEXT.viewport);
};
const heading = (name) => page.getByRole('heading', {level: 1, name, exact: true});
const button = (name) => page.getByRole('button', {name, exact: true});
// The owner line of a refused folder's notice ("The folder belongs to 0:0.").
const OWNER_LINE = /The folder belongs to \d+:\d+/;
// Only the books created by this capture lose access. Restore their original
// permissions even when the browser cannot capture the notice.
const withUnreadableBooks = async (capture) => {
  const mode = (await stat(BOOKS)).mode & 0o7777;
  try {
    await chmod(BOOKS, 0);
    await capture();
  } finally {
    await chmod(BOOKS, mode);
  }
};
// Leaves the current step with `action` (Continue, Skip, ...) and waits for the next one.
const leave = async (action, nextTitle) => {
  await button(action).click();
  await heading(nextTitle).waitFor({timeout: 30000});
  await page.mouse.move(0, 0);
  await sleep(800);
};

await step('the --setup page', async () => {
  await page.goto(wizard.href, {waitUntil: 'networkidle', timeout: 45000});
  await page.locator('#setup-form').waitFor({timeout: 15000});
  await sleep(800);
  await shoot(page, 'server/setup-wizard.png');
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#setup-submit').click();
  await page.locator('#setup-done').waitFor({state: 'visible', timeout: 15000});
  await sleep(600);
  await shoot(page, 'server/setup-wizard-done.png');
});

// The flow from here on: each step needs the one before it.
await step('the console flow', async () => {
  await page.getByRole('link', {name: 'Open admin console', exact: true}).click();
  await submitSignIn(page, PASSWORD);
  // The console sends a server that hasn't finished setting up to the flow.
  await heading('Your account').waitFor({timeout: 20000});

  // 1. Your account: the --setup admin chose their password, so a new one is
  // optional; Continue with nothing changed keeps both.
  await page.getByLabel('Username', {exact: true}).waitFor({timeout: 10000});
  await page.mouse.move(0, 0);
  await sleep(600);
  await shoot(page, 'setup/account.png');
  await leave('Continue', 'Where are your books?');

  // 2. Books folder: typed, checked, named.
  await page.getByLabel('Books folder', {exact: true}).fill(SHOWN_BOOKS);
  if (wanted('setup/folder-unreadable.png')) {
    await step('check an unreadable books folder', () => withUnreadableBooks(async () => {
      await button('Check folder').click();
      await page.getByText(OWNER_LINE).waitFor();
      await shoot(page, 'setup/folder-unreadable.png');
    }));
  }
  await button('Check folder').click();
  await page.getByText(/^Found \d+ audio files$/).waitFor({timeout: 30000});
  await page.getByLabel('Library name', {exact: true}).fill('Audiobooks');
  await page.mouse.move(0, 0);
  await sleep(600);
  await shoot(page, 'setup/folder.png');
  await leave('Continue', 'How are your books named?');

  // 3. Naming: the samples side by side, the folders suggested.
  await page.getByRole('list', {name: 'Sample books'}).waitFor({timeout: 30000});
  await sleep(600);
  await tall('setup/naming.png');
  await leave('Continue', 'Community metadata');

  // 4. Metadata (the marketplace preselected from en-GB, matching on add on as
  // on a new install), then the library is added and its first scan starts.
  await page.getByRole('switch', {name: 'Match new books when they are added', checked: true}).waitFor();
  await shoot(page, 'setup/metadata.png');
  await leave('Continue', 'How will people reach the server?');

  // 5. Addresses: the scan bar above the step, once the scan has finished.
  await page.getByText(/^\d+ books ready$/).waitFor({timeout: 60000});
  // ... and the "Added Audiobooks" toast has gone.
  await page.getByText('Added Audiobooks', {exact: true}).waitFor({state: 'hidden', timeout: 20000}).catch(() => {});
  await sleep(600);
  await tall('setup/reach.png');
  await leave('Continue', 'Coming from Audiobookshelf?');

  // 6. Audiobookshelf: the import inline (its empty Connect form, on now the scan
  // has finished) and, below it, the not-matched notice once the issues load.
  // Matching on add is on (step 4), so while its batch waits out the scan's
  // quiet minute or runs the notice says Matching new books...; once it has run,
  // any books still not matched get the Match automatically offer. No
  // Audiobookshelf is needed; Continue records the step done.
  await page.getByLabel('Audiobookshelf address').waitFor({timeout: 15000});
  await page.getByText('Matching new books...', {exact: true})
    .or(page.getByRole('link', {name: 'Match automatically'}))
    .first().waitFor({timeout: 15000}).catch(() => {});
  await sleep(600);
  await tall('setup/abs.png');
  await leave('Continue', 'Backups and updates');

  // 7. Backups and updates.
  await shoot(page, 'setup/backups.png');
  await leave('Continue', 'Add a Bridge');

  // 8. Bridge: none paired, so Skip.
  await tall('setup/bridge.png');
  await leave('Skip', 'Connect a phone');

  // 9. Phone, the last step: the pairing QR code drawn, then Finish setup.
  await page.getByRole('img', {name: 'Pairing QR code for your phone'}).waitFor({timeout: 20000});
  await sleep(600);
  await tall('setup/phone.png');
  await button('Finish setup').click();

  // The Overview card lists the skipped Bridge step.
  const card = page.locator('[aria-labelledby="finish-setup-heading"]');
  await card.waitFor({timeout: 20000});
  await card.getByRole('link', {name: 'Add a Bridge'}).waitFor({timeout: 10000});
  await sleep(1500); // the toast fades, the covers load
  await shoot(page, 'setup/finish-card.png', {clip: around([await card.boundingBox()])});
});

if (wanted('admin/library-offline.png')) {
  await step('offline library card', () => withUnreadableBooks(async () => {
    await page.goto(`${wizard.origin}/admin/library/libraries`);
    const library = page.getByRole('listitem', {name: 'Audiobooks', exact: true});
    await library.getByRole('button', {name: /^(Rescan|Retry)$/}).click();
    await library.getByText(OWNER_LINE).waitFor({timeout: 30000});
    await library.getByRole('button', {name: 'Retry', exact: true}).waitFor();
    await shoot(page, 'admin/library-offline.png', {clip: around([await library.boundingBox()])});
  }));
}

await ctx.close();
await browser.close();
console.log('capture-setup: done.');
