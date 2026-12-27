---
title: Podcasts
description: "The player's podcast views: who sees them, the Shows library mode, the show and episode pages, Follow, Home's New episodes, the episode-fetch controller that plays an episode not on the server yet, downloading episodes to the device, finding shows (directory search, a feed address, OPML import and export, Check for new episodes), and what episodes never do."
---

## Scope

The player shows a server's podcast libraries, and lets a listener
[find shows](#finding-shows) to add to them.

The server lists a podcast library (`Library.kind === 'podcasts'`) only to a client
that passes its [podcast gate](../server/auth-and-security.md#podcast-visibility):

- the player from **2.2.0** (`auth.PodcastPlayerMinVersion`). The server checks it
  against `app.json` `expo.version`, which `src/lib/client-id.ts` sends as
  `X-AudioSilo-Client: AudioSilo/<version> (<os>)`;
- the admin console;
- `AudioSilo/dev`;
- any app that lists `podcasts` in `X-AudioSilo-Accepts`. The player does so
  wherever it sends `X-AudioSilo-Client`, so a later gate can go by the list
  alone.

2.1.x and older builds see no podcasts. The first released player with these views
is 2.4.0.

The served `/web` export sends the same headers same-origin. The cross-origin dev
loop (`npm run web` on `:8081`) sends neither, so it shows no podcasts. A
development build can opt in with `EXPO_PUBLIC_IDENTIFY_CROSS_ORIGIN=1`
(`identifiesCrossOrigin` in `client-id.ts`, never true in a production build).

The wire mirror (types, client methods, `PodcastFetchPendingError`, hooks and query
keys) is documented once, with the server protocol it follows, in
[Bridge podcasts: Player](../bridge/podcasts.md#player-phase-2d-1) and
[Player: discovery and OPML](../bridge/podcasts.md#player-discovery-and-opml-phase-2d-2).
This page covers the screens and the controllers. The code is in:

- `src/components/podcasts/`
- `src/playback/episode-fetch.ts` and `episode-fetch-rules.ts`
- `src/downloads/episode-ready.ts`, `latest-episodes.ts` and
  `latest-episodes-controller.ts`
- `src/components/home/{new-episodes-model,use-new-episodes,new-episodes-rail}.ts*`
- `src/lib/library-kind.ts`
- `src/lib/podcast-requests.ts`

## Telling an episode from a book

An episode is an ordinary item. It lives at `/book`, plays through the normal start,
and keeps progress, bookmarks and Up next entries like a book.

Only `GET /item` sends `Book.episode` (`PodcastEpisodeInfo`). The list shapes (Up
next, Continue listening, history) leave it out. So a framework-free reader tells an
episode by its library instead:

- `isPodcastLibrary(l)` (`library-kind.ts`). An absent or unknown `kind` is books.
- `cachedPodcastLibrary(cid, libraryId)`, over the cached library list.
- `podcastLibraryIds(libraries)`, a set of ids for a whole list.
- the `useIsPodcastLibrary` hook.

`episodeAsBook(ep, show)` (`podcast-model.ts`) turns an episode row into the `Book`
that a start, the action menu and the fetch take.

## Reads are core, writes are the module's

- **Reads.** Shows, episodes and `/me/podcasts` are core reads, never gated on a
  capability flag. The player asks for them only for a library of the podcasts kind
  (`usePodcastShows(..., {enabled})`), so a books library never asks.
- **Follow and Unfollow** are `useCapabilityMutation('podcasts', ...)`. The
  module's flag is true only with the toggle on **and** its Bridge online.
  - `FollowButton` (`follow-button.tsx`) is interactive only then, and only for a
    listener who may follow (not `isKidAccount(user)`, not `user.is_demo`).
    Otherwise a followed show shows a read-only **Following** badge, and other
    shows show nothing.
  - Unfollowing a private show opens a `ConfirmDialog` first, since the show leaves
    the listener's lists.
  - Errors become toasts by `apiErrorKind`, never the server's text. The kinds are
    `module_off`, `kid_account`, `demo_account` and `show_not_found`, which also
    refetches the shows.
- **The fetch status** is `podcast_fetch`'s (`usePodcastFetchStatus`).
- **Finding shows**, follow by address and Check for new episodes are the module's
  too (`podcasts`). Search is `podcast_discovery`'s, and OPML is `podcast_opml`'s.
  See [Finding shows](#finding-shows).

## Surfaces

### The Shows library mode

`library-modes.ts` adds the mode `shows`:

- A podcast library offers `['shows', 'folders']` only
  (`availableLibraryModes(caps, podcasts)`). A books library never offers Shows.
- `resolveLibraryMode` maps any book mode to `shows` on a podcast library, so a
  `?mode=authors` link lands on Shows. It maps `shows` to `books` on a books
  library.
- `library-screen.tsx` reads the selected library's kind. On a podcast library it
  passes no connection to `useModeCounts`'s author, narrator and series hooks, so
  those book-only routes are never asked. The count is the number of shows.
- `library-picker.tsx` puts a `microphone` icon beside a podcast library.

`PodcastShowsMode` (`shows-mode.tsx`) shows, from the top:

1. its [actions](#entry-points): Add shows, the More show actions menu, and a line
   while shows are being added;
2. an All / Following chip row with counts;
3. a cover grid of `ShowTile`s.

A `ShowTile` (`show-tile.tsx`) is a `BookCover` on the show's path with
`cover_version`, then the title, then a second line and a "Private feed" badge. The
second line is `New episode {{when}}` when `latest_published` is in the last 14
days, else the author. It is not `CoverTile`, since a show has no book actions or
progress. Pressing a tile pushes `podcastShowHref`.

### The show page

The route is `src/app/(app)/(home,library,search,offline,me)/podcast.tsx`, and the
URL is `/podcast?connection=&library=&show=<path>[&order=newest|oldest]`
(`podcastShowHref`, `parsePodcastParams` in `src/lib/paths.ts`). `/podcast` is in
`BROWSE_PATHS`. `PodcastShowScreen` (`podcast-show-screen.tsx`) names the browser
tab and renders:

- **The hero:** cover, title, author, a collapsible description, the episode count,
  the Private feed badge, `FollowButton` and
  [`CheckEpisodesButton`](#check-for-new-episodes). It adds "Last check failed"
  when `status.error` is set, with no codes for listeners. When
  [`status.secret_missing`](../server/api/reference.md#podcast-read-routes) is
  `true`, the show is `following` and `useAddShowsAccess` is `'allowed'`
  (`FollowButton`'s rule), it shows "This feed's private address is missing. Follow
  it again by its address." in place of "Last check failed"
  (`podcasts.show.secretMissing`). Anyone else, a kid's account or the demo
  included, reads "Last check failed", since the note asks for a follow they cannot
  make.
- **The order control:** `defaultEpisodeOrder(show)` is `oldest` for a `serial`
  show and `newest` otherwise. The segmented control writes `?order=`. The client
  never re-sorts. The server (from 2.4.0) orders by published date, then season and
  episode number, then path, so an undated serial lists as its feed numbers it.
- **`EpisodeList`**, a FlashList over `usePodcastEpisodes` pages.
  - A show link to a library that isn't a podcast library, or isn't there or
    shared (`409`, `404`, `403` on the show list), says the link points nowhere
    (`library.detail.badLink`). It has no Retry, which could not mend the link.
  - `visibleEpisodes` drops `removed && !downloaded`. A removed episode stays,
    marked "No longer in the feed", while its server keeps the file.

#### The episode row

`EpisodeRow` (`episode-row.tsx`) shows:

- the title;
- a meta line (`episodeMetaLine`): the date, the duration when
  `duration_source !== 'none'`, and `episodeLabel`'s `S2 E5` / `E5`;
- Trailer / Bonus / Explicit marks;
- progress, or Finished;
- the state line, unless the episode is finished, first match wins:
  - downloaded to this device (`useDownloadState`): "On this device". This is not
    `episode.downloaded`, which means its server has the file;
  - downloading to this device (`DeviceDownloadLine`): Getting it (with a percentage
    when the size is known) while its server still fetches it, else Queued… or
    that download's progress;
  - otherwise `episodeRowState(ep, pending, canFetch)`: Ready on your server, Plays
    on demand, Getting it (with a percentage when the size is known), Couldn't get
    it, or Not available now.

The two stopped states carry the server's `code`. `rowStateReasonKey(state)` turns
it into the reason line under them (`fetchReasonKey`), on a finished episode too. A
server without `podcast_fetch` reads as `bridge_unavailable`, "Your server can't
download episodes right now.". The player's own fetch of that episode (`pending`)
wins over the list's batched `fetch`.

The row has one button:

- **Play** (Resume once started), through `usePlayBook`;
- or **Try again** (`requestEpisodeFetch(..., {retry: true})`) where
  `canRetryFetch` says so. That is after a failure, or when the episode is not
  available for a reason this build has no sentence for (no code, or an unknown
  one).

A known reason (the module off, no Bridge online, the library not writable) needs a
person first. So Play stays disabled with the reason beside it. An episode on this
device shows no reason and no Try again, and Play stays enabled, because it plays
from the device.

The row's menu is `BookActionsButton` with Add to Up next, Download for offline or
Remove download, and Mark as finished. Tapping the row opens `bookHref`.

### The episode page

`book-page.tsx` renders `EpisodePage` (`episode-page.tsx`) for an item with
`book.episode`. Before the item arrives, it renders it for any item of a podcast
library. The page has:

- a hero with cover, title, a link to the show, date, duration and marks;
- the primary Resume / Play / Try again (`canRetryFetch`, as on a row). A stopped
  state's reason (`rowStateReasonKey`) sits beside the disabled primary button. On
  this device (`useIsDownloaded`) there is no reason and no Try again;
- the book page's `DownloadControl` and `DownloadProgress`
  ([Downloading episodes](#downloading-episodes));
- the description;
- the chapters, through `BookChaptersTab` with `episode`. Its card reads "The whole
  episode", and its parts notice speaks of the episode. Its caption names where the
  Bridge found the chapters ([the Chapters tab](book-page.md#the-chapters-tab));
- `usePodcastFetchStatus` while the episode is not on its server. From 2.7.0 the
  server's `409 show_unreadable` (it can't read the show's folder) reads as an
  `unavailable` status with that code (`unreadableShowStatus` in `hooks.ts`), so
  the page says why ("Your server can't read this show's folder..."), as in
  [Phases](#phases), where the read used to fail.

When `timeline_changed === true` and the listener has a position, a Notice says the
audio changed and the place is kept. Nothing is rescaled.

There is no Generate, community metadata, rating or series. The player's
companion chips and tabs are off for an episode (`useCompanionData` reads
`book.episode` as `off`). The player never asks for community metadata for an
episode: `metaEnabledFor` and `matchableById` in `meta-gating.ts` are false for
`book.episode`, because a feed's tags can carry an ISBN-like
value.

### Wording in the player and on Home

For an episode:

- The full player's progress reads `player.full.percentOfEpisode`
  (`{{percent}}% of the episode`).
- The Now card reads `home.now.throughEpisode` ("through the episode"), with
  `scaleLabelEpisode` for its scale.
- For an episode with no chapters, the Now card skips the "Chapter 1 of 1" line and
  resumes without a chapter in its label. It tells an episode by its library
  (`useIsPodcastLibrary`) before its item loads.
- Up next's Now playing card leaves out a chapter label that only repeats the
  title.

### Home's New episodes

`use-new-episodes.ts` reads `myPodcastsQuery` on each connection that lists a
podcast library. It takes the followed shows that published in the last 14 days
(`recentShows`: at most `NEW_SHOWS` = 8, newest first). It asks each for its newest
`NEW_EPISODES_PER_SHOW` = 5 episodes (`latestEpisodesQuery`, five minutes fresh).

`newEpisodes` (`new-episodes-model.ts`) then:

- keeps those published in the last `NEW_EPISODE_DAYS` = 14 days;
- drops removed episodes, trailers, and any started or finished (`skip`, Home's
  `skipNext`). Continue listening has the started ones;
- sorts newest first, then by key, and caps the shelf.

`NewEpisodesRail` sits after "Next in your series". It has the title "New episodes",
the sub "From shows you follow", and the action "All shows", which selects that
server's podcast library and opens `/library?mode=shows`. Its tiles are `CoverTile`s
captioned `{{show}} · {{when}}`. It renders nothing when empty. Podcasts stay off
the book shelves (a server rule).

## The episode-fetch controller

`src/playback/episode-fetch.ts` is a framework-free zustand store plus functions.
The store (`useEpisodeFetch`) holds one `pending` fetch: key, target, title, show,
start options, `phase`, `status` and `code`. The player's internals never see a
fetch; they get an ordinary start at the end.

### One choke point

`startBookInPlace` (`start-book.ts`) and the player route's auto-start
(`src/app/player.tsx`) hand an episode that needs a fetch to `requestEpisodeFetch`,
never to `playBook`. An episode needs a fetch (`needsEpisodeFetch(book,
podcastFetch)`) when it is not `downloaded` and its server's `podcast_fetch` is
true. An episode downloaded to this device never does, whatever its server holds.
`startBookInPlace` checks `downloadedEntryOf`, not the source: while the server
answers, a downloaded item comes back with the server's source and no `local`. The
player route checks `useIsDownloaded`.

- Any other start ends a fetch in flight first (`cancelEpisodeFetchUnless`), so the
  last tap wins.
- A start that plays the episode itself ends a fetch of it still on its way
  (`cancelEpisodeFetchOf`).
- A start [overtaken](playback.md#last-press-wins) while it looked its episode up
  hands nothing on (`overtaken`). Nor does one the listener paused after
  (`pausedAfter`), since the episode would sound once it is ready.
- Tapping the same episode again joins the fetch, taking the newer start options.

### Phases

The phases are `probing` (the stream is being asked), `waiting` (queued or on its
way), `failed`, `unavailable`, `refused` (`409 fetch_limit`) and `starting`.
A `409 show_unreadable` ends a fetch `unavailable` with that reason and no Try
again: a download would meet the same refusal, so it needs the server's admin.

The wire rules are in [Bridge podcasts](../bridge/podcasts.md#player-phase-2d-1):
probe once, and poll every `max(2, Retry-After)` seconds. On a network error, `429`
or `5xx` back off with `blipDelay`, 2 seconds doubling to 60. Pause in the
background, never POST by itself, abort without a server cancel, and refresh at
ready.

Try again is `retryEpisodeFetch()` from the panel and strip, or
`requestEpisodeFetch(target, book, {}, {retry: true})` from a row or the episode
page. Both POST once, then follow the same handling.

### At ready

At ready the controller reads the item and chapters again and marks the show's
episode lists stale. Then it calls `startBookInPlace(target, opts, {fetched: true})`.

- A `fetched` start never goes back to the controller.
- It plays only while the fetch is still `starting` (`isEpisodeFetchStarting`), so a
  Cancel or another start since then wins.
- A start that fails stops as `failed`. One the listener pressed over ends quietly.

An episode that `advanceTo` hands to a fetch stays at the head of Up next. The
fetched start drops it once it plays (`dropStartedBook`). A failed or cancelled fetch
leaves it queued (see [End of book](end-of-book.md)).

### The fetch UI

**`EpisodeFetchPanel`** takes the full player's place while `pending.key` is the
route's episode. The route never calls `playBook` then. The panel shows:

- the cover, title and show;
- the heading "Getting this episode", or once stopped, "Couldn't get this episode"
  or "This episode can't be fetched now";
- one line under the heading, with a bar:
  - the body while probing;
  - "Waiting for its turn" while queued;
  - the progress while fetching, `{{received}} of {{total}}` or
    `{{received}} so far` with `formatBytes`;
  - the reason once stopped. Reasons read through `fetchReasonKey(code)`, with a
    generic fallback;
- Cancel, and Try again only when stopped.

**`EpisodeFetchStrip`** is the compact form, in `DockedPlayer` (wide) and
`MiniPlayer` (phone, player closed). While another book plays, the strip sits above
that book's controls. That book keeps playing until the episode replaces it at ready
(decision 6.4).

**The iOS 26 `AccessoryPlayer`** has no room for the strip:

- with nothing playing, the bottom accessory is the fetch itself
  (`AccessoryEpisodeFetch`, with its Try again and Cancel);
- with a book playing meanwhile, the regular accessory's second line says how the
  fetch is going (`useEpisodeFetchLine`).

A browser's autoplay rule may refuse a start long after the tap. That takes the
existing "refusal is a pause" path, and the episode loads paused.

## Finding shows

A listener can add shows to a podcast library from the player:

- search a podcast directory;
- follow a feed by its address;
- import an OPML list from another app;
- export the shows they follow;
- ask a followed show to check for new episodes.

The wire rules (search on submit, artwork through the proxy, the import waves,
export with the `Authorization` header) are in
[Bridge podcasts](../bridge/podcasts.md#player-discovery-and-opml-phase-2d-2). This
section covers the screens.

### The page

The route is `src/app/(app)/(library)/find-shows.tsx`. It is the Library tab's own
page, so a cold link lands in the Library and Back returns there. The URL is
`/find-shows?connection=&library=[&section=search|address|import]`
(`findShowsHref`, `parseFindShowsParams` in `src/lib/paths.ts`, `openFindShows` in
`src/lib/open.ts`). `/find-shows` is in `BROWSE_PATHS`.

`FindShowsScreen` (`find-shows-screen.tsx`) runs in `ContentScope`, so it is scoped
to its own `?connection=` like the show page. Its title, on the page and the browser
tab, is **Add shows**.

**Access** is `useAddShowsAccess(cid)` (`shows-actions.tsx`):

- `kid` for a kid's account;
- `demo` for the demo;
- `unknown` while `/server` isn't known;
- then `allowed` only with `podcasts === true` (the module on and its Bridge
  online);
- else `unavailable`.

Anything but `allowed` is a sentence instead of the page. A kid reads "Ask a
grown-up to add shows." and the demo "The demo can't add shows."

`unavailable` is `AddShowsUnavailable` (`add-shows-unavailable.tsx`). The `podcasts`
flag is the module's toggle and its Bridge in one, so the server's admin
(`useAdminServerUrl`) is told which it is. `useAdminModules` reads
[`GET /admin/modules`](../server/api/reference.md#get-apiv1adminmodules):

| The module | The admin reads | The button opens |
|---|---|---|
| `enabled: false` | "Podcasts are turned off" | Server > Settings > Modules |
| `bridge_state: "offline"` (no Bridge paired too) | "Your Bridge is offline" | Server > Settings > Bridge |
| `bridge_state: "no_feature"` | "Your Bridge can't add shows", with the advice to update it | Server > Settings > Bridge |

- The page reads the modules again every `BRIDGE_IDLE_POLL_MS` while its screen is
  focused and the app is in the foreground, after a failed read too. A refusal (an
  older server's `404`, a `401` or a `403`) stops it.
- Once the module is `active`, the page reads `/server` again, which opens Add shows.
- Everyone else reads "Adding shows isn't available right now", and their player
  never asks for the modules. An admin reads the same after a failed read, from a
  server without the route, and for a `bridge_state` this build doesn't know.

While access is `unknown`, `FindShowsAccessState` reads `/server` through
`useDialogRead`. Held with nothing kept, it is the offline state. A refused read is
`ServerRefusal`. A failed one says "Couldn't check whether you can add shows."
(`podcasts.find.accessFailed`) with Retry while online, and keeps that sentence with
Retry busy while it is asked again. Otherwise it is the skeleton.

A link whose `library` the server lacks shows `library.detail.badLink`, but only
from a read of the libraries settled since the page opened on that library. A kept
list may predate the library, so the page reads it once more on opening when the
kept list lacks the library or its last read failed. The server leaves podcast
libraries out while the module is off, so the page counts as opened again once
podcasts are back. While the list is held or
failed, the page stays, so a typed address, kept results and a running import are
not dropped.

Offline (`useDeviceOnline`, or the search held), each section says "You're
offline. Reconnect to find or add shows." and holds what needs the server. That is
Search and the provider control, each result's Follow, the feed address's Follow
(its keyboard Go too), Choose a file, Try again and a row's retry. A file picked
while the network dropped is not sent. Stop still works.

**Sections** come from the flags (`availableSections` in `find-shows-model.ts`, in
`FIND_SHOWS_SECTIONS` order):

- Search, with `podcast_discovery`;
- Feed address, always;
- Import a list, with `podcast_opml`.

`resolveSection` takes the link's `section` when it is offered, else the first. A
`SegmentedControl`, shown when more than one is offered, writes `?section=`.

The import (`useOpmlImport`) is held at page level. So it carries on while another
section shows, and ends with the page or with a switch to another connection or
library.

### The sections

#### Search

**Search** (`directory-search.tsx`) is one `FlatList` holding the page head, the
form, the results and, as its footer, the follow requests. The form has a provider
`SegmentedControl` (only when Podcast Index is available), the field and Search.

- Too short a search shows "Type at least 2 characters." and sends nothing.
- The caption `Results from {{provider}}` credits the directory.
- A refusal reads through `searchErrorCopy`, with the `Retry-After` seconds when
  known, above **Search again**.
- A search read again that failed keeps its results under "Showing the last results
  for ..." (`podcasts.find.search.lastResults`) with the failure and Search again.
  While it is asked again the line reads "Searching..." and the failure is hidden.
  Offline, the kept results show under the same line, with no Search again. The
  same search submitted again is asked only after a failure, and not while that
  ask runs.
- On search, a `no_library_access` means the server shows this client no podcasts
  (an older player, or one that sends neither header). It reads "This app can't use podcasts on this
  server. Update the app, then try again."

`DiscoveryResultRow` (`discovery-result-row.tsx`) shows:

- the artwork (`DiscoveryArtwork`, `discovery-artwork.tsx`, with the retry schedule
  in `artwork-retry.ts`);
- the title, author and episode count;
- `View on {{provider}}` (`provider_url`, opened outside the app);
- **Follow**. It becomes **Adding** on a `202` (a request), or **Following** with
  **Open show** on a `200`. The follow sends the result's `title`, so its request
  row is named (on a server with `podcast_request_dismiss` only, see
  [the hooks](../bridge/podcasts.md#player-discovery-and-opml-phase-2d-2)).

A show the listener already follows in this library reads **Following** with
**Open show** from the start. `DirectorySearch` reads the library's shows
(`usePodcastShows`) and matches a followed show's `feed_url` against each result's
feed address. `feedAddressesOf` gives the address both over `http` and over
`https`, so a feed that moved from one to the other still matches the address the
directory lists. When two shows give the same address, the show whose own address
it is wins. A private feed lists no `feed_url`, so it is never matched.

An Adding result reads its request live (`useFollowRequests`, `requestEnd` in
`find-shows-model.ts`):

- ended `done` with a show, it turns Following with Open show;
- ended `cancelled`, it shows **Cancelled** beside Follow again;
- ended otherwise, it shows **Couldn't add** beside Follow again;
- once a read list no longer holds the request (`requestEnd` answers `unknown`;
  the server lists a week's requests), the result offers Follow again alone.

A Follow that ended `cancelled` or failed never hides a show the library's list
already holds as followed. That result stays Following with Open show.

The country is `deviceCountry()` (`discovery-country.ts`).

#### Feed address

**Feed address** (`follow-by-url.tsx`) has the address field with a hint, a
**Private feed** switch ("For a feed made just for you, like a paid or member
feed..."), and **Follow**.

- `feedAddressProblem` refuses an empty, non http(s) or over-2,048-byte address
  locally.
- A refusal from the server reads through `followByUrlErrorKey`.
- A `200` says `You follow {{title}}.` with Open show. When it was asked as private
  but the library already has the show as a public feed, it says `followingPublic`
  instead ("It was already in this library as a public feed, so it isn't
  private.").
- A `202` says "Adding the show. It appears in Shows once it's ready." It keeps
  the request's id and reads it live from the follow requests (`requestEnd`), so
  the line turns into the end:
  - `You follow {{title}}.` with Open show once it ended `done`, named as its
    request row is (`requestLabel`);
  - "Couldn't add the show." and the request's reason (`RequestReason`, see
    [Follow requests](#follow-requests)) once it failed;
  - "Adding the show was cancelled." once cancelled;
  - nothing once the list no longer holds it (dismissed, or past the list's
    week). It never reads "Adding" again.

#### Follow requests

**Follow requests** (`follow-requests.tsx`) sit under Search and Feed address, as
"Shows being added". They list every open request, then the ten newest ended ones.

Requests for the same feed share one row (`requestsByFeed`), which shows the open
request, else the newest. The server lists a request's feed by host only, so
`src/lib/request-feeds.ts` remembers the feed of each request this player made. It keeps
them in memory only, because an address may be private. After a restart, each request
has its own row.

Each row has:

- its name (`requestLabel`): the added show's title from the library's show list,
  else the request's `title` (a directory result's, or an imported list's), else
  its redacted feed label. The feed label sits under a name as a caption;
- its state (`requestStateKey`): Waiting for its turn, Adding, Added, Couldn't add,
  or Cancelled;
- the Private feed badge;
- the reason for a failed one (`RequestReason`, `request-reason.tsx`, in the words of
  `requestReasonKey`). For a feed on a local network (`blocked_address`), an admin
  reads the Bridge setting to change (`podcasts.allow_networks`, with its environment
  variable) and gets a link to the User Guide's
  [Feeds on your local network](/users/getting-started/running-a-bridge#feeds-on-your-local-network).
  Anyone else reads that the person who runs the server can allow it. The feed address
  form and the import's rows word it the same way;
- Open show once done;
- **Dismiss** (a close button, labelled `Dismiss {{title}}`) on a `failed` or
  `cancelled` row, with capability `podcast_request_dismiss`
  (`useDismissPodcastRequest`). It dismisses the feed's other failed and cancelled
  requests first, so none of them takes the row's place. A request leaves the list on a
  `204`, and on the server's `404 request_not_found` too. Any other failure toasts
  "Couldn't dismiss that. Try again."

It polls through `useFollowRequests` only while one is open and the page is
focused.

#### Import a list

**Import a list** (`opml-import-panel.tsx`) starts with an intro and **Choose a
file**. `pickOpml` picks the file:

- `opml-pick.web.ts` is a hidden file input accepting
  `.opml,.xml,text/x-opml,text/xml,application/xml`. It resolves null on its
  `cancel` event.
- `opml-pick.ts` is expo-file-system's `File.pickFileAsync()` with no type filter,
  since OPML has no system type on iOS. It sends `file.bytes()`.

A file over 1 MiB, or one that can't be read, is a line of its own, and nothing is
sent.

Once a file is picked, the panel shows:

- the file name;
- the summary, `{{settled}} of {{total}} shows followed or being added`
  (`importProgress`). Duplicate and invalid rows don't count;
- the status line: a countdown to the next batch, ticking with `useNow` while the
  import runs. A `429` wait reads "Imports can run about once every 30 seconds.",
  and a `503` one "Your server is busy.";
- **Stop** while it runs;
- **Try again** once it stopped, stalled or failed, or ended `done` with
  `unavailable` rows (`canRetryImport`);
- one row per subscription, by `outline_index`.

A failed upload's line reads through `importFailureKey`. `no_answer` (which
failures count is in [Stopping](../bridge/podcasts.md#the-import-waves)) reads
"Your server didn't answer in time, but it may still be adding the list's shows.
Look in Shows in a few minutes, or try again: shows already added are skipped."
`server_timeout` reads "Your server stopped before the end of the list. Shows
already added stay. Try again to add the rest."

**The rows.** Each row reads `Entry {{index}}`, its name and a state
(`importRowKey`). The name is the list's own (`outlineEntries`: the outline's
`title`, else its `text`), with any web address in it redacted as the server
redacts a follow's title (`feed-redact.ts`, read as the file is read, so Try again
sends the redacted name too). It is cut on a character boundary at 1,000 UTF-8
bytes, the [server's limit](../server/api/reference.md#podcast-follow-requests)
(`truncateUtf8` in `src/lib/utf8.ts`). A name that is only an address gives way
to the show's folder, else the row's redacted address. The state is one of:
Following, Already following, Being added, In the list twice, No usable feed
address, Waiting for the next batch, Can't be added right now, Couldn't add, or
Cancelled.

- The rows are read live against the follow requests (`liveImportRows`). A queued
  row whose request ended `done` reads Following, one that ended `cancelled` reads
  Cancelled, and otherwise it reads Couldn't add with the request's error.
- A Couldn't add row carries its reason (`importRowReasonKey`). That is the failed
  request's words when the requests list it (for `recently_failed`, the request the row
  names), else the row's code. `recently_failed` then reads "It couldn't be added a short
  while ago."
- A row that is Couldn't add or Cancelled, and whose address the file holds
  (`outlineFeeds`, `rowFeedUrl` in `opml-feeds.ts`), has its own **Try again**
  (`canRetryRow`, `retryRow`), unless only a change elsewhere can help
  (`PERMANENT_REFUSALS` in `opml-waves.ts`: `privacy_conflict`, `invalid_feed_url`,
  `blocked_address` and the account refusals). What it sends is in
  [The import waves](../bridge/podcasts.md#the-import-waves).
- A queued row whose request was dismissed since it ended (in the requests list,
  or on another device) keeps the state it ended in (`withEndedRequests`).
- A row's Private feed badge shows only when it has a usable feed (not `invalid` or
  `duplicate`, and `feed` set).
- A row with no label shows only its entry and status.

**A `done` import's line** is the first of these that applies:

1. "The last shows are still being added." while a row is still queued
   (`stillAdding`);
2. `{{count}} shows can't be added right now. Try again later, or ask the person who runs your server.`
   when `unavailable` rows remain (`unavailableRows`);
3. `doneFailed` ("Done. 3 shows couldn't be added. You can try each one again
   below.") when Couldn't add rows remain (`failedRows`);
4. "All done.".

### Entry points

**Shows mode** (`shows-mode.tsx`) puts `ShowsActions` (`shows-actions.tsx`) at the
end of the sub-nav row on tablet and desktop (`SubNavActions`, id `shows-actions`),
and above the grid on a phone. The actions are:

- **Add shows** (`useOffersAddShows`), when access is `allowed`, and for the server's
  admin while the server sends `podcasts: false`, since the page then says what to fix.
  In practice that is a Bridge that is offline or can't add shows. With the module off,
  the server lists no podcast library, so only a page already open or a link reaches
  "Podcasts are turned off". A server that sends no `podcasts` flag offers nothing;
- the **More show actions** menu with **Export my shows** (`podcast_opml === true`,
  not the demo). Export works with the module off, so it isn't on the Find shows
  page.

`FollowRequestsNotice` beside them reads "Adding 2 shows" while this library's
requests are open, and opens the page.

A library with no shows gets an **Add shows** action in its empty state ("Search a
directory, paste a feed address or import a list from another app.") by the same rule.

**Export** (`opml-export.ts`, `useExportShows`) saves
`audiosilo-subscriptions.opml` through the Journal's `saveExport` (mime
`text/x-opml`, UTI `public.xml`). It then toasts `exportToast`'s counts: "Exported 3
shows", "1 private show left out. Private feeds are never exported.", and the shows
without a public address left out. A refusal is a toast by `exportErrorKey`.

### Check for new episodes

`CheckEpisodesButton` (`check-episodes-button.tsx`) sits in the show page's hero
beside Follow. It shows only for a followed show, and only when `useAddShowsAccess`
is `allowed`.

After a `202` the button reads "Asked the server to check" while the check runs.
The listener can't read the poll job, so the player watches the show. It reads
the show list every 3 s (`CHECK_POLL_MS`) until the show's `status.last_checked`
moves, then reads the show's episodes again. It stops waiting after two minutes
(`CHECK_WAIT_MS`), reading the show list and episodes once more, or when the
page closes.

A caption beside the button says what the check found once it ended: `{{count}}
new episodes` or "No new episodes". The count is the larger of the show's
[`status.new_episodes`](../server/api/reference.md#podcast-read-routes) (from
2.8.0) and its gain (the show's `episode_count` now, less its count when the check
was asked), or the gain alone when `new_episodes` is absent or `null`. A failed check has no caption, since the show page's own line says it
failed. Otherwise, while no check runs, it reads `Checked {{when}}`, the relative
time of `last_checked`. A retention prune in the same poll can make the gain read
low; it never reads below "No new episodes".

The server indexes the new episodes a little later, since its scan is rate
limited. After a check that did not fail, while the gain is below
`new_episodes`, the button keeps reading the show list and its episodes every
`CHECK_POLL_MS`. It stops when the episodes arrive, when the show's
`latest_published` changes (a feed at the Bridge's episode cap, whose count
never rises), or after `CHECK_WAIT_MS`. A tick never cancels a read still
running (`cancelRefetch: false`), so a slow read lands.

Refusals read through `checkErrorKey`, such as "Checked less than a minute ago.
Try again shortly." for `checked_recently`.

All copy for these screens is under `podcasts.find.*`, `podcasts.import.*`,
`podcasts.export.*`, `podcasts.check.*` and `podcasts.requests.*` in all six
locales. None of it says "Bridge" or shows the server's English.

## Downloading episodes

An episode downloads to the device like a one-file book, through the downloads
store ([Offline](offline.md#an-episode-not-on-its-server-yet)).

- **Where.** The episode page's `DownloadControl`, and the row's `...` menu
  (`useBookActions`). Both follow `offersEpisodeDownload`: always for an episode on
  its server, and otherwise not while its state is `unavailable`. The control is
  disabled then. A row hands the menu the episode it lists (`episodeAsBook`), so
  the menu knows it is an episode. On the web it looks the item up once it opens,
  to learn whether the browser plays it directly. A tile of a podcast library
  carries no `episode`, so its menu looks the item up first too.
- **Not on its server yet.** The download
  [waits for its server](offline.md#an-episode-not-on-its-server-yet), then joins the
  queue. The control reads "Getting it on your server · Cancel", and the progress line
  `Getting it on your server {{percent}}%` once the server knows the size.
- **On start.** `maybeAutoDownloadCurrent` downloads a started episode only when
  `autoDownloadEpisodes` is on, then under the books' network rule
  ([Auto-download on play](end-of-book.md#auto-download-on-play)).
- **The latest ones.** `keepEpisodes` keeps the newest 1, 3 or 5 episodes of each
  followed show on the device, only those already on their server
  ([Keep the latest episodes](offline.md#keep-the-latest-episodes-latest-episodests--latest-episodes-controllerts)).
- **Playing.** An episode on the device plays from it with no server fetch, from
  every start path ([One choke point](#one-choke-point)). A streaming episode moves
  onto its download when it lands, as a book does
  ([Downloaded while streaming](offline.md#downloaded-while-streaming)).
- **Finishing.** "Remove a download when you finish the book"
  (`autoDeleteFinished`) removes a finished episode's download as it does a book's. One
  that Keep the latest episodes downloaded goes when it is finished, whatever that
  setting says.
- **Downloads page.** Episodes have their own "Podcast episodes" section
  ([The Downloads page](offline.md#the-downloads-page)). The car's Downloads tab
  lists them with the books
  ([What the snapshot holds](native-integrations.md#what-the-snapshot-holds)).
- **The server.** Nothing changes on the wire. The device's copy is invisible to the
  server, so it never holds the server's file against the show's retention.

## What episodes never do

- **Keep-ahead.** It plans books only, and episodes have
  [a planner of their own](offline.md#keep-the-latest-episodes-latest-episodests--latest-episodes-controllerts). It tells a queued episode by its library,
  since the queue's list shape has no `episode`.
- **Send to watch.** The tile menu leaves it out for an episode
  ([Apple Watch](apple-watch.md)).
- **Cast.** `NowPlaying.episode` hides the Cast button (`castButtonModel`), except
  while a session is already connected, so it can be stopped. Cast tokens never
  cover podcasts. An episode started while a book is cast is refused before a token
  is asked (`CastBlockedError` `episode`, toast `cast.blocked.titleEpisode`), and a
  server's `403 not_a_book` reads the same. See [Chromecast](chromecast.md).
- **Open the end credits.** `startBookEndWatch` drops the episode from Up next.
  With auto-play on and not under the sleep timer (nor after a pause just as it
  ended), it starts Up next's head only
  (`resolveUpNext(..., {queueOnly: true})`), never a series or folder next.
  Otherwise playback stops, and a full player left open on it closes once the app is
  in the foreground. See [End of book](end-of-book.md).
- **Kids mode.** `kidsLibraries` drops podcast libraries from kids mode and its
  library picker. `kidsCollectionSections` leaves out any item of a podcast library
  (or with `episode`) in a shared collection (decision 6.2). A collection's items
  carry no `episode`, so collections mode waits for the library list. When the list
  can't be read, it falls back as an unreadable shelf does (downloads, else the
  error), on the kids screen and in the car. Its offline stories leave out a
  downloaded episode (`kidsDownloads`), even one a grown-up on the same account
  downloaded.
- **Join Home's book shelves.** `bookRowTest(groups)` (`home-model.ts`) tells a
  progress row's kind by its library. Next in your series (and the `/next`
  questions behind it), the smart shelves and Recently finished hold books only. A
  server whose list is still loading counts as no books yet; one whose list failed
  counts as books.
  - It returns `{ isBook, pending }`. While a row's server is `pending`, the shelf
    it could fill keeps its place with a `ShelfSkeleton` instead of vanishing and
    coming back. For Next in your series that is only for a row whose server has
    `next_book`; for the smart shelves, only when the held rows could make one.
  - Episodes still never appear once the list is in.
  - The Now card, Continue listening and Favourites show episodes like books. New
    episodes is their own rail.

Listener copy never says "Bridge" and never shows the server's English. Refusals
read through `fetchReasonKey` and the follow error keys, in all six locales
(`locales.test.ts` checks every `podcasts.fetch.reason.*` key).

## Tests

`src/testing/podcast-fixtures/wire-2b.json` is the server's
`internal/podcast/testdata/phase2c2/wire-2b.json`, byte-identical.
`src/testing/podcast-fixtures.ts` holds show and episode fixtures.

- **`client.test.ts`** covers each method's request and the 503 decoding: header
  and body `Retry-After`, an HTML 503, and `fetch_limit`.
- **`episode-fetch.test.ts`** drives the controller on fake timers: ready, polling,
  failed with no POST, one POST on Try again, background pause, abort, profile
  switch and connection removal, `fetch_limit`, and `identity_changed`.
- **`start-book.test.ts`** and **`player-route.test.tsx`** cover the choke point,
  including an episode on the device starting with no fetch.
- **`episode-ready.test.ts`** drives the downloads wait on fake timers: the probe,
  the poll, the turn limit of three, the background pause, a failed fetch, the Retry
  POST and a cancel. **`store.test.ts`** in `src/downloads/` covers an episode's
  download through the queue and through the wait.
- **`podcast-model.test.ts`**, **`library-modes.test.ts`** and
  **`new-episodes-model.test.ts`** cover the rules.
- Component tests cover the show page, rows, the panel and strip, the Library and
  Home.

### Finding shows tests

The server's goldens are copied byte-identical into
`src/testing/podcast-fixtures/phase2c3/` and read through
`src/testing/podcast-fixtures-2c3.ts`. The list and the SHA-256 check are in
[Player: discovery and OPML](../bridge/podcasts.md#player-discovery-and-opml-phase-2d-2).

- **`client.test.ts`** covers each new method's exact URL, body and headers, and
  the refusal codes through `apiErrorKind` (with `retryAfterSeconds` read and
  absent).
- **`hooks-podcasts.test.tsx`** covers the search and provider queries, the follow
  and check mutations' cache writes, and `useFollowRequests`' polling: only while
  open, stopping once all ended, and the show list read again at `done`.
- **`opml-waves.test.ts`** drives the wave controller on fake timers: the queue-cap
  shape to `done`, `Retry-After` honoured, stalled, `unavailable` with no loop, a
  failed private request queued again by the next wave, stop and dispose sending
  nothing more, polling stopping, and the background pause.
- **`use-opml-import.test.tsx`** covers its hook.
- **`find-shows-model.test.ts`**, **`podcast-requests.test.ts`**,
  **`request-feeds.test.ts`** and **`paths.test.ts`** cover the rules.
- Component tests cover the page and its gating (an admin's reasons included), the
  search and result rows, the artwork retry, the feed address, the follow requests, the
  import panel, the web picker, export, the Shows mode's actions and the check button.
