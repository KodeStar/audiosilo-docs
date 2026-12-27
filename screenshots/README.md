# Documentation screenshots

Every image the docs embed lives in `../static/img/screenshots/` and is listed
in [`manifest.mjs`](manifest.mjs) - that file is the single source of truth.
Doc pages may only reference images that appear in the manifest, and the
pipeline guarantees every manifest entry exists (a real capture, or a styled
placeholder so the site build never breaks).

## Regenerate everything

```sh
cd screenshots
npm install && npx playwright install chromium   # first time only
./run.sh
```

`run.sh` builds the sibling `audiosilo-server`, seeds a small public-domain
LibriVox library (cached in `.cache/library`; `MAX_FILES=3` chapter files per
book keeps it ~100 MB; A Christmas Carol also gets Project Gutenberg's
public-domain EPUB beside its audio, fetched once into `.cache`, for the reader
shots, and The Call of the Wild its EPUB and a read-along map for the read-along
shots; a second LibriVox recording of Alice waits in `.cache/recordings` for the
other-recordings shots, which copy it into the library and remove it again), starts a demo-mode server on `:8790` serving the
frontend's web export (plus a `--setup` instance on `:8791` for the first-run
setup shots), builds the `audiosilo-meta` data artifact (composed with
`audiosilo-meta-community`) + site and starts a `metaserve` on `:8795` for the
meta-site shots, then runs the Playwright captures and backfills placeholders.
`SKIP_META=1` skips the meta stack (for a web/admin-only run).
The header of `run.sh` lists all of its knobs (which checkouts to use, skipping
the admin captures, ports and the rest).
`SHOTS_ONLY=<prefix>` writes only the screenshots whose path starts with it
(e.g. `SHOTS_ONLY=admin/`), so adding a few shots doesn't re-encode every
other committed PNG. It takes a comma-separated list too
(`SHOTS_ONLY=admin/activity,admin/people.png`). A failed step is logged and
skipped, and the run backfills a placeholder; `SHOTS_STRICT=1` on a capture
script makes a failed step exit non-zero instead (`run.sh` leaves it unset).

`run.sh` builds the server's admin console (`admin-ui`) first, because its
output is embedded in the binary, never committed. `capture-admin.mjs` signs in
through the console's own login form and drives it with role/label selectors
that use the exact English labels from the server's
`admin-ui/src/i18n/locales/en.json`, so a renamed button or field there needs
the same rename in the script (a failed step is logged and its shot falls back
to the previous image or a placeholder).

## Device shots

`watch/*.png` (`capture: 'device'` in the manifest) show the Apple Watch app and
the iPhone's native side of it, which the web pipeline can't reach. `run.sh`
never captures them: they're taken by hand from the simulators with
`xcrun simctl io <udid> screenshot`, on a scratch server with sample books,
following the frontend's `CONVENTIONS.md` ("Apple Watch app", the DEBUG launch
variables). `simctl` can't tap, so a screen past the watch's home needs
`idb ui tap`. The `watch/phone-*.png` shots are cropped to the card, the section and the sheet
(`sips -c <height> <width> --cropOffset <y> 0`). Then run the pipeline's pass by
hand: `pngquant --quality=65-90 --strip --skip-if-larger --force --output f.png f.png`.
No private data in them: a scratch server's name and sample books only. A
placeholder fills in for a missing one, as for any other shot, and
only `placeholders.mjs --force device` overwrites them (restore from git).

For the 2.6.0 watch refresh, keep the simulator model, display scale and system
text size consistent across the series, and record those settings with the
capture evidence. Check the home screen on both a 40 mm and a standard-size
watch: keep the clock clear, include the **On this watch** link and put an
actual ready local book behind it. Capture Continue listening and the local
book list as separate states. Keep phone card and watch account shots on the
same sample account; use two distinct sample addresses for same-name servers.
Simulator captures document layout, not phone-off or interruption behavior.

`wear/*.png` show the Wear OS app and the Android phone's side of it, also by
hand: the watch from a Wear OS emulator (`adb -s <wear> exec-out screencap -p`,
following the frontend's `CONVENTIONS.md`, "Wear OS app", for the debug
sign-in), the phone from an Android phone paired with it (`adb -s <phone> exec-out
screencap -p`), cropped and passed through `pngquant` as above. Use a scratch
server and sample books, never a debug or test application id, and keep the
status bar out of the phone crops. The emulator captures a round watch as a square
with black corners. They show layout only: nothing in them was run on a real watch.

`koreader/*.png` show KOReader 2026.07.1 on an Android emulator (AVD Pixel 9 Pro,
the workspace's `koreader-spike` set-up), signed in to a scratch server reached
from the emulator at `10.0.2.2` through its away address, with the account's
username and a token made on the E-readers card. Take them with `adb -s
emulator-5554 exec-out screencap -p`, crop off the status bar and everything below
the menu or dialog (`sips -c <height> 1280 --cropOffset 158 0`), scale to 640px
wide (`sips --resampleWidth 640`) and pass them through `pngquant` as above.
`custom.css` caps them at 360px on the KOReader page by their alt text, which
starts with "KOReader". The token in `login.png` is the scratch server's, gone
with it.

A shot taken in both themes has two files, ending in `-dark` and `-light`. The page
embeds both, marked for the theme each one is for (`custom.css`, and
[the authoring rule](../docs-developers/contributing/documentation.md#screenshots)).

The `phone-` filename prefix caps a shot at 320px (`custom.css`). Watch shots are
capped by page, not by name, since most are under Docusaurus's 10 KB limit and
inlined as data URIs with no filename to match. A `phone-` shot on a watch page
would be inlined too, so the Wear OS page links its phone shots with `pathname://`,
which keeps the filename.

No shot shows this machine's folders. `capture-admin.mjs` and
`capture-setup.mjs` route every `/api/` answer through `showDockerPaths` in
`lib.mjs`, which swaps the capture paths for the ones a Docker install has:
the seeded books at `/library`, the Inbox at `/inbox`, podcasts at
`/podcasts`, the data folder at `/data`, the web player at `/app/web` (from
`WEB_DIR`, which `run.sh` passes) and anything else under `.cache` at `/srv`.
It also reports the host as `linux/amd64`. A folder the scripts type, or the
console sends, in its shown spelling goes to the server as the real path, so
the folder pickers and checks still work. A new capture path needs a pair in
that script's `SHOWN` list.

The first-run setup shots (`server/setup-wizard*.png` and `setup/*.png`, plus
`admin/library-offline.png`, which needs the setup's own books folder made
unreadable for a moment) come from `capture-setup.mjs`, which `run.sh` runs after `capture-admin.mjs`
against the `--setup` instance (a fresh data dir, no admin yet, started only
when a setup shot is wanted). It creates the admin on the `--setup` page, then
runs the console's eight steps through their real UI and ends on the Overview's
**Finish setting up** card; its header comment has the details (the generated
books folder, `SETUP_BOOKS`, `SETUP_HOST`). It needs **ffmpeg** on PATH, and on
a macOS host the folder step shows no mounted-folder suggestions (they are read
on Linux only).

Because a fresh server sends its admin to that flow on the first console visit
of every browser session, `capture-admin.mjs` marks the demo server (and the
mirror-mode one) set up (`PUT /admin/setup`, finished and dismissed) before it
opens a browser, so its shots never land on the flow and the Overview shows no
setup card. Only a 404 (a server from before the flow) is let pass there; any
other failure stops the run. `run.sh` waits for the `--setup` instance to answer
`/healthz` before it reads the setup link from its log.

Two admin shots depend on the server's community metadata lookup, which the
demo server leaves at its default (`https://meta.audiosilo.app`, so it needs
the network): `admin/book-match.png` shows the match dialog's candidates, and
`admin/series.png` shows series gaps only for books the live catalogue
matches. Offline, the match shot captures the dialog's "isn't answering"
message instead and the series cards show no gaps.

`web-player/author.png` and `admin/books-author.png` show a person's portrait and
description. The seeded books have no ASIN, so the server can't link their authors
to community people. `withPerson` in `lib.mjs` writes one person's rows into the
capture database for the shot and removes them again. The person comes from
`fixtures/people.json`: the catalogue's CC0 description and its fanart.tv portrait
URLs. The text never needs the network. The server fetches the portrait from
fanart.tv, so offline the shot has the monogram instead.

`admin/system-mirror.png` shows Health > System on a server in metadata
**mirror mode**, which keeps a local copy of the community metadata (about
1.8 GB, downloaded from GitHub). The run never downloads one: right after it
builds the meta artifact (section 4 of `run.sh`, so not with `SKIP_META=1`), it
starts a third server on `:8792` (`SHOTS_MIRROR_PORT`) in `.cache/mirror-data`
in mirror mode, with no library and the update check off, and seeds its
`meta-mirror/` folder with that artifact (a hard link where it can, else a
copy) and a `state.json` saying it was downloaded and checked just now (after
the artifact's build time, as a real copy is), so the copy opens at start and
its next check is a week away. That server's HTTPS goes to a proxy on a closed
port, so it can never download a real copy. Should it refuse the seeded copy
(its log says "the local copy can't be used"), `run.sh` stops it and skips the
shot when it sees that by the time the server is healthy; the copy opens in the
background, so `capture-admin.mjs` also stops at once when the copy is in any
state but opening or ready, and turns that server's metadata off. Otherwise it waits for
the copy to open, signs in there and clips the
shot to the Community metadata row and the copy's panel. The server isn't
started when `SHOTS_ONLY` leaves the shot out; without the meta stack the step
is skipped and the shot keeps its previous image (or a placeholder).
The copy must be one the server can read: its artifact schema can be no newer than
the `query.MaxSchemaVersion` of the `audiosilo-meta` version the server pins (the
`github.com/kodestar/audiosilo-meta` line in the server's `go.mod`), else Health
shows it as **Needs attention** and `capture-admin.mjs` stops the shot. When
audiosilo-meta has moved to a newer schema, set `MIRROR_META` to a checkout of a
commit the server reads (the pinned commit, or the last one whose
`internal/build` `SchemaVersion` matches): `run.sh` then builds the mirror's copy from it
into `.cache/mirror-meta.sqlite`, and `META` still serves the meta site shots. A
shared clone is enough, for example, from the docs root (`screenshots/.cache` is ignored)
`git clone -s -n <your audiosilo-meta clone> screenshots/.cache/meta-src && git -C screenshots/.cache/meta-src checkout <commit>`,
then `MIRROR_META=screenshots/.cache/meta-src screenshots/run.sh` (a relative path is read from where `run.sh` is started).
Server 2.7.0 pins audiosilo-meta v0.27.0 (schema 14), so for its shots the current
audiosilo-meta checkout works and `MIRROR_META` can stay unset. (Before that pin, the wave 4
shots used `bf903ab513`, the last schema 11 commit.)

The Health shots (`admin/health-*.png`) need issues to show, and the seeded
library has almost none. After the other admin shots, `capture-admin.mjs`
builds a small **Inbox** library under `.cache/inbox` (`INBOX_DIR` overrides)
with one of each issue - two copies of a seeded book, an empty file, a damaged
m4b, a folder of two hour-long books, a long book without chapters and an ALAC
file (the generated audio is silence, made with **ffmpeg**) - and adds it
through the API with a daily schedule and skip rules. The taller
`admin/library-edit.png` includes the explanation under **Book details come from**.
The Inbox is added after the main Books screens so they keep showing only the seeded library.
A read that runs out of time needs a slow disk, so for `admin/health-issues.png` the
script stores the empty file's problem (SQLite) as the scanner stores a timed-out
read (`probe_failed` with ffprobe's "timed out after 30s" message), opens that row's
**Details** and puts the stored problem back after the shot.

Two book-page shots stage what a scratch server can't produce. For
`admin/book-dormant-renames.png` the script writes two `chapter_overrides` rows
(SQLite) for A Christmas Carol, a few seconds past where its second and third
chapters start, so no chapter starts there, as renames made before a re-encode
moved the chapter marks would be; the rows are deleted right after the shot. For
`admin/book-still-reading.png` the book's Re-read runs for real, and its answer
reaches the console as a slow share's `202 {"still_reading": true}` (a
Playwright route), since the seeded library is read in milliseconds.

`admin/shares.png` is taken once the Inbox exists. It writes, with SQLite, the
rules an older server allowed: a former grant (**Library: Fiction**, described
"Whole library", no grant mark, sharing Jack London), which the console lists as
**Folder share (Fiction)**, and an extra Inbox folder (Folk Tales) on the Books
grant. Both are deleted right after the shot. `admin/overview.png` answers
`/api/v1/addresses` in the browser with a public and a home address, so the
Server card shows both lines without changing the server's settings (the
invite shots keep the capture's own address).

`library-report.mjs` starts the same `SERVER_BIN` with a private data directory
for the metadata, large-library and Folders shots. For `admin/folders.png` it
copies the seeded library and adds more than 10,000 one-second parts (hard
links to one encoded clip) to **A Christmas Carol**, so the page shows both
its listing limits: totals over the first 10,000 items and the first 500 files.
Its loopback metadata service answers the lookup for the archive's copy of **A Christmas Carol** with 404 and
also returns 404 when the server reports that ASIN. The book has an ISBN set
through the admin API. The fixture waits for the declined report (`not_offered`)
and the scheduler's next daily tick, then asks for an upcoming releases check
(`POST /admin/upcoming/check`, as **Check now** does, without its toast) and waits
for it to run. `admin/settings-metadata.png` shows the service responding,
Upcoming's **Check now** with that check's last-check line, and the notice that the
server tries the report again in about a week.

`admin/health-unknown-asin.png` shows its entry under **ASIN not in the community
database**. `admin/health-unknown-asin-other.png` is the same row after the
script stores an ASIN that is not a B0 one (`0141324523`) as held unknown in
`unknown_asin_reports` and sets it through the admin API.

The same private server also gives a few console states. Its
metadata service answers `works/match` with no results, so the match dialog on
the book, with its ASIN reverted to leave only the ISBN, offers **Add it**
(`admin/book-match-add-it.png`). Its admin still has the password the log
printed, so the reopened account step (`/admin/setup?step=account`) shows that
notice (`setup/account-printed.png`). Its marketplace was never chosen, so a
second browser context in `en-GB` and `Europe/London` sees the Matching card's
offer (`admin/settings-marketplace-offer.png`). The two invite certificate shots
(`admin/invite-certificate-selfsigned.png`, `admin/invite-certificate-address.png`)
rewrite the new invite's answer: its link at `https://audiobooks.example.org:8443`
with the settings' HTTPS mode answered as `selfsigned`, then at
`https://192.168.1.20:8443`, since the server itself answers plain HTTP at a
loopback address.

For `admin/library-source-background.png` the script seeds a large
library index with SQLite, changes its metadata source in the console and waits
for the real background update confirmation. The private server and its files
are removed after the captures.

The Backups and Notifications shots (`admin/settings-backups.png`,
`admin/backup-restore.png`, `admin/settings-notifications.png`,
`admin/bell.png`) need state too. `capture-admin.mjs` makes a manual backup and
sets the schedule to two minutes ahead, so a scheduled backup is made while the
other shots run, then puts the schedule back to `daily:03:00` before the System
and Backups shots. The restore dialog is captured with the word typed but never
confirmed. It adds two notification destinations: a webhook to a small receiver
the script runs on `127.0.0.1` (it checks the `X-AudioSilo-Signature` of every
request and fails the "webhook deliveries" step if one doesn't verify), and an
ntfy topic at a TEST-NET address (`192.0.2.20`, never assigned), whose
deliveries time out so the list shows a failure. No message reaches anything
outside this machine.

The Activity shots (`admin/activity*.png`, `admin/devices.png`,
`admin/person-listening.png`) need real listening sessions, and the server
only derives those from progress saves as they happen: a device's listened time
is its position advance, capped by the server's clock between two saves, so it
can't be faked faster than real time. `capture-admin.mjs` therefore signs three
listeners in with a password (maya, theo and nora, each naming a different app
build in `X-AudioSilo-Client`; nora's is the AudioSilo Apple Watch app, so Live now
and Sessions read her session as **Watch download · AAC**), saves each one's progress twice 15 s apart
before the first shot (so the overview and the people cards show them live),
and keeps saving every 15 s in the background. Theo's device fetches a
`?transcode=1` stream first (so his session counts as transcoded) and has an
unused personal API key; maya also plays a seventh book through a personal API
key of hers labelled "Living room speaker", with no `X-AudioSilo-Client` (so
`admin/activity-apps.png` and Live now show a **Personal API key** row); maya
adds two household members through the player's API
(`POST /me/household/members` as maya, after the listening is set up and only when
those two shots are wanted: ivy, a kid on "Ivy's books", one of maya's collections,
and dan, a grown-up on everything), which `admin/people.png` shows as maya's
household and `admin/person-member.png` as ivy's Access tab (without the household
both keep their previous images); nora stops 3 minutes before the Activity shots (past the 150 s a session reads as playing), so Live now
shows her as paused. The Activity screens are captured last, once
`LISTEN_MINUTES` (default 8) have passed since the listeners started, so the
charts and totals have twenty-odd minutes of listening to show rather than a
sliver. That
wait is most of an admin run's length; a smaller value is fine for checking the
script.

The upcoming releases shots (`web-player/home-upcoming.png`,
`web-player/upcoming.png`, `web-player/phone-upcoming.png`,
`web-player/upcoming-calendar.png`) need what the
server's daily upcoming releases job found, and the seeded books carry no ASIN.
`capture-web.mjs`'s upcoming pass, after the other player shots, gives The
Adventures of Sherlock Holmes the same US ASIN the admin series shot uses,
then requests **Check now** through `POST /admin/upcoming/check`. The pass waits
up to three minutes for `GET /me/upcoming` to return a new `generated_at` from
a successful check with items. It captures the demo listener's Home rail and
Upcoming page when there are items, then reverts the ASIN. The covers are the
items' real community covers, which the server fetches from their hosts. A demo
account can't make a calendar link, so the calendar shot signs the admin in to the
player in a fresh browser, presses **Get calendar link** on the Upcoming page and
shoots the card; it then turns the link off and signs that session out again, so
neither outlives the shot (nor shows in the admin Devices shot). The items are real: the
Sherlock Holmes books the seed lacks, from the live catalogue (so it needs the
network), all "Missing from your series" with the "New" badge; the seeded
series have no preorder or recent release. For `admin/person-devices.png`, Theo
has his own calendar link, a named phone and a Home Assistant API key.

The Bridge shots (`admin/settings-bridge.png`, `admin/bridge-pair.png`,
`admin/bridge-setup.png`, `admin/settings-bridge-paired.png`, `admin/bridge-jobs-cancelled.png`) need a server built
with the Bridge (its
`GET /server` lists a `bridge` capability; an older build fails the step and the
shots keep their previous images). The Bridge itself is a separate program, so a
stand-in plays its part through the server's own Bridge routes: Settings > Bridge
is shot unpaired, then **Connect a bridge** is pressed and the dialog shot with its
fresh code, which the stand-in reads from the dialog's environment-variable block
and exchanges (`POST /bridge/pair`, naming itself `AudioSilo Bridge/0.2.0 (linux)`).
It sends a heartbeat that offers `bridge.verify`, `sidecars.generate`,
`sidecars.contribute` and `meta.correct`, reports the
seeded library mapped and writable at its own root path (the default mapping), any
other library (the Inbox) mapped but read-only, a page address on a private LAN
address, and the `estimates.sidecars` figures of a Bridge whose claude agent is
signed in on a subscription and can contribute; the admin queues a `bridge.verify` for
the seeded library through the API, and the stand-in claims it and reports it
`done` with the sizes the server gave for the sample book. When the server's first
reply `accepts` a `setup` block (Bridge Phase 2b), the heartbeat also carries a
setup checklist. The clipped Setup card shows two of four required steps done,
the agent credential kept to the Bridge's group, and a GitHub sign-in waiting
to refresh. The paired page shows the same hand-off after the budget has been
reviewed and GitHub has refreshed the sign-in. For the Jobs detail, the stand-in
claims a second Verify and reports its progress. The admin requests a cancellation,
then the stand-in reports a failure. The server records the job as Cancelled and
keeps the last step. For a cancellation of the server's own, the Contributions module
is turned on, the admin queues a share (`sidecars.contribute`) for The Scarlet Plague
and the stand-in claims it and reports it running; the module is turned off, so the
stand-in's next report is asked to stop with the server's reason, and its failure ends
the job as Cancelled with that reason. The script filters Jobs to Cancelled before
capturing the card.
Then the Contributions
module is turned on (`PATCH /admin/settings`; the modules shot before shows it
off), which the generate dialog's contribute switch and the story step's
contributing job need. A shot that fails here still lets the module be turned on.
Nothing is written into a library. It runs after the audit log shot, so the
Bridge's audit entries stay out of it.

The generate shots (`admin/book-generate.png`, `admin/generate-dialog.png`) come
straight after, from the same stand-in (its heartbeat sent again so it is online):
the first book's page,
its Community metadata card clipped with **Generate characters and recaps**, then
the confirmation the button opens, once its estimate has loaded. The dialog is
closed, never submitted, so nothing is queued. They need community metadata on (the
default) and a first book the community has no characters and recaps for (a seeded
LibriVox book has no ASIN or ISBN, so it never matches); otherwise the step fails
and the shots keep their previous images.

The Characters and recaps shots (`admin/book-story.png`,
`admin/book-story-recaps.png`, Bridge Phase 1e) follow, on **The Call of the
Wild**, whose `.audiosilo/` folder `run.sh` seeds with characters and recaps
(below), so its Characters and recaps card shows them as **Generated on this
server**. First the admin queues a `sidecars.generate` job for the book that
contributes (the stand-in can, and the Contributions module is on), and the
stand-in claims it. For `admin/generate-waiting-sharing.png` it first reports
a `share_unconfirmed` pause with a retry time, while the seeded files remain in
the book folder. It resumes the job and reports it `done`
with a result naming a community issue for each part, as a Bridge that filed them
would, so the card also shows **Contributed, waiting for review**. Nothing is
written into the library: the files are `run.sh`'s. The card is shot clipped on
the Characters tab (12 characters, so **Show all** shows), then on the Recaps tab
with **Through chapter 1** opened, each in a viewport as tall as the page.

The chapter detection shots use the Inbox's **A Long Lecture**. The stand-in's
heartbeat offers `chapters.detect` with the Inbox mapped and writable.
`admin/book-detect-chapters.png` shows the action before the job is queued.
The script confirms it from Health (`admin/detect-chapters-dialog.png`), then
the stand-in claims the job and reports it running. The Health row
(`admin/health-detect-chapters.png`) and the book's Chapters card
(`admin/book-chapters-working.png`) show the same job. Since the fixture's
audio is silence, the stand-in writes a fixed six-chapter
`chapters.json` (and the `bridge.json` beside it) into the book's `.audiosilo/`
folder under the Inbox (`.cache/inbox`, rebuilt every run), asks for the attachments
rescan and reports the job done. The book's Chapters card is then shot clipped,
with the found chapters in use (`admin/book-chapters-generated.png`).

The chapter editor shot (`admin/book-chapters-edit.png`) opens the Inbox's
Apple Lossless **Folk Tales**. Four real streams of the long lecture occupy
the server's transcode slots. **Play 5 s** in the editor then receives the
busy response. The shot shows the waiting preview and its pause control.
Two ordinary sessions each hold two streams at different start times. The script
closes the streams, signs out the extra session and discards the chapter edit.

The console's LibriVox shot (`admin/librivox.png`) comes after the read-along
step, from the same stand-in, its heartbeat sent again with `librivox.fetch` among
its kinds so the Bridge's features list `librivox`. It searches the live community
metadata (the demo server's default lookup, so it needs the network) for The Wind
in the Willows and opens its recordings in Library > LibriVox.

The player's shot (`web-player/find-librivox.png`) uses an isolated browser
context. The admin searches the live catalogue for The Wind in the Willows.
Playwright adds the Bridge capability to the server response and an existing job
to each of the work’s first two recordings. The first job reports four of
twelve sections downloaded. The second job read answers 403, so the player offers
**Add** again. The capture waits for both actions on their respective rows.

The invite on a phone (`server/phone-connect-invite.png`) opens the connect page
shot's invite link again in an iPhone context (the page decides by the user agent).
Redeeming spends no use, so the same code works twice.

The generated description shots (`admin/book-description.png`,
`web-player/book-about-generated.png`, Bridge Phase 1c) need a book with a
`description.json`. Before the servers start, on every run, `run.sh` writes the
files a generate run leaves into **The Call of the Wild**'s `.audiosilo/` folder:
the fixtures `fixtures/call-of-the-wild.{description,characters,recaps}.json`
(own-words `model.Description`, `model.Characters` and `model.Recaps`; the
description spoiler-free) and the `bridge.json` a generate job writes, dated two
days ago. No other shot shows that book's About, Community card or tabs, and its
files carry no description of their own. The console shot is taken before the stand-in
Bridge is paired, so its card shows only the Description part; the web shot is the
desktop About card on the book's page, reached through Library > Books.

The support shots come after those (`admin/support-card.png`,
`admin/account-menu.png`, `admin/update-notice.png`). The overview's support
card only shows once the server's first account is 30 days old, so the
"support card" step backdates every non-demo account by 40 days in the capture
database (**sqlite3**, like the web player's seeded year) and runs after every
other console shot, so none of them shows the card. The capture server is a
local build, which never has an update to offer, so the update notice is its
own `GET /admin/system` answer shown as a Docker server one release behind
would see it (a Playwright route), with the real latest release: the server's
own update check, or, when GitHub refused that (60 unauthenticated requests an
hour), asked again from the script with `GITHUB_TOKEN` when it is set
(`GITHUB_TOKEN=$(gh auth token)`).

The locked player shots (`web-player/phone-player-locked-{dark,light}.png`) come from one
fresh phone browser per theme. Each presses the player's padlock, then a locked skip button,
so the message shows. `LOCKED_SHOTS` in `capture-web.mjs` names them.

The read-along shots (`web-player/player-text.png`,
`web-player/reader-readalong.png`, `web-player/phone-player-text-chip.png`,
`web-player/phone-player-text.png`, Bridge Phase 3c-2) need a book the server serves a `ready` read-along map for. No Bridge runs:
`run.sh` (section 2e) puts Project Gutenberg's EPUB of **The Call of the Wild**
(ebook #215, fetched once into `.cache`) beside its audio, and `seed-readalong.mjs`
writes `fixtures/call-of-the-wild.readalong.json` (the map a real Bridge made in the
3c-1 verification run, from the same recording and EPUB) into its `.audiosilo/`
folder, cut to the `MAX_FILES` audio files seeded (its header has the rules). No
audio is added and nothing large is committed (the map is 166 KB of JSON). The
map fits one exact EPUB (sha256 `e50ec086...`, the map's `ebook.sha256`): when
Gutenberg has rebuilt #215, or it can't be fetched, `run.sh` stops at once if a
manifest shot marked `readalong: true` is wanted (`seed-readalong.mjs`'s header says
why), else carries on. To mend it, make the map again with a Bridge from the new
EPUB, or put the old EPUB back in `.cache`. The
captures run after every other web profile, since playing the book makes it the
demo user's latest; `READALONG_SHOTS` in `capture-web.mjs` says what each one does.

The read-along from the narration shots (Bridge Phase 3d:
`web-player/book-read-narration.png`, `web-player/reader-narration.png`,
`web-player/readalong-narration-dialog.png`, `admin/book-readalong-narration.png`,
`admin/book-hero-narration.png`) need an ebook a Bridge wrote from a narration.
`fixtures/gift-of-the-magi.readalong.epub` is a real one (14 KB, sha256 `4ce45fbf...`,
written by Bridge 4843882 from LibriVox's The Gift of the Magi, archive.org
`giftofmagi`). `run.sh` (section 2g) seeds that recording into `.cache/narration`, never
the library, when a manifest shot marked `narration: true` is wanted. Each pass copies
it into the library and scans, then removes it and scans again (`withNarrationBook` in
`lib.mjs`), so no other shot shows it; the EPUB goes into its `.audiosilo/` folder as
`readalong.epub` only for the shots that show it. The server shows such an ebook only
to a player at 2.8.0 or later, so until a release makes the export 2.8.0, the web pass
sends the player's `X-AudioSilo-Client` as 2.8.0 (a Playwright route,
`asNarrationPlayer`; the player's service worker leaves API calls to the network). The
player's dialog is a throwaway admin's (deleted afterwards with its audit and event
rows), its Bridge and read-along estimate stood in for by routes. The console's step
uses the stand-in Bridge: the library's Read-along from the narration switch on, a
heartbeat with `readalong_narration`, and `PUT /bridge/transcripts` holding the book's
transcript for 20 days; all three go back afterwards.

The web player's browse shots need state the seeded library doesn't carry.
Before warming the demo session, `capture-web.mjs` signs in as the admin
(`run.sh` passes `ADMIN_PASSWORD`), sets **series overrides** on four seeded
books - Sherlock Holmes 3 and 5 (so the series page shows the missing numbers
as gaps) and Alice 1 and 2 - and signs that session out again so it never shows
in the admin Devices shot. These are ordinary admin metadata edits, so they
also appear in the admin Books, Series and Audit log shots of the same run.
After warming, it gives the demo user an **Up next** queue of three books and a
**"Victorian evenings"** collection through the API, using the token the web
player keeps in `localStorage`. Every desktop capture context starts with the Up
next drawer closed (an init script writes `audiosilo.upNext`), so only
`web-player/up-next.png` shows it. The series, Up next and collection shots need a server with
the `browse_people`, `queue` and `collections` capabilities.

The book page and Journal shots need the listener's own records. Each entry of
`capture-web.mjs`'s `WARM` table names a seeded book and the state it gets after the
warm-up, through the API (a server with the `annotations` capability; the step fails
loudly without it): a saved place, a finish and a rating, bookmarks, notes, listening
history, and a sleep-timer drift-off, timed so the Journal's Diary pairs the
bookmark with its span by the frontend's `matchDrifts` rule. History spans are posted
with their own times (`POST /libraries/{id}/history`); bookmarks can't be backdated,
so the drift-off span ends just before the run. The captures open those books by
title (the finished one) or as the most recent Continue listening card (the last
entry, the one with the place).

`web-player/book-bookmarks.png` and `book-bookmarks-pin.png` use an isolated
copy of the warmed session. The capture seeds a **Fell asleep** entry in the
player's bookmark outbox and holds its POST offline. The Bookmarks tab shows the
waiting entry and Delete. On the Chapters tab the capture checks the pin's
position against the bookmark before capturing the timeline.

`bookmark-editor.png` and `book-details.png` use View book details in the full
player to keep the book loaded. The editor closes with Cancel.
Before the Details shot the book is downloaded here unless it already is,
so the tab says Plays from this device.

`book-details-large-text.png` uses the same downloaded book in an 800 px wide
window. The capture doubles Chromium's default font size while the page is open
and waits for the playback controls to move below the book. The file details
then appear below each filename. The same font setting shows the calendar card on
**You > Stats** in `listening-calendar-large-text.png`.

`library.png` opens **Library > Books** in a tab of its own, since the Library tab
of the browsing session can still have a book page open.

The You shots (`web-player/you-stats.png`, `year.png`, `phone-you-stats.png`,
`phone-settings.png`) and Home's This week need a year of listening, and the server
only derives listening sessions from progress saves as they happen. So after the
warm-up, `capture-web.mjs` writes a year of sessions for the demo user straight into
the capture server's throwaway database (`.cache/data/audiosilo.db`, through the
**sqlite3** CLI, marked `token_id = -1`): most days, evening and morning-commute hours,
a running streak over the last ten days, spread over the seeded books. It removes them
again at the end of the web captures, so the admin Activity shots only show the
listeners they provision. It is seeded, so a re-run draws the same charts. Without
sqlite3 the step fails and those shots show only the warm-up's minute of listening.
Every capture context reduces motion, so the Year in listening story stays on its first
card. The desktop You shot picks Stats in the sub-nav first: the Journal shot (opened
from the profile menu) leaves the Me tab on its Journal section.

The household shots (`web-player/profiles.png`, `household.png`, `household-device.png`,
`household-member.png`, `household-add-kid.png`, `household-add-grownup.png`,
`phone-household.png`, `home-house.png`, `book-in-the-house.png`, `kids.png`,
`phone-kids.png`, `player-cast.png`) need people rather than the demo user: a demo
account can't share what it listens to or add household members, and the people on a
device, their PINs and kids mode live in that browser's `localStorage`. So
`capture-web.mjs` provisions three accounts through the admin API (`ADMIN_PASSWORD`):
**ellen** (the viewer and an ordinary owner, with a place in A Christmas Carol),
**jamie** and **rosa** (who share; their listening comes from progress saves as the
apps make them, two 15 s apart, and jamie keeps saving every 15 s, so the house shows
jamie listening now and rosa paused once the server reads rosa's last save as a minute
old; rosa is saved again if more than 5 minutes passed before Home is shot). Then, as
Ellen, through the player's own API (`addHousehold` in `lib.mjs`, which `capture-admin.mjs`
uses for maya's household too), it makes a "Leo's stories" collection (Alice,
Looking-Glass, A Christmas Carol) and **Leo**, a kid on "Only collections I share" with
that collection, only when a shot that shows Leo is wanted (the collection also for the
add-a-kid shot). **Ruth**, a grown-up on "Everything I can listen to", is added with the
add dialog when `household-add-grownup.png` is wanted, else through the API when
`household.png` is.

Then it drives the UI as a family would, in a fresh browser: Ellen signs in by
password, the Household page renames ellen to Ellen, "Sign in someone who already has an account"
signs Jamie in as a person of their own, Ellen switches back, gives Jamie a PIN, signs
Leo in with "Sign in on this device" on Leo's member card (Leo joins the device in kids
mode, as a kid's account does; the toast that says so is dismissed) and turns sharing
on. The On this device shot is taken at 1440x1000 with Leo's card at the top, and the
member card shot clips Leo's card (marked On this device, with this browser as This
device). The add-a-grown-up shot adds Ruth with Kids account off and waits for the
code's countdown; it runs before the Household page shot, which opens the same storage
in a light context (the app's own theme pick set to light), 1440 wide and as tall as
Your household and what follows, scrolled to Your household with Leo's and Ruth's
cards (without both cards it keeps its previous image). The add-a-kid shot types Mia
and picks "Create Mia's books" (then Cancel: nothing is saved). Leo's shots choose Leo
on "Who's listening?" (a reload asks, with two or more people) and load a story, paused; the
phone shots reuse that browser's storage. Every household context runs in a
fixed-offset time zone where it is 8 pm, after Leo's 7:30 pm bedtime, so the kids
bedtime card reads the same on every run.

If setting the household up fails part-way, its shots are skipped and keep their
previous images. The accounts are deleted again at the end (deleting Ellen deletes
Ellen's members too), even when a step failed part-way, and their sign-ins are taken out of the
server's event feed and Ellen's member writes out of the audit log (sqlite3), so the
admin console's shots never show them (the Audit log keeps the admin's create and
delete entries). Accounts left over from a run that was killed are deleted before
provisioning: the owners (their members go with them) and any member whose owner isn't
one of them. A run that only wants `player-cast.png` (`SHOTS_ONLY`) provisions Ellen
alone.

**The self-service rate limit.** The server allows ten account mutations from
one address, and its counter resets after fifteen quiet minutes. A full capture
uses ten. Ellen’s household uses four for Leo, his session, Ruth and her pairing
code. The proxy and password shots use three for Nora’s password change, her child
and that child’s session. The admin shots use three for Maya’s two household members and
Theo’s API key. Reading the Account page, signing in another device and making a
calendar link use none of this counter. Each `run.sh` starts a fresh server.

The Cast button only shows on an https page in a Chromium browser, and for a server
reached at a loopback address it is only dimmed and explains why it can't cast (its
name is then "Cast, not available for this book"); the capture server is plain http on
`127.0.0.1`. For `web-player/player-cast.png` the script starts a local https proxy in
front of it with a throwaway self-signed certificate (**openssl**, into
`.cache/tls-audiosilo.shots.test`, reused while under a day old), on a free port, and opens it as `audiosilo.shots.test` in a separate
Chromium that resolves that name to `127.0.0.1` and accepts the certificate. Ellen
signs in there, her book is loaded and paused, and the shot is clipped to the full
player's transport and action row. Nothing leaves the machine except the Cast sender
script the button loads from `www.gstatic.com` (offline, the button still shows).

The podcast shots (`web-player/library-shows.png`, `podcast-show.png`,
`home-new-episodes.png`, `episode-fetching.png`, `phone-podcast-show.png`) need a
podcast library, which only a Bridge writes, and the demo account sees only the demo
library. No Bridge runs: `run.sh` (section 2c) has `seed-podcasts.mjs` write what a
Bridge leaves in a podcast library root into `.cache/podcasts`, rebuilt every run from
`fixtures/podcasts.json` (three made-up shows in own words: The Lantern Archive, a
serial with a trailer and S1 E1-E4; Field Notes at Dawn, a daily show of eight
episodes; The Slow Kitchen, weekly): per show a `feed.json` (v1) dated back from the
run, so the newest episodes are always within Home's 14 days, a `cover.jpg` (an ffmpeg
gradient with the name) and a short silent mp3 per episode, its fetch pin (generation
1, sha256, bytes, duration) read from that file. The serial's newest episode and the
daily show's have no file and no pin, so they are not on the server. Before the
household, `capture-web.mjs` turns the Podcasts module on (`PATCH /admin/settings`), adds
the folder as a `podcasts` library through the admin API, waits for its scan and, as the
admin, follows the two shows marked `follow` by path (a follow by path needs only the
module, not a Bridge), every call naming a 2.2.0 player in `X-AudioSilo-Client` (older
players never see a podcast library). The admin then signs in to a fresh browser by
password: Home scrolled to New episodes, Library > Shows chosen in the library picker,
The Lantern Archive's page (a read-only Following badge: the Follow button needs an
online Bridge), the same page at phone width, and, at phone width, Play on the daily
show's newest episode. The page receives a 503 `podcast_fetching` for the stream
probe and a fetching status with bytes received. After the progress shot, the next
status read reports the server's `too_large` failure, so the player offers **Try again**.
For `downloads.png` the browser downloads The Art of War, then starts offline
downloads for two absent episodes. One server fetch stays active and the other
fails, so **Retry** and the completed book’s on-device size appear together.

`downloads-automatic-{dark,light}.png` and `settings-downloads-{dark,light}.png` come from
one fresh browser per theme. It turns automatic downloads on, keeps the latest 3 episodes
and waits for them to download.

At the end the library is deleted, the module turned off, the player session signed out and
this pass's audit log and event feed rows deleted (sqlite3), so neither the connect shots nor the
admin console's show any of it.

The Add shows shots (`web-player/find-shows-search.png`, `find-shows-address.png`,
`find-shows-import.png`, `phone-find-shows.png`) run before the Downloads shot, each in a
browser context of its own (the same signed-in storage). Every way in ends in a follow,
which needs an online Bridge, and a search would reach Apple, so those contexts stand in
for the server with Playwright routes (`routeFindShows` in `capture-web.mjs`): `/server`
says `podcasts`, `podcast_discovery`, `podcast_opml` and `podcast_request_dismiss`; the
directory's providers, search and artwork answer from `fixtures/podcasts.json`'s
`directory` (made-up shows, one of them the seeded The Slow Kitchen; `seed-podcasts.mjs`
draws their artwork into `.cache/podcast-directory`, beside the podcast root, so the scan
never sees it); a follow by address answers 200 following for a seeded show's feed and 202
with a new request for any other, named by the `title` the follow sent; `/me/podcasts` is
the real answer with the pass's made-up follow requests (one added by address and still
being added, and one failed request named from a directory result, so it shows its name
and Dismiss); and the OPML import answers one first wave (two following, five being
added, a duplicate, an invalid entry, one passed over because its follow failed within
the hour (`recently_failed`, naming that failed request, so it shows that request's
reason) and three waiting) while its five requests stay open, so the page holds on its "Waiting for the shows being added" line. The import and podcast
show shots grow the viewport to the end of the list (`fitViewportTo` in `lib.mjs`), and
the search shots wait for the directory artwork to load (`imagesLoaded`). For
`web-player/find-shows-last-results.png` the search answers one result once and
`discovery_timeout` (504) after that; the page's clock is moved on past the results'
15 minutes and the context goes offline and back online, so the player asks again and
keeps the result with its last-results line, the error and **Search again**. Nothing is
followed on the server and no request leaves the machine.

The connect and account shots run in fresh browser contexts. The served player
finds its own server and shows the App Store, Google Play and APK links.
`connect-ready.png` signs in by password. For `connect-headers.png`, the browser
receives the 404 a static web host returns for the server probe. Its local storage
holds a saved set for the HTTPS address typed into the form.
`connect-wrong-api.png` opens the served player through the local TLS proxy from the
Cast capture, and the browser receives an HTML 404 page for `/api/v1/server` only.

A temporary listener takes `phone-book-finish-pending.png` and the two invite shots.
For the pending finish, the player is told the server has `progress_edit` but not
`listening_sync`, so Mark as finished waits for its `PATCH`. The real reply is held
until the notice is in the shot. The invite shots redeem a real two-use invite
through the same TLS proxy, in fresh contexts, and drop the successful exchange
reply. For `connect-invite-used.png` the same device retries after the server's
one-minute window, which costs the run a minute. For `connect-invite-maybe-used.png` the browser first answers the exchange
with an older server's 400, so the player resends without `device_id`. The
listener, its invite and sessions are removed after the capture.

The account shots use the local TLS proxy from the Cast capture. A temporary
listener saves a sample header through the account card. A second password sign-in
lets the password-change confirmation count one signed-out device.
The proxy turns away authenticated API requests with its own 401 for the narrow
sign-in banner and the child’s prompt. The child signs in on this device through
the adult’s Household page. The listener, household member and sessions are removed
after the capture.

`SERVER_BIN=<file>` runs a server binary built elsewhere instead of building one
into the `SERVER` checkout (pair it with `SKIP_ADMIN=1` unless that binary
embeds a built admin console), which is how a docs worktree captures an unmerged
server branch without writing into it:

```sh
(cd ../../audiosilo-server-wt && go build -o /tmp/shots/audiosilo ./cmd/audiosilo)
SERVER_BIN=/tmp/shots/audiosilo FRONTEND=../../audiosilo-frontend-wt \
  SKIP_ADMIN=1 SKIP_META=1 SHOTS_ONLY=web-player/ ./run.sh
```

`WEB_DIR=<dir>` uses a web export built elsewhere instead of `FRONTEND/dist`.
`run.sh` builds `FRONTEND/dist` when it is missing, but stops when a given
`WEB_DIR` holds no `index.html`.

`SHOTS_PORT`, `SHOTS_SETUP_PORT` and `SHOTS_META_PORT` move the three servers
off 8790 / 8791 / 8795 when a run in another checkout (a worktree, say) already
holds them. Two runs in the same checkout can't overlap whatever the ports: they
share `.cache/` (the server data dir is wiped at start, and the admin password is
read from `.cache/server.log`).

Every capture is optimized in place with **pngquant** (`brew install pngquant`)
- a lossy-palette pass that shrinks the retina PNGs ~60% with no perceptible
loss, so the committed image is the optimized one. It's optional: if pngquant
isn't on `PATH` the shots are just left raw (with a one-time warning).

Prereqs: Go 1.26+, Node 24 (also builds the server's admin console), ffmpeg/ffprobe, openssl (the Cast shot's certificate), sqlite3 (the seeded year of
listening), pngquant (optional; for image
optimization), and a web export at `FRONTEND/dist` (the sibling
`../../audiosilo-frontend` by default; `audiosilo-server/scripts/build-web.sh`
builds one, and `run.sh` triggers it automatically when it is missing - an existing
export is used as it is, so rebuild it after changing the frontend).

### Staging the web-player shots

Each `web-player/` entry's `hint` in `manifest.mjs` says what state its shot shows.
The player shots are staged **paused**, so they are still frames: the full player,
the phone sheets, the end credits (opened early from the player's menu) and the
docked bar just after a next-chapter jump, while the Undo chip shows (it is undone
straight after). On a desktop every shot after `web-player/home.png` (which shows
the book playing) has the docked bar paused, in a `SHOTS_ONLY` run too: the Home
and pause steps always run, so a partial run stages its shots as a full one does.

## Adding a screenshot

1. Add an entry to `manifest.mjs` (file path, title, hint, capture group).
2. Teach the matching `capture-*.mjs` script to take it (or leave it to the
   placeholder generator if it can't be automated yet).
3. Reference it from the doc page as `![alt](/img/screenshots/<file>)`.
4. Run `./run.sh` (or at minimum `node placeholders.mjs`) so the file exists -
   the Docusaurus build fails on missing images by design.

## The Bridge's page

The `bridge/` shots (`sign-in.png`, `status-unpaired.png`, `status-paired.png`,
`libraries.png`, `jobs-asr-turn-wait.png`, `accounts.png`, `settings-agent.png`) come from `capture-bridge.mjs`, which `run.sh`
runs after the setup captures when the `BRIDGE` checkout (default the sibling
`audiosilo-bridge`) is there; without it, or with
`SKIP_BRIDGE=1`, the shots keep their previous images. `run.sh` syncs the
Bridge's page into that checkout (`scripts/build-web.sh --sync-only`, built and
gitignored there), builds the binary into `.cache/audiosilo-bridge` stamped with
`BRIDGE_VERSION` (default the checkout's `git describe`; a release run sets the
release's, such as `BRIDGE_VERSION=0.3.0`), and starts it on `:8793`
(`SHOTS_BRIDGE_PORT`) with a fresh data dir, a `HOME` of its own and only the
system's `PATH`, as a fresh container has: this machine's `gh` sign-in and
speech-recognition tools stay out of the shots. It reads the one-time password
from the Bridge's log.

The script signs in through the page, takes a pairing code from the demo
server's admin API (`POST /admin/bridge/pair`, which replaces the stand-in
Bridge `capture-admin.mjs` paired) and pairs through the page's own form. The
Bridge then finds the server's libraries at the server's paths, since it runs on
the same machine. The page's `/api/status`, `/api/libraries` and `/api/engine`
answers are rewritten on the way into the browser (a Playwright route) so the
shots show what a reader's container would: the library folders as
`/library` (as in the compose examples) and `/inbox` rather than this machine's `.cache` paths, the server
as `http://audiosilo:8080` (the address the shot's Pair form shows too), and
whisper.cpp on the CPU for speech recognition, which a Linux image picks where
a Mac picks mlx-whisper. At the end
it unpairs on both sides.

For **Libraries**, the script presses **Check now** and stages the next
`GET /api/libraries` response for one library using the slow-mount fixture from
the Bridge's `LibrariesTab.test.tsx`. The library id, name and mount path come
from the paired Bridge. The fixture sets the failed five-second check and its
time, which the page renders as **Waiting for the folder** and **Last check**.

For **Jobs**, the script stages the `GET /api/jobs` response with one running
`sidecars.generate` job on A Christmas Carol. Its progress carries the
`asr_turn_wait` code and the Bridge's English for it. No speech recognition runs.

For **Accounts** and **Settings > Agent**, `run.sh` starts a separate Bridge
with its own data and home folders. Those two manifest entries have
`endpoint: true`. The other Bridge captures run in the standard configuration.
The endpoint Bridge starts with the configured address, model and an empty
staging folder. It reports the stopped endpoint
runner. The script sets a sample Endpoint API key in the Bridge's vault so
both tabs show **Replace** and **Remove**.

The Audible shots (`bridge/audible-sign-in.png`, `bridge/accounts-audible.png`,
`admin/audible-accounts-card.png`, `admin/audible-titles.png`, Bridge Phase 4a, and
4b's `admin/audible-backup-settings.png` (the Account settings dialog since 4c), `admin/audible-backup-all.png`,
`admin/audible-backup-all-skipped.png` and
`admin/audible-destination.png`)
come from the same script, so they are `capture: 'bridge'` in the manifest even
when they show the console. When one of them (the manifest's `audible: true`) is
wanted and the checkout has `cmd/audiblefake`, `run.sh` builds the Bridge with
`-tags embedui,audiblefake` (a development build; release images never carry the
tag), builds and starts the Audible fake on `:8794` (`SHOTS_AUDIBLE_PORT`) and
points the Bridge at it (`AUDIOSILO_BRIDGE_AUDIBLE_FAKE_URL`), with this machine's
ffmpeg (`AUDIOSILO_BRIDGE_TOOLS_FFMPEG_PATH`: its bare `PATH` has none, and the
backup decrypts with it). The script makes an **Audiobooks** library in `.cache/audible-library`
(three short silent books, needing **ffmpeg**, shaped like three of the fake's
30 made-up titles; one given its title's ASIN with an admin edit), signs in to
Audible on the Accounts tab (the fake's sign-in address is followed here and its
landing page pasted back with `www.amazon.com` as the host, as a US sign-in shows
it; the Bridge reads only the code), maps the account to that library, turns the
server's `audible` module on and asks Check now, waits for the Bridge's poll to
finish (one match by ASIN, two by title), and shoots the Bridge's card. Then (4b)
it marks one title Not this book and backs up another for real through the
console's API (book 4 of the series the library has book 1 of: the fake licenses
its fixture M4B, the Bridge downloads it, decrypts it with ffmpeg, places it beside
book 1 and has the server index it; up to 4 minutes), signs in to the console in
the same browser and shoots the Audible accounts card, its Account settings and
Back up everything dialogs, the Settings > Audible page, and one title's
Destination dialog. For the titles page and batch captures, sqlite3 seeds
a legacy destination under a hidden folder on *A Small Hour in Varrow* in
the disposable server database. This follows the server's
`TestAudibleBackupAllSkipsInvalidDestination` fixture. For the skipped-count
capture, the script confirms the batch after the other captures and clips the
console's reply showing the queued count and the one skipped title.
At the end it removes the account on the
Bridge (which deregisters the fake's device and deletes it on the server), turns
the module off and deletes the library. The seeded library is never touched.

## AudioSilo Meta site captures

The `meta/` shots come from `capture-meta.mjs`, which drives the
meta.audiosilo.app site (the sibling `audiosilo-meta` repo: an Astro static
site served same-origin by the Go `metaserve` together with its read-only
`/api/v1` JSON). `run.sh` handles it end-to-end: it builds the data artifact
(`metabuild` into `.cache/meta.sqlite`), builds the site once if
`audiosilo-meta/site/dist` is missing, and starts `metaserve` on `:8795`.

The artifact is the **composed** one, exactly as every data release is since
the community split: `metabuild -data data --community
"$META_COMMUNITY/data"`, the CC0 core from `audiosilo-meta` plus the CC BY-SA
layer (characters, recaps, descriptions) from the sibling
`audiosilo-meta-community` clone. A core-only build has none of that layer, so
the home page's community counters and the contribute page's coverage totals
read 0 and the work page has no Characters tab - which is why `run.sh` refuses
to start (before anything slow) when `$META_COMMUNITY/data/works-community` is
missing, and says to run the workspace's `scripts/bootstrap.sh` or clone the
repo. Two env knobs point the meta stack elsewhere: `META` (default the sibling
`audiosilo-meta`; a worktree captures an unmerged branch) and `META_COMMUNITY`
(default the sibling `audiosilo-meta-community`).
Because the site build is reused while it exists, **delete
`audiosilo-meta/site/dist` after changing the meta site's UI** so the next run
rebuilds it - otherwise the shots silently show the old UI.

Needs: Go 1.26+, the `audiosilo-meta-community` clone, and (only for the site
build) yarn + Node 24. After the caches
are warm (node_modules, Go modules, `site/dist`), a run only touches the network
for remote cover images - and the capture waits on rendered content, not on
covers, so missing cover art never fails a shot.

`capture-meta.mjs` is standalone: point `META_BASE` at any `metaserve` (or the
live site) and run `META_BASE=http://127.0.0.1:8795 node capture-meta.mjs` - it
needs no other services (the /import fixture is vendored in `fixtures/`).
It skips the steps whose shots `SHOTS_ONLY` leaves out. `SHOTS_ONLY` matches by
prefix, so name whole files to take just the catalogue views
(`meta/browse.png,meta/work.png,meta/work-comparison.png,meta/chapters.png,meta/characters.png,meta/series.png,meta/series-listening-guide.png,meta/person-recordings.png`):
`meta/series` alone also runs the first of the watchlist pair below (it ticks
ownership marks), but not `meta/watching.png`.

The two watchlist shots (`meta/series-watching.png`, `meta/watching.png`) need a
site build that has the `/watching` page in it, and they run as a **pair**: the
series step presses **Watch this series** and ticks two volumes, and the
`/watching` step reads the marks that left in `localStorage` (same browser
context, same origin). Nothing else is seeded, so the catalogue behind
`META_BASE` must hold the series `capture-meta.mjs` names (`SERIES_ID`) with
more than two volumes in it. A **Preorder** group appears only when some
recording of a member work carries a future `release_date`; without one the shot
is still valid, it simply has no preorder section.

The language shots (`meta/languages.png`, `meta/language-prompt.png`,
`meta/language-search.png`) need a site build with the header **Languages**
selector and an artifact whose `/api/v1/stats` lists more than one language.
The selector shot opens the list in the shared context (opening it stores
nothing). The other two run in a **fresh `de-DE` context** with empty
`localStorage`, the one state the "Show only Deutsch audiobooks?" line appears
in; the search shot then answers it with **Only Deutsch**, so that choice never
reaches the other shots.

## The store/marketing pipeline is separate

`~/dev/audiosilo/store/tools` + `SCREENSHOTS.md` produce the app-store and
marketing-site assets (device frames, captions, icons). The two pipelines share
the same technique (demo-mode server + Playwright + the `Audio` constructor
hook for warming progress) but different outputs - a UI change usually means
running both.
