---
title: The ebook reader
description: "The player's EPUB reader (src/reader/, the /read route): the reader document built from vendored foliate-js in a web and an app variant, the sandboxed web host, the apps' WebView host and its chunked transfer, the EPUB cache and the EPUB in downloads, the message protocol, the reading-place queue with Sync v2's base_version, the Jump there offer (named for an e-reader), Read on the book page, immersive mode and Reading settings; read-along: the map, a reading place's time in the narration (timeAtCfi), its messages both ways, following the narration and the full-screen reader's Follow narration."
---

A book whose folder holds its EPUB gets **Read the ebook** on its page. The reader
opens the EPUB paginated, remembers the place per user across devices, and runs no
script from the book anywhere.

- **On the web** it runs in an iframe host.
- **In the apps** it runs in a WebView that the host feeds the book in chunks. The
  apps also keep a per-book EPUB cache.
- **Downloads** include the EPUB, so a downloaded book reads offline on every
  platform.
- **[Read-along](#read-along-following-the-narration)**: with a book's read-along
  map, the reader follows the narration sentence by sentence, in the companion's
  Text tab and in the full-screen reader.

The server side is capability `ebooks`:

- a book's [`ebook`](../server/api/reference.md#get-apiv1librariesidbooks) field;
- its bytes at [`GET /libraries/{id}/ebook`](../server/api/reference.md#get-apiv1librariesidebook);
- the place at [`/libraries/{id}/reading-progress`](../server/api/reference.md#get-apiv1librariesidreading-progress);
- the reader document at [`/web/reader.html`](../server/web-ui.md#the-reader-document-readercsp).

The listener's view is on [Reading the ebook](/users/listening/reading-the-ebook).

| Piece | Where |
|---|---|
| The reader document's source, and foliate-js vendored unmodified | `reader/src/` (`reader.js`, `epub-open.js`, `reader.html`, `reader.css`), `reader/vendor/foliate-js` + `FOLIATE_PIN.txt` |
| Its build | `scripts/build-reader.mjs` writes `public/reader.html` (web) and `src/reader/reader-html.native.ts` (the app's variant, a string module); `npm run reader:build`, `reader:check` in `npm test` |
| The route | `src/app/read.tsx` (`/read`, a root `fullScreenModal`), `readerHref` in `src/lib/paths.ts` |
| The screen | `src/reader/reader-screen.tsx` (`ReaderScreen`: top bar, page edges, Contents sheet, the offer, failures); immersive mode's rules in `reader-chrome.ts` (`useReaderChrome`), the reader document's centre tap in `reader/src/taps.js` |
| The hosts | `src/reader/reader-host.web.tsx` (the iframe), `reader-host.native.tsx` (the WebView, react-native-webview); `reader-host.tsx` re-exports the native one for type resolution; shared controls in `use-reader-controls.ts` |
| The app's book | `src/reader/ebook-file.native.ts` (`localEbook`: the download's copy, else the cache file; `hasLocalEbook`; `clearEbookCache`; the web's `ebook-file.ts` has the last two), `book-chunks.ts` (`sendInChunks`, `CHUNK_BYTES`), the reader's `reader/src/chunks.js` |
| The protocol | `src/reader/protocol.ts` (`parseReaderMessage`, `acceptReaderMessage`, `createHostChannel`) |
| The place | `src/reader/reading-progress.ts` (queue, mirror, `lookupReadingPlace`, `jumpOffer`, `adoptServerPlace`) |
| Read on the book page | `canRead` (`src/reader/can-read.ts`) in `src/components/book/hero-actions.tsx`; an ebook written from the narration, `isNarrationEbook` in the same file ([below](#an-ebook-written-from-the-narration)) |
| The EPUB in downloads | `manifest.ebookUri` (`book.epub`) in `src/downloads/store.ts`; see [Offline & PWA](offline.md#lifecycle) |
| Text size and reading settings | `src/reader/reader-settings.ts` (per device, not synced: `audiosilo.readerFontScale`, the page colours `audiosilo.readerTheme`, Hide while reading `audiosilo.readerAutoHide`); the theme and size both screens use, `use-reader-appearance.ts` |
| One session setup (both hosts) | `src/reader/reader-session.ts` (`startReaderSession`), `use-place-gate.ts` (`usePlaceGate`), `page-edge.tsx` (`PageEdges`, `narrowPageEdges`, `FollowPill`) |
| Read-along | the reader's `reader/src/readalong.js` (the core); `src/reader/readalong-map.ts` (`parseReadalongMap`, `mapOnAudio`, `readerMapOf`, `cfiAt`, `timeAtCfi`), `book-audio.ts` (`useBookAudio`), `cfi-order.ts` (`cfiPoint`, `compareCfi`, `pointWithin`), `readalong-gating.ts`, `use-book-readalong.ts`, `narration.ts`, `use-reader-readalong.ts`; the Text tab in `src/components/player/companion/` ([Player UI](player-ui.md#the-text-tab-read-along)); the map in downloads in `src/downloads/readalong-file.ts` ([Offline](offline.md#the-read-along-map-in-downloads)) |

## The reader document

The reader is its **own document**, never part of the app. foliate-js parses an
EPUB nobody vetted, so it runs in a page whose policy lets nothing out.

`scripts/build-reader.mjs` bundles `reader/src/` with the vendored foliate-js into
`public/reader.html`: **one** inline script and an inline style, with no
subresources. The bundle is esbuild, one IIFE, es2022. It holds only the View, EPUB,
overlayer and CFI modules, and zip.js without workers. PDF, MOBI, FB2, comics, TTS
and search are excluded.

The same build writes the app's variant, `src/reader/reader-html.native.ts`. It is
generated, prettier- and eslint-ignored, and has the same CSP. The two differ only
by esbuild's `__NATIVE__` define. The app's variant takes its book in chunks over
the WebView bridge and talks through `window.ReactNativeWebView`.

The page carries the whole policy as a meta CSP with the script's sha256
(`connect-src 'none'`). The server sends the same policy as a header, hashing the
served script itself, plus `frame-ancestors 'self'`, which a meta tag can't set.
Expo's web export copies `public/reader.html` to `dist/reader.html`, which the
server serves as `/web/reader.html`.

- **Generated and committed.** `npm test` runs `reader:check` (a rebuild compared
  byte for byte), so a change under `reader/` without a rebuild fails the gate.
- **foliate stays unmodified.** `FOLIATE_PIN.txt` holds the upstream commit and
  each vendored file's sha256; the build refuses an edited copy.
- **Polyfills first.** `reader/src/polyfills.js` defines `Object.groupBy` and
  `Map.groupBy` where the engine lacks them. foliate's EPUB parser calls both on
  every open, and they came only with Safari 17.4 and Chrome 117. The app's iOS floor
  is 16.4.
- **The route is `/read`, never `/reader`.** The static export would write a
  `reader` route to `dist/reader.html`, over the reader document, and the server
  answers every path naming `/web/reader` with the document.
- **The service worker** (`public/sw.js`) never answers `/web/reader.html` with
  the app shell, because that would boot the whole app inside the reader's frame.
  Its navigation fallback skips the reader document.
- **EPUB scripts never run**, three layers deep:
  1. The loader never loads a script file and removes `<meta http-equiv=refresh>`
     (`book.transformTarget`).
  2. The document's CSP, which foliate's `blob:` section frames inherit, admits only
     the reader's own script by hash.
  3. The iframe's sandbox has no popups, forms, modals or top navigation.

  A blocked load comes back to the host as a `csp` message, and the host logs it.
- **What it does**:
  - paginated layout (foliate's paginator, lines at most 720 px wide);
  - page turns by the host's `next` and `prev`, by its own keys (arrows follow the
    book's direction, plus Page Up and Page Down) and by touch swipes;
  - a section-loading signal for the spinner;
  - the flattened contents;
  - the theme (the app's scheme and card colours) and a text scale.

  A DRM-encrypted book (`META-INF/rights.xml`, or an `encryption.xml` encrypting
  more than fonts) or a file that isn't an EPUB is a typed `error` (`drm`,
  `unreadable`) that the screen shows.

## The web host

`ReaderHost` (`reader-host.web.tsx`) renders the document in an iframe:

```html
<iframe src="/web/reader.html" sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer">
```

The frame is same-origin, because foliate can't run in an opaque origin, but
sandboxed.

The host fetches the EPUB itself with `client.ebook(libraryId, path)`. It asks by
the **book's** path, with the `Authorization` header and never `?token=`. It reads
the answer piece by piece into one buffer, with a timeout that restarts on every
piece, so a slow, large ebook arrives and only a stalled download fails. It posts
the bytes in `open` as a **transferable**. The reader never sees a token or an API
URL, and foliate never runs in the `/web` document, whose CSP is unchanged.

A frame that never says `ready` within `READER_START_MS` (30 s) is a
`ReaderStartError`. Causes include a proxy that refuses the frame or its script, or
a browser that can't run it. The screen shows "The reader didn't start" with Try
again, never an endless spinner. A `ready` after an `open` was delivered means the
frame reloaded and the transferred bytes went with it, so the host fetches the book
again.

A downloaded book (`manifest.ebookUri`) is read from the download whenever it is
there, through the web engine's `readFile` straight from the media cache. It fetches
nothing, so it opens offline.

### The protocol

On the web, messages go both ways by `postMessage` on the page's own origin only. In
the app they are JSON strings over the WebView's bridge (see
[The app host](#the-app-host)). Host messages wait in the channel
(`createHostChannel`) until the reader says `ready`.

| Direction | Messages |
|---|---|
| host -> reader | `open {book (ArrayBuffer), name, at?: {cfi?, fraction?}, theme, fontScale}` (web) or `open {size, chunks, name, at?, theme, fontScale}` then `chunk {seq, data (base64)}` for `seq` 0 to `chunks - 1` (app), `goto {href \| cfi \| fraction}`, `appearance {theme, fontScale}`, `next`, `prev`; read-along: `readalong {map}`, `position {t, rate, playing}`, `follow` (see [The read-along messages](#the-read-along-messages)) |
| reader -> host | `ready`, `opened {title, toc: [{label, href, depth}], rtl}`, `progress {cfi, fraction, sectionLabel}`, `loading {value}`, `error {code: drm \| unreadable \| section \| runtime, message}`, `escape`, `centreTap`, `csp {directive, blocked}`; read-along: `seek {t}`, `following {value}`, `readalong {state, unresolved}` |

The reader's messages describe a book nobody vetted. So `acceptReaderMessage` takes
a message only from **that frame's** `contentWindow` on our own origin, and
`parseReaderMessage` checks it field by field (types, the CFI's length, text and
TOC sizes). Anything else is dropped. `escape` exists because a key pressed in the
book stays in the frame. The reader turns pages itself and sends Escape back so the
screen can close. `centreTap` exists for the same reason: a tap in the book never
reaches the screen (see [Immersive mode](#immersive-mode)).

**One session setup.** Both hosts start each reader document's session with
`startReaderSession` (`reader-session.ts`). It owns the channel, the
`READER_START_MS` timeout, and where each message goes:

- `ready` runs the host's own `onReady`, sends what waited, then tells the
  read-along side.
- `csp` is logged.
- `seek`, `following` and `readalong` go to the read-along side.
- The rest go to the host's own handlers.

A host keeps only what is its own: the web's reopen of a reloaded frame and its
fetch, the app's chunked transfer, crash reloads and the last place. A new message
type goes through the session, never into one host.

**The opened EPUB and its map.** A read-along map may go only to the EPUB it was made
from. So the host hashes the file it opens and tells the screen (`onEbook`). One hook holds
a map back until that digest is the map's `ebook.sha256`: `useReaderReadalong`, for both
hosts. A new reader document starts over (`opening`). While a map is held back the reader
hears nothing, since `null` would mean "no map".

- A book with no map that could apply isn't hashed (`readalongPossible`, from
  `useBookReadalong`'s `possible`). The host hashes it later if a map appears.
- On the web the browser hashes with `crypto.subtle`. On a plain HTTP server, where that is
  missing, the player hashes in JS (`ebookSha256`).
- In the app, a file another download has replaced meanwhile is never named as the one
  opened (`ebookStamp`).

**The bytes and the place together.** Both hosts start the EPUB's fetch (or its
local read) as soon as they mount, while the screen still looks the place up. They
hand the book over only once `placeKnown` is true (`usePlaceGate`), so the open
never waits for a fetch that starts after the lookup.

In the app, the offline lookup's "EPUB on this device" counts the cache file only
while this screen's host did not fetch it. `localEbook` calls `onFetch` as a fetch
starts, before any file of it exists, and the host passes it on
(`ReaderHostProps.onFetch`). So a copy this screen fetched never opens a guessed
start, and a copy that was there is asked about as it is.

## The app host

`ReaderHost` (`reader-host.native.tsx`) renders the app's variant in a
react-native-webview `WebView`. The package is an exact pin, bumped only with
`npx expo install` and a device run of the reader on both platforms.

- **The document is an HTML source**: `source={{html: READER_HTML, baseUrl:
  'https://reader.audiosilo.invalid/'}}`. The base URL gives the document an origin.
  Without one, Android's foliate makes `blob:null` section URLs and the renderer
  dies. `.invalid` is reserved, so nothing can ever answer there, and the CSP
  refuses every load anyway (`connect-src 'none'`, as on the web).
- **No file access at all**: `allowFileAccess`, `allowFileAccessFromFileURLs` and
  `allowUniversalAccessFromFileURLs` are all false, with `domStorageEnabled` and
  `cacheEnabled` off, `setSupportMultipleWindows={false}` and
  `javaScriptCanOpenWindowsAutomatically={false}`. The WebView reads no file of the
  app's and makes no request.
- **Navigation**: `originWhitelist={['*']}` with `onShouldStartLoadWithRequest`
  (`allowNavigation`). The handler admits only the base URL, `about:blank` and
  `blob:` URLs of the document's own origin (foliate's section frames). A whitelist
  miss would hand the URL to the system (`Linking.openURL`), so the whitelist admits
  everything and the handler refuses.
- **Messages**: on Android the bridge object is injected into every frame, the
  book's too. So the host parses every message field by field (`readNativeMessage`,
  then `parseReaderMessage`). The reader takes only string events with
  `source === null` (the WebView's own).

**The book in chunks.** The host finds the EPUB as a local file (`localEbook`,
started at mount while the WebView loads). At each `ready` it posts
`open {size, chunks, ...}` and then the file in **256 KB base64 chunks**
(`CHUNK_BYTES`, `sendInChunks`). Each piece is read and encoded natively
(`readAsStringAsync` with `position` and `length`), never in JS. The host reads a
piece only once the last one was posted, so it holds one piece's base64 at a time.

The chunk size was measured. On a 25 MB book, 256 KB pieces open as fast as 1 and
2 MB ones, at the lowest peak memory (about a plain file load's).

The reader (`reader/src/chunks.js`, `createAssembly`) allocates one buffer of the
announced size. It refuses two cases as `tooLarge`: a size over 512 MB
(`MAX_BOOK_BYTES`, a `TooLargeError`), and a buffer the WebView could not allocate
(a `RangeError`). It refuses the following as `unreadable`:

- a bad size or chunk count;
- a chunk out of order, repeated or extra;
- data that isn't base64;
- a book larger or smaller than announced.

After a refusal it ignores the chunks still arriving, so a single `tooLarge` is
not followed by an `unreadable` for each one.

Then it opens the buffer as the web reader opens its `ArrayBuffer`. A newer `ready`
(the document reloaded) stops the running transfer and starts again.

**Why not a `file://` load.** The plan was to load the reader document from a file
beside the EPUB and let it read the book by URL, with no base64 over the bridge. A
proof on an iOS 26.5 simulator and an Android emulator ruled it out. On both engines
the page can read a local file only with `allowFileAccessFromFileURLs` on, and
neither engine's CSP can name one file or one directory, only `connect-src file:`.
With that setup, a script in the page read a file in a sibling directory and one in
the app's documents directory on both platforms. On Android it could read the whole
private data directory. Chunks over the bridge keep `connect-src 'none'` and every
file access flag off, need no server change, and work offline.

**Process death.** The WebView's content process can die (iOS,
`onContentProcessDidTerminate`), or its renderer can go (Android,
`onRenderProcessGone`). The host then ends that WebView's session at once and makes
a new one that reopens at the last `progress` place that was not a relayout (see
[The reading place](#the-reading-place)). It does this `MAX_RELOADS` (3)
times in a row, then shows `ReaderStartError`.

- A death `STABLE_MS` (60 s) or more after that WebView's `opened` resets the count.
  That is the system reclaiming a book that had stayed open.
- A death off screen makes the new WebView only once the app is back (`whenOnScreen`).
  Made off screen, it may get no running process, and its start timeout would run out.
  Off screen is judged as for
  [redraws](state-and-data.md#off-screen-a-tick-is-not-redrawn), so on Android a reader
  still seen in split screen reloads at once. One behind a permission dialog reloads as the
  dialog closes.
- The host tells the screen about each new document (`onReopen`; the web host does
  too when its frame reloads). That clears `opened`, so the edges, toolbar and offer
  wait for the next `opened`.
- Once the book has shown, a later `drm` or `unreadable` is reported as `start`,
  because the same file opened before. Try again reopens at the place the reader
  held (`resumeAt`), not at a page a relayout or the landing showed. A book with no
  saved place that the reader hasn't moved in is the exception: it reopens at the
  page last shown. In the app the `start` notice's body is
  `reader.failure.start.bodyNative` (memory, not a browser).

### The EPUB cache

`localEbook` in `ebook-file.native.ts` fetches a book that isn't downloaded with its
EPUB into the reader's cache. The cache has one folder per **connection, library
and book** under the app's cache directory
(`<Paths.cache>/reader/<connectionId>/<libraryId>/<pathSlug(rel_path)>/`). The
folder holds `book-<size>.epub`, **named by the server's `ebook.size`** it was
fetched for, and an `opened` mark: an open of the cached copy (never the download's
own) writes it, so its `modificationTime` is the copy's last open.

The fetch is `api.ebookRequest` with the Authorization header, because the route
takes no `?token=`. It runs through `File.createDownloadTask`. On iOS that is a
foreground session, which fails at once offline instead of waiting days for a
connection. The fetch writes a numbered `.part` file and moves it over the cache file
only when complete, so a cut-short download never reads as the book. A server status
becomes an `ApiError` (a 404 is the screen's `missing`).

- **The rule**: the download's copy (`manifest.ebookUri`) when it is there and not
  empty, else `book-<size>.epub` when it is there and not empty, else a fetch.
- **The other way round too**: a book download copies the cache file for the
  current `ebook.size` into the download (`cachedEbookUri`, then `engine.copyFile`)
  instead of fetching the EPUB again. It fetches only when there is none.
- **A new `ebook.size`** (a scan saw the ebook change) misses the cache.
  `localEbook` fetches it again and drops the folder's other files (an older size, a dead fetch's
  part, the `opened` mark).
- **Held to 512 MB in all.** After each fetch `trimCache` holds the whole cache,
  every connection's copies together, to `MAX_EBOOK_BYTES`, so one book of the
  largest size the reader opens always fits. The copies opened longest ago go
  first (the later of the `opened` mark and the copy's own fetch), never the one
  just fetched or a live part. A folder the trim leaves empty goes too, and so do
  its parents up to the cache's root, unless a fetch is writing under them. A copy
  dropped is fetched again on its next open.
- **Dropped with its connection**: `clearEbookCache(connectionId)` deletes the
  connection's folder. `reading-progress.ts`'s `onConnectionRemoved` calls it when
  the listener removes the connection or signs out of it. The system may also clear
  the cache directory any time, and the next open fetches again. On the web
  `clearEbookCache` is a no-op (`ebook-file.ts`), because the web host fetches each
  time or reads the download.

**Sizes and storage** have their own failures (`ebook-errors.ts`):

- A book over `MAX_EBOOK_BYTES` (512 MB, kept equal to the reader document's
  `MAX_BOOK_BYTES` by a test) is an `EbookTooLargeError`. The app refuses it
  before any fetch when the server's `ebook.size` is over the limit, and when a
  local copy is, a downloaded `book.epub` included. A fetch that comes out longer than that is not
  kept.
- When free space (`engine.storageEstimate`) is less than the server's size, the
  cache trims in the same order until there is room. If dropping every copy it may
  drop would still leave too little room, it drops none, and the open is an
  `EbookStorageError` before any fetch. So is a fetch the disk refused (a download
  failure of kind `storage`), or a cache folder or move that failed. None leaves a
  partial file.

## The screen

`ReaderScreen` (`/read?connection=&libraryId=&path=`) is a root modal like the
player. On the web its root is `role="dialog"`, `aria-modal`, `data-layer="reader"`,
so the player's global shortcuts stand back. Its own Escape and bare arrows use
`useGlobalShortcut(..., 'reader')`. With Cmd, Ctrl or Alt held they are the
browser's. A right-to-left book (`opened.rtl`) turns forward from the left edge and
ArrowLeft.

The top bar holds:

- close;
- the title;
- the section label and percentage, led by "From the narration" for an
  [ebook written from it](#an-ebook-written-from-the-narration);
- Play or Pause, while the book is the one in the player (`narration.narrating`);
- Contents, a `Sheet` of the TOC. The current entry is the first one named as the
  section on screen. It is bold on a muted row with `aria-current="location"`, and
  the list opens scrolled to it.
- the text size steps (A- and A+, `FONT_SCALES` 0.8 to 1.8);
- Reading settings (`ReaderMenu`, a `DropdownMenu`): the page colours
  (`READER_THEMES`: like the app, light, dark, black) and Hide while reading. Its
  glyph is a sun or a moon for the colours' scheme.

The page edges (`PageEdges`) are 44 px tap targets over the margins. They narrow to
24 px when the reader's **measured** width is under `TABLET_MIN_WIDTH`
(`narrowPageEdges`), so they stay clear of the text a tap lands on. Before the width
is measured, the phone layout applies. The companion's 420 px column on a desktop
gets the narrow edges too.

A spinner shows only when a section takes over 300 ms to lay out. The reader
document's viewport is `maximum-scale=1, user-scalable=no`, so focusing an input
inside an EPUB doesn't leave the iOS WebView zoomed.

Failures are plain notices (`reader.failure.*`):

| Failure | Meaning | Try again |
|---|---|---|
| `drm` | a DRM-encrypted book | no |
| `unreadable` | a file that isn't an EPUB, or a transfer the reader refused | no |
| `tooLarge` | the app's EPUB is over `MAX_EBOOK_BYTES` (512 MB), or the reader could not allocate it (`EbookTooLargeError`, or the reader document's `tooLarge`) | no |
| `storage` | the device had no room for the EPUB, or the cache could not be written (`EbookStorageError`) | yes |
| `missing` | a 404 for the book or the ebook | no |
| `fetch` | no answer, or the place couldn't be looked up | yes |
| `start` | the reader didn't start | yes |
| `section` | a part of the open book failed to load (the reader document reports an `error` with code `section` once the book shows) | yes |
| `noEbook` | a link to a book without one | no |

The four that get Try again are `RETRYABLE`. A `401` (`isSignedOutError`) is
`signedOut`. While the connection needs signing in again (`useSignedOutConnection`),
the screen shows `SignInAgainState` with Reconnect in place of the notice, a `fetch`
failure's included. It never offers a Try again that can't work.

**A save the server refused.** `saveReadingPlace` drops a `4xx` and tells
`onReadingRefused`. The open reader then shows a "place wasn't saved" card at the
page's foot (`NotSavedCard`, stacked with the Jump offer) until a save of the book
goes through. OK puts it away. With the sign-in ended, the card carries the compact
sign-in row with Reconnect instead.

### Immersive mode

With Hide while reading on (`loadAutoHide`, on when nothing is saved), the top bar
hides while the listener reads. `useReaderChrome` runs pure rules (`mayHide`,
`nextChrome`, `settleChrome`, `chromeTimerRuns`) with one timer:

- The bar hides `CHROME_HIDE_MS` (4 s) after it shows or after the last press on it
  (each one bumps the state's `epoch`, which restarts the wait). A hold that ends (the
  Contents or the menu closed, focus gone) starts the wait again too.
- It hides at once on the reader's own page turn: a `progress` that is not the
  landing, not a relayout and not the narration's while the reader follows. A turn
  away from followed narration counts (`onFollowing`).
- A `centreTap` shows a hidden bar and hides a shown one.

It never hides while `mayHide` is false: the setting off, a screen reader on
(`useScreenReader` in `src/lib/screen-reader.ts`, VoiceOver or TalkBack, always false
on the web), no book on the page (opening, or a failure shown), or something holding
it. The holds are the Contents sheet, the Reading settings menu and, on the web,
focus. A bar that is hidden when a hold arrives shows at once (`settleChrome`).

**The centre tap.** `watchTaps` in `reader/src/taps.js` listens for `click` on the
reader document and on each section's document, the same path as the read-along's
sentence tap. A click counts when it lands in the middle half of the reader's width
(`isCentre`; a section's click is placed by its frame, `frameViewportX`, since the
frame scrolls sideways under the page). It is judged a tick later, so a link that
took it is seen whatever order the listeners ran in. A link, a selection
(`clickTaken`), a move over `TAP_SLOP` (10 px) or a modified click never counts. A
read-along sentence tap still counts: it seeks and leaves the click alone. The page
edges are the host's own views over the book, so a centre tap is never a page turn.

**Layout.** While the bar can hide (`immersive`: the setting on and no screen
reader), it lies over the page rather than above it, so showing it never lays the
book out again. The room above the page takes the page's colour. Its height is the
largest top inset seen for the window size (`useHeldTopInset` in
`src/lib/held-top-inset.ts`, keyed by `useSafeAreaFrame`), because the window's top
inset drops when Android's status bar hides. Otherwise the bar sits above the
page.

A shown bar can be taller than the page's own top margin (`PAGE_MARGIN`, 32 px). The page
then moves down by the rest, at most 32 px (`pageShift`), so the bar doesn't cover the first
line. The move is a transform, so the book isn't laid out again. On the web it slides after
300 ms, so a double click still selects the word it was made on.

**In the apps** the bar is an `Animated.View` that slides, with no slide under
reduce motion. expo-status-bar hides the status bar with the bar, only while the
reader is the focused screen, so Reconnect's sign-in opened over it keeps its status
bar. The Android navigation bar stays. Until a centre tap has arrived in this run of
the app (`centreTapArrived`), a page turn shows the bar with a fresh wait instead of
hiding it (`turnShows`). So a WebView that never delivers the tap cannot leave the
reader without its bar.

**On the web** the hidden bar stays mounted before the book in the DOM, slid off
the top by a CSS transform (`-translate-y-full`, no transition under
`prefers-reduced-motion`). It is never `display: none`, `aria-hidden` or `inert`,
because the web cannot tell a screen reader is on. A virtual cursor still reaches
Close and Contents, Close is the first Tab stop, and Shift+Tab out of the book lands
on Reading settings. Keyboard focus (`keyboardFocus`, `:focus-visible`) on the
screen's own controls holds the bar: the bar, the page edges and the cards, never
the book's frame. Any focus that arrives in the bar while it is hidden shows and
holds it too (`focusHoldsBar`). The hold ends when focus leaves those controls
(`focusStaysIn`), not as it moves between them. A mouse click leaves focus on the
button it pressed without holding the bar.

The companion's Text tab has no top bar and is unaffected.

### Read on the book page

`canRead(ebooks, book, downloadedEbook)` needs the book's `ebook` field and the
capability `ebooks` on every platform. The capability must be `true`, or still
unknown (offline) when the book's finished download holds the EPUB
(`manifest.ebookUri`). A server that says `false` never offers it, downloaded or
not. The reader screen applies the same rule.

The hero shows an outline **Read the ebook** button after the download (its own row
on a phone). It pushes `readerHref(connectionId, libraryId, book.rel_path)`.

The button adds how far the listener read, "Read the ebook · 42%" (`reader.readAt`), or
"Read · From the narration · 42%" (`reader.readNarrationAt`). The percent is the server's
reading row, rounded (`useServerReadingProgress`, the query the
[reading offer](book-page.md#listen-from-where-you-read) uses). At 0% or with no row the
button shows none.

### An ebook written from the narration

For a book with no ebook of its own, a Bridge may write one from the transcript
(`.audiosilo/readalong.epub`). The server sends it as the book's
`ebook` with `source: 'transcript'` (`BookEbook.source`, omitted for a real ebook).
It reads, downloads and follows like any ebook. Every label reads one predicate,
`isNarrationEbook(ebook)` in `can-read.ts` (the console's name):

| Where | What it says |
|---|---|
| the hero's Read button (`hero-actions.tsx`) | "Read · From the narration" (`reader.readNarration`); its accessibility label "Read from the narration: an ebook written from the audio" (`reader.readNarrationLabel`) |
| About (`aboutContent` in `book-details-model.ts`) | an "Ebook" row, "Written from the narration". A real ebook gets no row: Read already says it |
| the reader's top bar (`ReaderScreen`) | "From the narration · " before the section and percentage (`reader.whereNarration`), or "From the narration" alone before the place is known (`reader.fromNarration`) |
| both reader frames' titles | "*title*, written from the narration" (`reader.frameTitleNarration`) |

The player has no check of its own. The server sends such an ebook only to a client
that can show it ([the client gate](../server/auth-and-security.md#the-client-gate)).
The player passes by its version, 2.8.0 or later, and by listing `narration-ebooks` in
`X-AudioSilo-Accepts`. An older one gets no
`ebook` and no `readalong` for that book, a 404 on `/ebook`, `/readalong` and
`/reading-progress`, and `from_narration: false` in the read-along estimate.
The user's view is in
[An ebook written from the narration](/users/listening/reading-the-ebook#an-ebook-written-from-the-narration).

## The reading place

`reading-progress.ts` follows the pattern of
[Progress sync](state-and-data.md#progress-sync-srcplaybackprogress-syncts) for the
listening place. It is separate from listening progress on purpose. It has:

- **an offline queue** that keeps the **latest** save per
  `(connection, library, book path)`. `flushReadingQueue` replays it through each
  save's own connection, when the reader mounts and after any save that reaches the
  server. While the connection is marked unreachable, saves go straight to the
  queue.
- **one send turn per tab** (`withSendTurn`) for every send, the queue's replays
  and the open reader's saves alike. A save that is sent drops a queued save of
  the same book made before it, so a replay never follows it with an older place.
- **cross-tab locks on storage.** The web player's tabs share one queue and one
  mirror, so each change of either runs under a `tabLock` (`withStoredQueue`,
  `withMirrorLock`). A replay claims what it sends under the queue's lock and
  sends with the lock released (`replayQueue`), so two tabs never send the same
  save.
- **a durable mirror.** `audiosilo.readingMirror` and `audiosilo.readingQueue` are
  scoped storage keys. They are in `ID_DOCUMENTS` for the identity migration and
  are dropped with their connection.
- A rate-limited save holds subsequent sends for the server’s wait. During that wait newer local reading positions replace older pending ones.

- **a 4xx dropped**, because it can never succeed. A `408` or a `429` is queued
  like a failed request (`isRefusedForGood`).

The screen saves two seconds after the reader rests on a page (`progress` messages
are debounced), and at once on close or when the app goes to the background. The
first `progress` after `opened` is where the book landed: the start of the page the
saved place falls on. The screen does not save it (`landing`), because saving it
would pull a place read at another page size back to this page's start. The first
move saves.

**A relayout is shown, never saved.** A resize, a rotation, a new text size or fonts
that finish loading make foliate lay the section out again and put the paginator
back on the place it held. The page it lands on can start a little before that
place, so saving it would pull the place back a little with every relayout. The
reader document marks that `progress` with `relayout: true`. The screen shows the
page and saves nothing, and the app's host never reopens there after a process
death.

foliate's relocate reason does not tell a relayout apart on its own. It says
`anchor` for a relayout, for a section it has just loaded, and for two real moves:
focus going to a link on another page, and a keyboard selection crossing a page.
`watchRelayouts` in `reader/src/render-guard.js` wraps the paginator's
`dispatchEvent`, because foliate's view passes a relocate on without its reason. A
relocate is a relayout when its reason is `anchor`, it is in the same section as the
relocate before it, and the layout changed since then. The layout is the
paginator's width and height, the section's `viewSize` and its text size. Contents
jumps, page turns and the two `anchor` moves above still save.

The same file never lets foliate lay out a frame that still holds its first empty page
(`about:blank`, `canLayout`). Doing so reported a place in no section.

### `base_version` and the Jump offer

**`base_version`** is what the reading place adds to that pattern. It is the client
half of [Sync v2's rule](../server/api/reference.md#the-conflict-rule-sync-v2).
Every save carries the last server `version` this device **acknowledged**. It is 0
when no row was ever seen, or when [the server was restored](#which-place-is-newer) and its
row isn't this device's own.

- **An answer that kept this save** (this device's id, the same cfi and time) is
  acknowledged at once. So is this device's own row at a version it had
  acknowledged, which is a stale save's echo; its version is left alone. The
  answer's `seen` flag says so.
- **An answer that kept a place this device never saw** is acknowledged only once
  the open reader has shown it (`adoptServerPlace`): Jump, Stay, or the reader
  already being there. That place can be another device's, or this device's own from
  before its places here were cleared, because the device id survives sign-out.
  Until then this device's saves stay diverged, so a further place it never saw is
  never moved back. Stay then saves the page on screen at once, once the
  acknowledgement has landed, so the other device's place does not stand on the
  server until the next page turn. Before any move since the reader opened, that
  is the place it opened at, never the start of the page it landed on. An
  acknowledgement and the reader's captures run one after another in the order
  asked (`withReaderPlaceLock`), so the save a Jump's move makes is made on the
  acknowledged version.
- **A save captured on 0** (`saveReaderPlace`, sent once every save before it is
  answered) is made on the version that an answer to **this device's own** save
  acknowledged meanwhile. The mirror marks such a version `own`. A version adopted
  meanwhile (Jump, Stay, the reader already there) is not used, so a page captured
  before a Jump, sent on the place jumped to, can't move that place back. Sent on 0,
  it diverges, and the server keeps the further place.
- **The answer's `seen`** also counts the very version this device acknowledged,
  since one version is one write. On Jump or Stay, `ReaderScreen` marks its answer
  `seen` at once, before the mirror write ends. Its `latestAnswer` reducer drops an
  older answer and keeps that version seen when a slow save answers it again, so a
  late answer carrying a row already adopted never offers it again. A newer version
  can still be offered.
- **The offer** (`jumpOffer`) is judged against the page on screen. When a save's
  answer kept a row this device never saw, whose place is elsewhere than the one on screen (another CFI, at least 1% of the book away, `SAME_PLACE`), ahead or behind,
  a non-blocking card says `On {device} you were at {percent}%. Jump there?` with
  Jump (`goto {cfi}`) and Stay. `device_name` is the server's; when it is empty the
  card says "On another device". The reader does not read `other_place`.
- **The offer's label** follows the kept row's `source` (`JumpOffer.source`,
  set by `jumpOffer` in `reading-progress.ts`, read by `offerLabel` in
  `reader-screen.tsx`). A place KOReader pushed (`source: 'koreader'`)
  reads `On your e-reader ({device}) you were at {percent}%. Jump there?`
  (`reader.offer.ereader`), or `On your e-reader you were at ...`
  (`reader.offer.ereaderUnnamed`) when `device_name` is empty. A row with no `source`,
  from an older server too, gets the generic label.

### Which place is newer {/* #which-place-is-newer */}

Two places can be stamped by two clocks, so `newer` in `reading-progress.ts` reads both on
this device's clock:

- **A page captured here** counts as it stands.
- **The server's row** goes through `readingSavedAt`. This device's own save counts as it
  stands. Any other row, KOReader's too, is taken as stamped by the server's clock and moved
  by the measured difference (`knownSkew`). So is an own save the server stamped again
  because this clock ran more than 5 minutes ahead.

Three cases come before the clocks:

- **Made since** (`madeSince`): a page captured on the row's version, or on a later one,
  is newer than the row.
- **Stored since** (`storedSince`): the server held the place known here before, and now has a
  row at a higher version. That row is newer when it is no further on than the place.
- **No known time** (`unordered`): a page read before this device's clock was set back has
  no usable time, and neither has this device's own row once the server stamped it again.
  The page stays, and a row further on is offered with Jump. Pages captured here keep the
  order they were made in (`captureOrder`). After a Jump, or an open at that row, a page
  from before the clock was set back gives way (`shown`, `gaveWay`), so the book reopens at
  the place shown.

**A restored server.** A row below the version this device knew before it asked means the
server's versions started again, after a restored backup for example (`startedAgain`). The
mirror then drops what it acknowledged, and only the clocks decide. A row below a version
acknowledged while the request was on its way is an old answer, and is ignored.

### Where it opens

`lookupReadingPlace` and `readingPlaceQuery` pick the
[newest](#which-place-is-newer) of:

- the server's row;
- this device's mirror;
- this device's queued save.

They pick the queued save when the server will keep it (diverged and further on).
When the reader opens at a local place, a server row this device never saw comes
back as `unseen`, unless a save of the book is queued (the reader replays it as it
opens, and that answer says what the server kept). The screen takes `unseen` as the
first save's answer, so Jump is offered at the open, for example after an offline
session's queue was replayed from Home while no reader was open. A newer answer heard
while the place was looked up wins over it.
With no answer from the server, the lookup falls back to this device's places. With
none of those either, it fails (the `fetch` notice; Try again looks again). It never
opens at a guessed start whose save could replace a place read elsewhere. A 401
always fails it.

The query runs whatever
[the online flag](state-and-data.md#the-online-flag-srclibdevice-onlinets) says
(`networkMode: 'always'`).
So an offline reader opens at a local place, or says it can't, instead of waiting on
a spinner. Opening at the server's row adopts its version.

**A book whose EPUB is on this device, opened offline with no local place**, is the
one exception to "never a guessed start". It opens at the start of the book when
both of these hold:

- The lookup's request got
  [no answer from the API](state-and-data.md#reachability-srcapireachabilityts)
  (`isServerAnswer` false: the start gate's 503 and a gateway's answer count as
  none). The server's own answer, an error status included, still fails the lookup,
  and so does having no client for the connection.
- `hasLocalEbook` finds the EPUB. In the app that is the download's copy or the
  cache file for the current `ebook.size`. On the web it is only a download, and
  only when its Cache API copy is still there (`engine.fileExists`), since the
  browser can evict it.

A request that **timed out** (`TimeoutError`) counts as no answer only when the
reachability check has found the server down too (`isReachable` false). A slow
server is up and may hold a place further on, so then the lookup fails (the `fetch`
notice) rather than opening at the start.

Saves from that start carry `base_version: 0` ("saw nothing"). The server's
`ResolvePlace` takes that as diverged from any row, this device's own included (after
a sign-out and back in, its places here are cleared). So the server keeps the
further place. The answer to the first save that reaches the server offers Jump
there. That save is the queue's replay while the reader is open, or a save on the
next online open.

## Read-along: following the narration

A Bridge's [`readalong.align` job](../bridge/readalong.md) lines a book's ebook up
with its narration and writes `.audiosilo/readalong.json`. The server serves it at
[`GET /libraries/{id}/readalong`](../server/api/reference.md#get-apiv1librariesidreadalong)
and says on `/item` whether it is `ready` or `stale` (`Book.readalong`).

With a ready map the reader follows the narration:

- it shows the page of the sentence being read and highlights it;
- it turns the page as the narration moves on;
- a tapped sentence moves the narration to its start.

Two surfaces use it: the companion's [Text tab](player-ui.md#the-text-tab-read-along)
and the full-screen reader's **Follow narration** (see
[Follow narration in the full-screen reader](#follow-narration-in-the-full-screen-reader)).
The admin's Make read-along offer lives in the Text tab. The listener's view is on
[Reading the ebook](/users/listening/reading-the-ebook#follow-the-narration) and
[The companion](/users/listening/companion#text).

### Who sees it

`readalong-gating.ts`, pure and tested:

- **`readalongReady(readalong, book, readable)`** needs three things:
  - the server serves maps (capability `readalong`);
  - the book's `readalong.state` is `ready` with its `generated_at`;
  - the book reads (`canRead`, which needs its ebook).

  A stale or absent map is invisible to a listener. A surface still waits for the
  reader to say the map's spans name this book (`readalong {state: 'ok'}`) before it
  shows anything that follows.
- **`mayMakeReadalong(user, server)`** needs an admin (`isBridgeAdmin`). A household
  member, a kid's or a demo account never qualifies, whatever its role says. The
  server must have `bridge` and `readalong`, and its Bridge must list `readalong` in
  `ServerInfo.bridge.features`. An older server has neither flag, so the answer is
  never.
- **`mayMakeFromNarration(user, server)`** is `mayMakeReadalong`
  and the Bridge's `readalong_narration` feature: whether an admin may make a
  read-along for a book with no ebook, by having the Bridge write the ebook from the
  narration. Whether the book's library allows it is the server's to say (the
  estimate's `from_narration`, [Player UI](player-ui.md#the-text-tab-read-along)).

### The map

`client.readalong(libraryId, path)` fetches the map by the **book's** path with the
`Authorization` header only, because the route takes no `?token=`.

- **On the web** its 60 s timeout covers the answer, since the server may hash the
  ebook first. The timeout then restarts with every piece of the map as it arrives
  (up to 16 MiB of JSON), so only a stalled map fails, however slow the link.
- **In the app** the fetch hands over no body stream, so the whole answer gets three
  minutes.

`parseReadalongMap` checks the map. The head must say `audiosilo-readalong/v1` with
a `sections` array, or the parser throws a `ReadalongMapError`. The server checks
only the head, so the parser checks **every span** here, field by field:

- a `cfi` that starts `epubcfi(`, ends `)` and is at most 1024 UTF-8 bytes;
- finite times with `0 <= start <= end`.

A bad span is dropped and counted (`dropped`), never the map. `gaps` and
`audio_gaps` are not kept. The reader document is sent only the sections' hrefs and
spans (`readerMapOf`), nothing of the head.

`useBookReadalong(ref, book, readable, enabled?)` picks where the map comes from
(`readalongSource`):

- **The download's copy** (`readalong.json`, see
  [Offline](offline.md#the-read-along-map-in-downloads)), while the server's book
  names that map, names none, or calls its map `stale`. It names none in a list
  row, or offline with the capability unknown.
- **Otherwise the server's** (`useReadalong`, keyed by the map's `generated_at`, no
  retry). A copy that can't be read also falls back to the server's.
- **Never a stale server map.** A stale book with no copy shows nothing. The copy
  shown for a stale book was made for the download's EPUB, the one read, and is
  still checked against the EPUB actually opened (with the server's EPUB opened
  instead, there is none). The download's background refresh takes a map made again.

A map is read once per book. The query last shown stays in the cache, held by an
observer that never fetches (`pinMap`, one map per query client; another book's map,
or one made again, lets the last one go). Its reader form is kept per map object
(`readerMapOfOnce`). So the phone's Text chip, mounted with each full-player open,
neither reads up to 16 MiB again nor walks it again.

Only a map with a sentence (`hasSpans`) reaches the reader. `useBookReadalong` returns:

| Field | Meaning |
|---|---|
| `map` | the sections and spans to send, or null: none to follow |
| `pending` | still reading it |
| `failure` | why there is no map when its read failed (`ReadalongFailure`), else null. It never means "no read-along" (see the failure reasons below the table) |
| `offline` | the device holds no copy, and the server's map either waits for the network or its read got no answer with no network on the device ([`offlineState`](state-and-data.md#offline-states-srcliboffline-statets)). `pending` is false and `failure` is null, so a surface shows nothing (no spinner, no Make), and a map already shown stays meanwhile. A read the server refused is a `failure`, never `offline` |
| `retry` | read it again (offered only when `failure` is `retry`) |

Only the server's 404 `no_readalong` and 409 `readalong_stale`, or the flag off (a
`CapabilityError`), mean there is none (`readalongNone`). The `failure` reasons are:

| Reason | Cause |
|---|---|
| `retry` | a reason that says nothing about the map: a server that doesn't answer while the device has a network, a 5xx, a timeout, a copy that won't read. With no network on the device the read is `offline` instead |
| `signedOut` | a 401, and any failure while the connection needs signing in again |
| `denied` | a 403 |
| `missing` | a 404 without the read-along's own code |
| `ebookChanged` | the server's map was made from another ebook than the downloaded one (see the next paragraphs) |

Only `retry` offers Try again, and none offers Make.

While another copy of the map shown is on its way (the download took it, or the map
was made again), the one shown stays. A reader that has a map never loses it in
between.

**A downloaded EPUB is the book its reader shows**, so a server map made from
another ebook is never paired with it. The download keeps the sha256 of the ebook
its map was made from (`ebookSha256`, `useDownloadedEbookSha`), and a server map
whose `ebook.sha256` differs is not used.

With no sha kept (a download made before it, or one that never kept a map), a
server ebook of another size than the one downloaded (`useDownloadedEbookSize`)
counts as another ebook. The check is `fitsDownload`, the download refresh's own
rule, where a size unknown on either side fits. The download's own copy then stands
in. With no copy, the failure is `ebookChanged`, and the surface says "The
read-along is for a different edition of the ebook" and asks the listener to remove
the download and download the book again.

### The map's times (`mapOnAudio`)

A map's times are whole-book seconds, counted with the file lengths in its
[`audio.files`](../bridge/readalong.md#the-map-audiosilo-readalongv1). The server's
lengths can [change slightly](../bridge/readalong.md#on-the-server) after the map is
made, and over a book of many files that adds up to seconds. So `mapOnAudio` moves each
sentence with the file it starts in, by the difference between that file's start in the
map and in the book:

- Its start stays inside that file.
- Its end stays there too, unless the sentence reads on into the next file and that file
  plays directly after. The end then moves with the next file.

`useBookAudio` gives the book's files: the player's queue while the book is loaded, else
the item's `files`. The queue comes first because the narration's place and a tapped
sentence's seek count from its file starts. The map's files and the book's are matched by
book-relative path, in one Unicode spelling (`pathKey`).

The map is used unchanged when any of these holds:

- the book has one file, or its files aren't known;
- a file before the book's last has an unknown length, or any file in the map has none;
- the map and the book differ in the number of files or in their paths.

When every file starts within 0.05 s (`MIN_SHIFT_S`) of its start in the map, `mapOnAudio`
moves only a file's first sentence, and only to the file's start. A map's times are rounded
to 0.01 s, so without the move that sentence could start a few milliseconds before its file,
and a tap on it would seek to the end of the file before.

Each map object keeps its last moved copy, so asking again with the same files returns
the same object. `useBookReadalong` returns the times already moved. Any other code that
reads a map's times must call `mapOnAudio` first.

### A reading place in the narration (`timeAtCfi`)

The book page's [Listen from where you read](book-page.md#listen-from-where-you-read)
reads a map without the reader. `timeAtCfi(map, cfi)` in `readalong-map.ts` is the
`start` (whole-book seconds) of the last sentence whose CFI is at or before the reading
place. It is `cfiAt`'s way back. It returns undefined for a CFI that names no place, a
place before the first sentence, or a map with no sentence.

Both sides are foliate-js CFIs with offsets in UTF-16 units. The server converts
KOReader's XPointers to that form (see
[`internal/kosync` and `internal/epubpos`](../server/overview.md#internalkosync-and-internalepubpos)),
so the order needs no book. `cfi-order.ts`, pure and tested, reads a CFI as three parts:

- **`cfiPoint(cfi)`** returns the spine step's path (before `!`), the steps inside the
  spine item and the character offset, or null for a CFI the reader never writes (no
  `epubcfi(`, a second indirection, a step that is no number, a temporal or spatial
  offset). A range `epubcfi(P,/S1,/S2)` is its start, `P` then `S1`. An id assertion
  (`[ch01]`, with `^` escaping inside it) and a side bias (`;s=a`) are read past. A
  text step (odd) with no offset is at `:0`.
- **`compareCfi(a, b)`** orders two points by the spine path, then the inner path,
  then the offset. A list that is the start of the other comes first, and an element's
  start (no offset) comes before any of its text.
- **`pointWithin(outer, inner)`** says whether a point is inside the element another
  names.

`timeAtCfi` sorts the map's spans by `compareCfi` once per map, kept in a `WeakMap` by
the map object (a stable sort, so two sentences at one place keep the map's order),
then binary-searches the reading place. A place at an element's start, such as
KOReader's page at a chapter's start (`epubcfi(/6/42!/4/2)`), is at the first sentence
inside that element (`pointWithin`), not the sentence before it.

### The read-along messages

The reader's side of the protocol, in `protocol.ts` and `reader/src/reader.js`,
checked field by field both ways:

| Direction | Message | Meaning |
|---|---|---|
| host -> reader | `readalong {map}` | the map's sections and spans (`{sections: [{href, spans: [{cfi, start, end}]}]}`, times in whole-book seconds, already moved onto the [book's own files](#the-maps-times-maponaudio)), or `null`: none, stop following. A document that never had a map is sent nothing |
| host -> reader (app) | `readalong {length, chunks}` then `readalongChunk {seq, data}` | a map over 256 KB of JSON, as pieces of its text (`readalongMessages`, never cutting a surrogate pair); the reader's `createTextAssembly` refuses any wrong piece, and a wrong map is `none` |
| host -> reader | `position {t, rate, playing}` | the narration's whole-book place, speed and whether it plays: once a second (`POSITION_MS`) while a map is in, and at once on a play, pause, seek or speed change |
| host -> reader | `follow` | turn to the sentence being read and keep following (Back to narration, Follow narration) |
| reader -> host | `seek {t}` | a sentence was tapped: move the narration to its start (`seekBook`, which keeps the play state; `t` at most a week, checked) |
| reader -> host | `following {value}` | the reader follows the narration, or stopped because the listener turned away |
| reader -> host | `readalong {state, unresolved}` | `ok` once a span names a section of this book, else `none`; `unresolved` counts the spans skipped (sent once) |

**The host API** is `useReaderReadalong`, shared by both hosts. Its props:

- `readalongMap`, memoised, because a new identity is sent again;
- `readalongPosition()`, read every second while a map is in, and on the handle's
  `syncPosition()`;
- `followNarration`, to follow as soon as the map is in;
- `onSeek`, `onFollowing` and `onReadalongState`.

The handle's `follow()` sends `follow`. Each `ready`, a reloaded document's too, gets
the map, then the place, then `follow` when the last document last said it followed
(else `followNarration`).

**The narration** is `useNarration(target, host)` in `narration.ts`. The reader
follows only while the player's placed book is this book (`selectPlacedBookKey`).
`readalongPosition()` reads its whole-book place, speed and playing state. The host
is told at once (`syncPosition()`) on play, pause, a speed change or a jump. A jump
(`narrationMoved`) is more than `NARRATION_JUMP_S` (1.5 s) from where the clock would
be. A tapped sentence's `seek` is the store's `seekBook`, only while placed, so a tap
in another book's text plays nothing.

### The core (`reader/src/readalong.js`)

The core is ported from the read-along spike's `readalong-core.js` and tested under
`node:test` (`reader/test/readalong.test.mjs`). `readalong-cfi.test.mjs` resolves the
Bridge's Alice map and EPUB through the vendored `epubcfi.js` on jsdom. The fixtures
in `reader/test/fixtures` are byte copies of audiosilo-bridge testdata.

- **Indexing** starts only once the book shows its first place (`attach` after
  `opened`), because a follow's `goTo` racing the opening one would supersede it.
  Spans sort by time (`indexMap`). A span's section is the CFI's `/6/N` step against
  the sections' own CFIs, else `view.resolveCFI`. Ranges resolve lazily per section.
  A CFI that names nothing is skipped and never breaks the loop.
- **The clock** is a 50 ms tick that reads `PositionClock` and finds the sentence by
  binary search (`spanAt`, held 2 s across a short gap). `PositionClock` holds the
  host's one-a-second samples, moved on at the speed while playing, and never runs
  more than 3 s past the last.
- **A sentence counts as started 0.05 s before its time** (`START_SLACK`), playing or
  paused. After a seek to a sentence's start, the player can report a place slightly
  before it: Android reports whole milliseconds of the file, iOS the start of an audio
  frame. Without the slack, the sentence before stays highlighted while the player is
  paused there. `cfiAt`, which picks the sentence the Text tab opens on, uses the same
  value (`START_SLACK_S` in `readalong-map.ts`), and a test holds the two equal.
- **The highlight** is foliate's annotation drawn with `Overlayer.highlight`. A sentence
  running over the page end turns the page once the narration passes the share of it
  shown.
- **A tap** finds its sentence by CFI order (`findInOrder` on the caret's CFI),
  seeks to its start and follows. For 2.5 s (`SEEK_GRACE_MS`) the core ignores
  samples more than 1.5 s from the tapped sentence, so a late sample doesn't pull the
  page back.
- **Turning away**: a person's move that takes the sentence off the page stops
  following (`following {value: false}`), and one back onto it follows again. A move
  is a page turn, scroll, snap or navigation; never a relayout, nor one that stays on
  the page shown. A seek in the player follows again: a sample 3 s or more (`JUMP`)
  from where the clock would be. It does so only once the reader has followed at
  least once, so the full-screen reader is never grabbed by every seek.
- **One move at a time** (`inTurn`): the tick's, `follow`'s and the host's page
  turns wait for each other. Each is given up after `MOVE_MS` (10 s), since foliate
  never settles a `goTo` whose view a later one replaced.

### Follow narration in the full-screen reader

`ReaderScreen` asks for the map (`useBookReadalong(..., narration.narrating)`). It
sends the map **only while its book is the one the player holds**, because another
book playing has nothing to follow here.

It never sets `followNarration`. Once the reader said `ok`, a pill at the page's foot
says **Follow narration**, and pressing it calls `follow()`. The pill is
`FollowPill` (`readalong-follow`), stacked with the Jump offer and the not-saved
card. Once the listener turns a page away, it says **Back to narration**. While the
pill shows, the page ends `FOLLOW_PILL_ROOM` (48 px) above the foot
(`followPillRoom`), so the pill never covers the last line. The companion's Text tab
does the same.

**No reading-place save while following.** The narration turns the pages, not the
reader, so `onFollowing(true)` drops the save timer and any pending save. Leaving
following (`onFollowing(false)`) schedules the usual debounced save of the page on
screen (`atNow`, the latest `progress`), and every move after that saves as usual. A
map that goes away ends following too, and so does Try again (a new host, which has
followed nothing). The companion's Text tab never saves a reading place at all
([Player UI](player-ui.md#the-text-tab-read-along)).

## Still to come

Known follow-ups:

- a generic save queue shared with progress sync;
- pinch zoom;
- checking a download whose `book.epub` won't read against the server's map by the
  download's sha;
- releasing the pinned map on sign-out.
