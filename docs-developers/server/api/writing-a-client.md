---
title: Writing your own client
description: "How to build an app on the AudioSilo server API: ask what a server supports, get a key, name your app, list what it can show, read libraries, play a book, save the place, show ebooks with the read-along map, and keep working when the server is updated."
---

AudioSilo is a self-hosted audiobook server. People run it at home, and its
players read a library and save listening places through a JSON API. Your own app
can use the same routes. This page covers what a client has to do, and links to
the pages that describe each route.

Build on the routes [API stability](stability.md#route-tiers) calls Stable. They
keep working within `/api/v1`. The examples use a made-up app called Earmark, and
run in bash or zsh. If you have no server to try them on, start with the
[quick start](/users/getting-started/quickstart-docker).

## Ask what the server supports

[`GET /api/v1/server`](reference.md#get-apiv1server) needs no sign-in. Call it
first:

```sh
SERVER=https://books.example.com
curl "$SERVER/api/v1/server"
```

- **`capabilities`** says which features the server has. Read a missing flag as
  `false`. See
  [Capability flags](index.md#capability-flags---gate-your-features).
- **`accepts`** lists the kinds of content the server hides from an app until the
  app says it can show them ([below](#say-what-your-app-can-show)). Servers before
  2.8.0 don't send it.

A server with the default settings has a self-signed certificate, which `curl`
refuses unless you pass `-k`. Use `-k` only on your own network.

## Get a key

Every route below needs a bearer token. For your own use, make a
[personal API key](/users/listening/api-keys) on your account page in the player.
It acts as you, so it reaches what you can reach. It can't create other
credentials ([Personal API keys](index.md#personal-api-keys)).

**Make one key for each app.** For each key, the server remembers the last app that
used it and what that app can show. You can also revoke one app's key without
stopping your other apps.

An app that other people install can pair with their server as AudioSilo's players
do. See [Getting a session token](index.md#getting-a-session-token).

## Name your app

Send `X-AudioSilo-Client` with every request, as
`<app>/<version> (<platform>)`:

```
X-AudioSilo-Client: Earmark/1.0.0 (ios)
```

Use your own name, not `AudioSilo`. The server treats that name as one of its own
players, and uses the version to decide what that player can show. The allowed
characters and lengths are in
[Client identification](index.md#client-identification-x-audiosilo-client).

## Say what your app can show

Older AudioSilo players would show some kinds of content wrongly, so the server
hides those kinds from any app that doesn't say it can show them. List the ones
your app handles in `X-AudioSilo-Accepts`, separated by commas:

| Kind | What the server then shows your app |
|---|---|
| `podcasts` | podcast libraries, with their shows, episodes, episode progress and the [podcast routes](reference.md#podcasts) |
| `narration-ebooks` | an ebook that a [Bridge](../../bridge/readalong.md#from-the-narration), AudioSilo's optional companion container, made from a book's narration. With it come its [read-along map](#follow-along-with-the-narration) and the reader's saved place |

For example, this request lists your libraries, podcast libraries included:

```sh
TOKEN=YOUR_API_KEY
HEADERS=(-H "Authorization: Bearer $TOKEN"
  -H "X-AudioSilo-Client: Earmark/1.0.0 (ios)"
  -H "X-AudioSilo-Accepts: podcasts,narration-ebooks")
curl "${HEADERS[@]}" "$SERVER/api/v1/libraries"
```

```json
{
  "libraries": [
    { "id": 1, "name": "Audiobooks", "kind": "books", "default_view": "hybrid", "sort_order": 0 },
    { "id": 2, "name": "Podcasts", "kind": "podcasts", "default_view": "hybrid", "sort_order": 1 }
  ]
}
```

An admin's key also gets each library's folder, as `root`. The server lists no
podcast library while its admin has podcasts turned off.

The list gives no access. Your app still sees only what the key's owner can
reach. The server leaves out a kind you don't list, and sends no error. The library
isn't listed, or the book has no `ebook`.

**Send both headers with every request.** The server keeps the last list for
requests that can't carry a header, such as an audio or cover link with
`?token=`. Two rules decide when it uses that list:

- The list holds only for the app name and version that sent it. After your app
  updates, the server ignores the old version's list until the new version sends
  its own.
- A request with no `X-AudioSilo-Client` uses the stored list only if the app that
  last named itself on this key sent it. Two apps on one key would change each
  other's answers.

[Content an app can show](index.md#content-an-app-can-show-x-audiosilo-accepts) says
how the server reads the list and how to clear it.

**A web app on another origin** needs the server's admin to add that origin to
[`cors_origins`](index.md#cors). A server before 2.8.0 doesn't allow
`X-AudioSilo-Accepts` from another origin, and the browser then blocks the
request. Call `GET /server` without it, and send it only when the answer has
`accepts`. Native apps can always send it, because an older server ignores it.

## Read the libraries

Check each library's `kind` before you read it:

- `books`: list its books with
  [`/books`](reference.md#get-apiv1librariesidbooks);
- `podcasts`: list its shows and their episodes with the
  [podcast read routes](reference.md#podcast-read-routes);
- anything else: skip it. A later server can add a kind.

```sh
curl "${HEADERS[@]}" "$SERVER/api/v1/libraries/1/books?limit=200"
curl "${HEADERS[@]}" "$SERVER/api/v1/libraries/2/podcasts"
curl "${HEADERS[@]}" -G "$SERVER/api/v1/libraries/2/podcasts/episodes" \
  --data-urlencode "show=Example Show"
```

`/books` and the episode list come in pages. While an answer has a `next_cursor`, ask
again with it as [`cursor`](index.md#pagination).

A book, a show or an episode is addressed by its library id and its path, never by a
database id. The path goes in [`?path=`](index.md#path-addressed-content-path), or in
`?show=` for a show's episodes. It is the `rel_path` of a book and the `path` of a show
or an episode.

## Play a book and save the place

Read the book with [`/item`](reference.md#get-apiv1librariesiditem). Its `files` are
the audio files in playing order. Then ask for a file with
[`/stream`](reference.md#get-apiv1librariesidstream), by the **file's** `rel_path`
and not the book's:

```sh
BOOK="Brandon Sanderson/Mistborn/The Final Empire"
curl "${HEADERS[@]}" -G "$SERVER/api/v1/libraries/1/item" \
  --data-urlencode "path=$BOOK"
curl "${HEADERS[@]}" -G "$SERVER/api/v1/libraries/1/stream" \
  --data-urlencode "path=$BOOK/01.mp3" -o 01.mp3
```

`/stream` answers Range requests, so a player can seek. A player that can't send a
header can put the key in the URL, as
[`?token=`](index.md#media-requests-token---media-gets-and-the-calendar-feed-only).

An episode streams the same way, by its own `path`. The server may not have downloaded
it yet (`"downloaded": false`). See
[Podcast fetch status and Retry](reference.md#podcast-fetch-status-and-retry).

[`GET .../progress`](reference.md#get-apiv1librariesidprogress) answers the saved
place, or `{"progress": null}` for a book that was never started.
[`PUT .../progress`](reference.md#put-apiv1librariesidprogress) saves one:

```sh
curl "${HEADERS[@]}" -X PUT -H "Content-Type: application/json" \
  "$SERVER/api/v1/libraries/1/progress?path=Brandon%20Sanderson/Mistborn/The%20Final%20Empire" \
  -d '{
    "position": 12043.6,
    "duration": 88347.4,
    "finished": false,
    "playback_speed": 1.25,
    "device_id": "earmark-phone-1",
    "updated_at": "2026-12-19T19:42:07Z"
  }'
```

- `position` is in seconds from the start of the whole book. Add the `duration` of each
  file before the playing one to the place in that file.
- `updated_at` is when the listener was there. The newest save wins, and the answer is
  the place the server kept. So after listening offline, send the real time.

A player that also records what was heard, for the listener's history, posts events
instead ([`POST /me/listening/sync`](reference.md#post-apiv1melisteningsync)).

## Show a book's ebook

A book with an ebook carries an `ebook` object. Read its `source`:

- no `source`: the book's own `.epub`;
- `"transcript"`: text a Bridge wrote down from the narration. It can have
  mistakes, so label it. AudioSilo's players say "From the narration".

Fetch the file with [`/ebook`](reference.md#get-apiv1librariesidebook). Its `?path=`
is the book's own path, not the path in the `ebook` object. The route takes the
token in the `Authorization` header only, never as `?token=`.

## Follow along with the narration

When a book's `readalong.state` is `ready` on `/item`,
[`/readalong`](reference.md#get-apiv1librariesidreadalong) returns a map of where
each sentence of the ebook is spoken. The map's
[format](../../bridge/readalong.md#the-map-audiosilo-readalongv1) is
`audiosilo-readalong/v1`. Each entry in a section's `spans` is one sentence:

- `cfi` is its place in the EPUB, as an
  [EPUB Canonical Fragment Identifier](https://idpf.org/epub/linking/cfi/);
- `start` and `end` are seconds from the start of the whole book.

To highlight the sentence being read:

1. Fetch the EPUB and the map. The map's `ebook.sha256` must be the SHA-256 of
   the EPUB you hold.
2. Turn the playing file and its position into whole-book seconds. The map's
   `audio.files` lists the files in order, with the lengths its times count on. Its
   paths are relative to the book. For the closest highlight, add up those lengths. The
   server's own can differ slightly, so with them the highlight can be seconds out in a
   book of many files.
3. Find the span whose `start` and `end` hold that time.
4. Resolve the span's `cfi` in the page you show, and highlight it.

To play from a sentence the reader taps, find its span and seek to `start`. If you
added up the map's lengths, use them here too, to find the file and the position in it.
The place you [save](#play-a-book-and-save-the-place) still counts on the server's
lengths.

Each `cfi` is a **range** CFI (`epubcfi(/6/4!/4/2,/1:0,/1:118)`), with a start and
an end. Your EPUB library has to resolve a range, not only a point. Two JavaScript
libraries turn one into a DOM range:
[foliate-js](https://github.com/johnfactotum/foliate-js/blob/main/epubcfi.js), which
AudioSilo's own reader uses, and
[epub.js](https://github.com/futurepress/epub.js/blob/master/src/epubcfi.js). Both
call it `toRange`.

The server doesn't offer EPUB 3 Media Overlays (SMIL), the EPUB standard's own way to
tie text to audio. They need an element with an id around each sentence, and most
ebooks have none. The map leaves the ebook file as it is.

A `409 readalong_stale` means the ebook or the audio changed after the map was
made. Hide the follow-along until an admin makes the map again.

## Keep working when the server is updated

A new server release adds fields, routes and kinds of content. Your app keeps
working if it:

- ignores response fields it doesn't know;
- treats `null` and `[]` as the same empty list;
- checks the capability flag, not the server's version;
- sends only the documented request fields, since an unknown one is a `400`.

[What a client has to do](stability.md#what-a-client-has-to-do) is the full list,
and the [API changelog](changelog.md) lists what each release adds.
