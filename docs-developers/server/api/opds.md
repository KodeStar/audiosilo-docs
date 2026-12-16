---
title: OPDS catalog
description: "The server's OPDS 1.2 catalog at /opds: its feeds, paging and search, the e-reader token sent as HTTP Basic, what a feed shows a kid or a household member, and the ebook and cover downloads."
---

From 2.8.0 (capability `opds`) the server publishes an
[OPDS 1.2](https://specs.opds.io/opds-1.2) catalog of the books that have an
ebook. An e-reader app (KOReader first, or any other app that reads OPDS 1.2)
is pointed at `https://<server>/opds`, browses the feeds and downloads the
EPUBs. It signs in with an
[e-reader token](reference.md#e-reader-tokens), the same token
[KOReader sync](reference.md#koreader-sync-kosync) uses, so one token on a
device serves both.

The catalog lives outside `/api/v1`, beside `/kosync`, and answers in Atom XML,
not in the [error envelope](index.md#error-envelope-and-status-conventions).
The handlers are `internal/api/handlers_opds.go`, the documents are built in
`internal/api/opds_feed.go`, and the lists are read by `internal/catalog/opds.go`.
OPDS 2.0 and audiobooks are not part of it: it lists ebooks only.

## Routes

Every route is a `GET` and answers `HEAD` too.

| Route | Feed | What it lists |
|---|---|---|
| `GET /opds` (also `/opds/`) | navigation | the start: Recently added, All ebooks, Authors, Series, then [one entry per library](#libraries) |
| `GET /opds/new` | acquisition | the books with an ebook, newest `added_at` first |
| `GET /opds/all` | acquisition | the books with an ebook by title, ignoring case |
| `GET /opds/authors` | navigation | the authors of those books by name, each with its count ("3 ebooks") |
| `GET /opds/authors/books?name=` | acquisition | one author's books, by series, the position in it, then title; books in no series last |
| `GET /opds/series` | navigation | the series of those books by name, each with its count |
| `GET /opds/series/books?name=` | acquisition | one series' books in series order |
| `GET /opds/search.xml` | OpenSearch | the [search](#search) description |
| `GET /opds/search?q=` | acquisition | the books the search finds, by relevance |
| `GET /opds/ebook?library=&path=` | EPUB | [a book's ebook](#the-ebook-and-the-cover), as a download |
| `GET /opds/cover?library=&path=[&size=]` | image | [a book's cover](#the-ebook-and-the-cover), or a thumbnail |

`name` on the author and series routes is required (`400 name is required`)
and at most 4,096 bytes (`400 the name is too long`). An author's name matches
the whole author credit or one person it names, as
[`/libraries/{id}/books?author=`](reference.md#get-apiv1librariesidbooks) does.
A series' name matches any spelling of the series, and its feed includes the
books listed in it as a further series (`more_series`), ordered by their
position in this series, books with no position last.

Hrefs in every document are absolute paths (`/opds/...`). An app resolves them
against the address it was given, so a catalog reached through a reverse proxy at
the server's root works as is.

## Authentication {/* #opds-authentication */}

The catalog takes **HTTP Basic** with an e-reader token, and nothing else:

```
Authorization: Basic base64(<username>:<secret>)
```

- **The password is the token's secret as minted**: 20 characters of lower-case
  Crockford base32, from [`POST /me/reader-tokens`](reference.md#post-apiv1mereader-tokens).
  A password not of that form is a `401` before any lookup. How the server
  stores and checks it is in
  [E-reader tokens](../auth-and-security.md#e-reader-tokens).
- **The username is required and not checked.** Any non-empty username up to
  200 bytes works: the token alone names the account, as on `/kosync`.
- **Nothing else is read.** `requireOPDSAuth` never reads an `Authorization:
  Bearer` header, a `?token=` or a cookie. A session, API key, cast, calendar
  feed or Bridge token is a `401` here, as the Basic password or as a bearer.
  An e-reader token stays a `401` on every route outside `/opds` and `/kosync`.
- **An ended token, or one whose account is disabled, is a `401`.**

Every `401` carries the challenge an app waits for before it asks for a username
and password, a short plain-text body and the server's own mark:

```
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="AudioSilo", charset="UTF-8"
X-AudioSilo-Unauthorized: unauthorized
Cache-Control: no-store
Content-Type: text/plain; charset=utf-8
X-Content-Type-Options: nosniff

Sign in with an e-reader token made in AudioSilo (You > Account > E-readers).
```

A token the server could not check (the database failed) is
`503 Could not check the token, try again.`, in plain text with no challenge.

Rate limits are the authenticated API's ([rate limiting](index.md#rate-limiting)),
except that `/opds/cover` spends the media bucket, not the credential bucket,
because a list loads one thumbnail a book, as the player's cover grid does.

## What a feed shows

A request acts as the token's owner, under the access their session would have,
checked on every request:

- a kid sees only the books granted to them;
- a household member sees what their household's rule allows
  ([Visibility](../auth-and-security.md#visibility));
- anyone else sees the libraries and shares their session reaches
  ([Authorization: shares and Scope](../auth-and-security.md#authorization-shares--scope)).

Inside that scope a feed lists a book only when it is in a books library (never
a podcasts library) and has an effective ebook: its own `.epub`, or the
[narration EPUB](reference.md#ebooks-and-the-reading-place) a Bridge wrote. An
e-reader token sees a narration EPUB, as on `/kosync`. One filter,
`catalog.ebookScope`, decides all of this for every list, so a book outside it
is in no feed, no count and no search result. An author or series with no
reachable book is not listed, and the counts on the author and series lists and
on the library entries are of reachable books only.

A book whose ebook is a narration EPUB keeps its title (KOReader names the
downloaded file from it) and is labelled instead:

```xml
<category term="from-the-narration" label="From the narration"/>
<summary type="text">Written from the narration. The book's description…</summary>
```

### Libraries

When the caller reaches books with an ebook in more than one library, the start
feed adds one navigation entry per library after its four entries, titled with
the library's name and with its count as the content. Its link is
`/opds?library={id}`, a start feed titled `AudioSilo: <name>` with the same four
entries scoped to that library.

Every feed, and the search description, takes `?library={id}`. The feed then
lists that library alone, and the links it carries keep the parameter, except
the library start feed's `up`, which leads back to `/opds`. A library the caller
can't reach, a podcasts library or an id that isn't a number is
`404 library not found`. On `/opds/ebook` and `/opds/cover`, `library` is the
book's library instead.

## Feeds

Each feed is an Atom document with an `id` (`urn:audiosilo:opds:<name>`, or
`urn:audiosilo:opds:library:<id>:<name>` under `?library=`), a `title`, an
`updated` time (the time of the answer) and an `author` of `AudioSilo`. Its links:

| `rel` | Where it goes |
|---|---|
| `self` | this feed, this page |
| `start` | `/opds`, or `/opds?library={id}` under a library |
| `up` | the parent: the start feed for a list, `/opds/authors` or `/opds/series` for one name's books, `/opds` for a library's start feed. The start feed itself has none |
| `search` | twice: the OpenSearch description (`application/opensearchdescription+xml`) and the templated search feed (`/opds/search?q={searchTerms}`), for an app that reads no description |
| `first`, `previous`, `next` | [paging](#paging), on every list |

A navigation entry has a `content` line (the subsection's description, or its
count) and one `subsection` link typed with the kind of feed it leads to.

### Paging

Every list (the acquisition feeds, the authors and the series) is paged by
`?page=N`, 1-based, 50 entries a page. Page 1 is the bare URL.

- `first` is always present and links page 1;
- `previous` is present from page 2;
- `next` is present while more entries follow, and missing on the last page.

KOReader follows `next` to fill its list as the reader scrolls. A `page` that is
not a whole number from 1 to 10,000 is `400 invalid page`. A page past the end
is an empty feed with its `first` and `previous` links.

The server pages the books by offset rather than by key, because an app asks for
pages by number. The authors and series are paged after the whole list is read.

### Acquisition entries

Each book is an entry with:

| Element | Value |
|---|---|
| `title` | the book's title as stored, or its path when it has none |
| `id` | `urn:audiosilo:book:{library}:{path}`, the path percent-escaped. Never a book id ([path identity](index.md#path-addressed-content-path)) |
| `updated` | the newest modification time of the book's files, else when it was added |
| `author` | one `<author><name>` per person the author credit names |
| `dc:language` | the book's language, when known |
| `dc:issued` | the year it was published, when known |
| `category` | one per series the book is in: `scheme="https://audiosilo.app/opds/series"`, `term` the series name, `label` the name and its position (`"Discworld #3"`). The narration label above, when it applies |
| `summary` | the description as plain text, cut at 4,096 bytes (before the narration note above, when it applies) |
| `link rel="http://opds-spec.org/image"` | `/opds/cover?library=&path=`, the full cover |
| `link rel="http://opds-spec.org/image/thumbnail"` | the same with `&size=320` |
| `link rel="http://opds-spec.org/acquisition"` | `/opds/ebook?library=&path=`, type `application/epub+zip`, with the EPUB's `length` in bytes |

The image links are left out when the book has no custom cover and its last
scan found no art. Both say `type="image/jpeg"`. A thumbnail is a JPEG, and the
full cover is served with its own type.

A page of `/opds/all`, abridged and indented for reading:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/terms/" xmlns:opds="http://opds-spec.org/2010/catalog">
  <id>urn:audiosilo:opds:all</id>
  <title>All ebooks</title>
  <updated>2026-12-15T10:00:00Z</updated>
  <author><name>AudioSilo</name></author>
  <link rel="self" href="/opds/all?page=2" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>
  <link rel="start" href="/opds" type="application/atom+xml;profile=opds-catalog;kind=navigation"/>
  <link rel="up" href="/opds" type="application/atom+xml;profile=opds-catalog;kind=navigation"/>
  <link rel="search" href="/opds/search.xml" type="application/opensearchdescription+xml"/>
  <link rel="search" href="/opds/search?q={searchTerms}" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>
  <link rel="first" href="/opds/all" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>
  <link rel="previous" href="/opds/all" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>
  <link rel="next" href="/opds/all?page=3" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>
  <entry>
    <title>Equal Rites</title>
    <id>urn:audiosilo:book:1:Terry%20Pratchett%2FEqual%20Rites</id>
    <updated>2026-11-02T18:20:11Z</updated>
    <author><name>Terry Pratchett</name></author>
    <dc:language>en</dc:language>
    <dc:issued>1987</dc:issued>
    <category scheme="https://audiosilo.app/opds/series" term="Discworld" label="Discworld #3"/>
    <summary type="text">The last thing the wizard Drum Billet did…</summary>
    <link rel="http://opds-spec.org/image" href="/opds/cover?library=1&amp;path=Terry+Pratchett%2FEqual+Rites" type="image/jpeg"/>
    <link rel="http://opds-spec.org/image/thumbnail" href="/opds/cover?library=1&amp;path=Terry+Pratchett%2FEqual+Rites&amp;size=320" type="image/jpeg"/>
    <link rel="http://opds-spec.org/acquisition" href="/opds/ebook?library=1&amp;path=Terry+Pratchett%2FEqual+Rites" type="application/epub+zip" length="412337"/>
  </entry>
</feed>
```

The server builds every document with `encoding/xml`, so every value is escaped.
Control characters in a title, name or description become spaces first (a
description keeps its line breaks), and a byte sequence that isn't UTF-8 becomes
U+FFFD. The XML declaration is always the first line.

## Search

`GET /opds/search.xml` is an OpenSearch 1.1 description:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>AudioSilo</ShortName>
  <Description>Search the ebooks</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <OutputEncoding>UTF-8</OutputEncoding>
  <Url type="application/atom+xml;profile=opds-catalog;kind=acquisition" template="/opds/search?q={searchTerms}"/>
</OpenSearchDescription>
```

Under `?library={id}` the template is `/opds/search?library={id}&q={searchTerms}`.

`GET /opds/search?q=` runs the words of `q` through the same full-text index as
[`GET /search`](reference.md#get-apiv1search) and lists the matching books with
an ebook, by relevance, paged like any list. A `q` with no words, an empty one
included, finds no book (an empty feed, never every book). A `q` over 4,096
bytes is `400 the search is too long`. The feed is titled `Search: <q>`.

## The ebook and the cover

`/opds/ebook` and `/opds/cover` take the book's `library` and `path`, as an
entry's links give them. The path must be exactly a book's own path. A part of a
book, a folder above it, a book with no ebook the caller sees, a book outside the
caller's scope, a library they can't reach and a podcasts library are all
`404 not found`: unlike the player's routes, the catalog never answers `403`,
so an unreachable book looks the same as a missing one. A path over 4,096 bytes
is `400 path is too long`.

- **`GET /opds/ebook`** serves the EPUB through the code behind
  [`GET /libraries/{id}/ebook`](reference.md#get-apiv1librariesidebook), with
  that route's Range support and headers. It adds
  `Content-Disposition: attachment` with the file name `<Title> - <Author>.epub`
  (the title alone without an author, `ebook` for a book with no title, a `/` or
  `\` as a hyphen). A name with characters outside printable ASCII gets an ASCII
  `filename` with underscores in their place and the real name as `filename*`
  (RFC 8187).
- **`GET /opds/cover`** serves the cover through the code behind
  [`GET /libraries/{id}/cover`](reference.md#get-apiv1librariesidcover): the
  custom cover, the cover file or the embedded art, with that route's
  `Content-Type` and caching. `size` asks for a JPEG thumbnail, one of `96`,
  `160`, `320` or `640`; another value is `400` in the JSON envelope.

Both are exempt from the 30 second
[request timeout](../auth-and-security.md#request-timeout), as the player's
media is. Finding the book is still bounded by it: on `/opds/ebook` the whole
lookup before the bytes, on `/opds/cover` the catalog's scope and book check
(the cover route's own reads of a custom cover or a thumbnail's sources are not
yet). A lookup that runs past it answers `503 request timed out`: plain text from
the catalog's check, the JSON envelope from the ebook route's own book read.
Once the book is found, the shared serving code's rarer refusals
keep the JSON envelope: the file gone since the scan (`404`),
`503 share_not_answering` with `Retry-After: 30` for a storage fault, and `500`.

## Content types and caching

| Answer | `Content-Type` |
|---|---|
| a navigation feed | `application/atom+xml;profile=opds-catalog;kind=navigation;charset=utf-8` |
| an acquisition feed | `application/atom+xml;profile=opds-catalog;kind=acquisition;charset=utf-8` |
| the search description | `application/opensearchdescription+xml;charset=utf-8` |
| an ebook | `application/epub+zip` |
| a refusal the catalog writes (`400`, `401`, `404`, `500`, `503`) | `text/plain; charset=utf-8` |

Feeds and the search description carry `Cache-Control: private, no-cache` and
`Vary: Authorization`, so no shared cache keeps one person's list and an app
revalidates. They also carry `X-Content-Type-Options: nosniff`. No catalog route is opted in to
[response compression](index.md#response-compression), so every answer is
identity, as on `/kosync`.

## Errors

| Status | Body | When |
|---|---|---|
| `400` | `invalid page` | `page` is not a whole number from 1 to 10,000 |
| `400` | `name is required`, `the name is too long` | the author and series books routes |
| `400` | `the search is too long` | `q` over 4,096 bytes |
| `400` | `path is too long` | `/opds/ebook` and `/opds/cover` |
| `401` | the challenge above | no Basic credentials, an empty username or one over 200 bytes, a password that is not an e-reader token's secret, an ended token or a disabled account |
| `404` | `library not found` | `?library=` the caller can't reach, a podcasts library, or not a number |
| `404` | `not found` | `/opds/ebook` and `/opds/cover`, for any book the caller can't download |
| `429` | the usual envelope, with `Retry-After` | the address's bucket is empty, or the credential's or media bucket ran out |
| `500` | `could not load the catalog` | a catalog read failed |
| `500` | `could not write the feed` | a feed could not be encoded |
| `503` | `Could not check the token, try again.` | the token lookup failed |
| `503` | `{"error":"request timed out"}` (JSON) | a feed or the search description ran past the 30 second [request timeout](../auth-and-security.md#request-timeout) |
| `503` | `request timed out` | finding the book for `/opds/ebook` or `/opds/cover` ran past the request timeout |

## The capability and the setup

`GET /server` lists `opds: true` on a server that has the catalog. It has no
switch. [`GET` and `POST /me/reader-tokens`](reference.md#e-reader-tokens) carry
`opds_path` beside `kosync_path`, which a client turns into the catalog URL it
shows.
