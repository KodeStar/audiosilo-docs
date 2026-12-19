---
title: Writing your own client
description: "How to build an app on the AudioSilo server API: ask what a server supports, get a key, name your app, list what it can show, read libraries, ebooks and the read-along map, and keep working when the server is updated."
---

AudioSilo is a self-hosted audiobook server. People run it at home, and its
players read a library and save listening places through a JSON API. Your own app
can use the same routes. This page covers what a client has to do, and links to
the pages that describe each route.

Build on the routes [API stability](stability.md#route-tiers) calls Stable. They
keep working within `/api/v1`. The examples use a made-up app called Earmark.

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

Every other route needs a bearer token. For your own use, make a
[personal API key](/users/listening/api-keys) on your account page in the player.
It acts as you, so it reaches what you can reach. It can't create other
credentials ([Personal API keys](index.md#personal-api-keys)).

**Make one key for each app.** The server remembers one app, and what that app
can show, for each key. A key of its own can also be revoked without stopping
your other apps.

An app that other people install can pair with their server as AudioSilo's players
do. See [Getting a session token](index.md#getting-a-session-token).

## Name your app

Send `X-AudioSilo-Client` with every request, as
`<app>/<version> (<platform>)`:

```
X-AudioSilo-Client: Earmark/1.0.0 (ios)
```

Use your own name. Don't use `AudioSilo`: the server reads that name as one of its
own players and decides by the version what that player can show. The admin's
Devices page shows the name and version you send. The allowed characters and
lengths are in
[Client identification](index.md#client-identification-x-audiosilo-client).

## Say what your app can show

Older AudioSilo players would show some kinds of content wrongly, so the server
hides those kinds from any app that doesn't say it can show them. List the ones
your app handles in `X-AudioSilo-Accepts`, separated by commas:

| Kind | What the server then shows your app |
|---|---|
| `podcasts` | podcast libraries, with their shows, episodes, episode progress and the [podcast routes](reference.md#podcasts) |
| `narration-ebooks` | an ebook a [Bridge](../../bridge/readalong.md#from-the-narration) made from a book's narration, with its read-along map and reading place |

For example, this request lists your libraries, podcast libraries included:

```sh
TOKEN=<your API key>
curl "$SERVER/api/v1/libraries" \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-AudioSilo-Client: Earmark/1.0.0 (ios)" \
  -H "X-AudioSilo-Accepts: podcasts,narration-ebooks"
```

```json
{
  "libraries": [
    { "id": 1, "name": "Audiobooks", "kind": "books", "default_view": "hybrid", "sort_order": 0 },
    { "id": 2, "name": "Podcasts", "kind": "podcasts", "default_view": "hybrid", "sort_order": 1 }
  ]
}
```

The list gives no access. Your app still sees only what the key's owner can
reach. A kind you leave out is absent without an error: the library isn't listed,
or the book has no `ebook`.

**Send both headers with every request.** The server keeps the last list for
requests that can't carry a header, such as an audio or cover link with
`?token=`. These rules decide when it uses that list:

- The list holds only for the app name and version that sent it. After your app
  updates, the server ignores the old version's list until the new version sends
  its own.
- A request with no `X-AudioSilo-Client` goes by the last app that used the key.
  Two apps on one key would change each other's answers.
- A new list replaces the old one, and an empty list clears it.
- The server ignores names it doesn't know, so a list of only unknown names also
  clears the stored one. Send `none` if a proxy in front of the server drops
  empty headers.
- The server treats a list over 512 bytes or 32 names as if you hadn't sent one.

**A web app on another origin** needs the server's admin to add that origin to
[`cors_origins`](index.md#cors). A server before 2.8.0 doesn't allow
`X-AudioSilo-Accepts` from another origin, and the browser then blocks the
request. Call `GET /server` without it, and send it only when the answer has
`accepts`. Native apps can always send it, because an older server ignores it.

## Read the libraries

Check each library's `kind` before you read it:

- `books`: list its books with
  [`/books`](reference.md#get-apiv1librariesidbooks), and read one with
  [`/item`](reference.md#get-apiv1librariesiditem);
- `podcasts`: use the [podcast read routes](reference.md#podcast-read-routes);
- anything else: skip it. A later server can add a kind.

A book is addressed by its library id and its path, as
[`?path=`](index.md#path-addressed-content-path), never by a database id. A
stream is addressed by an audio file's path, not the book's
([Streaming & media](reference.md#streaming--media)). To save the listener's
place, see [Listening state](reference.md#listening-state).

## Show a book's ebook

A book with an ebook carries an `ebook` object. Read its `source`:

- no `source`: the book's own `.epub`;
- `"transcript"`: text a Bridge wrote down from the narration. It can have
  mistakes, so label it. AudioSilo's players say "From the narration".

Fetch the file with [`/ebook`](reference.md#get-apiv1librariesidebook). That
route takes the token in the `Authorization` header only, never as `?token=`.

## Follow along with the narration

When a book's `readalong.state` is `ready` on `/item`,
[`/readalong`](reference.md#get-apiv1librariesidreadalong) returns a map of where
each sentence of the ebook is spoken. The map's
[format](../../bridge/readalong.md#the-map-audiosilo-readalongv1) is
`audiosilo-readalong/v1`. Each `span` in it has a `cfi`, the sentence's place in
the EPUB, and a `start` and `end` in seconds from the start of the whole book.

To highlight the sentence being read:

1. Fetch the EPUB and the map. The map's `ebook.sha256` must be the SHA-256 of
   the EPUB you hold.
2. Turn the playing file and its position into whole-book seconds. The map's
   `audio.files` lists the files in order, with their lengths.
3. Find the span whose `start` and `end` hold that time.
4. Resolve the span's `cfi` in the page you show, and highlight it.

To play from a sentence the reader taps, find its span and seek to `start`.

Each `cfi` is a **range** CFI (`epubcfi(/6/4!/4/2,/1:0,/1:118)`), with a start and
an end. Your EPUB library has to resolve a range, not only a point. foliate-js,
which AudioSilo's own reader uses, and epub.js both turn one into a DOM range.

The server doesn't offer EPUB 3 Media Overlays (SMIL). Those point at elements by
id, and most ebooks have no element for each sentence, so the server would have to
change the ebook. The map leaves the ebook file as it is.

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
