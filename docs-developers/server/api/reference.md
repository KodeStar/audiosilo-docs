---
title: Endpoint reference
description: "Every route the server exposes: method, auth requirement, parameters, response envelope, and status codes - grouped by area."
---

The complete HTTP surface, derived from the route table in
`internal/api/api.go`. Conventions (auth, errors, pagination, rate limits) are
in the [API conventions](index.md) page and are not repeated per endpoint.

**Auth legend.** *Public*: no token. *Session*: bearer session token.
*Session (media)*: session token via header **or** `?token=` query parameter
(a book's cover and stream also take a [cast token](#cast-tokens-as-media-auth)
as the `?token=`).
*Admin*: session token + `admin` role. A personal **API key** authenticates as
its owner anywhere a *Session* token does, so an admin's key also satisfies
*Admin*. There is one carve-out: it is refused on the credential-minting routes (see
[Personal API keys](#personal-api-keys)).
*Bridge token*: the paired Bridge's own token, accepted only on the
[`/bridge/*` routes](#the-bridge) and refused everywhere else.
*Feed token*: a listener's calendar feed token, accepted only on
[`GET /me/upcoming/releases.ics`](#get-apiv1meupcomingreleasesics) (header or
`?token=`), which takes no other credential.
*E-reader token*: a person's token for KOReader and other e-reader apps,
accepted only on the [KOReader sync routes](#koreader-sync-kosync) (`/kosync/*`,
from its `x-auth-user` and `x-auth-key` headers) and the
[OPDS catalog](opds.md) (`/opds`, as HTTP Basic), and refused everywhere else.

All `/api/v1` bodies and responses are JSON. Timestamps are RFC 3339. Remember
that empty list fields may serialize as `null`.

## Server & meta

### `GET /api/v1/server`

*Public.* Server identity and capability discovery. Call this before anything
else and gate features on the flags.

```json
{
  "name": "AudioSilo",
  "server_id": "kx8Qz1c7m2Vw0aB3dEfGh",
  "version": "1.4.2",
  "api": "v1",
  "capabilities": {
    "admin_ui": true,
    "web_player": true,
    "transcode": true,
    "upload": false,
    "websocket": false,
    "api_keys": true,
    "metadata": true,
    "export": true,
    "meta_bundle": true,
    "meta_covers": true,
    "other_recordings": true,
    "person_portraits": true,
    "person_descriptions": true,
    "browse_people": true,
    "series_memberships": true,
    "series_books": true,
    "cover_sizes": true,
    "next_book": true,
    "queue": true,
    "collections": true,
    "ratings": true,
    "progress_edit": true,
    "user_stats": true,
    "my_devices": true,
    "annotations": true,
    "addresses": true,
    "household": true,
    "cast": true,
    "household_members": true,
    "bridge": false,
    "contributions": false,
    "podcasts": false,
    "audible": false,
    "podcast_fetch": true,
    "podcast_discovery": false,
    "podcast_opml": true,
    "podcast_request_dismiss": true,
    "ebooks": true,
    "readalong": true,
    "upcoming": true,
    "upcoming_calendar": true,
    "upcoming_covers": true,
    "listening_sync": true,
    "listening_stay": true,
    "renditions": true,
    "oidc": false,
    "kosync": true,
    "opds": true
  },
  "auth": { "methods": ["auth_code", "password"] },
  "renditions": ["watch"],
  "accepts": ["podcasts", "narration-ebooks"],
  "demo": { "enabled": false }
}
```

- `name` is the server's display name, `"AudioSilo"` when unset. It is the `name`
  key in `config.yaml`, which an admin sets in the console's Settings > General,
  so it can change while the server runs.
- `server_id` is a stable, per-install identity, minted once and persisted in
  `config.yaml` so it survives a database rebuild. It never changes for the life of
  the install, and clients use it as the identity for a paired server. The pairing
  exchange (`POST /auth/exchange`) and the login and demo responses return it too,
  so a client has it the moment it pairs. The player keys its per-connection state
  (token, downloads, progress, cache) on `<server_id>.<user_id>`, one user on one
  server, so two people signed in to one server stay apart (see
  [Connection identity](../../frontend/state-and-data.md#connection-identity-server_iduser_id)).
- `version` is stamped from the release tag: `"dev"` for local builds,
  `"dev-<short sha>"` for an `:edge` image.
- `accepts` lists the content kinds a client can name in
  [`X-AudioSilo-Accepts`](index.md#content-an-app-can-show-x-audiosilo-accepts).
  Servers before 2.8.0 don't send it.

The first flags in `capabilities`:

- `transcode` is true only when ffmpeg is configured.
- `web_player` is true only when the `/web` mount is populated.
- `upload` and `websocket` are reserved for future features and currently always
  false.
- `api_keys` is true on servers that support user-minted
  [personal API keys](#personal-api-keys).
- `metadata` reflects the **runtime** state of
  [community metadata lookup](#get-apiv1librariesidmeta). It is true only when a
  valid `metadata.base_url` is configured **and** the lookup is switched on. An admin
  can flip it at runtime with
  [`PATCH /api/v1/admin/settings`](#patch-apiv1adminsettings), with no restart, so
  the flag can change during a server's lifetime. Clients gate the enriched-book
  section on it and should re-read it after reconnecting.
- `export` is true on servers that support the admin
  [library export](#get-apiv1adminlibrariesidexport).

The flags below are newer. An older server omits each one, so a client treats a
missing flag as false and never sends the request it gates. The browse and
series flags:

| Flag | Value | Gates |
|---|---|---|
| `meta_bundle` | the same as `metadata` | the [`/meta`](#get-apiv1librariesidmeta) query params `include=previous` and `spoilers=hide` (an older server ignores both and sends the full envelope) |
| `other_recordings` | the same as `metadata`, sent `false` (not absent) while it is off | a work's other recordings together: [`other_recordings`](#other-recordings) on `/item` and [`local_others`](#owned-entries-local) on `/meta`'s rail entries. A book's [`work_id`](#get-apiv1librariesidbooks) rides on every book whatever the flag, whenever the server knows it. A client reads the fields themselves (absent means one recording per work), so nothing needs to wait on the flag |
| `person_portraits` | the same as `metadata`, sent `false` (not absent) while it is off | illustrated portraits of authors and narrators: [`GET /people/portraits`](#get-apiv1peopleportraits) and [`GET /meta/portrait`](#get-apiv1metaportrait), both experimental (from 2.8.0) |
| `person_descriptions` | the same as `metadata`, sent `false` (not absent) while it is off | who an author or narrator is: [`GET /people/profile`](#get-apiv1peopleprofile), experimental (from 2.8.0) |
| `browse_people` | always `true` | the browse lists [`/authors`, `/narrators`](#get-apiv1librariesidauthors--get-apiv1librariesidnarrators) and [`/series`](#get-apiv1librariesidseries), and the `narrator` filter on [`/books`](#get-apiv1librariesidbooks) |
| `cover_sizes` | always `true` | cover thumbnails, [`/cover?size=`](#get-apiv1librariesidcover) |
| `next_book` | always `true` | [`/next`](#get-apiv1librariesidnext), what to play after a book |
| `series_memberships` | always `true` | `memberships=1` on [`/books`](#get-apiv1librariesidbooks) and [`/series`](#get-apiv1librariesidseries): a book counts in every series it is in, not only its main one (an older server ignores the param and places books by their main series) |
| `series_books` | always `true` | [`/series/books`](#get-apiv1librariesidseriesbooks): the first page of several series' books in one request (without it, ask `/books` once per series) |

The listener's own state and stats, all always `true` on a server that has them
and absent on an older one:

| Flag | Value | Gates |
|---|---|---|
| `queue` | always `true` | [Up next](#up-next-collections-and-ratings): `/me/queue`, every method |
| `collections` | always `true` | [Collections](#get-apiv1mecollections): `/me/collections/**` and `/me/share-targets` |
| `ratings` | always `true` | [`/libraries/{id}/rating`](#get-apiv1librariesidrating) and [`/me/ratings`](#get-apiv1meratings) |
| `progress_edit` | always `true` | [`PATCH /libraries/{id}/progress`](#patch-apiv1librariesidprogress), and `started_at` / `finished_at` on the [progress](#get-apiv1meprogress) responses |
| `user_stats` | always `true` | [Your listening](#your-listening): `/me/stats`, `/me/listening` and `/me/goal` |
| `my_devices` | always `true` | [Your devices](#your-devices): `/me/devices` |

Three more, each absent on an older server:

- `annotations` (always `true`) gates bookmark labels, the owner's edits of
  bookmarks and notes, and the lists across books. See
  [Capability flags](index.md#capability-flags---gate-your-features) for what it
  covers.
- `addresses` (always `true`) says the server reports its
  [home and away addresses](#home-and-away-addresses). They are on every pairing
  payload and its links, on the exchange, login and demo answers, and at
  [`GET /addresses`](#get-apiv1addresses).
- `meta_covers` (the same as `metadata`) says the server serves the community
  covers a book's `/meta` envelope hands out, as thumbnails at
  [`GET /libraries/{id}/meta/cover`](#get-apiv1librariesidmetacover).

Listening in the house and casting, both always `true` on a server that has them
and absent on an older one:

| Flag | Value | Gates |
|---|---|---|
| `household` | always `true` | [Listening in the house](#listening-in-the-house): `GET`/`PUT /me/household` and `GET /household/listening` |
| `cast` | always `true` | [Casting](#casting): `POST /cast/token`, and a cast token as the `?token=` of a book's [cover](#get-apiv1librariesidcover) and [stream](#get-apiv1librariesidstream) |

Household members, always `true` on a server that has it and absent on an older one:

| Flag | Value | Gates |
|---|---|---|
| `household_members` | always `true` | [Household members](#household-members): `/me/household/members/**`; `managed_by`, `member_kind` and (for a member) `display_name` on the [`user`](#get-apiv1me); `member_sign_ins` and `?also_members=1` on [Your devices](#your-devices) |

The flag never depends on the caller or on the admin's switches. Whether **this**
caller may add a member is the members list's `allowed`.

Podcasts have four core flags, each absent on an older server (treat absent as
unsupported). `podcast_fetch` is always `true`. It gates
[on-demand fetch, status and Retry](#podcast-fetch-status-and-retry) and the
optional `fetch:Status` on episodes and `Book.episode`. It stays true whether or
not the module and the Bridge are available. The other three:

| Flag | Value | Gates |
|---|---|---|
| `podcast_discovery` | `podcasts.discovery.enabled` at start **and** the Podcasts module's toggle on; sent `false` otherwise. It does not depend on the Bridge or on a directory key | [directory search](#podcast-discovery) (check `providers` for Podcast Index) |
| `podcast_opml` | always `true` | the [OPML import and export](#opml-import-and-export) protocol, even offline or module-off; the import still needs the module (`404 module_off`), the export does not |
| `podcast_request_dismiss` | always `true` (from 2.7.0) | [dismissing a follow request](#dismissing-a-follow-request), which works with the module off, and the optional `title` on [`POST /podcasts/follow`](#podcast-actions) |

All three describe the server's configuration, not the caller's permissions. The
routes still refuse a demo account or a client that doesn't see podcasts, and the module's
routes a kid too.

The reader, read-along, KOReader sync and the OPDS catalog, always `true` on a
server that has them and absent on an older one:

| Flag | Gates |
|---|---|
| `ebooks` | [the reader](#ebooks-and-the-reading-place): a book's `ebook` field, [`GET /libraries/{id}/ebook`](#get-apiv1librariesidebook) and [`GET`](#get-apiv1librariesidreading-progress)/[`PUT /libraries/{id}/reading-progress`](#put-apiv1librariesidreading-progress). A client offers Read only when the book has an `ebook` **and** it is `true` (the player also while it is unknown offline, for a book whose download holds the EPUB; never when `false`) |
| `readalong` | [read-along](#get-apiv1librariesidreadalong): a book's `readalong` field on [`/item`](#get-apiv1librariesiditem) and [`GET /libraries/{id}/readalong`](#get-apiv1librariesidreadalong). It says the route exists, not that any book has a map: a client also needs the book's `readalong.state` to be `ready` (and its `ebook`). Making a map needs a [Bridge](#the-bridge) whose `features` list `readalong` |
| `kosync` | from 2.8.0, [KOReader sync](#koreader-sync-kosync): the `/kosync` routes and the [e-reader tokens](#e-reader-tokens) a person makes for them at `/me/reader-tokens`. Nothing syncs until the person makes a token |
| `opds` | from 2.8.0, the [OPDS catalog](opds.md) at `/opds`, which takes the same [e-reader tokens](#e-reader-tokens) as HTTP Basic, and `opds_path` on the `/me/reader-tokens` answers. Nothing is listed until the person makes a token |

Upcoming releases has three flags that follow two settings: `upcoming`,
`upcoming_calendar` and `upcoming_covers`. All three are `true` while community
metadata is on **and** the upcoming releases job is switched on, and `false`
(sent, not absent) otherwise. A server older than 2.6.0 omits them. See
[Upcoming releases](#upcoming-releases) and
[Capability flags](index.md#capability-flags---gate-your-features).

Listening sync and the watch, each absent on an older server:

- `listening_sync` (always `true` on a server that has it) gates
  [listening sync](#post-apiv1melisteningsync).
- `renditions` gates [watch renditions](#watch-renditions): `rendition=` on
  [`/stream`](#get-apiv1librariesidstream) and the
  [renditions routes](#post-apiv1librariesidrenditions--get-apiv1librariesidrenditions),
  with the kinds in the top-level `renditions` list. When it is true is in
  [Capability flags](index.md#capability-flags---gate-your-features).

`bridge` follows the Bridge rather than a setting, so it can change from one
request to the next. It is `true` only while a [Bridge](#the-bridge) is paired and
its last heartbeat is under two minutes old. Only then, and only **for a signed-in
caller**, does a top-level `bridge: {version, features}` object sit beside
`capabilities`. An older server has neither. See
[the `bridge` capability](#get-apiv1server-the-bridge-capability-and-block).

Each [managed module](../modules.md#the-toggle-and-the-capability-flag) adds a flag
named after it. The flag is `true` only while an admin has the module on **and**,
for a module that needs the Bridge, an online Bridge lists the feature it needs in
`bridge.features`. It is sent as `false` otherwise and is absent on an older
server. Like `bridge`, it can change from one request to the next.

| Flag | Value | Gates |
|---|---|---|
| `contributions` | the Contributions module on **and** a Bridge offering `contribute` | the console's contributing actions: the generate dialog's contribute switch, Share with the community and Suggest corrections (which also needs `meta` in `bridge.features`); the player doesn't read it. The module has no routes or background work of its own: its actions are [Bridge jobs it owns](#post-apiv1adminbridgejobs) (`404 module_off` while it is off) |

`podcasts` is true only with its toggle on and an online Bridge offering
`podcast`. It gates following and checking, new fetches, policy writes and
scheduling. [Core reads and ready media](#podcasts) stay available while the
Bridge is offline or the module is off. `podcast_fetch` advertises protocol
support separately.

`audible` is true only with its toggle on and an online Bridge offering `audible`.
It gates the console's [Audible routes](#audible-accounts) and the scheduled polls.
The Bridge's own Audible routes work either way. The console reads it, and so
does the Bridge's Accounts card, which says the module is off only on an
explicit `false` (absent counts as unknown). The player has no Audible surface
and doesn't mirror it.

`oidc` says [single sign-on](#single-sign-on) can run: `auth.oidc.enabled` was on
at start, the provider config has no problem and `public_url` is set. It is sent
`false` otherwise and is absent on an older server. Discovery is lazy, so a
provider that doesn't answer still reads `true`, and the sign-in then ends on the
result page's `unavailable`. While it is `true`, the `auth` block names the method
and the provider:

```json
"auth": { "methods": ["auth_code", "password", "oidc"], "oidc": { "name": "Authentik" } }
```

`auth.oidc.name` is the button's name ("Sign in with Authentik"), `single sign-on`
when none is configured. While the flag is `false`, `auth` holds only the two
methods.

### `GET /healthz` · `GET /api/v1/healthz`

*Public.* Liveness/readiness probe: checks database read-reachability under a
2-second deadline. Both paths serve the same handler (the root form suits
container healthchecks). Probes share one database check at a time, and its
answer serves every probe for one second after it. A probe whose request ends
while it waits returns at once. The check still finishes for the others.

```json
{ "status": "ok" }
```

| Status | Meaning |
|---|---|
| `200` | database reachable for reads |
| `503` | `{"error":"database unavailable"}` once startup has completed |
| `503` | During startup the JSON includes `status: "starting"`, `code: "server_starting"` and `starting_for_seconds`. Retry after 5 seconds. |

The health routes are exempt from rate limiting. The startup answer is not the health routes' own:
until the database is open, every request to the server gets it (`server.StartGate`). During
startup, a browser requesting HTML gets a page that reloads itself.

## Authentication & pairing

See [API conventions: Authentication](index.md#authentication) for the flow
overview and [Auth & security](../auth-and-security.md) for the trust model.

Every server-generated 401 carries `X-AudioSilo-Unauthorized`, including media requests. Its value
is the error’s `code`, or `unauthorized` if there is none. CORS exposes the header. With
capability `unauthorized_mark`, a client can recognize a proxy’s own 401 even if its body looks
like AudioSilo’s. A database failure while checking a session token returns 503.

### `POST /api/v1/auth/redeem`

*Public.* Validates an auth code (admin-minted invite **or** user-owned
recovery code; both redeem identically) and returns a pairing payload
**without consuming a use**. The use is claimed when a device actually
completes `/auth/exchange`, so opening an invite link costs nothing.
Rate-limited: 10 failed attempts per IP per 15 minutes.

Request body:

| Field | Type | Required | Notes |
|---|---|---|---|
| `code` | string | yes | human-typable code, e.g. `9M4K-P2TQ-WX7V-3RHD`; common look-alikes (O/0, I/L/1) are normalized |

Response `200`: the pairing payload (`PairingPayload` in `internal/api/qr.go`):

```json
{
  "server_name": "AudioSilo",
  "server_id": "kx8Qz1c7m2Vw0aB3dEfGh",
  "base_url": "https://books.example.com",
  "pairing_token": "3vJx0eKQm9WZbT5nR8sHc2fLdA7yUqPgVi4oXk1NwsE",
  "uri": "audiosilo://connect?server=https%3A%2F%2Fbooks.example.com&token=3vJx0eKQ…&sid=kx8Qz1c7m2Vw0aB3dEfGh",
  "web_url": "https://books.example.com/web/connect?token=3vJx0eKQ…&sid=kx8Qz1c7m2Vw0aB3dEfGh",
  "qr_png_data_uri": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg…",
  "links": {
    "web": "https://books.example.com/web",
    "admin": "https://books.example.com/admin",
    "ios": "https://apps.apple.com/us/app/audiosilo/id6783431375",
    "android": "https://play.google.com/store/apps/details?id=app.audiosilo",
    "apk": "https://github.com/KodeStar/audiosilo-frontend/releases/latest"
  },
  "code_expires_at": "2026-07-04T09:30:00Z",
  "uses_remaining": 5,
  "admin": true,
  "addresses": {
    "home": "http://192.168.1.20:8080",
    "away": "https://books.example.com"
  }
}
```

`pairing_token` is **as redeemable as the code that minted it**. Complete it with
`/auth/exchange`.

- Redeemed from an invite, it inherits the invite's remaining uses and expiry. One
  QR can pair several devices. Each new session claims one use.
- Redeemed from a recovery code, it lasts 10 minutes. Recovery codes are
  unlimited, so several devices can scan it within that window.

The other fields:

- `code_expires_at` and `uses_remaining` describe the parent invite's budget. They
  are advisory, because concurrent exchanges may consume uses after the redeem.
  Both are omitted for recovery codes and unlimited invites.
- `uses_remaining` is `0` (from 2.8.0) when the invite is used up but one of
  its exchanges can still be [retried](#post-apiv1authexchange), so a device
  that lost its answer and reloaded can redeem again. That token only completes
  the retry. A kid's used-up invite never redeems.
- `web_url` is what the QR encodes. The app's own scanner reads the token from
  it. A phone's camera app opens it in the browser, at the embedded web player,
  because the store apps claim no domain: a self-hosted server's domain is its
  own. Only a build named in `app_links` opens from it
  ([Well-known](#well-known)).
- `uri` is the custom-scheme equivalent, for an explicit "Open in app" action.
- `links` says where to get the player: `web` and `admin` on this server, `ios`
  (the App Store), `android` (Google Play) and `apk` (the player's latest GitHub
  release page, never a file, for an Android phone without Google Play). `apk`
  is additive. The connect page shows the same store links before any redeem.
- `admin` is `true` when the code pairs an admin's account (an admin's invite,
  or an admin's recovery code), so the connect page offers the console only to
  an admin. It is absent for a listener's code, and on every other pairing
  payload (`/auth/pair`, the demo).
- `base_url` uses `public_url` when set. Otherwise it uses the request's `Host`.
  If the direct peer is in `trusted_proxies` and reports HTTPS, the base is
  `https://<Host>` even when the proxy reaches the server over HTTP (which
  headers count is in [Server and network configuration](../configuration.md#server--network)).
  Otherwise (an untrusted peer, or no clear HTTPS report) it uses the direct connection rules. `web_url`, the `server` parameter in `uri`, `links.web` and `links.admin`
  all use this base.
- `server_name` is the server's display name, as `GET /server`'s `name`.
- `server_id` is its stable id, as `GET /server`'s `server_id`. Both links end with
  that id as `sid=`, after the address params described in
  [Home and away addresses](#home-and-away-addresses), so a client can check who
  answers at an address before sending the token there. `sid=` is absent only on a
  server without an id, and the launcher always mints one.
- `addresses` is the server's [home and away addresses](#home-and-away-addresses),
  omitted when it has neither. Both links then carry them too.

#### Home and away addresses

On a server with the `addresses` capability, every pairing payload (`/auth/redeem`,
`/auth/pair`, the demo session's `pairing`), the [`/auth/exchange`](#post-apiv1authexchange),
[`/auth/login`](#post-apiv1authlogin) and [`/demo/session`](#post-apiv1demosession)
answers, and [`GET /addresses`](#get-apiv1addresses) carry the same object:

| Field | Type | Meaning |
|---|---|---|
| `home` | string, optional | The server's address on the household network: the configured [`lan_url`](../configuration.md#home-address-lan_url), else the address **this request** arrived on (scheme + `Host`) when that is a home-network host and the request did not come through a proxy ([the rule](../configuration.md#home-address-lan_url)). On a self-signed server with [home HTTP](../configuration.md#home-http-tlshome_http) the derived one is always `http://`, on the request's port |
| `away` | string, optional | The address that works from anywhere: the configured `public_url` |

A `home` equal to the `away` is dropped. On the pairing payloads and the sign-in answers
the object is omitted when neither is known. Because `home` can be derived from the
request, an answer read through the away address usually has no `home`. A client keeps a
`home` it already knows rather than forgetting it.

The two links carry the same addresses as extra query parameters **after** the existing
ones, only those that are set, so an older client ignores them:

```text
audiosilo://connect?server=https%3A%2F%2Fbooks.example.com&token=…&away=https%3A%2F%2Fbooks.example.com&home=http%3A%2F%2F192.168.1.20%3A8080&sid=kx8Qz1c7m2Vw0aB3dEfGh
https://books.example.com/web/connect?token=…&away=https%3A%2F%2Fbooks.example.com&home=http%3A%2F%2F192.168.1.20%3A8080&sid=kx8Qz1c7m2Vw0aB3dEfGh
```

Read them by name: the encoder sorts them (`away` before `home`), and `sid` comes last.

On a self-signed server with [home HTTP](../configuration.md#home-http-tlshome_http) (the
default), the port also answers plain HTTP to home-network clients. A derived `home`
is then `http://` even when the request came over https:

- A device pairing at `https://192.168.1.20:8080` gets `home`
  `http://192.168.1.20:8080`.
- An https request without a port gets `http://<host>:443`, the port that answers.

When `public_url` is empty, `base_url`, `web_url` and the `uri`'s `server=` stay
HTTPS even for a direct pairing request over plain HTTP. They use HTTPS on that same
port, or `:80` for a direct HTTP request whose `Host` has no port. A link then reads
`…server=https%3A%2F%2F192.168.1.20%3A8080&token=…&home=http%3A%2F%2F192.168.1.20%3A8080&sid=…`.

A native app that can't trust the certificate at `server` exchanges the token at that
`home` instead. It does so only when the `home` has the same host and port and a
tokenless `GET <home>/api/v1/server` answers with the link's `sid`. The token then
travels in cleartext, so it must reach this server and no other box at the same
private address. The player's rule is in
[Connect and home/away addresses](../../frontend/connect-and-addresses.md).

A client must not send a token to a `home` address until a tokenless
`GET <home>/api/v1/server` there has answered with the same `server_id`, because a
private address can belong to a different machine on another network. The player's rule is in
[Connect and home/away addresses](../../frontend/connect-and-addresses.md#the-pick-rule-srclibserver-addressts).

| Status | Meaning |
|---|---|
| `400` | `code` missing |
| `401` | `code: "invite_used"`: a real invite with no uses left (from 2.5.0), and no exchange of it still open to a retry (from 2.8.0). A kid's used-up invite gets it even then |
| `401` | `code: "invite_expired"`: a real invite past its expiry (from 2.5.0) |
| `401` | `invalid or expired auth code`, no `code` (anything else: an unknown code, the code owner disabled or deleted - a rejected attempt never burns a use) |
| `429` | redeem lockout tripped, with `Retry-After` (seconds until the lockout ends) |
| `500` | `could not check the auth code`: the database failed to answer while checking the code (from 2.8.0). The same redeem can be sent again |

Only a refused code (a `401`) counts against the redeem lockout.

### `POST /api/v1/auth/exchange`

*Public.* Turns a pairing token into a durable, device-named session token.
This is where an invite use is claimed: a token minted by redeeming an invite
stays valid afterwards (governed by the invite's remaining uses and expiry, so
one QR can pair several devices), while a token from `/auth/pair` or the demo
flow is single-use and revoked on success. Shares the redeem rate limiter:
10 failed attempts per IP per 15 minutes.
It refuses a single sign-on's token, which only
[`POST /auth/oidc/finish`](#post-apiv1authoidcfinish) takes.

| Field | Type | Required | Notes |
|---|---|---|---|
| `pairing_token` | string | yes | from `/auth/redeem`, `/auth/pair`, or a scanned QR |
| `device_name` | string | no | label shown in session listings, e.g. `"Pixel 9"` |
| `device_id` | string | no | random sign-in key for this server address, matching `^[A-Za-z0-9_-]{16,64}$`. An absent key or a string outside this format gets the ordinary exchange with no retry protection. |

**Recovering a lost invite exchange.** Send one exchange at a time. If the reply
is lost, resend the same `device_id` within 60 seconds of the first successful
exchange. Send the pairing token already sent, or, from 2.8.0, a new one from
[redeeming](#post-apiv1authredeem) the code again after a reload. A server
before 2.8.0 accepts only the token already sent.

The server allows one retry while the invite is valid and the original session
is live and unused. It returns a new bearer for the same device session.
The old bearer immediately fails with `401`. The retry costs no additional
invite use, even if the first exchange claimed the last one. A used-up invite
still redeems during that minute, so the device can get a new pairing token.
A kid's used-up invite does not.

Once the session has been used, a retry leaves its bearer in place. The server
records that first use before authorizing the request
([Resolving a request](../auth-and-security.md#resolving-a-request)).

**Older servers.** An older server's strict decoder rejects an exchange
containing `device_id` with `400` and `"pairing_token is required"`, even when
the token is present. That rejection spends nothing. A client can resend once
without `device_id`, but should never repeat that request: with no key, each
exchange can spend another use. The player's handling is in
[Step 2: Sign in](/developers/frontend/connect-and-addresses#step-2-sign-in).

Response `200`:

```json
{
  "token": "Qm9WZbT5nR8sHc2fLdA7yUqPgVi4oXk1NwsE3vJx0eK",
  "server_id": "kx8Qz1c7m2Vw0aB3dEfGh",
  "user": {
    "id": 4,
    "username": "sam",
    "role": "user",
    "disabled": false,
    "has_password": false,
    "has_recovery": true,
    "is_demo": false
  }
}
```

`server_id` is the paired server's stable identity (see `GET /server`); the player's
connection id is `<server_id>.<user_id>` with the answer's `user`
([Connection identity](../../frontend/state-and-data.md#connection-identity-server_iduser_id)). On a server with `addresses`, the answer also carries
`addresses` (`{ "home"?, "away"? }`, omitted when neither is known; see
[Home and away addresses](#home-and-away-addresses)).

| Status | Meaning |
|---|---|
| `400` | `pairing_token` missing |
| `401` | `code: "invite_used"`: the parent invite's use cap is spent (from 2.7.0) |
| `401` | `invite_used_by_this_device` in both the JSON `code` and the `X-AudioSilo-Unauthorized` header. This sign-in key's session from the invite is still live, through any of the invite's pairing tokens, and no retry applies: the retry was spent or late, the session was used, or the invite expired (from 2.7.0; per invite from 2.8.0). |
| `401` | `code: "invite_expired"`: the parent invite expired after the redeem (from 2.7.0) |
| `401` | `invalid or expired pairing token`, no `code` (anything else: bogus/revoked token, single-use token already exchanged, code owner disabled) |
| `429` | redeem lockout tripped, with `Retry-After` |
| `500` | `could not issue session`: the session couldn't be written. The token stays unspent and an invite keeps its use, so the same exchange can be sent again |

The token's spend and the device's session are one transaction. A sign-out
everywhere, a password change or a disable that commits first refuses the
exchange (`401`), and one that commits after it ends the new session with the
rest.

A refused exchange costs no invite use. The server keeps one record per invite
and sign-in key:

- While the session that record names is live, the same key gets
  `invite_used_by_this_device` through any pairing token of the invite, even if
  the invite has uses left.
- Once that session has ended (signed out, revoked or expired), the same key
  claims a use like any other device, and the record follows the new session.
  A device whose sign-out never reached the server still has a live session, so
  an admin signs that session out first.
- Renewing the invite ([rotate](#post-apiv1adminauthcodesidrotate)) forgets
  every record, so each device claims a use of the renewed invite.
- A sign-in key the invite has not seen claims a remaining use, or gets
  `invite_used` when none is left.
- A pairing token the server has removed gets the generic pairing-token refusal.

Before 2.8.0 the record was per pairing token, and the refusal lasted while that
token existed. Servers before 2.7.0 return exchange refusals without a `code`.

### `POST /api/v1/auth/login`

*Public.* Username/password login. Only works for accounts that have a password
(admins always do; regular users may be pairing-only). Rate-limited: 10 failed
attempts per IP per 15 minutes.

| Field | Type | Required |
|---|---|---|
| `username` | string | yes |
| `password` | string | yes |
| `device_name` | string | no |
| `device_id` | string | no |

`device_id` is a random id the client keeps for itself across sign-ins (16 to
64 of `A-Z a-z 0-9 _ -`; anything else is ignored, as if absent). The server
stores only its SHA-256, on the session. A sign-in whose `device_id` an earlier
session of the same person already carried, signed out or not, is not
announced as a `new_device` [event](#get-apiv1adminevents); one without it
always is. The admin console sends one per origin. A client sends one random
key per server address and never a value it sends elsewhere (such as progress
sync's `device_id`, which comes back in progress answers), since the server
keeps this one as a secret. The player's is its sign-in key
([Connecting](../../frontend/connect-and-addresses.md)). The server
forgets `device_id`s so that the browser's next sign-in is announced again:

- An admin signing a session out (`DELETE /admin/devices/{id}`) forgets that
  session's `device_id` on every session of that person.
- A new password, [Sign out everywhere](#post-apiv1adminusersidsign-out) or a
  disabled account forgets all of that person's.

A sign-in racing a password change gets no session, only `401 invalid credentials`
(see [Password changes and Sign out everywhere end sessions](../auth-and-security.md#password-changes-and-sign-out-everywhere-end-sessions)).

Response `200`: `{ "token": "…", "user": { … }, "server_id": "…" }`, plus `addresses`
on a server with that capability. It is the same shape as `/auth/exchange`.

From 2.5.0 a `username` with surrounding spaces (a pasted or autocompleted
`"alex "`) signs in as the account without them, when no account has the name
exactly as typed (that one wins). Case still counts (`auth.Service.Authenticate`).

| Status | Meaning |
|---|---|
| `401` | invalid credentials (also returned for disabled or password-less accounts - deliberately indistinguishable) |
| `429` | login lockout tripped, with `Retry-After` (seconds until the lockout ends) |

### `POST /api/v1/auth/pair`

*Session.* Issues a fresh pairing payload for the calling user, to add another
device from an existing session. The body is optional:

```json
{ "ttl_seconds": 120 }
```

Response `200`: a `PairingPayload` with the same fields and link base as
[`/auth/redeem`](#post-apiv1authredeem), excluding the invite budget fields and
`admin`. Its token is single-use and lasts 10 minutes (`pairingTTL`),
so the player counts down from when the payload arrived.

`ttl_seconds` (from 2.4.0) asks for a shorter life, clamped to 30 seconds through
10 minutes (`pairTTL`). A caller can shorten a token's life, never lengthen it. No
body or no field gives the 10 minutes, and a malformed body is `400 invalid
request`. The admin console's **Listen in player** uses it to sign the web player
in as the admin in a new tab. It asks for 120 seconds (`PLAYER_TAB_TTL_SECONDS`),
because that token rides the tab's URL and history.

An API key gets `403`. A kid's account (a [household member](#household-members)
with `member_kind: "kid"`) gets `403` `code: "kid_account"`. Its owner sets up its
devices with [`POST /me/household/members/{id}/pair`](#post-apiv1mehouseholdmembersidpair).

### `POST /api/v1/auth/logout`

*Session.* Revokes the token used to make the call. No body. Response: `204 No
Content`.

### `GET /api/v1/me`

*Session.* The authenticated account, reloaded so the derived fields are fresh:

```json
{
  "id": 4,
  "username": "sam",
  "role": "user",
  "disabled": false,
  "has_password": true,
  "has_recovery": false,
  "is_demo": false,
  "last_seen_at": "2026-07-02T08:15:00Z",
  "managed_by": null,
  "member_kind": null
}
```

`last_seen_at` is derived from the account's most recent token activity and is
omitted when there is none. `role` is `"admin"` or `"user"`.

On a server with `household_members`, `managed_by` and `member_kind` are always
present. Both are `null` for an account nobody manages. For a
[household member](#household-members) they are the owner
(`{ "id": 4, "username": "sam" }`) and `"kid"` or `"grownup"`.

A member's `user` also carries `display_name`, the name the owner typed for them
(`users.display_name`), so the member's own device can greet them by it. It is
omitted while that is empty (a member the admin assigned, until the owner renames
them) and for everyone else, a former member included (`api.meUser`).

The same `user` object rides on every session envelope: exchange, login, demo and a
member's session. The member's `member_access` is not on it. That is the owner's
business (the [members list](#get-apiv1mehouseholdmembers)) and the admin's. The
player's `managed_by` never carries the owner's own typed name; only the admin's
does. An older player ignores the new fields, and the server limits a kid whatever
the player shows.

### `GET /api/v1/addresses`

*Session* (any role, demo accounts included). Capability `addresses`. The server's
[home and away addresses](#home-and-away-addresses) as seen from this request, so a
device paired before an address was set learns it:

```json
{ "home": "http://192.168.1.20:8080", "away": "https://books.example.com" }
```

Either field is omitted when unknown, and the answer is `{}` when neither is.

| Status | Meaning |
|---|---|
| `200` | the addresses (`{}` when neither is known) |
| `401` | no valid session or API key |

### Single sign-on

Sign in with OpenID Connect (capability `oidc`). Three public routes run the
browser's flow; the trust model is in
[Single sign-on](../auth-and-security.md#single-sign-on-openid-connect). A native
app doesn't use them. The server's own console and the web player it serves do,
because the finish reads a cookie the server set on its own origin.

#### `GET /api/v1/auth/oidc/start`

*Public; a browser navigation, not a fetch.* Starts a sign-in and redirects to the
provider.

| Param | Meaning |
|---|---|
| `return` | required: `web` (back to the web player) or `admin` (back to the console). Anything else is `400`, so a return address can't be smuggled in |
| `intent` | optional: the web player's own random tag for this trip, 22 to 128 base64url characters. The server seals it into the flow and echoes it from the [finish](#post-apiv1authoidcfinish) of the sign-in this flow completes, once. A bad value is dropped, never a `400`, and so is the tag of a flow whose cookie the browser still holds (that trip's start URL sent again from the history) |
| `next` | optional, console only: the console page to land on after the sign-in, a path under `/admin/` of at most 512 bytes with an optional query, no fragment, no backslash, no double quote and no `.` or `..` segment. The server seals it into the flow and checks it again at the callback. A bad value is dropped, never a `400`, and the sign-in lands on the console's start page. Ignored for `return=web` |
| `hop` | set by the server itself on its one redirect to `public_url`'s host (below), which keeps `return`, `intent` and `next` |

Each sign-in has its own flow cookie, named by its state, so two tabs can sign
in at once. A browser holds at most 4: a fifth start deletes the oldest. On an
https `public_url` the cookies are `__Host-` cookies on `Path=/`. On plain http
they sit at `/api/v1/auth/oidc/`, and also at `<prefix>/api/v1/auth/oidc/` when
`public_url` has a path of its own, so the cap and the trip's tag hold whichever
path the start was asked on.

The answer is a redirect:

- `302` to the provider's authorization URL, with this flow's cookie set;
- `302` to the same route on `public_url`, once, when the request came on another
  host, or over plain HTTP straight from a browser while `public_url` is https;
- `303` to `/connect#oidc=off` while single sign-on is off, or
  `/connect#oidc=unavailable` while its config has a problem or discovery fails.

#### `GET /api/v1/auth/oidc/callback`

*Public; the provider's redirect.* The redirect URI to register at the provider
is `<public_url>/api/v1/auth/oidc/callback`. It takes the provider's `code` and
`state`, or `error`. It deletes the flow cookie its `state` names and leaves
other tabs' flows alone. It answers `303` on `public_url`'s origin, without
`public_url`'s path, because the console and the web player route only from the
origin's root:

- when the sign-in signs in, to the flow's `return` page with the flow's key
  appended: `/web/connect?oidc=1&flow=<key>`, or `/admin/#oidc=done&flow=<key>`
  (`<next>#oidc=done&flow=<key>` when the start carried a `next`). It sets this
  flow's own done cookie, `audiosilo_oidc_done_<key>`: a `__Host-` cookie on
  `Path=/` on https, and on plain http at the origin's `/api/v1/auth/oidc/`
  only, never under `public_url`'s path, since the pages finish there. A browser
  holds at most 4 done cookies, the oldest deleted. No token is ever in the
  address;
- otherwise to `/connect#oidc=<reason>`: `off`, `unavailable`, `pending`,
  `not_allowed`, `disabled`, `failed`, `expired` or `rate_limited`
  ([what each means](../auth-and-security.md#the-result-page)). A locked-out
  address also gets `Retry-After`. A `state` that names no flow cookie this
  browser holds reads as `expired` and is not charged to the lockout. A
  provider `error` that comes back with no `state` reads as `failed`.

Every redirect here and every answer from the finish is `Cache-Control: no-store`.
The server also serves any HTML page whose address carries a `token`, `oidc` or
`flow` query as `no-store`, so the landing page is never cached.

#### `POST /api/v1/auth/oidc/finish`

*Public; same origin.* Trades the sign-in the done cookie holds for a session.
Call it from the page the callback lands on.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `device_name` | string | no | as for [`/auth/exchange`](#post-apiv1authexchange). The body may be empty |
| `intent` | string | no | the tag the caller expects this sign-in to carry, the one it sent to [`/start`](#get-apiv1authoidcstart). Absent or `null` asks nothing |
| `flow` | string | no | the flow's key the landing page was given (`&flow=<key>`). The finish then reads that flow's done cookie only, so two tabs whose callbacks both landed each finish their own. A value that isn't a flow key is `400` |

Response `200`: [`POST /auth/exchange`](#post-apiv1authexchange)'s answer, the
session envelope with `token`, `user`, `server_id` and, with `addresses`, the
server's addresses. When the flow carried an `intent` tag, the envelope also has
`intent`, that tag. The tag is spent at the callback and remembered there for 11
minutes (in memory), so within that time only one finish echoes it. The console
signs a non-admin back out at once.

Why the web player sends a tag: [the trip's tag](../auth-and-security.md#the-trips-tag).

| Status | Meaning |
|---|---|
| `400` | a body that isn't valid JSON, or a `flow` that isn't a flow key. The cookie stays, so the sign-in can still be finished within its minute |
| `401` | `code: "oidc_no_sign_in"`: no finished sign-in in this browser (no cookie). Nothing is charged |
| `401` | `code: "oidc_sign_in_expired"`: the sign-in was used, expired after 60 seconds, or its account is disabled or has become a household member or demo account. Charged to the single sign-on lockout. Also while single sign-on can't run (turned off since the callback): then nothing is charged and the token is left to expire |
| `403` | `code: "oidc_intent_mismatch"`: the body's `intent` isn't the tag the sign-in's flow carried. That covers another tag, an empty string, and any tag for a sign-in whose flow carries none (started without one, or its tag dropped at the start or already spent). The server checks it before the token is tried: no session is made, the token is left unspent to expire, nothing is charged, and the cookie is cleared |
| `429` | the address is locked out (10 failures in 15 minutes, shared with the callback), with `Retry-After`. The cookie stays |
| `500` | the server failed to make the session. Nothing was spent and nothing is charged, so the cookie stays and the same finish can be sent again within the sign-in's minute |

A finish with no `flow` picks among the done cookies the browser holds: the
first untagged one when the body has no `intent` (the first held when none is
untagged), else the one whose tag matches it. When the body expects a tag no held sign-in carries, the answer is the `403`
and no cookie is cleared, since which one is this page's can't be told. A
finish with no `flow` also reads the single done cookie, `audiosilo_oidc_done`,
that a server from before per-flow cookies set, so a sign-in caught by an
upgrade still finishes. On plain http a done cookie whose tag isn't a valid tag
counts as not held.

A `200`, a `401` and the `403` clear the cookie the finish used, and only that
one, never another tab's. That sign-in can't be finished again: sign in again.

## Self-service account

The routes in this section and the [API keys](#personal-api-keys) routes share one
rate limit and one demo refusal. `DELETE /auth/recovery` only reduces access, so
it is neither limited nor refused. The key listing `GET /auth/tokens` is not
counted against the rate limit, but a demo account is still refused it.

- **Rate limit:** 10 attempts per IP per 15 minutes. A refusal is `429` with
  `Retry-After`, the seconds until the lockout ends.
- **Demo accounts are refused** (403 `code: "demo_account"`, `not available for demo
  accounts`), so a throwaway session can't mint a durable credential.

`POST /auth/password`, `POST /auth/recovery`, `POST /auth/tokens` and
`POST /auth/pair` are also refused for a kid's account (403 `code: "kid_account"`,
`not available for a kid's account`). A kid signs in only on devices its owner sets
up, and the admin can't mint or rotate a kid's invite either (`409 kid_account`,
below). Where the refusal happens:

- One route wrapper (`api.notKid`) refuses before the handler runs.
- The recovery code, API key and pairing writes refuse a kid again inside their own
  transaction (`auth.refuseKid`). A request that passed the wrapper just before the
  owner's switch to kid committed still gets `403 kid_account` and leaves nothing
  behind.
- A password racing that switch is refused inside `auth.UpdateUser` instead
  (`ErrKidNoPassword`), and the route answers it as `403 kid_account` too.

### `POST /api/v1/auth/password`

*Session.* Set or change your own password.

| Field | Type | Required | Notes |
|---|---|---|---|
| `password` | string | yes | the new password; empty is rejected (clearing a password is admin-only) |
| `current_password` | string | conditional | required only when the account already has a password |

Response `200 { "signed_out": 2 }`. The count includes only the caller's other sessions that this
request ended. Setting a first password returns zero. Older servers return 204 with an empty body.

**Changing a password ends the other sessions.** Replacing a password the account
had revokes:

- every `session` token of the caller but the one making the request;
- the caller's open pairing codes: unlinked `pairing` tokens from
  [`POST /auth/pair`](#post-apiv1authpair), or an owner's
  [`POST /me/household/members/{id}/pair`](#post-apiv1mehouseholdmembersidpair) for
  a member;
- the caller's recovery code (`has_recovery` turns `false`);
- the caller's household members' sessions made on the caller's other devices, the
  API keys, [e-reader tokens](#e-reader-tokens) and calendar feed links those
  members made from them, and every member's open pairing code. A member's own
  paired device stays.

The caller's own API keys, e-reader tokens and
[calendar feed token](#the-calendar-feed) and the Bridge tokens stay, and
a first password ends nothing (see
[Password changes and Sign out everywhere end sessions](../auth-and-security.md#password-changes-and-sign-out-everywhere-end-sessions)).
An ended token is refused (`401`) on its very next request, media `?token=` included.
A shipped app takes its existing 401 path: signed out, pair again. The player uses the count when present.

An admin's change also ends the first-run sign-in hint. For the first-run admin it
turns [`GET /admin/setup`](#get-apiv1adminsetup)'s `printed_password` false and
deletes the auth code the first start printed beside the password (a code
rotated in the console since stays).

| Status | Meaning |
|---|---|
| `400` | password missing or too short |
| `401` | `current_password` incorrect: `code: "current_password_incorrect"` (2.7.0), so a client can tell it from a session that ended and keep the session. An older server sends no code |
| `403` | demo account (`demo_account`); a kid's account (`kid_account`, also when the owner's switch to kid commits between the wrapper and the write) |
| `429` | account-mutation limit tripped |

### `POST /api/v1/auth/recovery`

:::caution[Legacy: being retired]
The frontend player no longer offers recovery codes; it nudges users to set a
password and relies on the reconnect flow instead. This endpoint (and the two
recovery revoke routes below) is kept only so older app builds keep working, and
is slated for removal once those clients age out. New clients should not call it.
:::

*Session.* Mints (or replaces) the caller's durable **recovery code**: an auth
code with unlimited uses and no expiry, owned by the user, redeemable through
the normal `/auth/redeem` flow. Returned exactly once; only its hash is stored.

Response `201`:

```json
{ "recovery_code": "H7XD-4WQN-C9K2-TMPV" }
```

`403` for demo accounts (`demo_account`) and kids (`kid_account`), `429` on the shared limit.

### `DELETE /api/v1/auth/recovery`

*Legacy (see above).* *Session.* Removes the caller's recovery code (no-op if
none). Response: `204 No Content`.

## Personal API keys

User-minted, **non-expiring** bearer credentials ("API keys") for headless
integrations such as dashboards, cron jobs and monitoring. A key authenticates on any
*Session* or *Session (media)* route exactly like a session token and **acts as
its owner**: an admin's key also passes *Admin* routes, a regular user's does
not. A pairing token is never accepted as a bearer credential, and an API key is
never valid for `/auth/exchange`. Revocation is the only lifecycle, because a key never
expires. Creating and revoking share the [self-service](#self-service-account) rate
limit (10 attempts per IP per 15 minutes; a refusal is `429` with `Retry-After`);
listing does not spend it (from 2.4.0). All three are **refused for demo accounts**
(403).

**Containment.** A key cannot mint a *fresh durable credential*. A request that
authenticates with an API key is refused (**403**) on the credential-minting
routes:

- `POST /auth/tokens` (another key), `POST /auth/recovery`, `POST /auth/pair` and
  `POST /auth/password`;
- [`POST /cast/token`](#post-apiv1casttoken), refused although a cast token would
  die with the key;
- [`POST`](#post-apiv1meupcomingcalendar) and
  [`DELETE /me/upcoming/calendar`](#delete-apiv1meupcomingcalendar), a calendar
  link, which would outlive the key;
- every [household member](#household-members) route. Adding one with
  `sign_in_here`, `…/{id}/session` and `…/{id}/pair` make a member's session or
  pairing code;
- the [e-reader token](#e-reader-tokens) routes, listing and ending included
  (from 2.8.0).

So revoking a leaked key cuts off everything it could reach. It can't spawn a key,
recovery code, pairing token, password or member session that would outlive its own
revocation (this mirrors GitHub's "a token cannot create tokens"). It may still
**list and revoke** keys and clear a recovery code, since those only reduce access.

### `POST /api/v1/auth/tokens`

*Session.* Mints an API key and returns the secret **exactly once**.

| Field | Type | Required | Notes |
|---|---|---|---|
| `label` | string | yes | display name; trimmed, 1-100 characters |

Response `200`:

```json
{
  "token": "Qm9WZbT5nR8sHc2fLdA7yUqPgVi4oXk1NwsE3vJx0eK",
  "api_key": {
    "id": 3,
    "label": "Home dashboard",
    "created_at": "2026-07-08T14:02:11Z",
    "last_seen": null
  }
}
```

`token` is the bearer secret. Only its SHA-256 hash is stored, so this is the
one time it appears. `api_key.last_seen` is `null` until the key first
authenticates a request.

A mint from a session signed out after the request was checked (a password
change or Sign out everywhere committed in between) answers `401`, as the auth
middleware does.

| Status | Meaning |
|---|---|
| `400` | `label` missing/empty, or longer than 100 characters |
| `403` | demo account (`demo_account`), a kid's account (`kid_account`), or the caller is itself authenticating with an API key (containment - a key can't mint another) |
| `429` | account-mutation limit tripped |

### `GET /api/v1/auth/tokens`

*Session.* The caller's live (non-revoked) API keys, newest first. They are **metadata
only** (never the secret or its hash):

```json
{
  "api_keys": [
    {
      "id": 3,
      "label": "Home dashboard",
      "created_at": "2026-07-08T14:02:11Z",
      "last_seen": "2026-07-09T06:30:00Z"
    }
  ]
}
```

`403` for demo accounts; `429` on the shared limit.

### `DELETE /api/v1/auth/tokens/{id}`

*Session.* Revokes one of the caller's **own** API keys by id; it stops working
immediately. Response: `204 No Content`.

| Status | Meaning |
|---|---|
| `403` | demo account |
| `404` | no such API key for this caller (missing, already revoked, another user's, or not an API-key token id) |
| `429` | account-mutation limit tripped |

## E-reader tokens

*Session only*, capability `kosync`, from 2.8.0. A person's own credentials for
[KOReader sync](#koreader-sync-kosync) and the [OPDS catalog](opds.md)
(capability `opds`): an app signs in with the account's username and a token's
secret, and one token serves both. A token works **only** on the `/kosync` and
`/opds` routes, and those routes take no other credential (see
[E-reader tokens](../auth-and-security.md#e-reader-tokens) for the rules). The
player's card for them is You > Account > E-readers
([KOReader and e-readers](/users/listening/koreader)).

All three refuse an API key (`403`, plain: a key never makes, lists or ends one)
and a demo account (`403 demo_account`). A kid may use them: the token then reaches
only the kid's own books. Making and ending spend the
[self-service](#self-service-account) limit (10 attempts per IP per 15 minutes,
`429` with `Retry-After`); listing does not. `kosync_path` (`"/kosync"`) and,
from the `opds` capability, `opds_path` (`"/opds"`) are relative: the client puts
the server's address in front of each, as KOReader's custom sync server and as
the catalog URL (the player uses the server's away address when it has one, else
the address it reaches the server at).

### `GET /api/v1/me/reader-tokens`

The caller's live e-reader tokens, newest first, never a secret:

```json
{
  "username": "chris",
  "kosync_path": "/kosync",
  "opds_path": "/opds",
  "readers": [
    { "id": 41, "name": "Kobo Clara", "created_at": "2026-12-15T10:00:00Z", "last_seen": null }
  ]
}
```

`username` is the one to type into KOReader, for sync and for the catalog.
`last_seen` is `null` until an app first signs in with the token, then the time of
its newest request (kept as any
token's `last_seen` is). `readers` is `[]` when there are none.

### `POST /api/v1/me/reader-tokens`

Makes an e-reader token and returns its secret **exactly once**.

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | the device's name; trimmed, 1 to 100 characters. It is the device name a pushed place shows |

Response `201`, with `Cache-Control: no-store`:

```json
{
  "secret": "k7m2q9xd4h8r3ztw6bnc",
  "username": "chris",
  "kosync_path": "/kosync",
  "opds_path": "/opds",
  "reader": { "id": 41, "name": "Kobo Clara", "created_at": "2026-12-15T10:00:00Z", "last_seen": null }
}
```

`secret` is 20 characters of lower-case Crockford base32 (`0-9` and the letters
without `i`, `l`, `o` and `u`), with no separators. Show it exactly as sent: the
server can't normalise what is typed
([why](../auth-and-security.md#e-reader-tokens)).

| Status | Meaning |
|---|---|
| `400` | `invalid request` (not JSON, or a field other than `name`), `name is required`, `name is too long` |
| `401` | the session was signed out after the request was checked (a password change or Sign out everywhere committed in between) |
| `403` | the caller authenticates with an API key, or a demo account (`demo_account`) |
| `409` | `reader_limit`: the caller already holds 10 live e-reader tokens; end one first |
| `429` | account-mutation limit tripped |

### `DELETE /api/v1/me/reader-tokens/{id}`

Ends one of the caller's own e-reader tokens; it stops working at once, and the
server forgets what that token last pushed and saw. Response: `204 No Content`.

| Status | Meaning |
|---|---|
| `400` | `invalid e-reader token id` |
| `403` | API key, or a demo account |
| `404` | `e-reader token not found`: not the caller's live e-reader token (missing, already ended, another person's, or another kind of token) |
| `429` | account-mutation limit tripped |

An admin ends every one of a person's tokens with
[End API keys](#post-apiv1adminusersidend-keys). A household owner lists and ends
a member's with
[`GET /me/household/members/{id}/reader-tokens`](#get-apiv1mehouseholdmembersidreader-tokens).

## Your devices

*Session.* Capability `my_devices`. The caller's own signed-in devices, the
player-side counterpart of the admin's
[`GET /admin/devices`](#get-apiv1admindevices): a device is a live session token
(a paired phone, a browser) or a personal API key, never a pairing token or an
[e-reader token](#e-reader-tokens). These
routes only ever touch the caller's own tokens, and, with `?also_members=1`, the
sessions, API keys and e-reader tokens of the caller's own household members made on
the device being signed out.

### `GET /api/v1/me/devices`

*Session.* The caller's live session and API-key tokens, most recently seen
first (`auth.ListDevices` for the caller).

```json
{
  "devices": [
    {
      "id": 57,
      "kind": "session",
      "name": "Pixel 9",
      "client": { "app": "AudioSilo", "version": "1.4.2", "platform": "android" },
      "created_at": "2026-07-02T11:20:31Z",
      "last_seen": "2026-10-04T19:41:56Z",
      "last_ip": "192.168.1.24",
      "current": true,
      "member_sign_ins": [ { "id": 12, "name": "Evie" } ]
    }
  ]
}
```

The fields are those of the [admin's device list](#get-apiv1admindevices)
without `user_id` and `username`: `kind` is `session` or `api`, `name` the device
name sent at sign-in (an API key's label), `client` the app the token last
reported (`null` until a request names one), `last_seen` the newest
authenticated request (`null` before any), `last_ip` that request's address, and
`current` marks the token making this request.

`member_sign_ins` (capability `household_members`; always present there, `[]` when
none, and always `[]` for a member caller, who has no members) names the caller's own [household members](#household-members) holding a live
session or API key that was made **on that device**: a member signed in through
`sign_in_here` or [`…/members/{id}/session`](#post-apiv1mehouseholdmembersidsession)
records the caller's token as its `tokens.created_on_token_id`. `name` is the member's
display name, else their username. Someone else's members never appear, and a
member's own device (paired from its code) is not "made on" any of the caller's.

### `DELETE /api/v1/me/devices/{id}`

*Session.* Signs one of the caller's devices out by revoking its token. The
caller's other devices stay signed in.

```json
{ "current": false, "members_signed_out": 2 }
```

`?also_members=1` (or `true`; any other value is off) also revokes, in the same
transaction, every session, API key and e-reader token (from 2.8.0) of the caller's
own household members whose `created_on_token_id` is that device: the "Also sign out Evie and Ellis on that
device" of a lost phone. `members_signed_out` counts the **members** signed out (not
their tokens): always present, `0` without the parameter. A member's sign-ins made
anywhere else stay. The parameter is only meaningful on a server with
`household_members`; an older server ignores it and answers `{ "current": … }`.

Revoking the **current** device is allowed (unlike the admin route's
`409 current_device`). The response says `"current": true`, and the token is
dead for every later request. A player shouldn't offer it for that row, though.
Signing out the normal way (`POST /auth/logout` after the app's own teardown)
lets the app save the final position and flush queued progress first, which a
revoke would refuse.

- An API-key caller may revoke too, since revoking only reduces access.
- A token of the caller's that has expired but isn't revoked yet can still be
  revoked (`200`), though the list already hides it.
- Revoking also clears that browser's sign-in key, so a later password sign-in from
  it is announced as a new device.
- A self-revoke is not written to the admin audit log, but each member that
  `?also_members=1` signs out is. The entry is `member.device_revoke` with the
  caller as actor, the member as target and the caller's `device_id`, as on the
  [member route](#delete-apiv1mehouseholdmembersiddevicesdevice_id).

| Status | Meaning |
|---|---|
| `200` | revoked; `current` says whether it was the token making this request, `members_signed_out` how many members went with it |
| `400` | `invalid device id` - not a number |
| `404` | `device not found` - not one of the caller's session or API-key tokens: another user's, unknown, a pairing token or already revoked (never `403`, so the answer doesn't confirm that another user's token exists) |

## Demo

### `POST /api/v1/demo/session`

*Public (gated on demo mode).* Provisions a throwaway demo account granted the
configured demo library and logs the caller straight in. Per-IP limited (5 per
15 minutes) and capped globally (`demo.max_users`, default 200 live accounts);
idle demo accounts are reaped in the background.

Request body (optional):

| Field | Type | Required | Notes |
|---|---|---|---|
| `device_name` | string | no | defaults to `"Demo"` |

Response `200`: a session **plus** a pairing payload so a phone can scan the
QR and join as the same demo user:

```json
{
  "token": "Qm9WZbT5nR8sHc2fLdA7yUqPgVi4oXk1NwsE3vJx0eK",
  "server_id": "kx8Qz1c7m2Vw0aB3dEfGh",
  "user": {
    "id": 91,
    "username": "demo_a3f19c02b7d4",
    "role": "user",
    "disabled": false,
    "has_password": false,
    "has_recovery": false,
    "is_demo": true
  },
  "pairing": { "server_name": "AudioSilo", "pairing_token": "…", "…": "…" }
}
```

On a server with `addresses`, the answer and its `pairing` also carry `addresses` (see
[Home and away addresses](#home-and-away-addresses)).

| Status | Meaning |
|---|---|
| `404` | demo mode is not enabled |
| `429` | per-IP demo cap tripped, with `Retry-After` |
| `500` | configured `demo.library` doesn't exist |
| `503` | demo is at capacity |

:::note[Demo root redirect]
When demo mode is enabled **and** the web player is mounted, `GET /` (the exact
site root only) responds `302 Found` → `/web/demo`, landing visitors on the
player's instant-demo screen. All other static routes (`/connect`, `/admin`, …)
are untouched.
:::

## Libraries & browsing

### `GET /api/v1/libraries`

*Session.* Libraries the caller can reach through any share, or, for a
[household member](#household-members), through their owner (admins see all).

```json
{
  "libraries": [
    {
      "id": 1,
      "name": "Audiobooks",
      "kind": "books",
      "root": "/srv/audiobooks",
      "default_view": "hybrid",
      "sort_order": 0
    }
  ]
}
```

`kind` is always sent: `books` or `podcasts`. Podcast libraries are omitted
unless the authenticated request passes the
[podcast client gate](../auth-and-security.md#podcast-visibility), including
for admins, and (from 2.7.0) while the podcasts module is off. Library
membership does not require a visible show, so a granted podcast library
containing only unfollowed private shows still appears here.

`root` (the library's folder on the server's disk) is sent only to an admin who
is not a demo visitor. From 2.5.0 a listener and a demo session get each library
without it (`listenerLibrary` in `handlers_library.go`); a client treats it as
optional. The admin routes (`GET /admin/libraries`) keep it.

### `GET /api/v1/libraries/{id}/fs`

*Session.* The filtered filesystem view: the real directory tree, scoped to
the caller's share rules, requiring no prior indexing. Lists **audio files and
directories only** (covers/NFOs are filtered out so every entry is actionable),
with indexed-book metadata attached where available. Offset-paginated.
For podcast libraries this is an index view instead: show folders at the root,
episode titles inside, serial shows oldest first and episodic shows newest
first. Episodes appear even without files; feed/artwork files never appear.
The podcast branch caps a page at 2,000 entries and applies private scope.

A transient fault while opening or listing a folder returns 503 `share_not_answering` with
`Retry-After: 30`. A link outside the library is treated as missing (404).

| Query param | Type | Default | Notes |
|---|---|---|---|
| `path` | string | `""` (library root) | directory to list, relative to the root; over 4096 bytes is `400 path is too long` |
| `offset` | int | `0` | |
| `limit` | int | `200` | values ≤ 0 or > 500 fall back to 200 |
| `detail` | int | omitted | An admin can pass `1` for a folder below the root of a book library. With it, a folder the library's ignore rules skip answers `404`. Members get the ordinary listing even with `detail=1`. |

```json
{
  "path": "Brandon Sanderson/Mistborn",
  "entries": [
    {
      "name": "The Final Empire",
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "is_dir": true,
      "is_audio": false,
      "size": 0,
      "mod_time": 0,
      "is_book": true,
      "title": "The Final Empire",
      "author": "Brandon Sanderson",
      "series": "Mistborn",
      "series_index": 1,
      "duration": 88347.4,
      "cover_version": "3f9a1c07be"
    },
    {
      "name": "The Well of Ascension",
      "path": "Brandon Sanderson/Mistborn/The Well of Ascension",
      "is_dir": true,
      "is_audio": false,
      "size": 0,
      "mod_time": 0,
      "pending_book": true
    }
  ],
  "total": 2,
  "offset": 0
}
```

`next_offset` is present when more entries remain. In the ordinary listing,
plain files and directories omit the book fields (`is_book`, `title`, `author`,
`series`, `series_index`, `series_index_end` for a range, `duration` and
`cover_version`). From 2.7.0 an indexed book's entry carries the book's
[`cover_version`](#get-apiv1librariesidbooks), the same value its book row
sends, omitted when the book has none.
`override` (`"book"` or `"collection"`) appears when an explicit
folder-detection override is set (an admin concern; see
[Scanner](../scanner.md)). `split_discs: true` marks a folder whose audio is
only in disc folders directly in it (`CD1`, `CD2`, ...), each indexed as its
own book, which a `book` override would join into one (see
[Joined books](../scanner.md#joined-books-disc-sets)); it is sent to **admin**
callers only and omitted otherwise, so the player's listing is unchanged.

With `detail=1`, the first page (`offset=0`) includes a top-level `folder`
object. It describes the requested directory itself with the same fields and
book annotations as a directory in `entries`. Later pages omit `folder`.
On any detail page, parts of a folder book can carry their indexed `duration`
in seconds. This includes files in the disc folders of a joined book.
Files with no known length omit `duration`.

**Order.** Directories come first, then files, each group in **natural order**
(`naturalLess`, the order a folder book's files play in, so `2` lists before `10`;
see [Book detection](../scanner.md#book-detection-booksindir)). A
joined book's discs play in `metadata.DiscOrder`, which also ignores spaces,
hyphens and underscores, so only a disc set named unevenly (`CD1` beside `CD 2`) lists in
another order than it plays. An older server sorts each group by its lowercased
name, character by character (`10` before `2`).

**What is listed.** Dotfiles are hidden. An `.mka` beside a file of the same name
in another audio format (`Book.m4b` + `Book.mka`) is left out, as the scanner
leaves it out of the book (`library.shadowedMKA`, the rule `folderAudio` uses;
see [Recognized audio](../media.md#recognized-audio-metadataaudioextensions)); a
lone `.mka` is listed.

**`pending_book: true`** marks a folder the background scan has not
indexed yet that the scanner would read as a book (`library.MarkPendingBooks`,
called from `annotateWithBooks`), so a player can open it as a book: any content
route then indexes it on demand
([On-demand indexing](../scanner.md#on-demand-indexing-indexpath)). The scanner's
own rules decide, from directory reads alone (no audio is opened):

- a folder holding audio of its own (the hidden and
  [ignore](../scanner.md#ignore-rules) rules applied) is one, unless it has a
  `collection` override;
- a folder with a `book` override that is a disc set is the joined book, and its
  disc folders are none; without that override each disc folder holding audio is
  one and the folder above is none.

It is sent to every caller (player and console), but only on a folder the
caller's scope **allows**: a folder listed only as the way down to a grant is
never flagged. It is never sent alongside `is_book`, never in a podcast library's
listing, and absent (not `false`) otherwise. No capability flag: an older player
ignores the field, and a newer player on an older server finds it absent.

The pass is bounded (see [the filesystem view](../scanner.md#the-filesystem-view-browsefs)),
so a folder can be listed unflagged: one with an indexed book at or below it, one
the pass doesn't reach in its 2 seconds, and every folder when the library's folder
overrides or the index lookups for the page can't be read.

| Status | Meaning |
|---|---|
| `400` | invalid library id, or `path` escapes the root by its names |
| `403` | no share grants this library |
| `404` | directory not found. The same answer, after the same work, for a folder outside the caller's share rules, a path the disk doesn't hold as given (another case on a case-insensitive disk), and a path that leaves the library through a link |

A folder made on disk after its parent was listed, and not yet scanned, can
answer `404` here and on the other content routes for up to 3 seconds, while
the server keeps the parent's listing.

### `GET /api/v1/libraries/{id}/books`

*Session.* The computed view from the index, scoped to the caller's shares.
Keyset-paginated (see [conventions](index.md#pagination)).

| Query param | Type | Default | Notes |
|---|---|---|---|
| `author` | string | - | the books whose author credit is this value, or names it as one of its people (`Brandon Sanderson` finds `Brandon Sanderson & Janci Patterson`; see [the people lists](#get-apiv1librariesidauthors--get-apiv1librariesidnarrators)). Exact, case included |
| `series` | string | - | the books whose main `series` is this series, in any spelling (case, accents, punctuation and spacing aside; see [`/series`](#get-apiv1librariesidseries)). With `memberships=1`, also the books that list it among their other series (see `series_list` below) |
| `memberships` | `1` | - | `series_memberships` capability: makes `series` match every series a book is in. Without it a book is found only by its main series, as shipped players expect |
| `narrator` | string | - | as `author`, on the narrator credit (`browse_people` capability; an older server ignores it and returns the unfiltered list; one before the co-credit split matches whole credits only) |
| `genre` | string | - | the books with this genre (see `genres` below): one value, matched case-insensitively with spacing collapsed and trimmed (`?genre=science%20fiction` finds `Science Fiction`). No capability: an older server ignores it and returns the unfiltered list |
| `tag` | string | - | as `genre`, on `tags`. With `genre`, both must match |
| `sort` | string | `author` | `author` \| `title` \| `recent` (`recent` = newest `added_at` first) |
| `limit` | int | `50` | ≤ 0 or > 200 falls back to 50 |
| `cursor` | string | - | opaque cursor from a previous page's `next_cursor` |

```json
{
  "books": [
    {
      "id": 412,
      "library_id": 1,
      "rel_path": "Brandon Sanderson/Mistborn/The Final Empire",
      "is_folder": true,
      "title": "The Final Empire",
      "author": "Brandon Sanderson",
      "series": "Mistborn",
      "series_index": 1,
      "narrator": "Michael Kramer",
      "duration": 88347.4,
      "format": "m4b",
      "codec": "aac",
      "size": 512847361,
      "added_at": "2026-05-14T09:12:44Z",
      "published": "2006-07-17",
      "cover_color": { "bg": "#1d2a3a", "accent": "#e8a33c", "on_accent": "#000000" },
      "cover_version": "3f9a1c07be"
    }
  ],
  "next_cursor": "QnJhbmRvbiBTYW5kZXJzb24ANDEy"
}
```

Conditional book fields: `asin`/`isbn` appear only when known (attached by a
Bridge's [ASIN backfill](#put-apiv1bridgelibrariesidenrichment) or set by an
[admin edit](#patch-apiv1adminlibrariesidbook)); `codec` is omitted when never
probed; `added_at` when unknown. Every book response (lists, search, recent,
`/item`, `/next`) also carries, each omitted when empty:

| Field | Type | Notes |
|---|---|---|
| `published` | string | the publication date, `YYYY`, `YYYY-MM` or `YYYY-MM-DD`: the effective value from an [admin edit](#patch-apiv1adminlibrariesidbook) or an accepted community match |
| `cover_color` | object | the cover's palette, lowercase `#rrggbb`: `bg` is its dominant colour; `accent` a vibrant colour of the cover adjusted to a WCAG contrast of at least 4.5:1 against `bg`, and `on_accent` (`#ffffff` or `#000000`) the text colour on it. `accent` and `on_accent` are omitted together when the cover has no usable vibrant colour |
| `cover_version` | string | an opaque token (10 characters) for the cover art. Append it to a cover URL as `v=` so a client cache refetches a replaced cover |
| `series_index_end` | number | the end of a main series position that is a **range** (an omnibus of books 1-3: `series_index` `1`, `series_index_end` `3`). `series_index` stays the start, so a client that doesn't know the field reads the omnibus as book 1. Omitted for a single position |
| `series_unnumbered` | boolean | from 2.8.0, `true` when an admin cleared the book's number in its main `series`. The server then reads no number from the book's title ([A title's number](#a-titles-number)), and a client that reads titles must not either. Omitted otherwise, which includes a number nobody ever set, one a community match left blank, and a cleared number that was reverted. No capability flag |
| `series_list` | array | every series the book is in, `[{"name", "position", "position_end"?}]` (position `0` = unnumbered; `position_end` only for a range, as `series_index_end`): its main `series` first (at `series_index`), then the others an [admin edit](#patch-apiv1adminlibrariesidbook) or a community match added. Sent only for a book in more than one series; otherwise `series`/`series_index` say it all |
| `subtitle` | string | the book's subtitle: from an Audiobookshelf `metadata.json`, the work's subtitle on an accepted community match, or an [admin edit](#patch-apiv1adminlibrariesidbook). Never from the audio tags |
| `publisher` | string | the publisher, from the same sources as `subtitle` (the recording's publisher on a match) |
| `language` | string | the language as the source gives it: a name (`English`) or a code (`en`, `en-GB`), at most 64 characters. Same sources as `subtitle` (the work's language on a match) |
| `abridged` | boolean | whether the recording is abridged. **Absent means unknown**, never "unabridged": an Audiobookshelf file and a community match only ever say `true` (both write `false` for "not recorded"), so `false` comes only from an admin edit |
| `genres` | string[] | the book's genres: the files' genre tag (split on `;` and NUL, never `,`; placeholders such as `Audiobook`, `Speech`, `Spoken Word` and `Other` dropped), an Audiobookshelf `metadata.json`, or an admin edit. Each label once, compared case-insensitively, the first spelling kept; at most 50, each at most 64 characters. Sent on list and search pages too, so a client can filter a loaded library on the device |
| `tags` | string[] | freeform tags, as `genres`, from an Audiobookshelf `metadata.json` or an admin edit only (no audio tag carries them) |
| `generated` | boolean | `true` when the book's `.audiosilo/` folder holds characters, recaps or a description the [Bridge](#the-bridge) generated on this server (read from the book's attachment signature, so a file that failed its checks still counts); omitted otherwise. A client asks [`/meta`](#generated-content) for such a book even when it has no `asin` or `isbn` |
| `generated_parts` | string[] | which generated parts the book has, of `"characters"`, `"recaps"` and `"description"`, in that order, read from the same signature as `generated`; omitted when it has none. `generated` stays beside it for older players |
| `work_id` | string | the community work the book is a recording of: its recorded match's work (`book_matches`: a console match, a match run's or an Add from LibriVox), else the work its current ASIN or ISBN resolved to (the [upcoming releases](#upcoming-releases) job's first step, which runs whenever metadata is on). Books with the same `work_id` are recordings of one work (another narrator, an abridgement, a dramatisation). A grouping hint for display only: never an identity for durable state, which stays path-keyed. Omitted when unknown |
| `ebook` | object | `{"path", "size"}`: the book's ebook (capability `ebooks`), the one readable `.epub` the scan found beside its audio (DRM is not judged) (see [A book's ebook](../scanner.md#a-books-ebook)): its library-relative `path` (for display: the file is fetched by the **book's** path at [`/ebook`](#get-apiv1librariesidebook)) and its `size` in bytes when last scanned. From 2.8.0 a book with no `.epub` can carry the EPUB a Bridge wrote from its narration, with `"source": "transcript"`; `source` is omitted for a real ebook (see [Ebooks and the reading place](#ebooks-and-the-reading-place)). Omitted when the book has none |

A book at a range, here as the omnibus of Mistborn 1-3 that is also book 1 of a
box-set series:

```json
{
  "series": "Mistborn",
  "series_index": 1,
  "series_index_end": 3,
  "series_list": [
    { "name": "Mistborn", "position": 1, "position_end": 3 },
    { "name": "Cosmere Box Sets", "position": 1 }
  ]
}
```

`cover_version` is on every indexed book: a short hash of the book's cover art
identity (`books.cover_art`). That identity starts from index data alone (a custom
cover's upload time, else the book's mtime, size and sidecar path), so it moves
when a custom cover is uploaded or removed, when a re-index rewrites the book, and
when a move or a disc join carries a custom cover. It also moves **once** at the
book's first thumbnail of file art, to the version of the image itself (the
sidecar's or audio file's size and modification time), so from then on it follows
a sidecar overwritten in place, which leaves the index unchanged. A client may
therefore fetch a cover once more after its first thumbnail; it is a cache buster,
not a content hash.

`cover_color` is read from a thumbnail of the art (any
[`/cover?size=`](#get-apiv1librariesidcover) request or the console's
[`POST /admin/covers`](#post-apiv1admincovers)) and stored tagged with the
`cover_version` it was read for. It is sent only while that tag is the book's
current `cover_version`. So it appears after the first thumbnail of the current
art. When the art identity moves it disappears, without anything being cleared,
until the next thumbnail. The long `description` is not on list responses. Only
[`/item`](#get-apiv1librariesiditem) reads and sends it.

Metadata fields (`title`, `subtitle`, `author`, `narrator`, `series`,
`series_index`, `published`, `publisher`, `language`, `abridged`, `genres`,
`tags`, `asin`, `isbn`) and chapter titles carry the **effective** values: what the
scan found, with any admin metadata edits layered on top. The shape is unchanged,
and a player sees the edited value. The same holds for every book-shaped response,
search, the `/fs` annotations and the export.

A book with a `series` and no position takes the one its title gives, when the
title is the series' name and then a number ("He Who Fights with Monsters 4: A
LitRPG Adventure" is `series_index` 4). A number run on from the name, a range
("1-12") or a number followed by more words gives none. A range comes only from an
edit, a community match or a `series-part` tag such as `1-3` (see
`series_index_end`).

List responses omit `files`, `chapters`, and `direct_playable` (single-book
responses include them). `next_cursor` is omitted on the last page. An invalid
cursor is `400`.

### `GET /api/v1/libraries/{id}/authors` · `GET /api/v1/libraries/{id}/narrators`

*Session.* The distinct authors (or narrators) of one library, with their book
counts and total duration. These are the player's browse lists (`browse_people`
capability). The same aggregate as the admin console's
[`/admin/authors`](#get-apiv1adminauthors--get-apiv1adminnarrators), but limited
to the caller's share scope and without `merge_suggestions`.

```json
{
  "authors": [
    { "name": "Brandon Sanderson", "books": 14, "duration": 1204112.6 }
  ],
  "unknown": 3,
  "total_books": 412
}
```

The narrators route uses the key `narrators` instead of `authors`.

- A co-credit counts once for each person it names: a `Michael Kramer & Kate
  Reading` credit adds a book to both `Michael Kramer` and `Kate Reading`, and the
  `author` / `narrator` filter on [`/books`](#get-apiv1librariesidbooks) finds it
  by either name. Names sort case-insensitively.
- `unknown` counts books with the field blank (they are not listed).
- `total_books` (2.7.0) counts the library's books the caller can see, each
  once, the `unknown` ones included. Since a co-credited book counts for each
  person it names, the `books` counts can add up to more. No capability flag:
  against an older server, which omits it, a client can only add up the
  `books` counts and `unknown`.
- Only books the caller's shares grant are counted, so a share-scoped user never
  sees a count for a book outside their grant.

| Status | Meaning |
|---|---|
| `400` | invalid library id |
| `403` | `no access to this library` - no share grants it |
| `404` | `library not found` |

### `GET /api/v1/libraries/{id}/series`

*Session.* Every series of one library with the books the caller can reach in it
(`browse_people` capability): the admin console's
[`/admin/series`](#get-apiv1adminseries) aggregate, within the caller's share
scope.

```json
{
  "series": [
    { "name": "Mistborn", "author": "Brandon Sanderson", "books": 3,
      "duration": 284110.2, "positions": [1, 2, 3], "extra_books": 0 }
  ]
}
```

`author` is the most common author among the series' books; `positions` lists the
distinct non-zero series positions held, ascending (so a client can mark the
gaps). A book at a range holds its start, every whole number inside it and its
end (an omnibus of 1-3 adds `1, 2, 3`; one of 2.5-4 adds `2.5, 3, 4`), so an
older player shows no gaps inside an omnibus it has. Sorted case-insensitively
by name; books with no series are not counted.
Same status codes as `/authors`.

**One series, any spelling.** Series names that differ only in case, accents,
punctuation or spacing are one series ("He Who Fights With Monsters", "He Who
Fights with Monsters" and "He Who Fights WIth Monsters"): one entry, its books,
positions and length merged. Its `name` is the spelling its matched books (with
an ASIN or ISBN, or from 2.6.0 a recorded community match) use most, else the one most of its books use, ties to the first
alphabetically. Every series filter takes any spelling of the series it names
(`/books?series=`, [`/series/books`](#get-apiv1librariesidseriesbooks), the
admin [`/admin/books?series=`](#get-apiv1adminbooks)) and so does
[`/next`](#get-apiv1librariesidnext)'s series step, so the `name` here loads all of
them. Nothing fuzzier merges: "The Expanse" and "Expanse" stay two series. The
JSON is unchanged; an older player simply sees fewer, fuller series.

By default a book counts only in its main `series`, which is what shipped players
expect. With `?memberships=1` (`series_memberships` capability) it counts in every
series of its `series_list`, at its position there, and `extra_books` is how many
of `books` are in the series that way (without the param it is always `0`). Load
such a series' books with `/books?series=...&memberships=1`.

From 2.8.0, `positions` with `memberships=1` also counts the number a book's title
states, for a book in one series that has no number of its own
([A title's number](#a-titles-number)). It is read from the title alone, so it can
differ from the place the community series gives the book. A number an admin cleared
is never counted.

### `GET /api/v1/libraries/{id}/series/books`

*Session.* The first page of books of several series in one request
(`series_books` capability): the player's Library > Series cards ask for the
series on screen together instead of one [`/books`](#get-apiv1librariesidbooks)
request each.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `name` | string, repeated | - | a series name, once per series: `?name=Mistborn&name=Discworld`. It finds the series in any spelling (see [`/series`](#get-apiv1librariesidseries)) and comes back verbatim. At least one, at most 50 distinct. Empty names are ignored and a repeated name is answered once |
| `limit` | int | `50` | the page size of each series, as on `/books` (≤ 0 or > 200 falls back to 50) |

```json
{
  "series": [
    {
      "name": "Mistborn",
      "books": [
        { "id": 412, "library_id": 1, "rel_path": "Brandon Sanderson/Mistborn/The Final Empire",
          "title": "The Final Empire", "series": "Mistborn", "series_index": 1 }
      ],
      "next_cursor": "QnJhbmRvbiBTYW5kZXJzb24ANDEy"
    },
    { "name": "Discworld", "books": [] }
  ]
}
```

One entry per distinct name, in the order the names were given. Each entry is
exactly the first page that `/books?series=<name>&memberships=1&limit=<limit>`
returns (the default `author` sort, a book in several series found by each of
them, the same book fields), so its `next_cursor` continues on that `/books`
query; it is omitted once the series has no more books. `books` is `[]`, never
`null`, for a series with no books the caller can reach. The caller's share path
rules apply as on `/books`.

| Status | Meaning |
|---|---|
| `400` | invalid library id; `at least one series name is required` (no non-empty `name`); `at most 50 series per request` |
| `403` | `no access to this library` - no share grants it |
| `404` | `library not found` |

### `GET /api/v1/search`

*Session.* Full-text search (FTS5 over title/author/series/narrator/genres/tags) across
every library the caller can reach, scoped per-library to their share rules.
Results are relevance-ranked and de-duplicated across books libraries. Podcast
libraries are excluded even for podcast-capable callers. De-dup keeps
the best copy of a book: format tier first (M4B/AAC over MP3 over anything
else), then single-file over multipart, then higher bitrate, then library
order (`internal/catalog/dedup.go`).

| Query param | Type | Default | Notes |
|---|---|---|---|
| `q` | string | - | alphanumeric tokens are AND-ed with prefix matching; empty/symbol-only queries return no results |
| `limit` | int | `50` | ≤ 0 or > 200 falls back to 50 |

Response `200`: `{ "books": [ … ] }`, Book objects as in `/books`, plus the
de-duplication annotations:

| Field | Type | Notes |
|---|---|---|
| `dedup_key` | string | groups copies of the same logical book; a display hint, **not** an identity |
| `multi_file` | bool | whether this copy is multipart |
| `other_locations` | array | the best copy in each **other** library, one entry per library (copies in the winner's own library are omitted): `{ library_id, library_name, path, format?, size?, multi_file? }` |

### `GET /api/v1/books/recent`

*Session.* Most recently added books across accessible **books** libraries,
merged and de-duplicated (same annotations as `/search`), newest `added_at`
first: one call for a "recently added" shelf.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `limit` | int | `50` | ≤ 0 or > 200 falls back to 50 |

Response `200`: `{ "books": [ … ] }`.

## Podcasts

The podcast API covers:

- feed following;
- indexed show and episode reads;
- scheduled and admin-requested downloads, and retention;
- episode chapters;
- on-demand fetch, status and Retry;
- [directory search](#podcast-discovery) and
  [OPML import and export](#opml-import-and-export), API only.

The [player's podcasts](../../bridge/podcasts.md#player-phase-2d-1) use these routes
and add none.

Only a client that can show podcasts sees podcast content:

- an app that lists `podcasts` in
  [`X-AudioSilo-Accepts`](index.md#content-an-app-can-show-x-audiosilo-accepts)
  (from 2.8.0);
- AudioSilo's own apps, by the name and version in `X-AudioSilo-Client`: the
  console's `AudioSilo Admin`, the player's `AudioSilo` with version `dev`, and
  released players from **`AudioSilo/2.2.0`** (`auth.PodcastPlayerMinVersion`).

Any other client is denied podcast content, even for an admin. See
[Podcast visibility](../auth-and-security.md#podcast-visibility).

### Podcast read routes

*Session.* Core routes, not module-gated; kids may read within their scope.
Library routes require a podcast library (`409 not_podcast_library` on books).
Normal library access errors apply. An authorized library with every show
filtered out returns **empty lists**, not `403`. A hidden individual show is
`404 show_not_found` on the dedicated episode endpoint.

| Route | Response |
|---|---|
| `GET /api/v1/libraries/{id}/podcasts` | `200 {shows: [Show]}`; visible shows in title order, cap 2,000 |
| `GET /api/v1/libraries/{id}/podcasts/episodes` | `200 {episodes: [Episode], next_cursor: string \| null}` |
| `GET /api/v1/me/podcasts` | `200 {shows: [Show], requests: [Request]}`; followed visible shows plus the caller's open subscribe requests and those ended within seven days that they have not [dismissed](#dismissing-a-follow-request), in accessible podcast libraries |

Episodes require `show=<show path>`. `order` is `newest` (default) or `oldest`;
`limit` defaults to 50 and must be 1 through 200 (`400 invalid_request` otherwise).
Episodes are ordered by `published` (undated as the earliest), then
season (none counts as 0), then episode number (unnumbered before numbered,
oldest first), then path, the order the Bridge's `feed.json` uses, so an
undated serial such as a LibriVox reading lists as its feed numbers it.
Pagination uses an opaque `cursor` over that keyset; it is bound to show and
order, and a cursor from a server before 2.4.0 (a published/path keyset) is
refused. Invalid order/cursor gives `400 invalid cursor`.
Per-episode grants are applied before pagination.

A **Show**:

```json
{
  "library_id": 3, "path": "Example Show", "title": "Example Show",
  "author": "Example", "description": "Plain text", "link": "https://example.com/",
  "language": "en", "type": "episodic", "explicit": false, "private": false,
  "feed_url": "https://example.com/feed.xml", "feed_host": "example.com",
  "podcast_guid": "", "episode_count": 1,
  "latest_published": "2026-10-19T21:00:00Z", "cover_version": "9f2c1a",
  "following": true, "retention": {"mode":"keep","keep":3,"days":7},
  "status": {"last_checked": null, "last_success": null, "next_check": null, "error": null,
             "secret_missing": false, "new_episodes": null}
}
```

Private shows have `feed_url: null` and `link: ""`. Only their followers see
them, including player-facing admins; following by URL proves access through
the current or previous normalized URL hash. Unknown times and
`latest_published` are `null`. A status error is `{code, message}`.
`status.secret_missing` is `true` once a check found that the Bridge no longer
holds a private show's feed address (`feed_secret_missing`), and stays `true`
until a check succeeds, whatever later checks fail with. Following the show
again by its address restores it. Older servers leave the field out.
`status.new_episodes` (from 2.8.0) is how many episodes the last successful
check added to the show, as the Bridge counted them: `0` when the feed was
unchanged (`304`). A failed check or a move keeps the last count. It is `null`
until a check reports one, and again once a follow by the show's address
succeeds. Older servers leave it out. The episodes it counts can take a moment
to reach `episode_count` and the episode list, while the server indexes what the
Bridge wrote.
Artwork is `GET /api/v1/libraries/{id}/cover?path=<show>[&size=160|320|640]` (`96` too from 2.5.1);
episode covers use the same show artwork. Artwork on a share that stopped answering
is `503 share_not_answering` (from 2.7.0), as for a book's cover.
`retention` is additive policy data on both show-list routes; older clients
must tolerate it. The server supplies the default when there is no override.

An **Episode**:

```json
{
  "path": "Example Show/2026-10-19-3fa94c0b1d.mp3", "title": "An episode",
  "published": "2026-10-19T21:00:00Z", "duration": 1720, "duration_source": "feed",
  "season": null, "episode": null, "episode_type": "full", "explicit": false,
  "description": "Plain text", "downloaded": false, "size": 0, "removed": false
}
```

The episode fields:

- `duration` is seconds.
- `duration_source` is `file` (present file and positive `fetch.duration_ms`),
  `feed` or `none` (zero duration).
- `published`, `season` and `episode` may be `null`.
- `episode_type` is `full`, `trailer` or `bonus`.
- `removed` means the episode disappeared from the feed, whether or not its audio
  is present.
- `downloaded` needs committed regular audio of the expected size, with no deletion
  timestamp or publication barrier. An absent size is zero.

`GET /libraries/{id}/item?path=<episode>` adds `episode` to the normal Book JSON,
with `show_path`, `published`, `season`, `episode`, `episode_type`, `explicit`,
`downloaded`, `duration_source` and `removed`. That object is omitted for books.

Both the episode list and `Book.episode` add optional fields:

- `generation` (integer), `sha256` (string) and `timeline_changed` (boolean), when
  a valid Fetch exists, including a deleted generation. `timeline_changed` is
  explicitly false for an unchanged first generation and latches true after
  different bytes are fetched. It does not rescale or reset saved progress or
  bookmarks.
- `fetch:Status`, independently of those generation fields, from one batched status
  query per page. Older servers omit it. This public summary differs from the
  on-disk Fetch pin; see [status and Retry](#podcast-fetch-status-and-retry).

An episode without a file has empty `chapters` and `files`. A stream request for it
triggers shared work and waits up to two seconds before a status-bearing 503. The
server never indexes podcast audio on demand itself. Present episodes use the
probed duration and codec. The server serves a valid chapter attachment through
the existing chapters and files envelope, with the optional
[`chapters_source`](#get-apiv1librariesidchapters) naming where the Bridge found
the chapters. Without a usable attachment a present file gets one whole-file
chapter.

Direct podcast streams/downloads use
`ETag: "podcast-g<generation>-<sha256>"`, `Cache-Control: private, no-cache` and
byte ranges. Matching `If-Range` permits 206; an old validator gets the full
current generation as 200. Changed hash/generation changes the ETag even at
equal size/mtime. Each request keeps its validated opened descriptor through
serving/transcode; transformed output does not advertise the source strong
ETag or byte seeking. Ready files remain core when the module/Bridge is off.

### Podcast fetch status and Retry

The core [`podcast_fetch`](#get-apiv1server) flag advertises this protocol,
independently of `capabilities.podcasts` (the module on with its online Bridge
requirement met). Neither flag bypasses the client gate, private-show scope or
authentication.

*Session with episode read scope; kids allowed.* GET is core observation only.
POST also requires not-demo auth (`403 demo_account`), but does not use the
adult follow/check wrapper. The canonical non-hidden path must name an exact
indexed episode in a podcast library. POST JSON is strict, at most 4 KiB;
only `path` is accepted, never URL, priority, kind or identity.

| Route | Query/body | Success |
|---|---|---|
| `GET /api/v1/libraries/{id}/podcasts/fetch` | `?path=<show>/<episode.mp3>` | `200 {fetch:Status}`, never queues work |
| `POST /api/v1/libraries/{id}/podcasts/fetch` | `{"path":"<show>/<episode.mp3>"}` | `202 {fetch:Status}` for shared/new work, `200` if ready |

Both routes set `Cache-Control: no-store`. New POST work needs the module on,
an online Bridge offering `podcast.fetch` and a writable mapping. It bypasses
terminal failure cooldown, shares/promotes any open intent to 100 and never
replaces a valid present pin. Ready returns 200 before those storage checks;
existing work can still be returned/promoted when new work would be refused.
POST also starts one-ahead queue preparation. Unlike the
[admin fetch route](#podcast-storage-admin), its response is a fetch summary,
not a job request.

Every **Status** key is present:

| Field | Type | Meaning |
|---|---|---|
| `state` | string | `absent`, `queued`, `fetching`, `ready`, `failed` or `unavailable` |
| `request_id` | integer or null | matching fetch job id, if available |
| `bytes_received` | int64, nonnegative | safe byte count, possibly a proven resumed prefix; may reset |
| `bytes_total` | int64 or null | nonnegative known total; not a feed estimate |
| `retry_after_seconds` | integer | 2 for queued/fetching/unavailable, 0 for absent/ready/failed |
| `error` | null or `{code,message}` | sanitized server-owned reason; no raw job text/URL |

Absent is id/total null, received 0, retry 0, error null. Queued has an id,
received 0, total null and error null. Claimed/running/parked work is fetching,
with sanitized progress counters (received is clamped to a known total).
Ready has id null, both counts equal the committed Fetch bytes, retry 0 and
error null; it wins over stale job state. Failed retains a safe reason and
the latest failed id when available (null after pruning). Unavailable overlays
a refusal with retry 2, retaining an existing id/counters if any. Reasons
include `module_off`, `bridge_unavailable`, `library_not_writable`,
`demo_account` and, on a refused stream creation, `fetch_limit`.
Module-off status is unavailable even for claimed/running work that may finish.
List summaries use indexed presence; these GET/POST routes verify a committed
descriptor opens before answering ready. Status never includes requester,
params or progress messages.

The shared `wire-2b.json` examples are:

```json
{
  "fetch": {
    "state": "fetching", "request_id": 81,
    "bytes_received": 100, "bytes_total": 1000,
    "retry_after_seconds": 2, "error": null
  }
}
```

```json
{"state":"ready","request_id":null,"bytes_received":16493,"bytes_total":16493,"retry_after_seconds":0,"error":null}
```

```json
{"state":"failed","request_id":82,"bytes_received":0,"bytes_total":null,"retry_after_seconds":0,"error":{"code":"too_large","message":"The episode exceeds the size limit."}}
```

Missing-audio `/stream` (including Range, `download=1` and transcode) shares the
same intent at priority 100. After access/exact-path checks, the absent-file
fetch branch spends at most **two seconds** on enqueue/promotion/DB reads/wait,
with a final presence check. A ready descriptor serves normal media; otherwise
the response is `503`, `Retry-After: 2`, `Cache-Control: no-store` and JSON:

```json
{
  "error": "Episode is being fetched.", "code": "podcast_fetching",
  "fetch": {
    "state": "fetching", "request_id": 81,
    "bytes_received": 100, "bytes_total": 1000,
    "retry_after_seconds": 2, "error": null
  }
}
```

Unavailable uses `code:"podcast_fetch_unavailable"` and
`error:"The episode cannot be fetched right now."`; terminal failure uses
`code:"podcast_fetch_failed"` and `error:"The episode could not be fetched."`,
with the same headers and their Status. The summary is the job's state: a fetch
the Bridge holds reads `fetching` even when the two seconds run out before the
last read, and also while the module is off, since a held fetch carries on. A
queued fetch is held while the module is off and reads `unavailable`, and a held
fetch reads `unavailable` once the Bridge has left or can't write.

When the feed gave the episode a new identity after the stream read it, the
server asks again once for the identity as it is now. While the previous
identity's fetch is still stopping, the stream answers `503`, `Retry-After: 2`
and `Cache-Control: no-store` with `code:"identity_changed"`,
`error:"The podcast identity changed."` and no `fetch` summary. That is the
body of the `409` older servers sent: a shipped player reads `identity_changed`
on any status as "drop the cached lists and offer Try again", and asks again
after a `5xx` while it downloads. Disconnect/timeout never cancels
household work. There is no publisher pass-through or partial playback.

Every trigger shares one open intent per library/path and current identity.
Play and Retry use priority 100; the other triggers' priorities are in
[fetch and retain jobs](../../bridge/podcasts.md#fetch-and-retain-jobs).
Promotion never demotes or resets requester/attempts/progress.
A non-admin may create five open fetch intents across libraries, counting
prefetch. A parked fetch (`needs_attention`, waiting on something the listener
can't change) holds no slot. Admins are exempt; joining/promoting existing work
does not spend or transfer quota. At the cap, a stream returns unavailable
with nested `fetch.error.code:"fetch_limit"` and no new id. POST Retry instead
returns `409 fetch_limit` with the ordinary error envelope.

| Status/code | GET/POST refusal |
|---|---|
| `400 invalid_request` | invalid/missing episode path, malformed or unknown POST fields |
| `403` / `404` | normal scope/client/private-path denial; queues nothing |
| `404 episode_not_found` | episode missing from the index |
| `409 not_podcast_library` | books library |
| `404 module_off` | POST would create work with the module off |
| `409 bridge_unavailable` / `library_not_writable` | POST would create work without the needed Bridge/mapping |
| `409 fetch_limit` | POST would exceed the non-admin creator cap |
| `409 show_unreadable` | GET or POST found a lasting refusal on the show folder. The admin fetch returns the same code. Check permissions before retrying. The stream returns 404 `episode_not_found` and queues nothing. |
| `503 share_not_answering` | A temporary storage fault stopped the presence check. Retry after 30 seconds. |
| `409 identity_changed` | POST only: the episode's previous identity's fetch is still stopping. An identity that changed since the pin was read is asked for again once as it is now, and the stream answers this case as a `503` (above) |

Unexpected faults remain sanitized 500s. GET reports availability/failure in
Status, not as a scheduling error. Ordinary stream retries honor terminal
cooldown; GET never retries a failed job. Clients repeat one request (GET
status, or the media request) no sooner than every two seconds, and only
while it is queued or fetching. Stop at ready, failed or unavailable. A failure
needs an explicit POST Retry or a later scheduled attempt. An unavailable retry
interval is not permission for a POST loop. The player's mirrors, hooks, cache
refresh, generation and chapter rules are in the Bridge podcasts page's
[Player section](../../bridge/podcasts.md#player-phase-2d-1).

### Podcast follow requests

A **Request**:

```json
{
  "id": 81, "library_id": 3, "state": "failed", "feed": "https://example.com/...",
  "title": null, "private": true, "show_path": null,
  "error": {"code": "request_expired", "message": "The follow request expired. Follow the feed again."},
  "created_at": "2026-10-20T08:00:00Z", "updated_at": "2026-10-20T08:01:00Z"
}
```

`feed` is a redacted display address. `library_id` and `show_path` may be
`null`; `error` is `null` unless failed. Follow requests use the Bridge job states.

From 2.7.0 `title` is the show's name as the follower gave it: the `title` of a
[follow by URL](#podcast-actions), or the outline's name when an
[OPML import](#post-apiv1podcastsopmlimport) queued the request. It is cleaned
to one line of at most 1,000 bytes, and any URL in it is redacted as `feed` is.
It is `null` when none was given and always `null` for a private feed (the
server never keeps a private feed's title). An older server omits the key, so
treat absent as `null`. Use it as the row's label until the show is added, then
the show's own title.

#### Dismissing a follow request

`DELETE /api/v1/podcasts/requests/{id}` takes the caller's own follow request
off their list once it has failed or been cancelled (from 2.7.0, capability
`podcast_request_dismiss`). *Session, not demo.* It is not the Podcasts
module's: it works while the module is off. The
[client gate](../auth-and-security.md#podcast-visibility) applies, as on every
podcast route.

The request is hidden from the caller's
[`GET /me/podcasts`](#podcast-read-routes), not deleted: the console's job list
keeps it, with its error and who asked. A dismissed failure no longer counts as
a recent failure, so the next [OPML import](#post-apiv1podcastsopmlimport) may
queue that feed again.

| Status/code | Meaning |
|---|---|
| `204` | dismissed: a request of the caller's that ended `failed` or `cancelled`, once the server has recorded its outcome, or ended over a day ago |
| `403 demo_account` | the demo account |
| `403 no_library_access` | a client the podcast gate turns away (an older player, or an app that doesn't list `podcasts`) |
| `404 request_not_found` | no such request, another user's (the answer never says which), one already dismissed, or an id that is not a number |
| `409 request_open` | the request is still open, ended `done` (its row opens the show), or ended under a day ago and its outcome is not recorded yet; ask again shortly |

### Podcast actions

*Session, adult, not demo; Podcasts module.* The common module user wrapper
checks auth, `notKid` (`403 kid_account`), `notDemo` (`403 demo_account`), then
the toggle (`404 module_off`). The capability flag needs an online Bridge too;
the route gate checks the toggle and handlers check Bridge availability when
queuing work. POST bodies are strict JSON, at most 8 KiB. Feed URLs go in the
body, never in query strings.

| Route | Body/query | Success |
|---|---|---|
| `POST /api/v1/podcasts/follow` | `{library_id, path}` **or** `{library_id, feed_url, private?, title?}` | `200 {state:"following", show:Show}` for an existing show; `202 {state:"subscribing", request:Request}` when queued |
| `DELETE /api/v1/podcasts/follow` | `?library_id=3&path=<show>` | `204`, also when already unfollowed |
| `POST /api/v1/podcasts/check` | `{library_id, path}` | `202 {request:{id,state}}`, returning an open poll when one exists |

Follow by path requires a visible show. Follow by URL needs a grant on the
whole library and matches current/previous URL hashes before queuing; knowing
a private URL supplies proof to follow that show. An existing follow is
idempotent. A missing private credential queues a restoring subscribe when
the URL is supplied. `private:true` forces privacy; `false` cannot override
automatic detection. `title` (from 2.7.0, with `feed_url` only) is the show's
name as a directory or list gave it. It labels a new request, cleaned as
[`Request.title`](#podcast-follow-requests) says; a request the follow joins keeps its
own title. Send `title` only when `podcast_request_dismiss` is `true`, since an
older server refuses the unknown field with `400 invalid_request`. Each user can
have five open subscribe requests; a second
request for their same library/hash and the same privacy returns the open one.
An [OPML import](#opml-import-and-export) row answers the same way as a
follow by URL. Manual check requires
the caller to follow a visible show and, without an open poll, refuses a check
within 60 seconds of the last one. From 2.7.0 a check's failure doesn't count
toward the feed's failing run and leaves the scheduled polls' backoff as it was
(a `gone` is still announced at once).

| Status/code | Meaning |
|---|---|
| `400 invalid_request` | missing/invalid library, both or neither path and URL, private or title with path, an invalid unfollow/check show path, or unknown body fields |
| `400 invalid_feed_url` | malformed, non-HTTP(S), hostless or over-2,048-byte feed URL, a host over 253 characters, or one whose normalized form changes when normalized again. The server refuses it whatever the Bridge's state, and also when the follow would only join a request already open |
| `403 no_library_access` | no accessible library, or URL follow without a whole-library grant |
| `404 show_not_found` | missing, hidden or invalid show on follow by path, or check without following (from 2.7.0 also a check whose show was re-subscribed under a new identity the caller doesn't follow) |
| `409 identity_changed` | check only, from 2.7.0: the show's identity was replaced (a re-subscribe) while the check was queued, and again when the server checked once more against the show as it is now |
| `409 not_podcast_library` | a books library |
| `409 bridge_unavailable` | no online Bridge offering the action's podcast kind |
| `409 library_not_writable` | Bridge mapping is not writable |
| `409 privacy_conflict` | the caller already has an open subscribe request for this feed with the other privacy (a public request never joins a private one, and a private URL is never attached to a public one); wait for it to end, then follow again |
| `429 too_many_requests` | five open subscribe requests (`Retry-After: 30`, a guess at when one has settled) |
| `429 checked_recently` | last check under 60 seconds ago (`Retry-After`: the seconds until the minute is up) |

Async failures appear on Request/Show status, rather than as the follow
response's HTTP status. Codes include `invalid_feed_url`, `blocked_address`,
`dns`, `timeout`, `tls`, `network`, `http_<status>` (`http_310` is the Bridge's
redirect loop), `gone` (410), `too_large`,
`not_a_feed`, `not_a_podcast`, `not_podcast_library`, `library_not_writable`,
`feed_secret_missing`, `request_expired`, `write_failed`, and server-only
`bridge_lost`. A private request lost before claim on a server restart is
`request_expired`; follow again. A queued follow request also fails
`request_expired`, with the message "The Bridge went offline before it took up
the follow request. Follow the feed again.", once no online Bridge has offered
`podcast.subscribe` for two minutes. The server counts those minutes from the
first time it saw the Bridge gone, when the player polls its requests or the
scheduler sweeps, so a restart, a host waking from sleep or a clock that jumped
fails no request before the Bridge's next heartbeat. A private request whose requester's account was
deleted fails `request_expired` before any claim too, its URL dropped. Lost Bridge credentials are
`feed_secret_missing`; follow the URL again to restore them. No podcast job
sends a finished/failed notification. See [the Bridge implementation](../../bridge/podcasts.md).

### Podcast discovery

*Session, adult, not demo; Podcasts module.* Directory search finds public
shows by name. Following one is the ordinary
[`POST /podcasts/follow`](#podcast-actions) with `{library_id, feed_url}`, plus
the result's `title` on a server with `podcast_request_dismiss`.
There is no provider-id follow. The player's Add shows
page calls these routes (the player from 2.4.0; see
[Player: discovery and OPML](../../bridge/podcasts.md#player-discovery-and-opml-phase-2d-2)).
The console does not.

| Route | Query | Success |
|---|---|---|
| `GET /api/v1/podcasts/discovery/providers` | none | `200 {providers:[{id, available}]}` |
| `GET /api/v1/podcasts/discovery/search` | `q`, optional `provider`, `limit`, `country` | `200 PodcastDiscoverySearch` |
| `GET /api/v1/podcasts/discovery/artwork` | `id` (and a media `token`) | `200` `image/jpeg` |

The checks run in this order, and a refused request has no other effect:
authentication (`401`), `403 kid_account`, `403 demo_account`,
`404 module_off`, then the [client gate](../auth-and-security.md#podcast-visibility)
(`403 no_library_access`, no admin exception), then `404 discovery_off` while
`podcasts.discovery.enabled` was off at start
([configuration](../configuration.md#podcast-discovery-podcastsdiscovery)).
Search needs no library grant: it reads only public directory data and
reveals nothing about the server's libraries. An unknown or repeated query
parameter is `400 invalid_request`. JSON answers carry
`Cache-Control: no-store`. `HEAD` on these routes (and on the export below)
answers `405 method_not_allowed` with `Allow: GET` before anything else runs,
so it never starts a fetch. The artwork route is *Session (media)*: it also
takes a session or API key as `?token=` (for an `<img>`), uses the media rate
limit, and refuses cast, pairing and Bridge tokens (`401`).

**Providers.** Always two entries, in this order:

```json
{"providers":[{"id":"itunes","available":true},{"id":"podcast_index","available":false}]}
```

`itunes` (Apple's iTunes Search API) is always available. `podcast_index` is
available when the server holds a valid Podcast Index key pair from its
environment; nothing probes the service, so `available` says only that the
pair is configured. A search uses exactly the provider it names: there is no
automatic fallback and no merged ranking.

**Search parameters.**

| Param | Rule | Error |
|---|---|---|
| `q` | required; valid UTF-8 with no control characters, then trimmed and runs of whitespace collapsed to one space, letter case kept; 2 to 200 characters and at most 800 bytes after that | `400 invalid_query` |
| `provider` | `itunes` (default) or `podcast_index` | `400 invalid_provider` |
| `limit` | a decimal integer 1 to 50, default 20 | `400 invalid_limit` |
| `country` | iTunes only: an ISO 3166-1 alpha-2 code, any case, default `US` (never taken from `metadata.region`); refused with `podcast_index` | `400 invalid_country` |

There is no pagination. A `podcast_index` search while that provider is not
configured is `409 provider_unavailable`.

```json
{
  "provider": "itunes",
  "query": "fixture show",
  "country": "US",
  "results": [
    {
      "title": "Fixture One",
      "author": "A & B",
      "feed_url": "https://feeds.example.org/one.xml",
      "artwork_url": "/api/v1/podcasts/discovery/artwork?id=4745a0c5c9b5a0a81f9d9396ab9abcc27c981462c6fdcbb7ab8f117de612d0e6",
      "provider_ids": {"itunes": "12345", "podcast_index": null},
      "episode_count": 12,
      "provider_url": "https://podcasts.apple.com/us/podcast/fixture-one/id12345"
    },
    {
      "title": "Fixture Two",
      "author": "",
      "feed_url": "https://feeds.example.org/two.xml",
      "artwork_url": null,
      "provider_ids": {"itunes": "9007199254740993", "podcast_index": null},
      "episode_count": 0,
      "provider_url": null
    }
  ]
}
```

Every key is always present; `results` is `[]` when nothing matched.
`query` echoes the cleaned search text and `country` is `null` for Podcast
Index. In each result:

- `title` and `author` are plain text on one line (each control character
  becomes a space, trimmed, at most 1,000 bytes cut at a character's boundary;
  `author` is `""` when the directory gave none). Never HTML. A
  row without a title is dropped.
- `feed_url` is the normalized public feed URL, the value to follow. Rows
  whose feed looks private (a query, user info, a token-like path, a
  private-feed host), points at a literal non-public address, `localhost` or
  `.local`, is not HTTP(S), is over 2,048 bytes or does not normalize stably are
  dropped. The server does not fetch or validate the feed at search time; the
  Bridge's subscribe job does that when someone follows it. Results are
  deduplicated by `feed_url`, the first row winning, in the directory's order.
- `artwork_url` is `null` or a **relative** link to this server's artwork
  proxy; the directory's own image URL is never returned.
- `provider_ids` holds each directory's numeric id as a decimal **string**
  (ids can exceed 2^53, so never parse them as a float), `null` when unknown.
- `episode_count` is an integer or `null` when the directory gave none or an
  invalid one; `0` is a real zero.
- `provider_url` is the show's page on the directory (`podcasts.apple.com` or
  `itunes.apple.com` over HTTPS for iTunes, `https://podcastindex.org/podcast/<id>`
  for Podcast Index), or `null`.

No result says anything about the server's own state (whether a show is
already in a library or followed).

**What the directory receives.** One GET per search the cache cannot answer,
with no retry and no redirect followed, to a fixed HTTPS origin:
`https://itunes.apple.com/search` with `term`, `limit`, `country` and fixed
`media=podcast&entity=podcast&version=2`, or
`https://api.podcastindex.org/api/1.0/search/byterm` with `q` and `max`.
Podcast Index requests also carry `X-Auth-Key`, `X-Auth-Date` (Unix seconds)
and `Authorization` (the lowercase hex SHA-1 of key, secret and that time,
joined with nothing); the secret itself is never sent. Both send
`User-Agent: AudioSilo/<version>`. The directory sees the search text and the
server's IP address; no user, library or device information is sent.

**Budgets.** All in memory, reset by a restart.

| Budget | Policy |
|---|---|
| Per user (across their tokens and both providers) | 10 searches/minute, burst 3, cache hits included, admins too |
| iTunes directory fetches | 20/minute, burst 1, server-wide (a conservative local policy) |
| Podcast Index directory fetches | 30/minute, burst 2, server-wide |
| Concurrent directory fetches | 2 server-wide; identical searches in flight share one fetch |
| Result cache | provider + cleaned `q` (case kept) + country + limit; 15 minutes, at most 256 entries and 8 MiB |
| Failure cache | a failed search is answered again for 15 seconds without asking the directory |
| Upstream `429` | the provider cools down for its `Retry-After` (seconds or a date), clamped to 1 to 300 seconds, 60 by default |

A directory fetch has five seconds end to end, bodies are capped at 2 MiB
decoded and must be exactly one JSON document. Turning the Podcasts module off
cancels fetches in flight (their waiters get `404 module_off`) and empties
every cache, so turning it back on starts empty.

| Status/code | Retry-After | When |
|---|---|---|
| `409 provider_unavailable` | - | `provider=podcast_index` without a valid key pair |
| `429 discovery_rate_limited` | seconds until the next token | the caller's own search (or artwork) budget is spent |
| `429 provider_rate_limited` | seconds | the server's directory or image budget is spent, or the directory is cooling down after its own `429` |
| `503 discovery_busy` | `1` | both fetch slots are busy, or the per-user budget table is full |
| `504 discovery_timeout` | - | the directory did not answer within the budget |
| `502 provider_rejected` | - | Podcast Index refused the key pair (`401`/`403`) |
| `502 discovery_unavailable` | - | any other directory failure: another status, network or TLS failure, a refused address or redirect, malformed or oversize JSON |

Error messages are safe text; they never carry a directory's body, headers,
URL or the credentials. Logs name the provider and a short reason only.

**Artwork.** `id` is 64 lowercase hex characters naming an image URL a recent
search result registered (its SHA-256). The caller can never name a URL. An id
of the wrong shape, unknown, expired or evicted is `404 artwork_not_found` and
fetches nothing.

The server fetches the image itself and re-encodes it as a JPEG of at most
320 px. It checks for a public address at each connection and follows at most
three redirects. It refuses user info in the original URL or a redirect
target, and refuses redirects from HTTPS to HTTP.
The fetch sends no credentials, cookies or caller headers and has a limit of
five seconds and 2 MiB.

SVG, HTML and anything that does not decode as an image fail. Success is
`image/jpeg` with `X-Content-Type-Options: nosniff` and
`Cache-Control: private, max-age=300`. A failed fetch is `502 artwork_unavailable`,
answered again for a minute without refetching. Registrations last 15 minutes, with
at most 4,096, so eviction can 404 an id before its search expires. Images are
cached up to 32 MiB.

Artwork has its own budgets, sized by a results page of 20 and never shared with
search's (from 2.5.1):

- 120 artwork requests a minute per user (burst 40, hits included);
- 120 image fetches a minute server-wide (burst 40);
- four fetching at once, and up to 40 more misses waiting for a slot, each for up
  to the five-second fetch budget.

A miss past those 44, or one that got no slot in time, is `503 discovery_busy`
(`Retry-After: 1`). A miss that never fetched gives its image token back. A spent
bucket gives the same `429` codes as search. Show a placeholder when the artwork
404s or fails.

### OPML import and export

OPML is how podcast apps move subscription lists. The import follows each feed
of an uploaded list as the caller; the export writes the caller's followed
public shows. The player imports from its Add shows page and exports from the
Shows library mode (see
[Player: discovery and OPML](../../bridge/podcasts.md#player-discovery-and-opml-phase-2d-2)).
The console has no screen for either.

#### `POST /api/v1/podcasts/opml/import`

*Session, adult, not demo; Podcasts module.* `?library_id=<id>` names one
podcast library the caller holds **whole** (no other parameter; a user can
only import for themselves). The body is the raw OPML document: no JSON,
multipart, remote URL or compression.

```bash
curl -X POST "$SERVER/api/v1/podcasts/opml/import?library_id=7" \
  -H "Authorization: Bearer $TOKEN" -H "X-AudioSilo-Client: AudioSilo/dev" \
  -H "Content-Type: text/x-opml" --data-binary @subscriptions.opml
```

(`--data-binary @-` reads it from standard input.) The server runs these checks
in order:

1. authentication;
2. `403 kid_account`;
3. `403 demo_account`;
4. `404 module_off`;
5. the client gate (`403 no_library_access`);
6. unknown or repeated parameters (`400 invalid_request`);
7. a missing or non-positive `library_id` (`400 invalid_request`);
8. no whole-library grant, or no such library (`403 no_library_access`), checked
   before the kind so an ungranted library's kind, or whether it exists, is not
   revealed (before 2.7.0 an unknown library was `404 library_not_found`);
9. `409 not_podcast_library`;
10. the content type: `application/xml`, `text/xml`, `text/x-opml` or
    `application/x-opml+xml`, with no parameter but `charset=utf-8` and no
    `Content-Encoding` but `identity`, else `415 unsupported_opml_type`;
11. the caller's import budget, 2 a minute with burst 1: `429 opml_rate_limited`
    with `Retry-After`, or `503 opml_busy` with `Retry-After: 1` while the server's
    per-user budget table is full;
12. whether one of two server-wide import slots is free, so a third import at
    once gets `503 opml_busy` with `Retry-After: 1`, answered before the body is
    read;
13. the body, read whole, at most 1 MiB;
14. then the slot.

A busy answer refunds the budget it took, so the `Retry-After` retry runs rather
than meeting `429`. From 2.7.0 so does a `400 invalid_opml`, so a corrected
document can be sent at once (a `413` or an upload whose read failed does not).

The whole document is validated before any row acts, so a refused document
changes nothing:

| Status/code | When |
|---|---|
| `413 opml_limit` | over 1,048,576 bytes (whatever `Content-Length` says), over 1,000 outlines (categories included), outlines nested over 16 deep, XML depth over 32, over 5,000 elements, over 32 attributes on one element, or one decoded attribute value over 8,192 bytes |
| `400 invalid_opml` | not well-formed; a DOCTYPE, DTD or other directive (even unused); a processing instruction other than the initial XML declaration; an encoding other than UTF-8; an unknown entity; a duplicated attribute (including `xmlUrl` in another letter case); not exactly one unnamespaced `<opml>` root with `version` `1.0` or `2.0`, with at most one `<head>` and exactly one `<body>`; content after the root |

A leading UTF-8 byte order mark is accepted. Entities, includes and linked
OPML are never fetched. Groups and `htmlUrl` are ignored: only the
`<body>` outline tree is read, flattened in document order. From 2.7.0 a
subscription outline's `title` attribute, else its `text`, labels the request it
queues for a public feed (`Request.title`); the answer's rows never carry it. An
outline with an
`xmlUrl` attribute (any letter case) is a subscription, whatever its `type`;
one whose `xmlUrl` is blank, or a `type="rss"` outline without one, is a row
with `missing_feed_url` (`htmlUrl` or `url` is never used instead); any other
outline is a category and produces no row (but counts in `outline_index`).
Within an upload the first outline with a given normalized URL wins.

From 2.7.0 an import has its own bound of 5 minutes instead of the 30 s
[request timeout](index.md#status-codes), and it outlives its client: a player
that gives up waiting (a 2.6 player after 45 s, a 2.7.0 player after 330 s) does
not cancel it, and it keeps its slot until it ends. When the bound or the server
stopping ends it first, the answer is `503 {"error":"request timed out"}`: the rows reached are followed and
the rest untouched, and uploading again is safe (done rows answer
`already_following` or `already_queued`).

`200` answers the decisions, not completion:

```ts
type OpmlRowStatus = 'followed' | 'already_following' | 'queued' |
  'already_queued' | 'duplicate' | 'invalid' | 'limited' | 'unavailable' | 'error';
interface OpmlImportRow {
  outline_index: number; // 1-based among ALL outlines, categories included
  status: OpmlRowStatus;
  feed: string | null;   // a redacted label (scheme and host, "/..." for the rest)
  private: boolean;
  path: string | null;
  request_id: number | null;
  duplicate_of: number | null;
  error: { code: string; message: string } | null;
}
interface OpmlImportResult { library_id: number; rows: OpmlImportRow[] }
```

Every key is always present and `rows` is `[]` for a list with no
subscriptions. For example, a list whose first outline is a category:

```json
{
  "library_id": 7,
  "rows": [
    {"outline_index": 2, "status": "already_following", "feed": "https://feeds.example.org/...", "private": false, "path": "Fixture One", "request_id": null, "duplicate_of": null, "error": null},
    {"outline_index": 3, "status": "duplicate", "feed": "https://feeds.example.org/...", "private": false, "path": null, "request_id": null, "duplicate_of": 2, "error": null},
    {"outline_index": 5, "status": "queued", "feed": "https://feeds.example.org/...", "private": true, "path": null, "request_id": 81, "duplicate_of": null, "error": null},
    {"outline_index": 6, "status": "invalid", "feed": null, "private": true, "path": null, "request_id": null, "duplicate_of": null, "error": {"code": "invalid_feed_url", "message": "Invalid feed URL."}}
  ]
}
```

| `status` | Meaning | Set fields |
|---|---|---|
| `followed` | a show already in the library, now followed | `path` |
| `already_following` | the caller already follows it (a previous URL of the show counts too) | `path` |
| `queued` | a new `podcast.subscribe` request (or a secret repair) was queued | `request_id`; `path` for a repair |
| `already_queued` | the caller's open subscribe request for this feed was reused (a parked one too) | `request_id`; `path` when it repairs a known show |
| `duplicate` | the same normalized URL appeared earlier in this upload (even if that row failed) | `duplicate_of` (the earlier `outline_index`) |
| `invalid` | `error.code` `missing_feed_url` or `invalid_feed_url` | `error` |
| `limited` | `error.code` `too_many_requests`: the wave is full (below) | `error` |
| `unavailable` | `error.code` `bridge_unavailable`, `library_not_writable` or `module_off` | `error` |
| `error` | `error.code` `privacy_conflict`, `no_library_access`, `subscribe_failed` or `recently_failed` | `error`; `request_id` for `recently_failed` |

`feed` is the redacted label even for public URLs, and `null` for an
invalid or missing URL; `private` follows the usual automatic detection, a
matched private show's flag, and is `true` for a row whose URL could not be
classified. An import cannot force a public-looking URL private: use the
single follow's `private:true` for a member feed without a recognizable secret.
Errors never echo the document, a title or a raw URL.

Each row acts as the caller through the same follow-by-URL service as
`POST /podcasts/follow`:

- The whole-library grant and the module are rechecked per row. A module switched
  off midway turns the remaining rows into `unavailable`/`module_off`, and a
  revoked grant into `error`/`no_library_access`.
- A known show (current or previous URL) is followed at once, even with the Bridge
  offline.
- Only a new feed or a secret repair needs an online Bridge running
  `podcast.subscribe` and a writable mapping. When the Bridge goes away during
  an import, its queued requests fail `request_expired` (see
  [Podcast actions](#podcast-actions)), and the next upload answers the
  remaining rows `unavailable`.

Each row commits on its own, so a later failure never undoes an earlier row.

**Recently failed feeds.** When the caller's last `podcast.subscribe` request
for a feed in this library failed within the last hour
(`podcast.RecentFailureWindow`), the row answers `error` with
`error.code: "recently_failed"` and `request_id` set to that failed request,
and nothing is queued again, so a few dead feeds cannot take every wave's
slots. Only a failure of the feed itself counts (its address, its answer, the
network): a request that ended `request_expired` (a server restart),
`bridge_lost`, `library_not_writable`, `not_podcast_library`, `write_failed`,
`feed_secret_missing` or `identity_changed` does not (`notFeedFailures` in
`internal/bridge`), nor one the caller has asked again since or
[dismissed](#dismissing-a-follow-request). A single [`POST /podcasts/follow`](#podcast-actions) by
address always retries; that is the player's Try again. Older players show the
row as a plain error.

**Waves.** One upload creates at most **five new** subscribe requests, and the
caller can never have more than five open subscribe requests at once (single
follows and imports together, admins included). Following known shows and
reusing open requests spend neither. Rows past either limit answer `limited`
with `too_many_requests`; nothing is kept for later. Uploading the same
document again is the retry: rows already done answer `already_following` or
`already_queued`, and once earlier requests finish (poll
[`GET /me/podcasts`](#podcast-read-routes)'s `requests`), the next five
`limited` rows are admitted. A private URL lives only in the server's memory
until the Bridge claims its request; a restart before that ends the request as
`request_expired`, and re-uploading recovers it.

#### `GET /api/v1/podcasts/opml/export`

*Session, not demo.* A core read, not module-gated: it works with the module
off, the Bridge offline or unpaired, discovery off or no directory key. Kids
may export within their scope. The client gate applies (`403 no_library_access`),
there are no parameters (`400 invalid_request`), and the per-user budget is
6/minute, burst 2 (`429 opml_rate_limited` with `Retry-After`; `503 opml_busy`
with `Retry-After: 1` while the per-user budget table is full).

```bash
curl -OJ -D - "$SERVER/api/v1/podcasts/opml/export" \
  -H "Authorization: Bearer $TOKEN" -H "X-AudioSilo-Client: AudioSilo/dev"
```

(`-D -` prints the response headers, so the `X-OPML-*` counts below show.)
It writes the shows the caller follows now, across every podcast library their
current scopes show them (no admin or other-user bypass; a follow of a show
since replaced at its path, pruned or hidden counts for nothing). No follows is
a valid, empty document. The body is deterministic OPML 2.0:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>AudioSilo subscriptions</title></head>
  <body>
    <outline type="rss" text="Fixture One" title="Fixture One" xmlUrl="https://feeds.example.org/one.xml"></outline>
  </body>
</opml>
```

UTF-8, LF line endings, two-space indent, flat outlines with `type`, `text`,
`title` and `xmlUrl` in that order (titles on one line, each control
character a space, trimmed, at most 1,000 bytes cut at a character's boundary,
`Podcast` when empty), sorted by URL bytes. A public URL followed
in several libraries is written once, titled from the lowest library id then
show path. No date, user or server name is written, and nothing but the
subscription: no progress, policies, pending requests or files.

**Private shows are never exported**, whoever asks, admins included, and
there is no option to include them: the server keeps no recoverable copy of a
private URL. A public show whose URL is missing or no longer normalizes is
left out as unavailable, and one whose URL now looks private as private.

| Header | Value |
|---|---|
| `Content-Type` | `text/x-opml; charset=utf-8` |
| `Content-Disposition` | `attachment; filename="audiosilo-subscriptions.opml"` |
| `Cache-Control` | `no-store` |
| `X-Content-Type-Options` | `nosniff` |
| `X-OPML-Exported` | the number of outlines written (unique public URLs) |
| `X-OPML-Omitted-Private` | followed, visible shows left out as private |
| `X-OPML-Omitted-Unavailable` | followed, visible shows left out with no usable public URL |

The omission counts count follows before duplicate URLs are merged. More than
10,000 matching follows, or an export over 4 MiB, is `413 opml_export_limit`
(never a truncated list); the two refusals share the code and their
`error.message` says which limit was hit ("Too many subscriptions to export
(more than 10,000)." or "The subscription list is too large to export (over
4 MiB)."). Fetch it with the `Authorization` header; there is no
`?token=` download link.

### Podcast storage (admin)

*Admin, not demo.* These routes use the separate admin catalog, not the player
client/private-show gate. Retention GET is core. PUT/DELETE and a new fetch
need the Podcasts module on, an online Bridge advertising the exact job kind
(`podcast.retain` or `podcast.fetch`) and a mapped, writable podcast library.
Non-admin callers get 403. Request JSON is strict and capped at 4 KiB.

| Route | Query/body | Success |
|---|---|---|
| `GET /api/v1/admin/libraries/{id}/podcasts/retention` | `?path=<show>` | `200 {retention:Policy}` |
| `PUT /api/v1/admin/libraries/{id}/podcasts/retention` | `?path=<show>`, body Policy | `200 {retention:Policy}` after durable save |
| `DELETE /api/v1/admin/libraries/{id}/podcasts/retention` | `?path=<show>` | `204`, resets to default |
| `POST /api/v1/admin/libraries/{id}/podcasts/fetch` | `{"path":"<show>/<episode.mp3>"}` | `202 {request:{id:81,state:"queued"}}`, `200 {downloaded:true}` for a valid present pin, or `409 show_unreadable` for a lasting refusal on the show folder |

Policy is `{"mode":"keep","keep":3,"days":7}` by default. All three fields
are required on PUT and returned, including unused values: mode
`keep|on_demand|archive`, keep integer 1..1000, days integer 0..365. Overrides
are shared per library/show path/show id and survive index rebuilds; replacing
a show at the same path starts with the default. PUT/DELETE wake scheduling
and do not wait for disk changes. There is no retention UI yet.

Keep downloads the newest N currently listed episodes (the
[episode order](#podcast-read-routes) descending, undated last); Archive
downloads all currently listed episodes in that order, oldest first and undated
episodes first as the list shows them, and never deletes. On demand schedules no feed-wide downloads;
play, one-ahead queue preparation and admin fetch work.
No followers means no policy-scheduled downloads/deletions; authorized
play/Retry and queue preparation still work. Removed feed entries are not
auto-fetched, but explicit fetch can try the saved enclosure.

Keep deletes only outside its window; On demand has no window requirement;
both wait for every follower to finish plus the grace days, and favourites,
queues, active streams and open fetches protect an episode. Keep N is not a
disk limit. The full rules are in
[retention](../../bridge/podcasts.md#retention-policy-and-deletion-authority).

Fetch uses priority 20 and the admin's requester id, returns the existing open
job's actual state, and bypasses terminal failure cooldown. It never replaces
a valid present pin or creates duplicate open work. The present-pin 200 check
runs before module/Bridge/mapping checks, so it works offline or module-off.
Player-facing fetch/status routes use a different envelope and read scope;
see [status and Retry](#podcast-fetch-status-and-retry).

| Status/code | Meaning |
|---|---|
| `400 invalid_request` | missing/invalid show or episode path, unknown fields, incomplete/out-of-bounds policy |
| `404 library_not_found` / `show_not_found` / `episode_not_found` | missing library/show/episode |
| `403 demo_account` | a demo account (other non-admin callers get `403` without a code) |
| `404 module_off` | a storage-changing action while the module is off |
| `409 not_podcast_library` | a books library |
| `409 bridge_unavailable` / `library_not_writable` | no online Bridge offering the needed kind, or no writable mapping |
| `409 identity_changed` | the indexed identity changed during the operation, or a fetch for a replaced episode at the same path is still running |

Unexpected failures use sanitized 500 responses. Async fetch failures are a
failed job with a safe `{code,message,retry_after_seconds?}` result; see
[jobs](../../bridge/podcasts.md#fetch-and-retain-jobs) for the codes,
params/results, backoff, progress and recovery.

## Books & content

These endpoints resolve `(library, path)` to a book via the index, **indexing
on demand** if the background scan hasn't reached the path yet, so a freshly
added book is playable immediately.

### `GET /api/v1/libraries/{id}/item`

*Session.* Full book detail for a path.

| Query param | Type | Required |
|---|---|---|
| `path` | string | yes |

Response `200`: a Book including files, chapters, playability and, when there
is one, its `description`:

```json
{
  "id": 412,
  "library_id": 1,
  "rel_path": "Brandon Sanderson/Mistborn/The Final Empire",
  "is_folder": true,
  "title": "The Final Empire",
  "author": "Brandon Sanderson",
  "series": "Mistborn",
  "series_index": 1,
  "narrator": "Michael Kramer",
  "duration": 88347.4,
  "format": "m4b",
  "codec": "aac",
  "size": 512847361,
  "added_at": "2026-05-14T09:12:44Z",
  "published": "2006-07-17",
  "description": "For a thousand years the ash fell and no flowers bloomed…",
  "subtitle": "Mistborn, Book 1",
  "publisher": "Macmillan Audio",
  "language": "English",
  "abridged": false,
  "genres": ["Fantasy", "Epic"],
  "tags": ["Owned", "Book club"],
  "cover_color": { "bg": "#1d2a3a", "accent": "#e8a33c", "on_accent": "#000000" },
  "cover_version": "3f9a1c07be",
  "files": [
    {
      "rel_path": "Brandon Sanderson/Mistborn/The Final Empire/The Final Empire.m4b",
      "seq": 0,
      "duration": 88347.4,
      "format": "m4b",
      "size": 512847361
    }
  ],
  "chapters": [
    {
      "index": 0,
      "title": "Chapter 1",
      "file_index": 0,
      "file_path": "Brandon Sanderson/Mistborn/The Final Empire/The Final Empire.m4b",
      "start": 0,
      "end": 1843.2,
      "book_offset": 0
    }
  ],
  "direct_playable": true
}
```

`description` is the book's effective description (an admin edit or an accepted
community match), omitted when empty. It can be long, so only this single-book
response carries it; list, search, recent and `/next` books leave it out. It is
not the community-written `community_description` on
[`/meta`](#get-apiv1librariesidmeta). The other fields every book carries
(`published`, `subtitle`, `publisher`, `language`, `abridged`, `genres`, `tags`,
`cover_color`, `cover_version`, and `series_index_end`, `series_unnumbered`, `series_list`,
`generated`, `ebook` and `work_id` when they apply) are described under
[`/books`](#get-apiv1librariesidbooks); each is omitted when empty or unknown.

`chapters_source` says where the book's `chapters` come from:

- `"community"`: a community recording's chapter list fitted onto its audio rather
  than the files' own (see [Community chapters](../community-chapters.md)).
- `"generated"`: the chapters a Bridge found in the narration of a book with none
  of its own (see [Generated chapters](../community-chapters.md#generated-chapters)).
- `"edited"`: a list an admin made in the console's chapter editor (see
  [Edited chapters](../community-chapters.md#edited-chapters)).
- `"id3_chap"`: a podcast episode's chapters from its MP3 file's own ID3 CHAP
  frames.
- `"podcast_chapters"`: a podcast episode's chapters from its feed's
  `<podcast:chapters>` JSON.
- `"show_notes"`: a podcast episode's chapters from timestamps in its show notes.
- absent otherwise.

A newer server may add a value, so a client treats one it does not know as
absent.

It is additive. The chapters have the same shape either way, and only this
single-book response (and [`/chapters`](#get-apiv1librariesidchapters)) carries
it.

`readalong` (capability `readalong`) is the state of the book's
read-along map, the file a Bridge's `readalong.align` job wrote beside it (see
[Read-along](../../bridge/readalong.md)):

```json
"readalong": { "state": "ready", "coverage": 0.996, "generated_at": "2026-11-02T10:11:12Z" }
"readalong": { "state": "stale", "reason": "ebook_changed" }
```

`ready`: the map fits the book, `coverage` the share of the ebook's text it lines
up (0 to 1), `generated_at` when it was made; fetch it from
[`/readalong`](#get-apiv1librariesidreadalong). `stale`: it was made for another
ebook (`reason` `ebook_changed`) or other audio (`audio_changed`; the rules:
[Read-along](../../bridge/readalong.md#on-the-server)), so a client hides it until an admin
makes it again. Omitted when the book has no ebook, no map, or a map that fails the
server's checks. An ebook that can't be read right now doesn't omit it
([While an ebook is copied over](#while-an-ebook-is-copied-over)). Only this single-book
response (and the console's book page) carries `readalong`, never a list row: working it
out may read the ebook's digest.

`direct_playable` reports whether the book plays in browsers **as the server
serves it** (unknown codec ⇒ `true`). A book with a Matroska (`.mka`) file is
`false` (from 2.4.0), except one whose `.mka` files hold MP3 on a server with
ffmpeg configured: [`/stream`](#get-apiv1librariesidstream) serves those as
their remux to MP3, so it is `true`. Answering `/item` (or `/chapters`) also
starts those files' remuxes in the background, so the first stream usually
finds them ready. The web player streams a `false` book with `?transcode=1` when
the `transcode` capability is true; it does not retry through the transcoder after
a failed direct play. Durations/positions are seconds (float).

`path` may be the book's own path or a path inside it: a part of a folder book,
or a disc folder (or a file in one) of a book
[joined from its disc folders](../scanner.md#joined-books-disc-sets). Either
resolves to the whole book, its `rel_path` the book's. The book must be in the
caller's scope too: a share granting only part of a book (one disc folder, one
file) gets the same `403` as a path outside the share, and nothing is read or
indexed on its behalf. The same holds for `/chapters`, `/cover`, `/meta` and `/next`;
`/stream` is scoped on the file path alone, so granted files still stream.

| Status | Meaning |
|---|---|
| `400` | missing `path` / invalid library id |
| `403` | `no access to this path`: the path, or the book it resolves to, is outside the caller's share scope |
| `404` | `no book at that path` (not indexable) |
| `503` | On server version 2.7.0 or later, `stopping` (`Retry-After: 10`) means shutdown ended the book read. `share_not_answering` (`Retry-After: 30`) means the request reached its wait limit for [on-demand indexing](../scanner.md#on-demand-indexing-indexpath), a file lookup timed out after 10 seconds, or the server could not check [a possible move](../scanner.md#a-move-found-on-demand). |

From 2.7.0 `/item`'s looks at an indexed book's files wait at most 10 seconds
each. On a share that stopped answering, `/item` answers with the stored book and its
stored `ebook`. From 2.8.0 that answer keeps `readalong` too. Its state is worked out
from the ebook digest the server stored last, and is `stale` with `ebook_changed` when
no digest is stored for that ebook.

For a Matroska book, `/item` stops once the join of a file it would warm a remux for goes
unanswered, so it answers after about 10 seconds. Otherwise the ebook's look and the
read-along's each wait their 10 seconds, so a book with an ebook and a read-along map
answers after about 20.

##### While an ebook is copied over

A new `.epub` copied over a book's ebook can't be read until the copy is complete.
From 2.8.0 `/item` answers one of these meanwhile, and reads the file again on the
next request:

- The EPUB made from the narration, when the book has one and the caller sees
  [narration EPUBs](#ebooks-and-the-reading-place). `readalong` is then that EPUB's.
- Otherwise the stored `ebook`. A book with a map then has `readalong` `stale` with
  `ebook_changed`.

Before 2.8.0 such an answer had no `ebook` and no `readalong`.
[`/ebook`](#get-apiv1librariesidebook) and
[`/readalong`](#get-apiv1librariesidreadalong) follow the same answer. A scan that runs
during the copy records no ebook for the book, and the next scan finds it.

#### Other recordings

`other_recordings` (capability `other_recordings`) lists the caller's **other**
recordings of the book's community work: the books with the same
[`work_id`](#get-apiv1librariesidbooks), such as another narrator, an
abridgement or a dramatisation.

```json
"work_id": "the-martian",
"other_recordings": [
  { "library_id": 1, "rel_path": "Andy Weir/The Martian (Wil Wheaton)", "title": "The Martian",
    "author": "Andy Weir", "narrator": "Wil Wheaton", "duration": 39612.3, "work_id": "the-martian" }
]
```

- **Shape.** Each is a book in the list shape of
  [`/books`](#get-apiv1librariesidbooks) (no `files`, `chapters` or
  `description`).
- **Which books.** Books in books libraries only (never a podcast), inside the
  caller's share scope (the same filter as every list), with the same `work_id`.
  Never the book itself, and each recording once: a copy of the book or of a
  book already listed is left out (within one library, Health lists it as a
  duplicate). Two books are copies when their ASINs match, or, when the later
  book in the order below has no ASIN, when their ISBNs match (compared
  normalized: case, spaces and hyphens aside). Two different ASINs are two
  recordings, even with one print ISBN, and from 2.7.0 a book with an ASIN is
  never taken in by an ISBN alone, so an ISBN-only copy listed first never hides
  an ASIN recording that shares its print ISBN.
- **Order.** The book's own library first, then by title, then by narrator, then
  by library and path; of copies, the first in this order is the one listed. At
  most 20 recordings.
- **Omitted** when there are none, while community metadata is off, in a podcast
  library, and for a book with no `work_id`. Like `readalong`, it is an extra:
  when the books can't be read, the book goes out without it (the failure is
  logged).

Only this single-book response carries it, never a list row. A server before
the capability omits it, and a client then shows one recording per work.

### `GET /api/v1/libraries/{id}/chapters`

*Session.* A book's normalized playable units. Every chapter carries
`file_path`, the actual audio file to stream, plus its in-file `start`/`end`
and `book_offset` on the whole-book timeline, so single-file m4b chapters and
multi-file mp3 parts render identically.

| Query param | Type | Required |
|---|---|---|
| `path` | string | yes | 

```json
{
  "library_id": 1,
  "path": "Brandon Sanderson/Mistborn/The Final Empire",
  "duration": 88347.4,
  "is_folder": true,
  "files": [
    {
      "rel_path": "Brandon Sanderson/Mistborn/The Final Empire/The Final Empire.m4b",
      "seq": 0,
      "duration": 88347.4,
      "format": "m4b",
      "size": 512847361
    }
  ],
  "chapters": [
    {
      "index": 0,
      "title": "Chapter 1",
      "file_index": 0,
      "file_path": "Brandon Sanderson/Mistborn/The Final Empire/The Final Empire.m4b",
      "start": 0,
      "end": 1843.2,
      "book_offset": 0
    }
  ],
  "codec": "aac",
  "direct_playable": true,
  "chapters_source": "community"
}
```

`chapters_source`:

- `"community"` when `chapters` are a community recording's list fitted onto the
  book's audio (an admin chose them, or the files have no chapters of their own);
- `"generated"` when they are the chapters a Bridge found in the narration of a
  book with no chapters of its own (its `.audiosilo/chapters.json`);
- `"edited"` when they are a list an admin made in the console's chapter editor;
- `"id3_chap"` for a podcast episode's chapters from its MP3 file's CHAP frames;
- `"podcast_chapters"` for a podcast episode's chapters from its feed's
  `<podcast:chapters>` JSON;
- `"show_notes"` for a podcast episode's chapters from timestamps in its show
  notes;
- **absent** for other files' own chapters, and on servers before it.

The chapters keep the same shape either way, so an old client
plays community, generated or edited chapters as ordinary ones. See
[Community chapters](../community-chapters.md) and
[Generated chapters](../community-chapters.md#generated-chapters).

Same status codes as `/item`.

### `GET /api/v1/libraries/{id}/next`

*Session.* What to play after a book, decided by the server so every player
follows a series the same way (`next_book` capability). The path is resolved and
authorized exactly like [`/item`](#get-apiv1librariesiditem), and everything the
answer names is inside the caller's share scope.

| Query param | Type | Required |
|---|---|---|
| `path` | string | yes - the book just finished (or any path `/item` accepts) |

```json
{
  "source": "community",
  "next": { "library_id": 1, "path": "Brandon Sanderson/Mistborn/The Well of Ascension" },
  "book": {
    "id": 413,
    "library_id": 1,
    "rel_path": "Brandon Sanderson/Mistborn/The Well of Ascension",
    "title": "The Well of Ascension",
    "author": "Brandon Sanderson",
    "series": "Mistborn",
    "series_index": 2,
    "duration": 105934.1
  },
  "work": {
    "id": "the-well-of-ascension",
    "title": "The Well of Ascension",
    "position": "2",
    "authors": [{ "id": "brandon-sanderson", "name": "Brandon Sanderson" }],
    "web_url": "https://meta.audiosilo.app/work?id=the-well-of-ascension",
    "local": { "library_id": 1, "path": "Brandon Sanderson/Mistborn/The Well of Ascension" }
  }
}
```

| Field | Notes |
|---|---|
| `source` | the step that produced `next`, or that decided nothing follows: `community`, `series`, `folder` or `none` |
| `next` | `{library_id, path}`, the book to play next, always one the caller can open. Open it by its own `library_id`: a `community` answer can name a book in **another** of the caller's libraries. Absent when nothing follows |
| `book` | the next book's indexed metadata in the list shape (no `files`, `chapters` or `description`); absent when `next` is a folder not indexed yet |
| `work` | the next entry of the community rail that decided (see step 1), shaped like a [`/meta` rail entry](#get-apiv1librariesidmeta). With `local` beside a `community` answer; **without** `local` beside a `series`, `folder` or `none` answer when the rail names a next work the server could not place on one of the caller's books (a client can show it as "next in the series, not on this server"). Absent when no rail names one |

The server follows **every series the book is in**: its main `series` first, then
its other series (`series_list`) in their order. The community rails answer first,
but only when they can **place** the next entry on one of the caller's books.
Otherwise the local steps decide, in order, and the first one with an answer wins:

1. **`community`**: community metadata is on and the book's work has at least
   one series rail. From 2.7.0 the work is found by `/meta`'s rule: the book's
   ASIN or ISBN, else (or when it names another work) its recorded match, so a
   book matched only in the console has a community step too.
   - **Rail order.** The rails are taken in the book's own order. First comes a
     rail named like its main series (by the rail's name or one of its orderings',
     ignoring case, accents, punctuation and spacing). Then come rails named like
     its other series, in list order, then the rest as the envelope lists them.
   - **The next entry on a rail.** On each rail the server reads the entry after
     the current work on the rail's **main view**: the smallest numeric position
     above the current one. Unnumbered entries are skipped. An entry at a range
     such as an omnibus `1-3` counts by its start, and a current work at a range
     counts by its end, so after the omnibus comes `4`. A single entry wins a tie
     with a range starting at the same number.
   - **No steps back.** The server passes over any entry that comes at or before
     the current work on a rail ranked above it. So two orders of the same books
     (a chronological series and a publication-order one) can't step backwards or
     loop.
   - **The first rail with a next entry decides.** A later rail's entry never
     answers in its place. The server places that entry for the caller exactly as
     `/meta` places [`local`](#owned-entries-local). When it is placed, the answer
     is `next` + `book` + `work`.
   - **Several recordings of the next work.** When the caller holds the next
     work in more than one recording, `next` is
     [the pick](#the-pick-among-recordings): the narrator of the book just
     finished first. The others ride on `work` as `local_others`.
   - **An entry the server can't place.** The caller's copy may be untagged, or
     filed under a series named unlike the rail, or the caller may not have it.
     Failing to place proves nothing, so the steps below answer, and the entry
     rides along as `work` without `local`. A failure reading the caller's books
     also leaves the entry unplaced, as `/meta` degrades.
   - **Nothing from this step** (no `work`) when the book has no ASIN or ISBN, has
     no match or no rails, or the metadata service fails. The same holds when no
     rail has a next entry: no current position is a number, the current work is
     last on every rail, or every later entry steps back. A rail can lag the
     library.
2. **`series`**: the series the book has a position above 0 in, main series first
   (`series` at `series_index`, then each other series at its position there).
   - **The candidate.** For each series, the candidate is the book of that series
     with the smallest higher position, within the caller's scope. It counts the
     series in any spelling, as [`/series`](#get-apiv1librariesidseries) groups
     them, in the same library, by a book's main series or one of its other series
     at its position in that series. Ties go to a single position before a range
     starting there, then to a book's own number before one its title states, then
     by path.
   - **A number from the title.** From 2.8.0 a book in one series with no number of its
     own takes the one its title states ([A title's number](#a-titles-number)). That
     holds for the book just finished and for the candidates. So "..., Book 5"
     follows book 3 and comes before 6.
   - **The community series' place wins.** When the community series lists the
     work a title-numbered book is, the book is at that work's position there. After
     "The Lion Mistress: Book 3", which is number 7 of The Eburosi Chronicles, comes
     8, not 4. The server takes that series from the finished book's `/meta`. For a
     book with no match it takes the series the [upcoming releases](#upcoming-releases)
     job last stored. Until that job has read the series, or with metadata off, the title's
     number counts.
   - **Copies.** A title-numbered book that is a copy of another book, by the same work or
     the same title, shares that book's place. So a copy of the book just finished
     doesn't follow it.
   - **Ranges.** A book at a range counts from its end: after an omnibus of 1-3,
     the next is 4. A candidate counts by its start: from book 2, an omnibus of
     1-3 is no step forward.
   - **No steps back.** The server passes over any book that comes at or before
     the current book in a series ranked above in which both books are numbered.
     A book inside the current omnibus in a series ranked above is passed over
     too.
   - **The answer.** The first series with a later book that isn't passed over
     answers.
   - **The end of a series.** When none has a later book but some other book in
     one of them is numbered, the series has ended. In the series' own folder
     (every other indexed book there shares a series with this one, and there is
     at least one), a folder no scan has reached after the book (the pending rule
     of step 3) answers as a `folder` answer with `next` and no `book`. So a series
     still being scanned is walked book by book. Otherwise, or with nothing
     pending, the answer is `{"source": "series"}`, the end of the series.
   - When nothing else is numbered, the step falls through.
3. **`folder`**: the book's parent folder, listed whole as the caller may open it
   (their share scope and the library's ignore rules).
   - **The candidate.** The answer is the first book or folder whose name sorts
     after the current one, preferring a book. That is an indexed book or, from
     2.5.0 (`markPendingNext`), a folder no scan has reached that a scan would make
     a book of (`library.MarkPendingBooks`, the folder listing's
     [`pending_book`](#get-apiv1librariesidfs) rule). Only folders before the first
     indexed book after the current one are read.
   - **A pending answer** has `next` but no `book`. Opening it indexes it on
     demand, as `/item` does.
   - **Name order.** Names are compared the way the player's `localeCompare`
     (numeric, base sensitivity) does: case and accents folded, numbers by value,
     so `Book 2` comes before `Book 10`. Ties go by path. Ordering is by name, not
     `series_index`.
   - A folder that is not indexed is offered only when nothing in the folder, the
     current book included, is indexed (a folder mid-scan). Loose files that are
     not books are never offered.
   - An unreadable folder falls through.
4. **`none`** - `{"source": "none"}`.

After a **podcast episode** (a path in a podcast library) none of those steps
run. The answer is the next episode of its show in the
[episode order](#podcast-read-routes), oldest first whichever way the show lists.
It is chosen among the episodes in scope that can still play (in the feed, or kept
on disk), and comes as a `folder` answer with `next` and `book`. At the show's end
the answer is `{"source": "none"}`. Episode file names say nothing about their order, so the
folder's name order is never used (`catalog.NextPodcastEpisode`).

| Status | Meaning |
|---|---|
| `400` | missing `path` / invalid library id |
| `403` | the path, or the book it resolves to, is outside the caller's share scope |
| `404` | `library not found`, or `no book at that path` |
| `500` | `could not find the next book` - a database failure |

### `GET /api/v1/libraries/{id}/meta`

*Session.* Community metadata enrichment for a book: a description, production
details, and the series it belongs to. The server composes it from the community
metadata API ([meta.audiosilo.app](https://meta.audiosilo.app)) and caches it. The
path is authorized against the caller's share scope exactly like `/item`. The route
is gated by the `metadata` [capability](#get-apiv1server). When it is false the
route returns 404, so a client that honours the flag never calls this.

The server finds the book's work in two steps (`bookEnrichment`, shared with
[`/next`](#get-apiv1librariesidnext)), so `/item`, `/meta` and `/next` follow
one work rule (from 2.7.0):

1. **Its identifiers.** The server looks the book's `asin` or `isbn` up upstream.
   These are the effective fields on the indexed book: stored in
   `book_enrichment`, or set by an admin edit, which wins.
2. **Its recorded match.** When the book has neither identifier, the upstream
   does not know them, the lookup fails (an outage), or the recorded match names
   another work than the identifiers find (its
   [`work_id`](#get-apiv1librariesidbooks) is the recorded match's first), the
   server reads the book's recorded community match. That
   is its `book_matches` row, shown as
   [`community_match`](#get-apiv1adminlibrariesidbook) on the console's book page:
   the `work_id` and `recording_id` an admin accepted or a match run applied. The
   server fetches that work through `meta.Service.EnrichMatch`. Without a recording ID the work’s
   first recording is eligible. An explicit recording ID missing from the work leaves the match
   envelope without a recording. When the identifiers already found the matched work, the recorded
   recording is used only if the work still lists it. Otherwise the identifiers’ answer
   stands. Cached answers can serve during an outage.

Either way the server folds the matched recording plus up to three
series rails into one envelope, one rail per reading-order family (see
[Reading-order families](#reading-order-families)). Every series-rail entry carries its own `web_url`, so a client links
to the metadata site without ever building a URL itself. Answers are cached in
memory and in the server's database, keyed by identifier or by the recorded match (see
[Configuration](../configuration.md#community-metadata-metadata)), so a restart
serves them warm and a known book keeps its enrichment through a metadata-service
outage.

| Query param | Type | Required | Notes |
|---|---|---|---|
| `path` | string | yes | |
| `include` | string | no | `previous` adds [`previous[]`](#previous-books-and-spoiler-gating). May repeat or be comma-separated; unknown values are ignored. `meta_bundle` capability |
| `spoilers` | string | no | `hide` gates the envelope by the caller's saved progress ([below](#previous-books-and-spoiler-gating)); any other value is ignored. `meta_bundle` capability |

Response `200` on a match:

```json
{
  "matched": true,
  "work": {
    "id": "the-martian",
    "title": "The Martian",
    "subtitle": "",
    "authors": [{ "id": "andy-weir", "name": "Andy Weir" }],
    "language": "en",
    "first_published": "2011",
    "description": "An astronaut is stranded on Mars…",
    "characters": [
      {
        "id": "mark-watney",
        "name": "Mark Watney",
        "aliases": ["The Martian"],
        "role": "protagonist",
        "reveal": { "chapter": 1 },
        "description": "The stranded astronaut, an engineer-botanist…"
      }
    ],
    "recaps": [
      {
        "through": { "chapter": 6 },
        "scope": "book",
        "text": "Watney has survived the storm and taken stock of Hab…"
      }
    ],
    "recap_summary": {
      "in_short": "A botanist is left behind on Mars and has to keep himself alive…",
      "ending": "The Ares 3 crew slingshots back and catches him mid-intercept…"
    },
    "community_description": {
      "text": "Mark Watney is the first person stranded on Mars…",
      "license": "CC-BY-SA-4.0"
    },
    "attribution": {
      "credit": "AudioSilo Meta community contributors",
      "license": "CC BY-SA 4.0",
      "license_url": "https://creativecommons.org/licenses/by-sa/4.0/",
      "source_url": "https://meta.audiosilo.app/work?id=the-martian"
    }
  },
  "recording": {
    "id": "podium-2013",
    "narrators": [{ "id": "r-c-bray", "name": "R. C. Bray" }],
    "abridged": false,
    "runtime_min": 634,
    "release_date": "2013-03-22",
    "publisher": "Podium Audio",
    "cover_url": "https://…",
    "chapter_count": 26
  },
  "series": [
    {
      "id": "wandering-earth",
      "name": "The Wandering Earth",
      "position": "1",
      "works": [
        {
          "id": "the-martian",
          "title": "The Martian",
          "position": "1",
          "authors": [{ "id": "andy-weir", "name": "Andy Weir" }],
          "cover_url": "https://…",
          "web_url": "https://meta.audiosilo.app/work?id=the-martian",
          "release_date": "2013-03-22",
          "local": { "library_id": 1, "path": "Andy Weir/The Martian" }
        }
      ]
    }
  ],
  "web_url": "https://meta.audiosilo.app/work?id=the-martian"
}
```

`work` is always present on a match. `recording` and `series` are omitted when
the upstream has none. Every `omitempty` string or number field (`subtitle`,
`first_published`, `description`, `abridged`, `runtime_min`, `release_date`,
`publisher`, `cover_url`, `chapter_count`) is dropped when empty.

- `recording.chapter_count` is the matched recording's chapter count, omitted when
  the metadata service does not know it.
- `recording.librivox` (2.7.0, additive) says where a LibriVox recording is
  published. It is present only when the community gives the recording a LibriVox
  project id (`librivox_id` above 0), and absent on every other recording and on
  older servers:

  ```json
  "librivox": {
    "id": 47,
    "url": "https://librivox.org/…",
    "zip_url": "https://archive.org/compress/…"
  }
  ```

  `id` is the LibriVox project id. `url` is the recording's page on librivox.org
  and `zip_url` the whole recording as one zip, from the community's
  `links.librivox` and `links.zip` (see
  [The `links` field](../../meta/data-model.md#the-links-field)). Each is
  optional, and the server keeps it only
  when it is an absolute `http` or `https` URL with a host (`librivoxURL`). From
  2.7.0 that host must be `librivox.org` or `archive.org` (or a subdomain) in
  plain ASCII letters, digits, hyphens and dots, with no userinfo, and the scheme
  is lower-cased: a lookalike Unicode host or a full-width separator is
  refused. It
  never builds either from `id`, because LibriVox's pages are named by slug. A
  cached envelope gains the field once its entry is next refreshed.
- `series[].position` is this work's position in that series. Positions are
  strings ("1", "2.5", "1-3.5").
- `series[].works` is the full ordered rail, **including the current work**. The
  client filters it out before drawing a "more in this series" row.
- Each rail entry (in `series[].works[]` and `series[].orderings[].works[]`)
  carries `release_date` (2.6.0, additive). It is the work's first release, the
  earliest across its recordings and marketplaces, at the precision the community
  states it (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`), and is omitted when unknown. A
  cached envelope gains it once its entry is next refreshed (within a day). The
  console's Series page dates its gaps by it, and
  [upcoming releases](#upcoming-releases) classify by the same date.

#### Series rules

The community lists every series a work is in, and not each of them is a series
a book of the work is in. The server applies one set of rules
(`internal/meta/seriesrules.go`) to the rails above and to the
[match dialog's candidates](#get-apiv1adminlibrariesidbookmatch), which is what a
match writes onto a book:

- a **variant reading order** (`ordering_of`) is an alternate view of its rail,
  never a series of its own;
- a **translation** (`translation_of`) of another series the work is in, whose
  original is in the work's language, and a series whose derived `language`
  differs from the work's (primary subtags; an unknown language agrees), are left
  out;
- an **edition** is a series named exactly like another of the work's series plus a
  bracketed qualifier or a "narrated by" tail. The community API links no series to
  a recording, so the qualifier says which recordings hold it:
  - `abridged`: the abridged recordings;
  - a full cast or dramatisation: a recording with four or more narrators, or one
    named "Full Cast";
  - "Narrated by X" or "Gesprochen von X": the recordings X narrates.

  An "(Unabridged)" edition repeats its base, and a language edition or an ordering
  note holds no recording, so those are left out. A book is in an edition only as
  one of its recordings, and then it is its main series.
- A name that only extends another ("Discworld: Tiffany Aching") is a series of its
  own.

The language and translation facts come from each series' record (`series/{id}`),
read once per series and cached as long as an enrichment.

#### Reading-order families

Some series come in more than one reading order: a **primary** series (usually
publication order) plus **variant** series whose `ordering_of` names it, such as a
chronological order or the author's recommended order. These are metaserve's
artifact `schema_version` 7 fields; see the [metadata API](../../meta/api.md). A primary
and its variants are one **ordering family**. The server collapses each family the
work belongs to into **one** rail rather than one rail per order (`seriesRails` /
`familyMains` in `internal/meta/service.go`):

- **Family key** is a membership's `ordering_of`, or its own `id` when that is
  empty.
- **Main view.** The rail's top-level `id`, `name`, `position` and `works` are the
  family's main view: the primary whenever the work is in it, else the variant that
  holds it (a book only a chronological order places keeps that order, the only one
  that places it). The choice reads `ordering_of` rather than trusting the
  upstream's membership order.
- **Alternates.** The family's other orders ride along in `orderings[]`, in
  metaserve's family order (primary first, then variants by id), the main view
  excluded. Each is fetched from the upstream `series/{id}`, at most two per family
  (`maxOrderingAlternates`), and every main view is fetched before any alternate, so
  a slow upstream under the compose deadline costs alternates, never rails.
- **The three-rail cap counts families** (`maxSeriesRails`), not series, so a work
  in "Narnia" and "Narnia (Chronological)" spends one slot.
- **The cap goes to the book's own series** (the [series rules](#series-rules)).
  - Before the cap, an **edition** named for a kind of recording ("Discworld
    (abridged)", "Harry Potter (Full-Cast Editions)") is kept only when the
    envelope's recording is that kind. That recording is the one the lookup named,
    or the work's only one, never a guess of the first recording. A kept edition
    goes first, since it is the book's main series. Other editions are left out.
    Without this, a Discworld novel listed in six series, three of them
    "(abridged)" editions, lost its "Discworld: Tiffany Aching" rail to them.
  - An edition named for anything else (an ordering note from a metaserve that
    predates `ordering_of`) keeps its place, so a pre-v7 upstream still yields the
    same rails.
  - A series known to be **foreign** (another language than the work, or a
    translation of another of its series) is left out. That happens before the cap
    when the server already holds its record, else once its record is fetched. It
    then hands its slot to the next family, at most twice (`maxForeignRails`).
  - One enrichment issues at most (3 + 2) main-view requests plus 3 x 2
    alternates.
- **Failures are partial, not fatal.** A failed alternate ships the rail without
  it. Like a failed rail, it makes the envelope partial. A partial envelope is
  cached for the 2-minute transport-error TTL rather than 24 h, so the missing order
  reappears soon.

The extra fields are additive and `omitempty`:

```json
{
  "id": "narnia",
  "name": "The Chronicles of Narnia",
  "position": "1",
  "ordering": "publication",
  "works": [ ... ],
  "orderings": [
    {
      "id": "narnia-chronological",
      "name": "The Chronicles of Narnia (Chronological)",
      "ordering": "chronological",
      "ordering_of": "narnia",
      "position": "2",
      "works": [ ... ]
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `ordering` | the main view's reading order (`publication`, `chronological`, `recommended`), omitted when unstated |
| `ordering_of` | set only when the main view is itself a variant: the primary's id, so a client keys the family as `ordering_of \|\| id` |
| `orderings[]` | the alternate views: `{id, name, ordering?, ordering_of?, position?, works}`; `works` entries have exactly the rail's `works` shape |
| `orderings[].position` | this work's position in that order - **empty** when that order does not place the work at all |

**Why server-side:** shipped native players lag the server. A player that predates
reading orders reads only the top-level view, so it now sees one rail per family in
the primary order, and its "previous books" catch-up can no longer offer a
chronological order's earlier books (The Magician's Nephew, before The Lion, the
Witch and the Wardrobe) as books to catch up on. Against a metaserve that sends no
ordering fields every series is its own family and the rails are exactly what they
were before, with one exception: a work listed at two positions of one series is
now one rail, at its first position.

`work.characters`, `work.recaps` and `work.recap_summary` are the community
**expressive layer** (the CC BY-SA content, spoiler-tagged and position-keyed);
all three are `omitempty`, so they are absent when the upstream has none. A
**position** is
`{ "chapter": <int >= 0> }` on the work's own, edition-independent timeline (the
logical work chapter, 1-based; `0` = front matter / prior-book knowledge). On this
route, for a book split finer than the work's own scale,
[the server answers them on this book's chapters](#positions-on-this-books-chapters).

- Each **character** carries an `id` (unique within the work, not global), a
  `name`, optional `aliases` and `role` (`protagonist`/`antagonist`/`supporting`/
  `minor`), a `reveal` position (where the character is first disclosed, the
  spoiler gate), and an own-words `description`. Recurring characters are
  re-described per book (Kindle-X-Ray style), so a client reveals only up to
  where the listener is.
- Each **recap** carries a `through` position (safe to show once the listener has
  finished that chapter), an optional `scope` (`book` or `series`; a
  `chapter: 0` + `series` recap is the "previously, in earlier books" summary),
  and own-words `text`.
- **`recap_summary`** is the whole-book refresher, not keyed to a position:
  `{ "in_short": …, "ending": … }`, both fields `omitempty`. Both are
  spoilers: `in_short` is the whole book in one own-words paragraph, **ending
  included**, and `ending` is **by construction a full spoiler**. A client must
  only reveal either deliberately (the player shows the current book's
  `in_short` once it is finished or behind an explicit tap on a "Whole-book
  summary" row, and its `ending` once finished; a previous book's row, opened
  deliberately, shows `in_short` and puts `ending` behind its own tap). The whole object is omitted when the work has neither, and an
  all-blank upstream object is never emitted.

These fields are additive: they are passed straight through from the upstream
`GET /works/{id}` (see the [three-repo seam](../../architecture/cross-repo-contract.md)),
not composed or reshaped like `recording`/`series`. The one field the server
drops is the character cross-reference (`xref`), which is not exposed to clients. A
client that ignores these fields is unaffected.

`work.community_description` (`{ "text": …, "license": … }`, `license` omitted
when unstated) is the community-written, spoiler-free description: part of the CC
BY-SA layer, kept apart from `description` (the CC0 core's blurb) because the two
carry different licences. It is absent for most works. A description generated
on this server never appears here: it rides in `work.generated_description`
([Generated content](#generated-content)).

#### Attribution

`work.attribution` is the credit the CC BY-SA layer requires wherever it is shown:

| Field | Value |
|---|---|
| `credit` | `AudioSilo Meta community contributors` |
| `license` | `CC BY-SA 4.0` |
| `license_url` | `https://creativecommons.org/licenses/by-sa/4.0/` |
| `source_url` | the work's page on the metadata site (the envelope's `web_url`) |

It is present **if and only if** the work's **community** content carries CC
BY-SA material (`characters`, `recaps`, `recap_summary` or
`community_description`), so a client shows the credit exactly when it shows
content that needs it. [Generated content](#generated-content) never counts. The server writes
the legal text: a client renders these fields beside that content and never
composes its own. It is on every work the server returns: the envelope's `work`,
each `previous[]` work and [`/meta/work`](#get-apiv1metawork). With
`spoilers=hide`, a work left with no CC BY-SA content after gating loses its
`attribution` too.

#### Owned entries (`local`)

The server resolves ownership by the book’s recorded community work first. This includes console
matches without an identifier. The selected local recording and `local_others` still respect the
caller’s grants.

Every rail entry the **caller** owns carries `local`, `{ "library_id": …, "path":
… }`: the book to open for that entry. It appears in the main view
(`series[].works[]`) and in each alternate order (`series[].orderings[].works[]`),
and is absent where the caller has no copy. It is worked out for each request,
after the cache and on a copy of the rails, and is never stored: the cached
envelope is shared by every caller.

The candidates are the caller's books, in every library they can reach and only
the paths their shares grant. They are the books whose recorded
[`work_id`](#get-apiv1librariesidbooks) is an entry's, in any series or none, and the
books of a series that matches a rail:

- A series matches a rail or ordering by name with case, accents, punctuation and
  spacing ignored (`The Expanse` matches `the Expanse!`).
- From 2.8.0, a series the requested book is in also matches when the names differ
  only by a leading article or a trailing "Series" (`The Primal Hunter` matches
  `Primal Hunter`). This applies only when no rail or ordering has the exact name. Rail
  names are tried before orderings' names.

Each entry gets at most one book, the first that applies:

1. the current work's entry: the book the request is for;
2. a book the server already knows to be that work: its
   [`work_id`](#get-apiv1librariesidbooks) (a recorded match first, else the
   work its current ASIN or ISBN resolved to), else what the community answers it has
   cached say about its identifiers (in memory or else in its database, fresh or
   stale; never a new upstream call, so placement doesn't change with a restart);
3. in an alternate order, the book the main view placed for the same work;
4. a book of a series named like this view (the rail's or ordering's own name)
   whose position equals the entry's numeric position. The position is the book's
   `series_index`, else the "Book N" its title states
   ([A title's number](#a-titles-number), from 2.8.0). An entry at a range
   (`"1-3"`) takes a book at that same range (`series_index` 1,
   `series_index_end` 3); an entry at one number takes a book at it, else a book
   whose range starts there. A book numbered by its `series_index` comes before one
   only its title numbers. A book only its title numbers goes first to the entry of its
   whole title, by `meta.WholeTitleWork`'s rule in [What counts](#upcoming-releases).
   That entry is the only one that can take a book whose number an admin cleared
   (`series_unnumbered`).

**A book of another library needs an author in common.** Two libraries can each hold a
series with the same name that are different series. So from 2.8.0 a book of another
library than the requested book's is placed by rule 4 only when its author credit names
an author of the requested book or of the entry's work (`upcoming.SharedAuthor`).
Accents and the word order of a credit don't matter. A book with no author shares none.
Rule 2 places a book whoever wrote it, and a book of the requested book's own library
needs no author in common.

A book known to be a particular work is placed by that identity only, never by
its number, so a novella numbered like the next volume holds no slot. The exception is
a book matched in the console to a work this view doesn't list, which is placed by its
number. When two books qualify, [the pick](#the-pick-among-recordings) decides which is
`local`.

**`local_others`** (capability `other_recordings`) lists every **other** candidate
of the entry's work, `[{ "library_id": …, "path": … }]`, in the pick's order,
beside `local`. Each recording appears once: a copy of `local` or of one already
listed (the same rule as [`other_recordings`](#other-recordings)) is left out:

```json
{
  "id": "the-martian",
  "title": "The Martian",
  "position": "1",
  "local": { "library_id": 1, "path": "Andy Weir/The Martian" },
  "local_others": [{ "library_id": 1, "path": "Andy Weir/The Martian (Wil Wheaton)" }]
}
```

- Only books known to be the work (rule 2) count. An entry placed by its number
  (rule 4) has none.
- On the current work's entry, it is every other candidate of the work: `local`
  is the requested book.
- It can differ from [`/item`'s `other_recordings`](#other-recordings). The current work
  is the envelope's, found by the book's ASIN or ISBN first. When a console match names
  another work than the identifiers lead to, `/item` lists the match's work and this
  entry the identifiers' work.
- A copy of `local` or of a book already listed is the same recording again and
  is left out, by the copy rule of [`/item`](#other-recordings).
- It is worked out per request like `local`, never cached, and omitted when
  `local` is the only one, and on an older server.

##### The pick among recordings

Of several books of one work, `local` is the first by these tests, in order
(server#241):

1. read by the same narrator as the requested book (on [`/next`](#get-apiv1librariesidnext),
   the book just finished), compared with case, spacing and punctuation
   ignored. A requested book with no narrator skips this test;
2. started by the caller and not finished;
3. in the requested book's library;
4. not known to be abridged (an unknown `abridged` counts as unabridged);
5. library sort order, then path.

`local` is an extra: when the caller's books can't be read, the envelope is sent
without it (the failure is logged) rather than failing the lookup.

#### Positions on this book's chapters

A work may state the scale its positions are numbered on, as `position_scale`
(`omitempty`, the same on `previous[]` and [`/meta/work`](#get-apiv1metawork)):

```json
"position_scale": { "length": 5, "unit": "act", "partial": false }
```

`length` is the book's length in that `unit` (a chapter, an act, a section...), and
`partial`, optional, says the sidecars stop short of it on purpose. A client's gate
compares a position with the number of the chapter the listener is in, so numbers on a
coarser scale would come early: at track 6 of a 43-track Hamlet whose sidecars are on 5
acts, Act 5's recap reads as already past. So for the **current work on this route**,
when the work states a scale and the book has **more chapters than `length`**, the
server answers every `reveal` and `through` as a chapter of **this book**, and
omits `position_scale` (a present one always describes the numbers beside it). The rule
throughout is that later is safe and early is not:

| Position | Answered as |
|---|---|
| `0`, either kind | `0` (before this book) |
| `reveal` `p`: the character appears in unit `p`, and shows on reaching the number | the first chapter starting at or past the unit's start, fraction `(p - 1) / length`. `1` is chapter 1, so the opening cast shows from the start. When no chapter starts that late, one past the last chapter: no place reaches it, so it stays hidden until the book is finished |
| `through` `p`: the recap covers up to the unit's end, and shows once past the number | the first chapter ending at or past fraction `p / length`, so it opens on entering the next chapter with the unit over |
| `through` `p >= length` | the last chapter, shown only once the book is finished |

Each answer is the later of two estimates: by time (the chapters' `book_offset`s against
the book's `duration`) and by count (each chapter an equal share). So uneven tracks can't
bring a position forward, as they could with 41 tracks on 40 chapters. When the offsets
can't be trusted (out of order, all alike, or no length past the last start) the count
stands alone. On that Hamlet the reveals are 1, 10, 19, 27, 36 and the throughs 9, 18, 26,
35, 43. This is proportional: it can't know how long a real act runs.

The numbers pass through unchanged, `position_scale` included, when the work states no
scale, the book has no chapters, or it is no finer than the scale (the same count, fewer
chapters, a lone chapter), where they come late track for track. So a `reveal` can be past
a book's last chapter on either path, and a client treats it the same way: hidden until
finished. A translated answer is per
request and never cached, so two books with one ASIN each get their own. Generated content
carries no scale and is already numbered on the book, so it is untouched. Consequently a
label built from such a number names this book's chapter, not the work's.

#### Previous books and spoiler gating

`include=previous` adds `previous`: the works **before** this one in its series,
nearest first, at most five, each the same shape as `work`. They come from each
rail's **main view** only (an alternate order's earlier books are exactly the
reading-order spoiler the main view avoids): every entry that ends before the
current work starts (a range such as an omnibus counts by its end, and a current
work's range by its start). A rail whose own position is neither a number nor a
range contributes nothing, nor does such an entry; a work on two rails counts
once.

Each is fetched and cached like [`/meta/work`](#get-apiv1metawork). The server
waits at most five seconds for them and sends those ready by then, so one that
is slow or fails is left out rather than failing the envelope. `previous` is
omitted when none are ready. A lookup still running when the wait ends carries
on, up to 15 seconds from its start, so a work still being looked up may be
ready on a later request. Requests asking for the same work share one lookup,
up to 16 shared lookups at once; past that, a new lookup ends with its own
request.

`spoilers=hide` gates the envelope by the **caller's own saved progress** on this
book (the server's progress record, mapped onto the book's chapters by
`book_offset`; no saved progress counts as not started). When the offsets say nothing
about a place (every chapter at the same one) the book reads as not started, however far
along the progress is, never as the last chapter. Past the last start, a run of offsets
alike at the end (files of unknown length after the last known one) reads as the run's
first chapter. A work the gate leaves with no characters or recaps loses its
`position_scale` too:

| Content | Kept when |
|---|---|
| the current work, whole | the book is finished |
| a character | its `reveal.chapter` (already [on this book's chapters](#positions-on-this-books-chapters)) is at most the current chapter (at least chapter 1, so a book not yet started still shows its opening cast) |
| a recap | its `through.chapter` is `0`, or below the current chapter (the chapter being heard is not over) |
| `recap_summary` | the book is finished (`in_short` and `ending` both summarize the whole book) |
| a `previous[]` work | always, except its `recap_summary.ending` |

These are the player's own rules (`meta-gating.ts`), but the player does not use
this param: it gates on the device against its live position, which can be ahead
of the last saved one. `spoilers=hide` is for clients that cannot gate
themselves.

When neither the book's identifiers nor its recorded match (if any) find a work
upstream, the response is `200 { "matched": false }`. That is a normal, non-error result
that the client treats as "nothing to show":

```json
{ "matched": false }
```

#### Generated content

The [Bridge](#the-bridge) can generate characters, recaps and a description for a
book on this server. They live in the book's
[`.audiosilo/` files](../../bridge/attachments.md), which the scan checks and
indexes. The server lays them into the answer **per request**, after the shared
cache and `local`, on the request's own copy, never into the cache. Community
content wins **per dimension**:

- **A matched book.** The server fills each dimension the community work lacks:
  - no characters: `work.characters` are the generated ones;
  - no recap list: `work.recaps` are the generated recaps. When it has no
    `recap_summary` either, `work.recap_summary` is the generated
    `{in_short, ending}` (omitted when both are blank). A community work with a
    summary but no list keeps its own summary beside the generated list;
  - no `community_description`: `work.generated_description` is the generated
    description (see the generated description below).

  `work.generated` then names what came from the files:

  ```json
  "generated": { "characters": false, "recaps": true, "recap_summary": true, "description": true,
                 "generated_at": "2026-10-16T09:12:44Z" }
  ```

  - `recaps` is `true` when the recap list or the summary was generated. That is
    its meaning on an older server too, so an older client reads it unchanged.
  - `recap_summary` is `true` only when `work.recap_summary` itself came from the
    files. `false` beside a generated list means the summary is the community's,
    so a client credits it to the community. A client that finds it absent (an
    older server) reads `recaps` for both.
  - The four booleans are always sent together, except that an older server may
    lack `description` or `recap_summary`.
  - `generated_at` is the provenance's time, omitted when unknown. It is
    `bridge.json`'s `generated_at`, or its `description` object's when the
    description is all the object names, so a description written later by a
    `sidecars.describe` job shows its own time.
  - The whole object is omitted when nothing was generated, or the community has
    it all.
- **A book with no match** (neither its identifiers nor its recorded match find
  a work) but generated content answers `matched: false` **with a work** of its
  own: `id` empty, `title` the book's, `authors` `[]`, the generated
  `characters`, `recaps`, `recap_summary` and `generated_description`, and
  `generated`:

  ```json
  { "matched": false, "work": { "id": "", "title": "The Book", "authors": [], "language": "",
    "characters": [ … ], "recaps": [ … ],
    "generated": { "characters": true, "recaps": true, "recap_summary": false, "description": false } } }
  ```

  A book whose only generated file is its description answers just that:

  ```json
  { "matched": false, "work": { "id": "", "title": "The Book", "authors": [], "language": "",
    "generated_description": { "text": "…" },
    "generated": { "characters": false, "recaps": false, "recap_summary": false, "description": true,
                   "generated_at": "2026-10-16T09:31:02Z" } } }
  ```

- **An upstream failure** is a `502` only when the book has no generated
  content; with some, the answer is the unmatched one above (the server's own
  content doesn't depend on the upstream).

**The generated description** is the book's own-words, spoiler-free
description, `work.generated_description: { "text": … }`, with no licence and no
attribution. It rides in its **own** field, never in `community_description`. The
shipped 2.0 app shows `community_description` first in About, over the book's own
description, and credits it to the community. A generated text there would replace
real blurbs on old apps, and those apps ignore the new field.

The server fills it only when the community work has no `community_description`.
The work's core `description` (the publisher's kind) doesn't block it, since the
player orders those itself: the book's own description, then the core one, then
the generated one.

**Attribution is the community's alone.** `work.attribution` is decided from
the community content before anything generated is laid in, so generated
characters, recaps or a description never make the server claim the CC BY-SA
credit, and a work whose only content is generated carries none. A client shows
the credit beside the community's dimension only (the player's `communityCredit`).

**Spoiler gates.** `spoilers=hide` gates the generated characters and recaps
exactly as it gates the community's. A gate that leaves an unmatched book nothing
answers plain `{ "matched": false }`. The gate **keeps** the generated
description, which is spoiler-free by construction: the Bridge writes it from the
opening chapters' notes only. `include=previous` stays community only.

With metadata off, `/meta` is `404` as ever. Generated content needs metadata on,
as the generate action does. A book whose row names no generated file (`generated`
absent) isn't looked up, so this costs nothing for other books. The server reads
only the parts the community work leaves to fill **and** the book's signature
names. A work with community characters and recaps reads just the description.

**Older players.** A player that predates the field ignores everything beside
`matched: false`, so it shows nothing for an unmatched book. For a matched book
it shows the merged work as it would the community's: the generated dimension
without a mark, and the work's community credit beside it when the community
has the other dimension. The owner kept that behaviour as built. Newer players
mark the generated dimension and drop the credit there. No older player shows a
generated description, because it is a field they don't know.

| Status | Meaning |
|---|---|
| `200` | `{ "matched": true, … }` on a match, or `{ "matched": false }` (with a `work` when the book has generated content) otherwise |
| `400` | missing `path` / invalid library id |
| `403` | path outside the caller's share scope |
| `404` | `no book at that path`, **or** metadata lookup is disabled on this server (`metadata` capability false) |
| `500` | `could not load book` - the book or its recorded match could not be read. With `spoilers=hide`, also `could not load progress` - the caller's progress could not be read; the ungated envelope is never sent instead |
| `502` | `metadata service unavailable` - the upstream was unreachable or errored, the server holds no earlier answer for the book, and it has no generated content |

### `GET /api/v1/libraries/{id}/meta/cover`

*Session (media).* A community cover from the book's `/meta` envelope, as a JPEG
thumbnail the server fetched: a series rail entry's `cover_url` (main view or any
ordering, so the `previous[]` books too) or the recording's. This is how the player
shows community covers. The web player's CSP takes images only from the server, so
it can't load a `cover_url` from its own host, and with this route a listener's
device never contacts the cover hosts at all. Gated by the `meta_covers`
[capability](#get-apiv1server), which follows `metadata`: when it is false the
route returns 404. Like `/cover` it takes media auth, so the session token may ride
as `?token=` on an `<img>`.

| Query param | Type | Required | Notes |
|---|---|---|---|
| `path` | string | yes | the book whose `/meta` envelope handed out the cover; authorized against the caller's share scope exactly like `/meta` |
| `url` | string | yes | the `cover_url`, exactly as the envelope carries it |
| `size` | int | no | `96` (from 2.5.1), `160`, `320` (default) or `640`: the thumbnail's longest side in pixels |
| `token` | string | no | media-auth fallback |

The server uses the same book lookup and cache as `/meta`. The requested
`url` must exactly match a cover URL in that book's envelope. Any other URL
gets `404 no such cover` before the server fetches an image.

The fetch keeps the guards of
[`PUT …/cover/community`](#put-apiv1adminlibrariesidcovercommunity): public
addresses only, at most three redirects and never from HTTPS to HTTP, no user
info, 15 seconds and 16 MiB.

Response `200`: `image/jpeg`, the image decoded and re-encoded within `size` x
`size` pixels (never scaled up), so the upstream's bytes and content type never
reach the client. On server version 2.7.0 or later this holds for a small JPEG
too, and the preview is turned upright by the image's EXIF orientation (see
[Thumbnails](../media.md#thumbnails-for-the-admin-console-post-admincovers)).

- Thumbnails come from the server's in-memory thumbnail cache, the one
  [`POST /admin/meta/covers`](#post-apiv1adminmetacovers) uses (keyed by URL and
  size). Requests for the same thumbnail at once share one fetch.
- `ETag` is `"community-<size>-<rev>-<hash>"`, the hash of the URL (`rev` names
  how the server makes thumbnails, as on [`?size=`](#get-apiv1librariesidcover)), and
  `Cache-Control` is `private, max-age=86400` (a community cover URL names one
  image; a new cover is a new URL). A matching `If-None-Match` is a `304` without
  the image being fetched.
- **A failed fetch is not cached, but it is remembered for 1 minute**: until then
  the same URL is answered `502 cover_unavailable` straight away, without asking
  its host again, so a broken or hung host isn't fetched on every render. The
  console's batch ignores that window and always tries again.
- An image that can't be decoded or is over 40 megapixels is cached as "no
  cover" (`404`).
- Unlike `/cover` and `/stream`, this route stays under the 30 s
  [request timeout](index.md#error-envelope-and-status-conventions): it is a
  bounded thumbnail, not a stream.

| Status | Meaning |
|---|---|
| `200` | the JPEG thumbnail |
| `304` | `If-None-Match` matched |
| `400` | `url is required`; `size must be one of [96 160 320 640]` (an empty `size=` too); `path is required` / `invalid library id` |
| `401` | missing/invalid token |
| `403` | path outside the caller's share scope |
| `404` | `no such cover` when the book is unmatched or its envelope has no such URL. `no cover` when the fetch encounters an invalid URL (including user info), or the image is too large or cannot be decoded. Other cases include `no book at that path` and `metadata lookup not enabled` (`meta_covers` false). |
| `500` | `could not load book` - the book or its recorded match could not be read |
| `502` | `metadata service unavailable` - the book's envelope couldn't be had; `code: "cover_unavailable"` - the image couldn't be fetched (an address that isn't public, a timeout, too many redirects or (from 2.7.0) one from `https` down to `http`, an answer other than `200`), or its fetch failed less than a minute ago |

### `GET /api/v1/meta/work`

*Session.* One community **work** document by its metadata-database id, with no
book, library, or path involved. This is what the player uses to catch a listener
up on the **earlier books of a series**: the series rails returned by
`/libraries/{id}/meta` name works the caller may not own, so there is no path to
address them by.

| Query param | Type | Required |
|---|---|---|
| `id` | string | yes - the work id from a `series[].works[].id` (or `work.id`) |

The id rides in the **query string, not a path segment**, because metadata-site
work slugs are not guaranteed to be path-segment safe.

Unlike `/libraries/{id}/meta` this route is **plain authed, not scope-checked**:
a work id says nothing about what is on this server, so a scoped user may read
any work. It is gated by the same `metadata` [capability](#get-apiv1server) and
served from the same bounded cache as the enrichment lookups (its own `w:` key
space; 24 h positive / 1 h not-found / 2 min transport-error TTLs). A found work is
also kept in the database cache, so it survives a restart and is served through an
upstream outage. An unknown id is remembered in memory only, except that a `404`
for a work the database already holds replaces that row, so a work upstream has
dropped is not served again in a later outage.

Response `200`:

```json
{
  "work": {
    "id": "the-martian",
    "title": "The Martian",
    "authors": [{ "id": "andy-weir", "name": "Andy Weir" }],
    "language": "en",
    "first_published": "2011",
    "description": "An astronaut is stranded on Mars…",
    "characters": [],
    "recaps": [],
    "recap_summary": { "in_short": "…", "ending": "…" }
  }
}
```

`work` is exactly the same shape as `work` inside the `/libraries/{id}/meta`
envelope (documented above, same `omitempty` rules, including
`community_description` and [`attribution`](#attribution)). There is deliberately
no second work type. The enrichment fields that only make sense for a matched local
book (`matched`, `recording`, `series`, `web_url`) are **not** returned here. There
is no book here either, so positions are the work's own, beside their `position_scale`.

| Status | Meaning |
|---|---|
| `200` | `{ "work": … }` |
| `400` | `id is required` - the `id` param is missing or blank; `invalid id` - it is longer than 200 bytes or contains control characters |
| `404` | `no such work` - the upstream has no work with that id |
| `404` | `metadata lookup not enabled` - the lookup is off on this server |
| `502` | `metadata service unavailable` - the upstream was unreachable or errored |

### `GET /api/v1/people/portraits`

*Session.* **Experimental** (from 2.8.0; see [route tiers](stability.md#route-tiers)):
the shape can change in any release. Lists the authors and narrators in the caller's
books that have an illustrated portrait in the community metadata: the fanart.tv
illustrations it lists for a person, in up to three styles, `painted`, `engraved` and
`flat`. Gated by the `person_portraits`
[capability](#get-apiv1server), which follows `metadata`: when it is false the route
returns 404.

The server works out which community person a name is in a background job, daily
and at most hourly after the books change (a scan, a match applied). A name in a
book's Author credit links only to the authors of the book's community work, and a
name in its Narrator credit only to the narrators of the work's recordings. The
names are compared exactly after normalising case, accents, punctuation and
spacing. A name that two community people answer to in one role links to neither,
so it gets no portrait. A co-credit (`"Michael Kramer, Kate Reading"`) is split
into its names first. Each linked person's portraits are read again weekly.

Response `200`:

```json
{
  "people": [
    {
      "name": "Andy Weir",
      "role": "author",
      "person_id": "andy-weir",
      "portraits": { "painted": "0a1b2c3d", "engraved": "4e5f6a7b", "flat": "8c9d0e1f" }
    }
  ]
}
```

- One entry per name and role. `name` is spelled exactly as the caller's books
  credit it, and `role` is `"author"` or `"narrator"`, the credit the name was
  matched in. A name has a portrait only in the role it was matched in: a client
  looks a person up by name **and** role, so a narrator's face never shows on an
  author of the same name. A name linked in both roles has two entries.
- `portraits` holds each style's content version, a short hex string. A style
  with no portrait is omitted. A person with no portrait is not listed. If they have
  a description, [`/people/profile`](#get-apiv1peopleprofile) returns it. Pass the
  version as `v=` on [`/meta/portrait`](#get-apiv1metaportrait), so a replaced
  image gets a new URL. The list never carries a fanart.tv URL.
- Only names in books the caller can see are listed (their share scope). The
  links themselves are worked out over every library on the server.
- The entries are sorted by name, then role. `people` is `[]` when there are none.
- `ETag` follows the server's content generation and the caller's scope, with
  `Cache-Control: private, no-cache`. A matching `If-None-Match` is a `304` until a
  link, a portrait, a description or a book changes. The answer is gzip-compressed
  when the client accepts it.

| Status | Meaning |
|---|---|
| `200` | `{ "people": [...] }` |
| `304` | `If-None-Match` matched |
| `401` | missing/invalid token |
| `404` | `metadata lookup not enabled` (`person_portraits` false) |
| `500` | `could not load portraits` |

### `GET /api/v1/people/profile`

*Session.* **Experimental** (from 2.8.0; see [route tiers](stability.md#route-tiers)):
the shape can change in any release. Answers who one author or narrator in the
caller's books is: the community metadata's short description of them, and their
portraits. Gated by the `person_descriptions` [capability](#get-apiv1server), which
follows `metadata`: when it is false the route returns 404.

| Query param | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | one credited name, not a whole co-credit (`"Kate Reading"`, not `"Michael Kramer, Kate Reading"`) |
| `role` | string | yes | `author` or `narrator`, the credit the name is in |

The name is looked up in that role only, through the same links as
[`/people/portraits`](#get-apiv1peopleportraits). Case, accents, punctuation and
spacing don't matter. The server reads each linked person's description and portraits
again weekly.

Response `200`:

```json
{
  "person_id": "lewis-carroll",
  "name": "Lewis Carroll",
  "role": "author",
  "description": "Lewis Carroll (1832–1898) was the pen name of Charles Lutwidge Dodgson, an English writer, mathematician and photographer. ...",
  "portraits": { "painted": "0a1b2c3d", "engraved": "4e5f6a7b", "flat": "8c9d0e1f" }
}
```

- `person_id` is the community person's id, for
  [`/meta/portrait`](#get-apiv1metaportrait). It never addresses the caller's own
  content.
- `name` is spelled as the caller's books credit it: the spelling asked for when one
  of them uses it, else the first of theirs that matches.
- `description` is one line of plain text, at most 4,000 bytes, in English whatever
  the client's language. It is contributed text, so render it as text, never as HTML.
  It is omitted when the person has none.
- `portraits` holds each style's content version, as in
  [`/people/portraits`](#get-apiv1peopleportraits). It is omitted when the person has
  none.
- A person with neither is a `404`. So is a name that no book the caller can see
  credits in that role. The message is the same as for an unknown name, so the
  answer says nothing about the rest of the library.
- `ETag`, `Cache-Control` and compression are those of `/people/portraits`. The
  `404` carries no `ETag`.

| Status | Meaning |
|---|---|
| `200` | the profile |
| `304` | `If-None-Match` matched |
| `400` | `name is required`; `role must be author or narrator` |
| `401` | missing/invalid token |
| `404` | `no such person`, as above; `metadata lookup not enabled` (`person_descriptions` false) |
| `500` | `could not load the person` |

### `GET /api/v1/meta/portrait`

*Session (media).* **Experimental** (from 2.8.0; see
[route tiers](stability.md#route-tiers)). A person's portrait in one style, as a
JPEG thumbnail the server fetched. This is how the player draws a portrait: the web
player's CSP takes images only from the server, and with this route a listener's
device never contacts fanart.tv. Gated by the `person_portraits`
[capability](#get-apiv1server): when it is false the route returns 404. Like
`/cover` it takes media auth, so the session token may ride as `?token=` on an
`<img>`. It is not scope-checked: a person id says nothing about the caller's
books.

| Query param | Type | Required | Notes |
|---|---|---|---|
| `person` | string | yes | a `person_id` from [`/people/portraits`](#get-apiv1peopleportraits) or [`/people/profile`](#get-apiv1peopleprofile) |
| `style` | string | yes | `painted`, `engraved` or `flat` |
| `size` | int | no | `96`, `160`, `320` (default) or `640`: the thumbnail's longest side in pixels |
| `v` | string | no | the style's version from either route, a cache buster the server ignores |
| `token` | string | no | media-auth fallback |

The route is not an image proxy. It serves only a portrait URL the server's job
stored for a person some name links to, in that style, and only while that URL is
an `https` URL on `assets.fanart.tv` with a `/people/<style>/` path. Anything else
is `404 no such portrait` before the server fetches anything, and the fetch's
redirects must stay on that host. Then it is
[`/meta/cover`](#get-apiv1librariesidmetacover)'s tail through a fetcher of its own: the same fetch slots,
re-encoded JPEG, thumbnail cache and one-minute failure memory. `ETag` is
`"portrait-<size>-<rev>-<v>"`, where `v` is the style's version, with
`Cache-Control: private, max-age=86400`; a match is a `304` without a fetch.

| Status | Meaning |
|---|---|
| `200` | the JPEG thumbnail |
| `304` | `If-None-Match` matched |
| `400` | `person is required`; `invalid person` (over 200 bytes, or control characters); `size must be one of [96 160 320 640]` |
| `401` | missing/invalid token |
| `404` | `no such portrait` for an unknown style, a person no name links to, or a style the person has no portrait in. `no cover` when the image is too large or cannot be decoded, or its fetch was redirected off `assets.fanart.tv` (or to `http`). `metadata lookup not enabled` (`person_portraits` false) |
| `500` | `could not load the portrait` |
| `502` | `code: "cover_unavailable"`: the image couldn't be fetched, or its fetch failed less than a minute ago |

## Streaming & media

Both routes take *media auth* (header **or** `?token=`) and are exempt from the
30 s request timeout. Both also take a [cast token](#cast-tokens-as-media-auth) as
the `?token=` (capability `cast`), for the book it was minted for. See
[Media](../media.md) for serving internals.

### `GET /api/v1/libraries/{id}/stream`

*Session (media).* Streams one **audio file** by path. The path must be a real
file (a chapter's `file_path` or a `files[].rel_path`), never a book/folder
path.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `path` | string | required | library-relative audio file path |
| `download` | `1` | - | sets `Content-Disposition: attachment` so browsers save the file (a remuxed `.mka` is named `<stem>.mp3`) |
| `transcode` | `1` | - | re-encode to MP3 via ffmpeg for codecs browsers can't decode |
| `original` | `1` | - | an `.mka`: serve the stored Matroska bytes, never the remux (for API tools and backups) |
| `t` | float | `0` | with `transcode=1`: start the transcode this many seconds in. A value that is no positive number (negative, `NaN`) starts at `0` |
| `rendition` | `watch` | - | serve the file's [watch rendition](#watch-renditions) instead, whatever else the query says (capability `renditions`); with `download=1` it is named `<stem>.m4a` |
| `token` | string | - | session token (media-auth fallback), or a [cast token](#cast-tokens-as-media-auth) for this file's book |

Direct serving (default) supports HTTP **Range** (`206 Partial Content`) and
sets the audio `Content-Type` from the file. Transcoded output is MP3 and **not
byte-seekable**: no Range and no `Content-Length`. A client seeks by re-requesting
with a new `t`. The ffmpeg process is bound to the request, so disconnecting
kills it.

**Transcode slots.** The server runs at most 4 transcodes at once. Each holds a
slot keyed by its ask: the request's token, the file, the `t` start and whether
it is a download.

- A repeat ask (the same token asking for the same thing again) takes over the
  slot its earlier request holds instead of needing a second one. The earlier
  request's ffmpeg ends and its response is cut off as a broken stream, never one
  that looks complete. Safari and WebKit ask for one stream two or three times
  and play only the last, so a transcode plays in Safari with only one slot free.
- A token holds at most two slots. At that limit a different ask takes its earliest stream for the
  same file, then its oldest stream for another file. Only an identical download request can take
  over a download.
- With both token slots held by downloads, or all four slots unavailable, a new ask returns `503` with `Retry-After: 5`.
- A transcoded download saves as `<stem>.mp3`, including an episode. Non-ASCII names use UTF-8
  `filename*` with an ASCII fallback. A download or chapter editor transcode ends after ten
  minutes without a read.
- A taken-over response gets a 1 s write deadline, so a client that stopped
  reading can't keep its connection open.

A `HEAD` with `transcode=1` takes no slot and runs no ffmpeg. It answers as a
`GET` would now: the transcode's headers when a slot would be free for the ask,
else the same `503` with `Retry-After: 5`. While the same ask's `GET` runs, the
`HEAD` also carries `X-AudioSilo-Transcode-Sent`, the bytes that `GET` has
written so far. A client whose stream stalls reads it twice: a count that grows
is a slow transcode to wait for, since asking again would take over its slot and
end it. The header is only ever the caller's own token's ask, and CORS exposes
it. A `HEAD` of an `.mka` holding MP3 starts no remux either: it gets the cached
copy's headers, else the transcode's.

**Matroska holding MP3.** While ffmpeg is configured, a request for an `.mka`
file without `transcode=1` or `original=1` is answered with a cached lossless copy
of its audio as plain MP3:

- `Content-Type: audio/mpeg`, `Accept-Ranges: bytes`, and Range honoured;
- chapters as ID3 `CHAP` frames;
- a strong `ETag: "remux-<key>"` and (from 2.7.0) no `Last-Modified`, so a
  validator kept from the stored Matroska never earns a `304` or a spliced range,
  and an `If-Range` with the ETag resumes with a `206`. On server version 2.7.0
  or later the key changes once where the filesystem gives a file ID (see
  [Remux and watch cache keys](../media.md#remux-and-watch-cache-keys)).

It is the same URL that served the Matroska before, so shipped clients stream the
MP3 with no change. A podcast library's stream is never remuxed.

The server waits up to 2 seconds for a copy not made yet. Past that, or when the
server is short of disk, or the copy fails, that request gets the live MP3
transcode instead, as `transcode=1` would. The copy goes on for the next request.
From 2.5.0, a `download=1` request and a stream that finds every transcode slot
busy keep waiting for a copy still being made, up to 45 seconds
(`remuxDownloadWait`). So a download saves the lossless copy rather than the
transcode, and a busy server doesn't answer `503`. Past that wait they are
transcoded after all.

An `.mka` holding another codec (AAC, Opus, FLAC) is served as stored,
`audio/x-matroska`; `transcode=1` asks for the live MP3. On server version
2.7.0 or later the server reads the codec from the file's header first, so such
a file is served as stored on its first request too, even on a server short of
disk, never transcoded. See the
[codec check](../media.md#remuxing-matroska-medianewremuxer).

**A share that stops answering** (from 2.7.0). Every look a stream makes at
its file shares one bound of 45 seconds from the request's start
(`streamOpenTimeout`): the path's join, the open and stat of a file served as
stored, the source's look before a transcode (`?transcode=1`), a Matroska remux
or a watch rendition, and a podcast episode's checks and open
(`library.OpenPodcast`). That is long enough for a sleeping NAS or USB disk to
spin up, and under AVPlayer's own timeout of about 60 seconds, since AVPlayer
doesn't retry a `503`. Past it the answer is the `503` below. A stream that
waited on a remux, which is no look at the file, gives its next look at least
10 seconds. Only a regular file is opened (`metadata.OpenRegular`), so a FIFO
is a `404` at once. An older player treats the `503` as a failed load. A transient fault opening
the file itself also returns 503 `share_not_answering` with `Retry-After: 30`.

| Status | Meaning |
|---|---|
| `200` / `206` | file bytes (Range honored for direct serving, a remuxed `.mka` and a watch rendition) |
| `400` | missing `path` / path escapes the root / `path is too long` (over 4096 bytes); `code: "bad_rendition"` for a `rendition` other than `watch`, or any rendition in a podcast library (the watch has no podcasts) |
| `401` | missing/invalid token |
| `403` | path outside the caller's scope |
| `404` | file does not exist, leads outside the library or isn't audio. A lasting refusal on an episode’s show returns `episode_not_found`. `code: "rendition_unavailable"` when the server has no ffmpeg or no data directory (`renditions` is `false`) |
| `422` | `code: "rendition_failed"`: ffmpeg refused this file, its copy came out more than 1 s short of the source, or the encode ran past its 2-hour timeout; remembered for an hour (or until the file changes), then tried again. `Retry-After` is the seconds the remembered refusal has left (1 to 3600) |
| `503` | `transcode=1` but ffmpeg is not configured (check the `transcode` capability), or no transcode slot is free for the ask (`server busy transcoding; try again shortly`, with `Retry-After: 5`, for a `GET` or a `HEAD`, above; also a cold `.mka` answered with the transcode); `the server is shutting down` for a remux or an encode cut short by shutdown; `code: "rendition_pending"` (`Retry-After: 15`) for a rendition still being made; `code: "rendition_error"` (`Retry-After: 60`) for an encode that failed for a reason that isn't the file's (low disk, a run cut short, the file changed while it was read, the encode queue full); from 2.7.0 `code: "share_not_answering"` (`Retry-After: 30`) when the file's looks have not answered within 45 seconds of the request's start (a drive or share that stopped answering, above) |

#### Watch renditions

Capability `renditions`. With `rendition=watch` the answer is a small
copy of the audio file for a watch to download and keep: AAC-LC, mono, 48 kb/s,
44.1 kHz, in MP4 (`.m4a`, the index first), about 430 MB for 20 hours. Its
duration is the source file's, so whole-book positions, chapters and file places
work on it unchanged. The server makes it once with ffmpeg into its data
directory (never into the library) and keeps it in a size-capped cache
([Watch renditions](../media.md#watch-renditions-medianewrenditioncache)).

- **Auth** as the stream's: a session or API key header, `?token=`, or a cast
  token for the file's book; the path is scope-checked as for any stream.
- **Ready:** `200` / `206` with `Content-Type: audio/mp4`, `Accept-Ranges: bytes`,
  Range and `If-Range`, a strong `ETag: "rw1-<key>-<size>"` and (from 2.7.0) no
  `Last-Modified`. The ETag names one encode, so a resumed download (`Range` with
  `If-Range`) never splices bytes of two encodes; `Content-Disposition` only with
  `download=1`. For ETag changes on upgrade, see
  [Remux and watch cache keys](../media.md#remux-and-watch-cache-keys).
- **Not ready:** the request waits up to 45 seconds for the encode, then answers
  `503` code `rendition_pending` with `Retry-After: 15` while the encode goes on in
  the background. A rendition is never a live transcode (a watch couldn't resume
  one). To prepare a whole book ahead, use
  [`POST /renditions`](#post-apiv1librariesidrenditions--get-apiv1librariesidrenditions).
- A rendition download is not listening: it opens no listening session and is not
  counted as a transcode.

### `POST /api/v1/libraries/{id}/renditions` · `GET /api/v1/libraries/{id}/renditions`

*Session or API key* (header only: no `?token=`). Capability `renditions`.
The [watch renditions](#watch-renditions) of a whole book. `POST` queues every
audio file whose rendition is missing and answers `202`. `GET` queues nothing and
answers `200`. A watch asks once, then downloads each file
from [`/stream?rendition=watch`](#get-apiv1librariesidstream) as it turns
`ready`.

| | `POST` | `GET` |
|---|---|---|
| `path` (query) | the book's path (a part or file path names its book, as on [`/item`](#get-apiv1librariesiditem)) | the same |
| kind | body `{"kind": "watch"}` | query `kind=watch` |

```json
{
  "kind": "watch",
  "files": [
    { "path": "Author/Book/01.mp3", "state": "ready", "bytes": 21734912 },
    { "path": "Author/Book/02.mp3", "state": "pending" },
    { "path": "Author/Book/03.mp3", "state": "failed", "retry_after_seconds": 2710 },
    { "path": "Author/Book/04.mp3", "state": "missing" }
  ]
}
```

`files` lists the book's audio files in play order (a single-file book is its
one file), each `path` as `/stream` takes it, with its `state`:

| `state` | Meaning |
|---|---|
| `ready` | the rendition is cached; `bytes` is its size (sent only for `ready`) |
| `pending` | queued or encoding (one encode runs at a time across the server) |
| `failed` | ffmpeg refused the file, its copy came out short or with no audio track, or the encode ran past its 2-hour timeout (the stream answers `422 rendition_failed`), tried again after an hour or once the file changes; `retry_after_seconds` is then the seconds until it is tried again (sent only for a remembered refusal, additive). Also no regular file at that path (gone, a folder: the stream answers `404`; no `retry_after_seconds`) |
| `missing` | not cached and not queued: always on a `GET` for a file never asked for; on a `POST` when the server's encode queue is full (at most 256 files wait or run across the server), so ask again later |

| Status | Meaning |
|---|---|
| `200` / `202` | the answer above |
| `400` | `invalid request` (a `POST` body that isn't JSON or has an unknown key); `code: "bad_rendition"` for a kind other than `watch` (a missing kind included), or a podcast library |
| `401` | no token, or not a session or API key |
| `403` | the path is outside the caller's access |
| `404` | no book at that path; `code: "rendition_unavailable"` when the server has no ffmpeg or no data directory |
| `503` | from 2.7.0, `code: "share_not_answering"` (`Retry-After: 30`): the join or stat of one of the book's files has not answered within 10 seconds (a drive or share that stopped answering). The whole answer is the `503` |

### `GET /api/v1/libraries/{id}/cover`

*Session (media).* A book's cover for a path, first match wins:

1. a **custom cover** an admin uploaded
   ([`PUT /admin/libraries/{id}/cover`](#put-apiv1adminlibrariesidcover--delete-apiv1adminlibrariesidcover)),
   served from the database with `Cache-Control: private, no-cache` and an
   `ETag` (`"cover-<id>"`, derived from when the cover was stored), so a
   replaced cover shows up at once: a client revalidates, and a matching
   `If-None-Match` gets a `304` without the image being read from the
   database. Custom covers carry no `Last-Modified`, so a client that
   revalidates after the custom cover was removed can't get a `304` from an
   older sidecar file and keep showing the removed cover. A custom cover is
   served only while a book is indexed at its path, and a request for a part
   path inside a folder book gets that book's custom cover;
2. an indexed sibling cover file (served with
   `Cache-Control: private, max-age=86400`);
3. [embedded art](../media.md#covers-handlecover) from the book's primary audio
   file (on server version 2.7.0 or later, an `.mka` file's image attachment
   too), with its `Content-Type` sniffed from the image bytes and
   `Cache-Control: private, max-age=86400`.

The path is authorized against the caller's share scope before any of the
three is tried, custom covers included.

| Query param | Type | Required | Notes |
|---|---|---|---|
| `path` | string | yes | |
| `size` | int | no | `96` (from 2.5.1; older servers refuse it, below), `160`, `320` or `640`: a JPEG thumbnail instead of the full art (`cover_sizes` capability; below) |
| `v` | string | no | ignored by the server; clients append the book's `cover_version` as a cache buster |
| `token` | string | no | media-auth fallback: a session token, or a [cast token](#cast-tokens-as-media-auth) for this book |

Response `200`: image bytes with the appropriate `Content-Type`; `404`
(`no cover`) when there is no custom cover, no cover file and no embedded art.

**Thumbnails (`?size=`).** With `size`, the response is a JPEG of the same art
(custom cover, sidecar image or embedded art, in the same order) scaled to fit
within `size` x `size` pixels, never scaled up, from the server's in-memory
thumbnail cache, the one the admin console's
[`POST /admin/covers`](#post-apiv1admincovers) uses. Its longer side is at most
`size` pixels (a 2:3 portrait cover at `320` is 213 x 320). A JPEG already within
`size` may be sent re-encoded at quality 80 when that is smaller (see
[Media](../media.md#thumbnails-for-the-admin-console-post-admincovers)). A source
larger than 40 megapixels, or one that can't be decoded, is a `404` here although
the full-art URL still serves it, so a client falls back to the URL without `size`
on a thumbnail `404`.

`96` is for a table row's small cover. The admin console asks for it through
[`POST /admin/covers`](#post-apiv1admincovers), never this route, which takes it
because the two share their sizes. A server before 2.5.1 answers it `400`, and
`cover_sizes` is true on both, so a client that talks to older servers (the
player) keeps to `160` and up.

- `ETag` is `"thumb-<size>-<rev>-<hash>"`. `rev` names how the server makes
  thumbnails: it changes when a server update makes other bytes of the same art,
  so a client fetches each thumbnail once more after such an update instead of
  keeping, or resuming a range of, the old bytes. `hash` is the art's own
  version: the value the book's [`cover_version`](#get-apiv1librariesidbooks)
  takes from its first thumbnail on. `If-None-Match` is matched like the server's
  other validators (a list, weak tags).
- A matching request gets a `304` without the image being read once the book's
  `cover_color` is recorded for this art. Until then the server still reads the art
  (usually from the thumbnail cache) to record it, and then answers the `304`, so a
  client that only ever revalidates still gets the colour onto the book.
- `Cache-Control` is `private, no-cache` for a custom cover (it can be replaced at
  any moment, so a client revalidates every time) and `private, max-age=86400` for
  a sidecar or embedded cover, as for full art.
- Neither header is sent on a `404`, so "no cover" is never cached.
- Each thumbnail (a cached one too) records on the book what it lacks for this
  art: its [`cover_color`](#get-apiv1librariesidbooks) and, at the first one, its
  art identity, which moves `cover_version`. The write is bounded (250 ms, not tied
  to the request), so a busy database costs only the colour until the next
  thumbnail, never the response.
- Art reads are bounded across all requests (8 at a time, with decodes bounded
  separately), shared with `POST /admin/covers`.
- From 2.7.0 every look at the art (the sidecar's stat, its read, the embedded
  art's read) waits at most 10 seconds (`fileWaitTimeout`) under the mount's
  cap of stuck reads, then answers `503 share_not_answering`. Art the share
  doesn't have is still a `404`, without `Cache-Control`.

A client appends `v=<cover_version>` to every cover URL (with or without `size`)
so a cover replaced since the last fetch is a new URL to its image cache.

| Status | Meaning |
|---|---|
| `400` | `size must be one of [96 160 320 640]` - any other value, including an empty `size=` (an older server ignores `size`, so only send it when `cover_sizes` is true); missing `path` / invalid library id |
| `304` | `If-None-Match` matched (thumbnails, and custom covers) |
| `403` | the path, or the book it resolves to, is outside the caller's share scope |
| `404` | `no cover`: no art at all, no book at the path, or (with `size`) art that cannot be decoded or is over 40 megapixels |
| `500` | `could not load cover` - (with `size`) the art could not be read, or a database failure; not cached, so the next request tries again |
| `503` | from 2.7.0, `code: "share_not_answering"` with `Retry-After: 30`: the art's drive or share has not answered within 10 seconds, or enough reads there are stuck already that this one wasn't tried. Full art and thumbnails alike, and a show's artwork in a podcast library. No `Cache-Control`, so the client asks again |

### Cast tokens as media auth

A Chromecast receiver plays a book from URLs the player hands it, so the player
never hands over its session token: it mints a **cast token** for the book with
[`POST /cast/token`](#post-apiv1casttoken) and builds the receiver's URLs with that
instead. The two routes above accept one as the `?token=` (the middleware
`requireBookMediaAuth`; `auth.ResolveCastRequest`, one token lookup that decides
session, API key or cast) only when **all** of these hold:

- the request carries **no** `Authorization` header (a cast token is never a bearer
  credential, nor accepted beside one);
- the token is live (not revoked or expired, its user enabled, and the session that
  minted it still signed in; see [Cast tokens](../auth-and-security.md#cast-tokens));
- the request's library is the token's, and its `?path=` (cleaned first, so `..`
  can't climb out) is the token's book or a file or folder inside it on a segment
  boundary: a token for `Author/Book` reaches `Author/Book/01.mp3`, never
  `Author/Book 2/01.mp3`;
- the path addresses the token's **own** book in the index (`api.castOwnBook`): a
  folder book's folder can hold other books (`Series` holding `Series/Book 2`), and
  a cast token for `Series` never reaches them; a path the index places in no book is
  refused too.

Any refusal is the same `401` as a bad session token. The handler then checks the
person's **current** share scope as for every request, so a book whose share was
taken away since the mint is a `403`. A cast token is never accepted on any other
route, [`/meta/cover`](#get-apiv1librariesidmetacover) included.

An answer authenticated by a cast token carries
`Cross-Origin-Resource-Policy: cross-origin` in place of the server's usual
`same-site`: the receiver is a web app served from another site (`gstatic.com`)
that loads the files as `<audio>` and `<img>`, which the browser would otherwise
block. A session's or API key's media answer opts out the same way only when
`cors_origins` is set (from 2.4.1; see
[Transport hardening](../auth-and-security.md#transport-hardening)). A cast token authenticates `?transcode=1&t=`
like a session (the player asks for it for codecs a Cast receiver can't play);
each such stream holds one of the transcoder's slots while the receiver reads it,
and it marks the **sending device's** listening session as transcoded (the sender's
own progress saves make the session). The media rate limiter keys a cast token by its
token id like any credential, so it has a bucket of its own.

## Ebooks and the reading place

The reader is gated by capability `ebooks`. A book whose folder holds its EPUB carries an
[`ebook`](#get-apiv1librariesidbooks) field. The player fetches the file from
[`/ebook`](#get-apiv1librariesidebook) and keeps the reader's place in it with
[`/reading-progress`](#get-apiv1librariesidreading-progress). All three routes
address the **book** by its own path (`?path=`, as
[`/item`](#get-apiv1librariesiditem)), never the `.epub`'s path or a track's. All
take *Session* auth from the `Authorization` header only. The scan decides which
file is a book's ebook; see [A book's ebook](../scanner.md#a-books-ebook). The web player's reader is the
document at [`/web/reader.html`](../web-ui.md#the-reader-document-readercsp).

From 2.8.0 a book with no `.epub` of its own can have an EPUB its
[Bridge wrote from the narration](../../bridge/readalong.md#from-the-narration).
Its `ebook` then carries `"source": "transcript"`, and the three routes serve it
like any ebook. A real `.epub` always wins: once the scan finds one, it is the
book's `ebook` and `source` is gone. A player before 2.8.0, and another app that
doesn't list `narration-ebooks`, never sees a narration EPUB (the
[client gate](../auth-and-security.md#the-narration-epub-and-old-players)).
For them the book has no `ebook` and no `readalong`, and these routes and
[`/readalong`](#get-apiv1librariesidreadalong) answer `404` as for a book with
none.

### `GET /api/v1/libraries/{id}/ebook`

*Session* (a session token or an API key). The ebook of the book at `?path=`, as
bytes:

| Query param | Type | Required |
|---|---|---|
| `path` | string | yes: the book's own path (`rel_path`), not a part, a track or the `.epub` |

Response `200` (or `206` for a Range request): the file the scan recorded for the
book, opened afresh and checked to be a regular file inside the library (a link
swapped in since the scan is never followed out), served with `http.ServeContent`:
Range, an `ETag` from its size and mtime, `Last-Modified`. Headers:

| Header | Value |
|---|---|
| `Content-Type` | `application/epub+zip` |
| `Content-Security-Policy` | `sandbox; default-src 'none'` (navigating to the URL runs and loads nothing) |
| `Cache-Control` | `private, no-cache` |
| `X-Content-Type-Options`, `Cross-Origin-Resource-Policy` | the site-wide `nosniff` and `same-site` |

**During a copy.** From 2.8.0, while another `.epub` is
[copied over the book's ebook](#while-an-ebook-is-copied-over), the route sends the EPUB
made from the narration when `/item` names it. Otherwise it answers
`503 share_not_answering` until the copy is complete, so a client never keeps a file that
is cut short. The server notices the copy by the file's size, so a half-copied file of
exactly the stored size is still sent. [`/opds/ebook`](opds.md) does the same.

**No `?token=`.** Unlike [`/cover` and `/stream`](#streaming--media), this route
never reads a token from the URL, and there is no URL token for it of any kind (a
[cast token](#cast-tokens-as-media-auth) is refused either way). The web player
fetches the bytes with its bearer header and hands them to its reader document, and
the apps download them with the header into a local file they post to their reader
in chunks, so nothing ever holds a URL that carries a credential. The bytes are
exempt from the 30 s request timeout (an illustrated EPUB can be tens of megabytes on a slow
link), but the book lookup before them is not: a lookup past it is
`503 request timed out` (`writeCatalogError` on `context.DeadlineExceeded`), as the
timeout middleware answers elsewhere. The
route is limited with the authenticated API, per credential, not by the media
bucket ([rate limiting](index.md#rate-limiting)).

| Status | Meaning |
|---|---|
| `200` / `206` | the EPUB's bytes |
| `400` | missing `path` / invalid library id |
| `401` | no `Authorization` header, or a bad token (a `?token=` alone is a `401`) |
| `403` | the book is outside the caller's share scope |
| `404` | `this book has no ebook`: the book has none (no `.epub`, several, an unreadable one, or only a narration EPUB the client gate hides), the file is gone or no longer a regular file inside the library, the path is inside the book but not its own (a track, the `.epub` in its folder), or the library is a podcast library; `no book at this path` when there is no book there; `not found` for a hidden or `.audiosilo/` path |
| `503` | `share_not_answering` with `Retry-After: 30` for a transient storage fault and, from 2.8.0, while another file is still being copied over the ebook. A lasting refusal or an out-of-root file returns 404. |
| `500` | An unexpected local read error such as running out of open files. |
| `503` | `request timed out`: the book lookup ran past the request timeout |

### `GET /api/v1/libraries/{id}/readalong`

*Session* (a session token or an API key), capability `readalong`. The read-along map of the book at `?path=`: where each sentence of its ebook
is spoken in its audio, as a Bridge wrote it into the book's `.audiosilo/` folder
(the format, `audiosilo-readalong/v1`, is in
[Read-along](../../bridge/readalong.md#the-map-audiosilo-readalongv1)).

| Query param | Type | Required |
|---|---|---|
| `path` | string | yes: the book's own path (`rel_path`), not a part or a track |

A successful `GET` returns the whole map. A `Range` header is ignored: the
answer is `200` with the whole uncompressed map under its identity ETag, even
when the client accepts gzip (or `304` on a matching `If-None-Match`).

| Header | Value |
|---|---|
| `Content-Type` | `application/json; charset=utf-8` |
| `Vary` | `Accept-Encoding` |
| `Content-Encoding` | `gzip` when the request negotiates gzip and compressing the map makes it smaller. Otherwise the header is absent. |
| `ETag` | `"<size hex>-<mtime ns hex>"` for identity. When the request negotiates gzip, the tag has a `-gz` suffix, even if the map is too small to shrink. The server checks `If-None-Match` before compressing. |
| `Cache-Control` | `private, no-cache` (the Bridge may rewrite the map at any moment) |

**Header auth only**, as [`/ebook`](#get-apiv1librariesidebook): `?token=` is
never read, and a map is at most 16 MiB, so it stays under the request timeout.
Every request that sends the map reads the file again: a regular file in a real
`.audiosilo` folder, never through a link, and read once more when the Bridge
renamed a new map in as it was opened. The server checks it against the book
**now**, never trusting the indexed copy for the bytes it sends:

- its head must pass the server's checks;
- its `ebook.sha256` must be the digest of the book's ebook. The server uses the
  stored digest only while the file on disk still has the signature it was
  computed for, and otherwise hashes the file now;
- its `audio.files` must be the book's files.

From 2.8.0, while another `.epub` is
[copied over the book's ebook](#while-an-ebook-is-copied-over) the server checks the map
against the ebook `/item` names meanwhile. The map of the EPUB made from the narration is
still served. Any other map is `409 readalong_stale` with `ebook_changed`.

From 2.7.0 a revalidation of an unchanged map the server has indexed is
checked against the book now (the ebook's digest and the audio files, as above)
without reading the map, and answered `304`. A map that no longer fits the book
is still `409 readalong_stale`, and a share that stops answering during the
check gets the `503` below at once. Anything else gets the full answer
([how the server serves it](../../bridge/readalong.md#on-the-server)).

| Status | Meaning |
|---|---|
| `200` | the map |
| `304` | not modified |
| `400` | missing `path` / invalid library id |
| `401` | no `Authorization` header, or a bad token (a `?token=` alone is a `401`) |
| `403` | the book is outside the caller's share scope |
| `404` | `code: "no_readalong"` (`this book has no read-along`): the book has no map, a map that fails its checks, or no ebook; the path is a part of the book, not its own; or the library is a podcast library. `no book at this path` when there is no book there |
| `409` | `code: "readalong_stale"` with `reason` (`ebook_changed` or `audio_changed`): the map was made for another ebook or other audio; an admin makes it again |
| `500` | `could not load the read-along`: the file is there but can't be read right now (logged) |
| `503` | `request timed out`: the book lookup ran past the request timeout; from 2.7.0 `code: "share_not_answering"` (`Retry-After: 30`) when the map's read or look, or the look at or hashing of the book's ebook, has not answered within 10 seconds or failed with an error a retry may clear (a drive or share that stopped answering) |

### `GET /api/v1/libraries/{id}/reading-progress`

*Session.* The caller's place in the ebook of the book at `?path=` (a part path
reads its book's):

```json
{
  "reading_progress": {
    "library_id": 1,
    "path": "Charles Dickens/A Christmas Carol",
    "cfi": "epubcfi(/6/14!/4/2/1:0)",
    "progression": 0.4213,
    "version": 3,
    "device_id": "web-7f3c9a",
    "device_name": "Pixel 8",
    "updated_at": "2026-10-25T10:00:00.000Z"
  }
}
```

or `{ "reading_progress": null }` when the caller has none for the book. `cfi` is
the place as an EPUB CFI; `progression` the same place as a fraction of the book
(0 to 1); `version` the server's count of applied writes (bumped on every one);
`device_id` the client's id of the device that wrote it and `device_name` that
device's name as the server knows it from the saving token (`""` when unknown).
`updated_at` is the client's time of the save, stored as fixed-width UTC
milliseconds. From 2.8.0 a place a KOReader device pushed through
[KOReader sync](#koreader-sync-kosync) carries `"source": "koreader"`, its
`device_id` is `koreader:` and KOReader's own device id, and its `device_name` is
the e-reader token's name. `source` is omitted for any other place, and an
[`other_place`](#the-conflict-rule-sync-v2) carries it the same way. `400` / `403` as `/ebook`; `404` when there is no book at the path
or the book has no ebook.

The place is separate from listening [progress](#get-apiv1librariesidprogress)
on purpose: neither ever moves the other. It is durable, path-keyed user state
(`reading_progress`, see the [data model](../data-model.md#durable-per-user-state-path-keyed-no-fk-to-books)),
so it survives an index rebuild and moves with the book.

### `PUT /api/v1/libraries/{id}/reading-progress`

*Session.* Saves the caller's place, keyed on the book's own path (a part path
resolves to its book), by Sync v2's conflict rule.

| Body field | Type | Notes |
|---|---|---|
| `cfi` | string | required: starts `epubcfi(`, at most 2048 bytes |
| `progression` | float | required (absent or `null` is a `400`, never read as 0): 0 to 1 |
| `device_id` | string | required, non-empty, at most 200 bytes: this device's id (the conflict rule tells devices apart by it). From 2.8.0 an id starting `koreader:` is refused: those are KOReader sync's |
| `updated_at` | string | required, RFC 3339: when the save was made on the device (send the real time when replaying an offline queue). A time more than five minutes in the future is replaced by server time |
| `base_version` | int | the stored `version` this device last saw (`0`: it has seen none). Absent: the save never diverges (below). Negative is a `400` |
| `device_name` | - | accepted and ignored: the name is always the saving token's |

The body is decoded strictly: any other field is a `400` (an echoed
[`other_place`](#the-conflict-rule-sync-v2) is accepted, since its fields are
these; a whole stored row is not).

Response `200`:

```json
{
  "reading_progress": { "library_id": 1, "path": "…", "cfi": "epubcfi(…)", "progression": 0.6,
                        "version": 5, "device_id": "phone-1", "device_name": "Pixel 8",
                        "updated_at": "…" },
  "other_place": { "cfi": "epubcfi(…)", "progression": 0.31, "device_id": "web-7f3c9a",
                   "device_name": "Kitchen iPad", "updated_at": "…" }
}
```

`reading_progress` is the row stored **after** the save, whichever place won;
`other_place` comes only on a diverged save and is never stored.

#### The conflict rule (Sync v2)

`catalog.ResolvePlace`, one writer transaction with the read of the stored row:

- **No row stored**: the save applies (version 1).
- **Diverged**: a row is stored, `base_version` is sent and is not its `version`,
  and another device (`device_id`) wrote it, or `base_version` is `0` whatever the
  device (a device id outlives the places a client kept: signed out and back in, its
  start must not replace its own place further on). The device saved without seeing
  that row, so the server never moves the place back silently: it keeps the **further**
  place by `progression` (the save applies when it is further, with a bumped
  version; otherwise the stored row stays, and a tie keeps the stored row) and
  answers the place it did not keep as `other_place`. The web player offers it
  ("On Pixel 8 you were at 60%. Jump there?").
- **It saw the stored place**: `base_version` is the row's `version` and another
  device wrote the row. From 2.8.0 the save applies whatever the two `updated_at` say,
  so a device whose clock is slow keeps what it saves. This is how moving back on purpose
  works: once the device has seen the newer row and sends its version, its save applies.
- **Anything else** (a save of the device that wrote the row, or one with no
  `base_version`) is **last-write-wins** exactly as
  [`PUT /progress`](#put-apiv1librariesidprogress). The later `updated_at` wins,
  the version breaking a tie. A stale save is not an error. The stored row comes
  back, with no `other_place`.

The device that wrote the row is ordered by time even when its `base_version` is the
row's version, because a queued save can be sent on a newer version than it was made on.
So an older save of that device that arrives late, or twice, is still stale. A device whose
clock was set back has its own saves refused until the clock passes the row's time.

A save records no listening session (reading isn't listening).

| Status | Meaning |
|---|---|
| `200` | the stored row, and `other_place` on a diverged save |
| `400` | `invalid request` (not JSON, an unknown field), or the reason: `cfi must be an EPUB CFI`, `cfi is too long`, `progression must be from 0 to 1`, `device_id is required`, `device_id is too long`, `device_id is reserved` (from 2.8.0, a `koreader:` id), `base_version must not be negative`, `updated_at must be an RFC3339 time`; plus missing `path` / invalid library id |
| `403` | the book is outside the caller's share scope |
| `404` | no book at the path, or the book has no ebook (a client drops such a queued save: it can never succeed) |

## KOReader sync (kosync)

Capability `kosync`, from 2.8.0. The server answers the "Progress sync" plugin of
[KOReader](https://koreader.rocks) as its custom sync server: KOReader is pointed
at `https://<server>/kosync` (a trailing slash makes no difference) and signs in
with the account's username and an [e-reader token](#e-reader-tokens). A place
KOReader pushes becomes the person's [reading place](#get-apiv1librariesidreading-progress)
in that book, the same row the AudioSilo reader keeps, and a pull hands KOReader
that row as a place it can open. The listening [progress](#get-apiv1librariesidprogress)
is never read or written.

The four routes live outside `/api/v1`, where KOReader looks for them, and answer
in KOReader's own shapes, not the [error envelope](index.md#error-envelope-and-status-conventions):

| Route | Auth | Answer |
|---|---|---|
| `GET /kosync/users/auth` | e-reader token | `200 {"authorized":"OK"}` (KOReader's Login) |
| `POST /kosync/users/create` | *Public* | always `402` (KOReader's Register) |
| `PUT /kosync/syncs/progress` | e-reader token | `200 {"document","timestamp"}` (a push) |
| `GET /kosync/syncs/progress/{document}` | e-reader token | `200` the place, or `200 {}` (a pull) |

Every answer is JSON with `Cache-Control: no-store`. KOReader keys a place on a
**document id**, a partial MD5 of the EPUB file it opened. Only its default
**binary** matching is supported: the filename method sends a hash of the file's
name, which names no book here.

### Authentication {/* #kosync-authentication */}

KOReader sends two headers, and the routes read nothing else (never
`Authorization`, never `?token=`):

| Header | Value |
|---|---|
| `x-auth-user` | the username typed into KOReader. Required, 1 to 200 bytes, and **not checked** against the account: the token alone names it, so a username typed differently never locks anyone out |
| `x-auth-key` | the MD5 of the token's secret as 32 lower-case hex characters (KOReader hashes the password it was given) |

A missing header, an empty or too long username, or a key that isn't 32 lower-case
hex is a `401` before any lookup. The key is then looked up as an e-reader token
only: a session, API key, cast, calendar feed or Bridge token is a `401` here,
whatever its form. An ended token, or one whose account is disabled, is a `401`.

- Every `401` is `{"message":"Unauthorized"}` and carries the
  `X-AudioSilo-Unauthorized` mark. KOReader shows the message and does not keep
  the push.
- A token the server could not check (the database failed) is
  `503 {"message":"Could not check the token, try again."}`.
- Rate limits are the authenticated API's: an address whose bucket is empty is
  refused (`429` in the usual envelope, with `Retry-After`) before the token is
  checked, a failed sign-in charges the address, and a good token spends its own
  credential bucket ([rate limiting](index.md#rate-limiting)).

A request acts as the token's owner, under that person's access as their session
would be (their grants, a kid's own, a household member's rule), checked at
request time. Unlike a player before 2.8.0, it sees a book's
[narration EPUB](#ebooks-and-the-reading-place).

### `GET /kosync/users/auth`

*E-reader token.* `200 {"authorized":"OK"}`: the token is good. KOReader calls it
when the person taps Login.

### `POST /kosync/users/create`

*Public.* No account is made here. The answer is always:

```json
{ "code": 2002, "message": "Registration is disabled. Make an e-reader token in AudioSilo (You > Account > E-readers)." }
```

with status `402`. KOReader shows the message as it is (on this route it reads
the message only for `201` and `402`; any other status shows "Unknown server
error").

### `PUT /kosync/syncs/progress`

*E-reader token.* KOReader's push of its place in a document. The body is at most
16 KiB; fields it doesn't name (KOReader's `metadata`) are ignored.

| Field | Type | Notes |
|---|---|---|
| `document` | string | required: the document id, 32 hex characters (either case) |
| `progress` | string | KOReader's place as an XPointer, such as `/body/DocFragment[21]/body/div/p[12]/text().650`; at most 2048 bytes |
| `percentage` | number | required: 0 to 1 |
| `device` | string | KOReader's device name; at most 200 bytes |
| `device_id` | string | required: KOReader's device id, 1 to 190 bytes |

Response `200`, for **every** push that authenticates and is valid, whether or not
it stored a place:

```json
{ "document": "ae2666c78baed5346c8084413e9ce345", "timestamp": 1797269366 }
```

`timestamp` is the server's time in Unix seconds. KOReader keeps any answer but
`200` and `401` and sends it again for weeks, so a document no book has, or one
outside the caller's access, is a `200` that stores nothing.

| Status | Meaning |
|---|---|
| `200` | the push was taken (stored, or nothing to store) |
| `400` | `{"message": ...}`: `invalid request` (not JSON, or over 16 KiB), `document must be 32 hex characters`, `progress is too long`, `percentage must be from 0 to 1` (missing too), `device_id must be 1 to 190 bytes`, `device is too long` |
| `401` | see [Authentication](#kosync-authentication) |
| `500` | `{"message":"Something went wrong, try again."}`: the push failed on the server (KOReader sends it again) |

**What a push does.** The server finds the document's book ([below](#which-book-a-document-id-names))
and converts the XPointer to an EPUB CFI in that book's ebook: the exact place,
else the start of the spine item it is in, else nothing. With a CFI, it saves the
place through the [conflict rule](#the-conflict-rule-sync-v2) as any reader save:

- `cfi` the converted place, `progression` the push's `percentage`;
- `device_id` `koreader:` and KOReader's `device_id`, `device_name` the token's name;
- `updated_at` the server's time, but always after the stored place's (KOReader
  sends no time);
- `base_version` the reading place's version this token last saw **in this copy of
  the file**, from a pull or from its own push that was stored. A copy that has seen
  none has base `0`, so its first push is a diverged save and the **further** place is
  kept.

So a push made offline on an older place doesn't move the reading place back, and
once KOReader has pulled the newer place, its next push applies.

A push is not saved when it is earlier in the same chapter (spine item) as the stored
place and one of these holds (`behindInChapter`):

- the copy never saw the stored place. For a place the same KOReader device wrote, any
  version it has seen is enough;
- the copy is [from before the ebook was replaced](#an-old-copy-of-the-ebook) and
  another device wrote the stored place.

Without a CFI (an XPointer from another copy of the file, a document
the converter can't follow), the reading place is left alone. The server keeps a push,
as it was sent, only when it stored the reading place. A push that stored nothing (no
CFI, refused, or a further place kept) leaves the token's row as it was: its last kept
push, the version it saw and the copy it is about. A pull hands a push back only
while the reading place is the version the push stored, so a push that stored
nothing is never echoed.

### `GET /kosync/syncs/progress/{document}`

*E-reader token.* KOReader's pull: the person's reading place in the document's
book, as KOReader reads one:

```json
{
  "document": "ae2666c78baed5346c8084413e9ce345",
  "progress": "/body/DocFragment[16]/body/div/p[6]/text().200",
  "percentage": 0.4213,
  "device": "Pixel 8",
  "device_id": "web-7f3c9a",
  "timestamp": 1797269366
}
```

- `document` is the id as the path sent it.
- When the reading place is still a push from this person's KOReader (the same
  KOReader device id and document, and the place is the version that push
  stored), the answer is that push as KOReader sent it: its `progress`,
  `percentage` and `device`, and `device_id` without `koreader:`. KOReader then
  sees its own place, not one converted twice.
- Otherwise `progress` is the place's CFI converted to an XPointer: the exact
  place, else the start of its spine item, else the text at its `progression`
  through the book. `percentage` is the place's `progression`, `device` its
  `device_name` (`"AudioSilo"` when it has none) and `device_id` its device id
  (without `koreader:` for a place KOReader pushed).
- `timestamp` is the place's `updated_at` in Unix seconds. When the place replaced this
  token's last stored push in the same document (pushes refused since then included)
  but a slow clock dated it before that push, `timestamp` is one second after the push. KOReader doesn't go to a place older than its own last page
  turn.

The answer is never a CFI, an empty `progress` or a percentage alone (KOReader
would open the book at its start). When there is nothing it can open, it is
`200 {}`, KOReader's "no progress": no book for the document within the caller's
access, no reading place, a place that converts to nothing (an ebook the
server can't read now), or a place an [old copy](#an-old-copy-of-the-ebook) can't be
given. A `404` would show KOReader's generic error.

After it answers a place, the server records that place's version as the one this
token has seen in this copy. It is that copy's next push's `base_version`.

#### An old copy of the ebook

A book's ebook gets a new document id when it is replaced, or when its Bridge makes the
narration EPUB again. A KOReader that still holds the old file finds the book by the old
id. The server compares the id with the file the book has now, so this applies as soon as
the file changes, before any scan.

- **A pull** answers only that copy's own push, while the reading place is still that
  push. Otherwise it answers `200 {}`. A place worked out in the new file may not exist in
  the old one, and KOReader then opens the book at its start and pushes that.
- **After `{}`** the copy counts as having seen nothing, so its next push has base `0`.
- **A push** is converted against the new file, and then follows the
  [push rules](#put-kosyncsyncsprogress).

The reader gets the new file by deleting the old copy
[with its book settings](/users/listening/koreader#when-a-books-ebook-is-replaced).
KOReader keeps the first document id it saw in those settings, also when the file is
replaced in place.

| Status | Meaning |
|---|---|
| `200` | the place, or `{}` |
| `400` | `{"message":"document must be 32 hex characters"}` |
| `401` | see [Authentication](#kosync-authentication) |
| `500` | `{"message":"Something went wrong, try again."}` |

### Which book a document id names

The scan records the document id of each book's ebook (the real one, else the EPUB
its Bridge made from the narration), and keeps a book's older ids when its ebook is
replaced, so a device holding an older copy still finds the book (see
[KOReader's document ids](../scanner.md#koreaders-document-ids)). An older id
matches only while the book's ebook is still of the same kind: a narration EPUB's
id stops matching once a real ebook replaces it.

Of the books with the id that the caller's access allows, the server takes the one
holding the caller's reading place (the newest place first), then a book whose
current ebook has the id, then the one whose id was seen most recently, then the
lowest library id and path. With none, a push stores nothing and a pull is `{}`.
The id samples parts of the file, so an edit elsewhere in it keeps the id: a place
is always converted against the book's ebook as it is now.

## OPDS catalog

Capability `opds`, from 2.8.0. An OPDS 1.2 catalog of the books with an ebook at
`/opds`, for an e-reader app to browse and download from, authenticated by an
[e-reader token](#e-reader-tokens) as HTTP Basic. Its routes, feeds, paging,
search and downloads have a page of their own: [OPDS catalog](opds.md).

## Listening state

Per-user durable state, addressed by `(library, path)`, the **book** path.
Positions are seconds on the whole-book timeline. Every path-scoped route below
requires `?path=` and authorizes it against the caller's share scope (`400`
missing path, `403` out of scope apply throughout). Cross-book list routes
(`/me/…`) filter to paths the caller can *still* access, so state under a
revoked share isn't returned.

### `GET /api/v1/me/progress`

*Session.* All progress rows for the caller (offline-sync seed). A caller with
none gets `{"progress": []}`, never `null` (from 2.7.0).

```json
{
  "progress": [
    {
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "position": 12043.6,
      "duration": 88347.4,
      "finished": false,
      "playback_speed": 1.25,
      "version": 7,
      "device_id": "pixel-9-sam",
      "updated_at": "2026-07-01T19:42:07.310Z",
      "started_at": "2026-06-20T21:05:12Z",
      "device_name": "Sam's Pixel",
      "cover_version": "3f9a1c07be",
      "other_place": {
        "position": 10240.0,
        "device_id": "watch-sam",
        "device_name": "Apple Watch",
        "updated_at": "2026-07-01T07:33:30.000Z"
      },
      "last_span": {
        "ended_at": "2026-07-01T19:42:05.120Z",
        "to_pos": 12043.6
      }
    }
  ]
}
```

`device_name` and `other_place` come with [listening sync](#post-apiv1melisteningsync)
(capability `listening_sync`), on every progress response (this list, the
single-book read, the `PUT` and `PATCH` answers and the sync answer), each omitted
when there is none. `device_name` is the name of the device that saved the row, as
the server knows it from that device's sign-in (the saving token's name, never a
request body's). `other_place` is a place a **diverged** sync event did not keep
(another device's listening made without seeing this row):
`{position (whole-book seconds), device_id, device_name, updated_at}`, kept on the
row until it is cleared ([the offered place](#how-a-batch-is-applied)). A player offers it ("On Apple Watch you
were at 2:50:40. Jump there?"). A `PUT` stores its token's name as `device_name` and
never sets or clears `other_place`; both are ignored in its body.

`started_at` and `finished_at` (RFC 3339, UTC) are the book's start and finish
dates, on every progress response of a server with the `progress_edit`
capability (this list, the single-book read and the `PUT` echo). Each is
omitted when unknown or none: `started_at` on rows saved before the server
recorded it, `finished_at` while the book is unfinished. How they are stamped is
under [`PUT`](#put-apiv1librariesidprogress); a listener corrects them with
[`PATCH`](#patch-apiv1librariesidprogress). On a sync, a `listen` stamps
`started_at` with its corrected start when none is kept, and a `finish` stamps
`finished_at` with its corrected time (an `unfinish` clears it).

`cover_version` (from 2.7.0) is the book's
[`cover_version`](#get-apiv1librariesidbooks), the same value its book row sends,
so a client can version the row's cover URL without reading the book. It is on
this list only, on a row whose path is an indexed book, and omitted otherwise. The
single-book read, the `PUT` and `PATCH` answers and the sync answer never carry it.
A `PUT` that sends it back is accepted, and the value is ignored.

`last_span` (from 2.7.0) is the listen span that last placed the row, as its
device sent it: `{ended_at, to_pos}`. `ended_at` is the span's end on that
device's own clock, in fixed-width UTC milliseconds. Unlike the row's `updated_at`,
it is never corrected by the batch's [clock shift](#how-a-batch-is-applied).
`to_pos` is the span's end in whole-book seconds on that device's timeline, before
the server remaps a file place onto the book's current file order. A row whose
`position` differs from `to_pos` by more than rounding was moved by the remap.

- A `listen` event whose place a [sync](#post-apiv1melisteningsync) writes sets
  it: one that is `applied`, or `diverged` with the event kept.
- Every other write that places the row drops it: a `PUT`, a `PATCH` or an
  admin's edit, an import, a move, join or re-key of the book, and an Audible
  account's place written through the Bridge's
  [Audible listening route](#post-apiv1bridgeaudibleaccountsaccountlistening),
  which no device clock dated.
- A sync `finish` or `unfinish` hides it, since each gives the row a new version.
- A sync event that does not move the place (`not_applied`, or `diverged` with
  the stored row kept) leaves it as it was.

This list, the single-book read and the sync answer carry it, and omit it when
the row has none. A stale `PUT` answers the stored row unchanged, with its
`last_span` if it has one. The `PATCH` answer,
[`GET /admin/users/{id}/progress`](#get-apiv1adminusersidprogress) and
[`GET /bridge/progress`](#get-apiv1bridgeprogress) never carry it, and the server
ignores a `last_span` in a `PUT` body. Only the watches read it, to tell whether
their own row is newer than the place they keep and whether the remap moved it
([Resume on the Apple Watch](../../frontend/apple-watch.md#playing-and-syncing)).

### `GET /api/v1/libraries/{id}/progress`

*Session.* Progress for one book. Response `200`:
`{ "progress": { … } }`, or `{ "progress": null }` when none exists.

#### The progress path

The three `/libraries/{id}/progress` routes (this read, `PUT` with its listening
session, and `PATCH`) keep a book's progress on **the book's path**
(`api.progressPath` over `catalog.BookPathOfFile`). The `?path=` is scope-checked as
given (out of scope is the usual `403`), then:

- the path of an indexed book, or of one of its **track files**
  (`Author/Book/02.mp3`), is keyed on that book's path, when the caller's scope
  allows the book. A file of a book nested in another book's folder belongs to the
  innermost book (`Series/Book 2/01.m4b` is `Series/Book 2`'s). The row in the
  response carries the book's `path`, so `PUT ?path=Author/Book/02.mp3` answers
  `"path": "Author/Book"`;
- anything else keeps the path as given, as before: a navigation folder, a book the
  index doesn't hold yet (a save never indexes on demand), a book above a grant that
  reaches only its part (the book outside the scope is never read or written), and a
  **disc folder** of a joined book, which keeps its own key (a download of that disc
  saves there, on the disc's own timeline).

A failure of that lookup is a `500` (`could not load progress` / `could not save
progress`), never a save under another key. Rows an older server or client already
wrote under a part path stay where they are (they are not merged into the book's
row), and bookmarks, notes, history, favourites, ratings and the queue keep the path
they are given. [`POST /cast/token`](#post-apiv1casttoken) grants the book's path
too, but by the media routes' rule rather than this one: a disc folder resolves to
its joined book, a book not indexed yet is read on demand, and a book outside the
caller's scope is a `403`.

### `PUT /api/v1/libraries/{id}/progress`

*Session.* Upserts progress with **last-write-wins** reconciliation: the newer
`updated_at` wins; `version` breaks exact-timestamp ties. The comparison and the
write are one database transaction, so an older save can never overwrite a newer
one that landed in between. A stale write is not an error. The response
returns the *effective stored* progress, so clients converge.

| Body field | Type | Notes |
|---|---|---|
| `position` | float | seconds, whole-book timeline |
| `duration` | float | book duration as the client knows it |
| `finished` | bool | |
| `playback_speed` | float | values ≤ 0 are normalized to `1.0` |
| `version` | int | send the last version you saw, or `0`. The server stores at least the stored version + 1. Before 2.8.0 it stored a non-zero `version` as sent |
| `device_id` | string | free-form writer identifier |
| `updated_at` | string | RFC 3339; empty = server time. **This drives the merge** - send the real client-side write time when replaying offline queues |
| `library_id`, `path` | - | accepted but ignored; taken from the URL and `?path=` |

Response `200`: `{ "progress": { … } }` (the winning row), keyed on
[the progress path](#the-progress-path).

Each save is also the heartbeat of the caller's **listening session** on the
book, which the server derives for the admin console (see
[Admin: activity](#admin-activity)). That happens whether or not the save wins
last-write-wins, never changes the response, and a failure to record it is only
logged. The server also stamps the row's start and finish dates (`started_at`
on the first save, `finished_at` when `finished` turns on, cleared when it turns
off), taken from the save's own `updated_at` (server time when it is missing or
implausible). With `progress_edit` they ride on the response; any
`started_at` / `finished_at` in the `PUT` body is **ignored** (the save stamps
them), so a client changes them only through
[`PATCH`](#patch-apiv1librariesidprogress).

On a server with `listening_sync` the `PUT` is otherwise unchanged (last-write-wins,
`finished` included, its listening session at server time), so a shipped player
behaves as before. Three things are added:

- The save is logged as a `put` event in
  [the listening-event log](#post-apiv1melisteningsync), in the same transaction.
  Its id is `put-<16 hex>`, and its status `applied` or `not_applied` `older`.
- The row stores the saving token's name as `device_name`.
- A save that changes `finished` records when it did (`finish_changed_at`: the
  save's `updated_at`, never past the server's clock), so an older sync `finish`
  or `unfinish` can't undo it.

The server stores a save's `updated_at` as fixed-width UTC milliseconds
(`2026-10-25T07:33:30.000Z`) whatever RFC 3339 form was sent, an offset
included, and the response echoes it in that form.

A `device_name` or `other_place` in the body (a client echoing a row back) is
accepted and ignored. A `device_id` starting `audible:` (an Audible account's row
echoed back) is saved as none, so the place still reaches Audible through
[`GET /bridge/progress`](#get-apiv1bridgeprogress). A player that syncs listening
sends no `PUT` for its listening.

### `PATCH /api/v1/libraries/{id}/progress`

*Session.* Capability `progress_edit`. The caller's own edit of their progress
on a book (`?path=` required, a track file's path editing its book's row: see
[the progress path](#the-progress-path)): mark it finished or **unfinished**, move the
position, or set or clear the start and finish dates. The same rules as an
admin's [edit of someone's progress](#patch-apiv1adminlibrariesidprogress)
(`catalog.EditProgress`), applied with the caller's own access. Any subset of:

| Body field | Type | Notes |
|---|---|---|
| `finished` | bool | `true` moves the position to the end and stamps the finish now (unless `finished_at` is given); `false` (mark unfinished) clears the finish date and keeps the position (unless `position` is given) |
| `position` | float | seconds; between `0` and the book's duration |
| `started_at` | string \| null | RFC 3339 or `YYYY-MM-DD` (the start of that day, server time); `null` clears it |
| `finished_at` | string \| null | RFC 3339 or `YYYY-MM-DD` (the **end** of that day, server time, or now if that is sooner); `null` clears it; needs the book to be (or become) finished |

A field left out stays as it is. With no progress on the book yet, an indexed
book in the caller's scope gets a new row, its start stamped now. An edit that
sets nothing (`{}`) writes nothing. It answers the current row, or `404
book_not_found` when there is none; it never starts the book.

An exact (RFC 3339) date may be at most 5 minutes ahead of the server's clock, for
a client clock running a little fast. A day-only date keeps a day of slack, since
the client's today can be the server's tomorrow.

The write is stamped with the server's time and a higher `version`. The time is to
the sub-second, so a device save made just before the edit can't outrank it. Under
last-write-wins the edit beats what a device saved before it, while a device that
has the book loaded overrides it on its next save. It is not playback, so it
records no [listening session](#admin-activity). On a server with `listening_sync`
it also clears the row's `other_place`. When it names `finished` at all (even one
that doesn't flip the row), it records the time (now) as the finish change, so an
older sync `finish` or `unfinish` can't undo it.

Response `200`: `{ "progress": { … } }`, the player's progress object, with its
dates and the `device_name` of the device that saved the place, as the player's
progress reads carry it. An older server omits `device_name`.

| Status | Meaning |
|---|---|
| `400` | `path is required`; `invalid request` (a malformed body, an unknown key or an unparseable date); `those dates or that position don't fit this book` (no code) - a negative position or one past the book's end, an exact date more than 5 minutes ahead of server time (a day-only date more than 24 hours ahead), a finish before the start, or a finish date on a book that isn't (and isn't becoming) finished |
| `403` | `no access to this path` - outside the caller's current access, **even when a progress row already exists there** (unlike the admin edit, a listener can't tidy progress on a book they can no longer open) |
| `404` | `code: "book_not_found"` (`no progress or book at this path`) - no progress at that path and no indexed book there, or an empty edit on a book with no progress |

### `POST /api/v1/me/listening/sync`

*Session or API key* (cast, calendar feed and Bridge tokens are `401`; kids and
demo accounts may sync). Capability `listening_sync`. In **Sync v2** a player
posts what it listened to as **events**, each with its own id. The server derives
the book's progress, the [listening sessions](#admin-activity) and the
[history](#get-apiv1librariesidhistory) from them. Each event is resolved on its
own and answered with a status, so one batch can carry a day of offline listening
across several books. A player uses it only while `GET /server` says
`listening_sync: true`. Otherwise it keeps `PUT .../progress` and
`POST .../history`, which stay unchanged for shipped apps.

```json
{
  "device_id": "lq3x9-ab12cd34",
  "sent_at": "2026-10-25T07:41:03.120Z",
  "events": [
    {
      "id": "8c1e0f6a-4b1d-4f5e-9a7c-2d3e4f5a6b7c",
      "kind": "listen",
      "library_id": 3,
      "path": "Author/Book",
      "from_pos": 14400.0,
      "to_pos": 16800.0,
      "from_file": "Author/Book/04.mp3",
      "from_file_pos": 812.4,
      "to_file": "Author/Book/05.mp3",
      "to_file_pos": 1203.9,
      "duration": 61200.0,
      "playback_speed": 1.2,
      "started_at": "2026-10-25T07:00:12.000Z",
      "ended_at": "2026-10-25T07:33:30.000Z",
      "start": "resume",
      "base_version": 41
    },
    {
      "id": "9d20c1b7-0a2e-4c8d-b1f3-5e6a7b8c9d0e",
      "kind": "finish",
      "library_id": 3,
      "path": "Author/Book",
      "at": "2026-10-25T07:33:30.000Z",
      "base_version": 41
    }
  ]
}
```

| Body field | Type | Notes |
|---|---|---|
| `device_id` | string | required, 1-200 bytes: the device's own id (the player's `getDeviceId()`), the same one its progress rows carry. One starting `audible:` is refused: it is the [Audible listening route](#post-apiv1bridgeaudibleaccountsaccountlistening)'s alone |
| `sent_at` | string | RFC 3339: the device's clock at **this** send attempt (set per attempt, never when the batch was built) |
| `clock_offset` | float | seconds, server minus device, as a relay that measured it would send (at most `1e9` either way) |
| `events` | array | 0-500 events; `[]` (or none) is a valid clock probe, answered with `server_time` |

Send exactly one of `sent_at` and `clock_offset`. Unknown top-level fields are
refused.

**Events.** Every event has `id` (1-64 characters of `[A-Za-z0-9_-]`, the device's
own, so a resend is recognised: the player's are UUIDs), `kind`, `library_id`
(> 0), `path` (the book's path, or one of its files or parts: the event is keyed on
[the progress path](#the-progress-path), as `PUT` does) and an optional
`base_version` (>= 0: the progress `version` the device had acknowledged when it
made the event; left out, the event resolves by last-write-wins).

| `kind` | Fields | Notes |
|---|---|---|
| `listen` | `from_pos`, `to_pos` (required numbers), `started_at`, `ended_at`, `start`; optional `from_file` + `from_file_pos`, `to_file` + `to_file_pos`, `duration`, `playback_speed` | a span of playing: whole-book seconds on the device's timeline (finite, >= 0), RFC 3339 times with `ended_at >= started_at` at most 24 h apart. `start` is why the span began: `resume` (the loaded or resumed place), `continue` (carrying on after a cut), `moved_back` or `jump` (a deliberate move: a seek, a chapter, a bookmark, Undo, an offer's Jump), `restart` (starting again from 0), `stay` (an offer's Stay, only to a server with `listening_stay`: see [A Stay](#a-stay); an older server rejects it as `invalid`). Each end may also carry its audio file (rel path) and the seconds into it (both of a pair or neither, seconds >= 0). `duration` is the device's length of the book (0 or absent: no fingerprint); `playback_speed` is in (0, 4] (0 or absent = 1) |
| `finish`, `unfinish` | `at` (RFC 3339) | marking the book finished or not finished; no positions, and `base_version` is ignored |

Response `200`:

```json
{
  "server_time": "2026-10-25T07:41:03.480Z",
  "results": [
    {
      "id": "8c1e0f6a-4b1d-4f5e-9a7c-2d3e4f5a6b7c",
      "status": "diverged",
      "kept": "stored",
      "other_place": {
        "position": 16800.0,
        "device_id": "lq3x9-ab12cd34",
        "device_name": "Apple Watch",
        "updated_at": "2026-10-25T07:33:30.000Z"
      }
    },
    { "id": "9d20c1b7-0a2e-4c8d-b1f3-5e6a7b8c9d0e", "status": "applied" }
  ],
  "progress": [ { "library_id": 3, "path": "Author/Book", "position": 61200.0, "finished": true, "version": 43, "...": "..." } ]
}
```

`results` holds one entry per request event, in request order. `progress` holds the
progress row (the object of [`GET .../progress`](#get-apiv1librariesidprogress),
with `device_name`, `other_place` and `last_span`) of every book a non-rejected event touched,
read after the batch; `[]` when there is none. `server_time` is the server's clock,
fixed-width UTC milliseconds.

| `status` | Meaning |
|---|---|
| `applied` | the place moved to the event's end, or a finish/unfinish set the state |
| `duplicate` | the id is already stored for this user, or an earlier copy in the same batch passed the checks: nothing was done again (a copy that was `rejected` doesn't count, so the next copy is checked on its own) |
| `diverged` | the event was made without seeing the stored row (below); `kept` is `event` or `stored`, and `other_place` is the place **not** kept |
| `not_applied` | stored, but the place didn't move; `reason` is `older` (an older write under last-write-wins, or a finish/unfinish not newer than the row's last finish-state change), `resume_behind` (a `resume`/`continue` span behind the stored place, below; `other_place` is the event's place) or `behind` (a `finish` made at or before another device's [Stay](#a-stay) that holds the row; on the Bridge's [Audible listening route](#post-apiv1bridgeaudibleaccountsaccountlistening) also a furthest-only place behind the stored one) |
| `rejected` | not stored and changed nothing; `reason` is `invalid` (a field check failed, the event couldn't be decoded, or its path cleans to nothing or is over 4096 bytes, checked before its library is looked up), `unknown_kind`, `too_old` (it ended more than 90 days ago, after the clock correction), `duration_mismatch` (the device's `duration` is too far from the indexed book's, or a listen's file places don't match its whole-book seconds: the Fingerprint rule [below](#how-a-batch-is-applied)), `no_access` (the path is outside the caller's access, a library they hold no grant on, or a podcast library their client doesn't see: what `PUT` answers with a `403`) or `not_found` (an unknown library to an admin, or a hidden path); on the [Audible listening route](#post-apiv1bridgeaudibleaccountsaccountlistening) also `not_synced` (not a synced title's book), and `duration_mismatch` there means Audible's length disagrees |

Every status but `rejected` is final for the sender: the event is stored and a
resend is a `duplicate`. Every stored `listen` counts for sessions and history,
even when its place didn't move (listening that happened always counts).

| Status | Meaning |
|---|---|
| `400` | `invalid request` (not JSON, an unknown top-level field); `device_id is required`; `device_id is too long`; `device_id is reserved` (one starting `audible:`); `send sent_at or clock_offset` (neither, both, an unparseable `sent_at`, or a `clock_offset` beyond `1e9` either way); `code: "too_many_events"` (more than 500 events) |
| `401` | no token, or one that isn't a session or an API key |
| `413` | `code: "too_large"`: the body is over 1 MiB (an older server answers `400`); send fewer events per batch (the player halves its batch) |
| `500` | `could not sync listening`: nothing of the batch is stored, so a retry applies it once |

A bad **event** never fails the batch: each event is decoded on its own and
strictly (an unknown field inside it, a wrong type, or a `listen` without a number
for `from_pos` or `to_pos` is that event's `rejected` `invalid`), so one malformed
event can't block the rest of a device's backlog.

#### How a batch is applied

The handler checks the envelope, then resolves each distinct `(library_id, path)`
once, as `PUT` does (the scope check, then the progress path, then the indexed book's
length and its files' offsets in their current order), all before the write.
`catalog.SyncListening` then runs the whole batch in **one** writer transaction (none
when nothing is left to apply: an empty batch, or every event rejected or a
repeat of an earlier copy in the same batch; a replay of ids already stored still
opens one):

- **The clock.** The batch's shift is `received - sent_at` (or `clock_offset`), added
  to every time in it, so a device whose clock is hours out still lands its
  listening at the true time. A corrected time past the server's now is pulled back
  to now, both ends of a span by the same amount, so its length stays.
- **Order.** Events apply in corrected-time order (`ended_at`, or `at`; ties by
  request position) and are answered in request order.
- **Fingerprint.** Only when the sent path is the indexed book itself (not a file or
  a part) and both lengths are known. The allowance is 10 s, or 0.125 s per file
  if that is more. Lengths further apart than that are another edition
  (`duration_mismatch`). The allowance grows with the number of files because a download
  keeps the lengths its files had, and a newer FFmpeg can read each
  [unchanged MP3](../scanner.md#mp3-lengths) a little shorter.
  - When the lengths are more than 10 s apart, a listen's file places are checked too.
    Each end whose file is one of the book's files is placed as under File places below,
    and that place must be within the same allowance of the whole-book seconds sent for
    that end. If either end is further off, that file name is taken to hold other audio
    now, and the listen is a `duration_mismatch`. For a file the server holds at length
    0, the check uses the file's offset plus the seconds sent, before the clamp.
  - A path with no indexed book applies path-keyed with no check, as a `PUT` does.
- **File places.** An end whose file is one of the book's files is placed at that
  file's offset in the **current** order plus the seconds in it (clamped to the
  file's length); otherwise the sent whole-book seconds are used. Each end on its
  own. So a span played on a download that still has an older file order lands in
  the same file. The stored event keeps the placed values. A file the server holds
  at length 0 (its probe could not size it) ends where the next file starts, or for
  the last file at the book's length when known; a place in such a file at the very
  start of the book, or in a book of no known length, is kept as sent. Such a place is
  never a finish, and the span's listening counts the seconds it moved in that file.
- **A listen's place** resolves against the stored row by
  [the conflict rule](#the-conflict-rule-sync-v2) (`catalog.ResolvePlace`, with
  whole-book seconds as the progression and the span's corrected end as its time).
  The result is `applied`, `not_applied` `older`, or `diverged` (the further place
  kept).
  - **Having seen the row.** A span whose `base_version` is the version of a row another
    device wrote applies whatever the clocks say (from 2.8.0), when it can have seen that
    row (`sawRow`). It can when it ended no earlier than the row's `updated_at`, or no
    earlier than 2 s before the server received the row's place (`writtenAt`). Otherwise
    the span is ordered by time, as one sent with no base. Players close a span that a
    killed app or tab left open on the version acknowledged since, so the version alone
    proves nothing.
  - Within one batch, a `base_version` of `0` on a book the batch already wrote
    resolves on that version, so a device's first spans in one post don't diverge
    from each other.
  - **The backstop.** A `resume` or `continue` span ending more than 60 s before an
    unfinished stored place is `not_applied` `resume_behind`. So a device that
    started playing before it had the stored place (a cold start) never pulls the
    book back. A deliberate move (`moved_back`, `jump`, `restart`, `stay`) skips
    the backstop.
  - A span that diverged from a place its device had seen (`base_version` > 0,
    another device's row since) is real listening elsewhere. It is resolved
    instead: the further place is kept and the span's is offered.
  - A listen writes the position, the length (when known), the speed, the device,
    its `device_name`, `updated_at` and `version + 1`. It never touches `finished`.
  - `updated_at` is the corrected end, or the row's own when that is later. An
    apply, a diverged one included, never moves the row's time back, so an older
    app's `PUT` dated in between can't win last-write-wins against it. The
    device's later spans compare with the end of its own last span, in this batch
    or a later one (see the next item).
- **The span chain across posts** (migration `0062`). The row keeps the end of the
  span its place came from (`span_at`) at its version. While no other writer has
  touched the row, the same device's next span in a **later** post compares with
  that end, less 2 seconds. So a backlog split across posts (a `413` halving, a
  long outbox) isn't answered `older`, and nor is a move posted just after a span
  that its own post's clock shift dates up to 2 s before that span's end. A span
  applied inside those 2 s leaves the chain's end where it was, so the overlap
  never adds up across spans. Across posts, a span with no base (`base_version` `0`)
  joins the chain only when it starts within 60 s after the chain's end or within
  5 s of its place. Otherwise it is judged on its own, and may diverge. **Send a
  `base_version` on every span.** Any other writer (a `PUT`, an edit, an import, a
  move or join) ends the chain.
- **The offered place.** On `diverged`, the place not kept is stored on the row as
  [`other_place`](#get-apiv1meprogress), so a device that never saw this answer
  (the phone, after the watch synced) can still offer it. It is not stored when it
  is the kept row's own device or within 30 s of the kept place.
  - A device that sends a `base_version` at or after the version the offer was
    recorded at, and applies, clears it, because it had seen it. A Stay that wins,
    a `finish`, an edit and a move or join clear it too.
  - A newer diverged event replaces it only when it records an offer of its own,
    by the same two conditions. Otherwise the offer stays.
  - A `resume_behind` span that carries on (within 5 s) from its own device's
    offered place moves the offer to where it got to.
- **`finish` and `unfinish`** apply only when newer than the row's last
  finish-state change, whoever made it: a `PUT`, an edit, an import or an earlier
  sync event. Otherwise they are `not_applied` `older`. When they apply, both bump
  the version.
  - A `finish` made without seeing the row's last explicit write (its
    `base_version` below the row's `edit_version`, or none) is compared at its
    corrected time minus the batch's `sent_at` shift, 0 to 30 s. The shift is
    the request's time on the way plus clock skew, so a finish sent just before
    an Undo on another device, and landing after it, is `older` and doesn't
    finish the book again. The server never dates a finish back past the same
    token's own applied finish or unfinish, nor one after a finish-state change
    in the same batch, and never dates back an `unfinish`.
  - A `finish` made at or before the Stay that holds the row is `not_applied`
    `behind`: the Stay is the listener's later choice, so an offline finish
    arriving after it doesn't end the hold. The Stay's own device's finish is
    exempt, because its events arrive in the order it made them.
  - `finish` marks the book finished (`finished_at` its date to the second, kept
    when already finished). It moves the place to the end when the length is known
    and drops the offered place.
  - `unfinish` clears the finish and keeps the place (as `PATCH` does), and takes a
    finished row for its own device.
  - A later listen never unfinishes a book. A device that never saw the finish
    keeps playing without undoing it.
- **Sessions.** A stored listen is folded into the token's session on the book at
  its corrected times (`recordSpan`, the rules in
  [the data model](../data-model.md#listening-sessions-how-they-are-derived)).
  A `finish` (applied, `older` or `behind`) marks the token's session on the book
  finished when its last span ended within 10 minutes before the finish; it opens
  none. A span that arrives after the token's applied finish closes its session
  finished when it ended at most 10 minutes before the finish or up to 30 s after
  it, so a very short book whose player posted the finish before its only span
  still has a finished session. Each finish marks one session. `unfinish` records
  nothing.
- **History.** A listen with at least 1 s listened extends the newest history row
  on the book when that row ended up to 60 s before the listen began (2 s of
  overlap allowed) and within 5 s of where it starts. Otherwise it adds a row. So a
  run of 15 s or 60 s spans is one row, and offline listening reaches history at
  the time it happened. A syncing player
  posts no `POST .../history`.

**The event log.** Stored events (migration `0061`, `listening_events`) are kept 120
days (`catalog.PruneListeningEvents`, at startup and daily), while an event older
than 90 days is refused, so a replay of a pruned id with a clock shift up to 30 days
different still can't apply twice. The legacy `PUT` is logged there as a `put`
event. See [the data model](../data-model.md#durable-per-user-state-path-keyed-no-fk-to-books).

#### A Stay

*Capability `listening_stay`, migration `0080`.* A listener who answers another
device's offer with Stay has made an explicit choice, so its place applies even
when the other device kept writing after the offer appeared. The client sends it
as a `listen` with `start: "stay"` and `base_version` set to the version it
acknowledged on answering, as a zero-length span sent at once (`from_pos` and
`to_pos` both its place). A client that is playing then carries on with a `jump`
span from there. A server without the flag rejects `stay` as `invalid`, so a client
sends `jump` there. `resolveListen` in `catalog/listening_sync.go` decides; the
reader's [conflict rule](#the-conflict-rule-sync-v2) is unchanged.

**When a Stay wins** (`staysWin`). It applies when all of these hold:

- its `base_version` as sent is above 0 and at most the row's version;
- the row is not finished;
- no other device's Stay holds the row at a version above that base;
- no explicit write that isn't listening came after that base
  (`progress.edit_version`: a `PATCH`, own or admin, an import's apply or undo, a
  move or join, a sync `finish`, or an `unfinish` of a finished row). A `PUT` is an
  old app's listening, not an edit, so a `PUT` since the offer does not stop a Stay.
  Only its time counts;
- no import's undo deleted the row since that base. An undo that deletes the row
  it made logs a `reset` event at the row's version (a server-only kind, never a
  client's), and a Stay that ended at or before the reset, or whose base is at
  most that version, is a plain `jump`. A row written again after the undo (a
  sync, a `PUT`, a `PATCH` or an import) starts at least one version above the
  reset, so a base acknowledged before the undo never names the new row;
- one of these holds for the time:
  - its base is the version of a row another device wrote, and the Stay can have
    [seen that row](#how-a-batch-is-applied) (from 2.8.0). Nothing was written since, so a
    row dated later only says that a clock is wrong;
  - the row's `updated_at` is no more than 2 minutes (`staySlack`) after the Stay's
    corrected end. Listening that went on longer after it, or a Stay made offline long
    ago, is not beaten. The rule reads `updated_at`, never `span_at`, because an old
    place applied over newer listening keeps the later `updated_at`. When the Stay's base
    is the version of its own device's row, the 2 minutes count from when the server
    received that device's last span.

A Stay that wins is `applied`: the row takes its place and its device, the offered
place is cleared, and `progress.stay_version` is set to the version it writes.
Otherwise the span resolves as a `jump`.

**The hold** (`heldByStay`). While `stay_version` is set, another device's span on
a base below it, or with none, never moves the place. It comes back `diverged`
`kept: "stored"` (a cold-start `resume` or `continue` more than 60 s behind is
`not_applied` `resume_behind`, as before), and its place is offered (`other_place`)
when it is more than 30 s from the kept one. A device whose base is at or above
`stay_version` saw the Stay and resolves as before, and its own `stay` then holds
the row for it.

- The Stay's own device writing again keeps the hold.
- Everything else clears it: another device's applied span (an Audible
  furthest-only place too, which keeps its own rule), a `PUT`, a `PATCH`, an
  import's apply or undo, a move or join, a `finish`, or an `unfinish` of a
  finished row. An `unfinish` of a row that isn't finished changes nothing and
  keeps the hold.
- The hold has no time limit, so past `staySlack` the outcome follows arrival
  order. The other device's later spans that reach the server before the Stay beat
  it, and those that arrive after it are held. A Stay is tapped online right after
  the offer, so it normally arrives first.

A Stay replayed is `duplicate`, never applied twice.

### `GET /api/v1/libraries/{id}/bookmarks` · `POST /api/v1/libraries/{id}/bookmarks`

*Session.* List / add bookmarks for a book (`?path=` on both). GET lists them
by position.

GET response: `{ "bookmarks": [ … ] }` (objects as below; `[]` when there are
none, never `null`).

POST body: `{ "position": 4211.5, "note": "great line", "label": "quote" }`
(`note` and `label` optional). Response `201`: the created bookmark **unwrapped**:

```json
{
  "id": 12,
  "library_id": 1,
  "path": "Brandon Sanderson/Mistborn/The Final Empire",
  "position": 4211.5,
  "note": "great line",
  "label": "quote",
  "created_at": "2026-06-30T21:04:11.000Z"
}
```

With capability `bookmark_client_id`, the POST also accepts `client_id`, a hyphenated UUID chosen
by the client. Omit it on older servers. A new bookmark returns 201. Replaying its ID for the same
user and book returns 200 with the original stored row, including any edits. Reusing it for a
different book returns 409 `client_id_conflict`. A malformed ID returns 400 `invalid_request`.
Null and the empty string mean no ID. Bookmark responses include the ID when set. Deleting the
bookmark frees it for reuse.

`label` (capability `annotations`) is a client-defined **machine key**, never
display text: `""` (none) or a lowercase key matching `^[a-z][a-z0-9_]{0,31}$`
(`catalog.checkBookmark`). The server checks only that shape, never a set of
known keys (the player's are in [Labels](../../frontend/annotations.md#labels)). A
server with `annotations` emits `label` on every bookmark (`""` when none); an
older one never does, and refuses a POST that carries it.

`note` is at most 2,000 characters (Unicode code points, `catalog.MaxBookmarkNote`).
`position` must be a number, `0` or more (it isn't checked against the book's
duration). `created_at` is server time in a fixed-width UTC millisecond form
(`2026-06-30T21:04:11.000Z`), the form the across-books lists order by as text.

| Status | Meaning |
|---|---|
| `400` | `path is required`; `invalid request` (a malformed body or an unknown key); `invalid position` (negative, or not a number, such as `"12"`); `invalid label` (not `""` or a machine key: `Quote`, `fell-asleep`, more than 32 characters); `note too long` (over 2,000 characters) |
| `403` | `no access to this path` |

### `DELETE /api/v1/bookmarks/{id}`

*Session.* Deletes one of the **caller's own** bookmarks by id (another user's
id is a silent no-op). Response: `204 No Content` (idempotent, no 404).

### `PATCH /api/v1/bookmarks/{id}`

*Session.* Capability `annotations`. The owner's edit of one of their bookmarks
(`catalog.EditBookmark`). Any subset of:

| Body field | Type | Notes |
|---|---|---|
| `note` | string | replaces the note; `""` clears it; at most 2,000 characters |
| `label` | string | replaces the label; `""` clears it; a machine key as on [POST](#get-apiv1librariesidbookmarks--post-apiv1librariesidbookmarks) |

A field left out (or sent as `null`) stays as it is; the position can't be
edited. The read, the checks and the write are one writer transaction, and only
the fields sent are checked, so a label-only edit works on a bookmark whose note
an older server let grow past 2,000 characters.

Response `200`: the whole updated bookmark, unwrapped, the same object as POST
answers.

| Status | Meaning |
|---|---|
| `400` | `invalid bookmark id` (not a number); `invalid request` (a malformed body or an unknown key, such as `position`); `nothing to change` (neither field given, or no body); `invalid label`; `note too long` |
| `404` | `bookmark not found` - an unknown id, another user's, or one whose book is outside the caller's **current** access (a since-revoked share): never `403`, so the answer doesn't confirm that someone else's bookmark exists. The row is kept, and is editable again if access comes back |

### `GET /api/v1/libraries/{id}/notes` · `POST /api/v1/libraries/{id}/notes`

*Session.* List / add free-form notes for a book (`?path=` on both). GET lists
them by position.

POST body: `{ "position": 0, "body": "re-read ch. 12 for the foreshadowing" }`
(`position` optional, `0` when left out; a number, `0` or more). Response `201` -
the created note unwrapped:

```json
{
  "id": 5,
  "library_id": 1,
  "path": "Brandon Sanderson/Mistborn/The Final Empire",
  "position": 0,
  "body": "re-read ch. 12 for the foreshadowing",
  "created_at": "2026-06-28T10:00:00.000Z",
  "updated_at": "2026-06-28T10:00:00.000Z"
}
```

GET response: `{ "notes": [ … ] }` (same object shape; `[]` when there are
none). `created_at` and `updated_at` are server time in the same fixed-width UTC
millisecond form as a bookmark's.

`body` is at most 10,000 characters (Unicode code points, `catalog.MaxNoteBody`):
over that is `400 body too long`, here and on
[`PATCH`](#patch-apiv1notesid). A negative position, or one that isn't a number,
is `400 invalid position`, also on both.

### `DELETE /api/v1/notes/{id}`

*Session.* Deletes one of the caller's own notes. `204 No Content`.

### `PATCH /api/v1/notes/{id}`

*Session.* Capability `annotations`. The owner's edit of one of their notes
(`catalog.EditNote`). Any subset of:

| Body field | Type | Notes |
|---|---|---|
| `body` | string | replaces the text; at most 10,000 characters |
| `position` | float | seconds on the whole-book timeline; must be `0` or more (it isn't checked against the book's duration) |

A field left out (or sent as `null`) stays as it is, and only the fields sent are
checked. Every edit stamps `updated_at` with server time; `created_at` never
changes. One writer transaction, as for bookmarks.

Response `200`: the whole updated note, unwrapped, the same object as POST
answers.

| Status | Meaning |
|---|---|
| `400` | `invalid note id` (not a number); `invalid request` (a malformed body or an unknown key); `invalid position` (negative, or not a number, such as `"12"`); `nothing to change` (neither field given, or no body); `body too long` |
| `404` | `note not found` - an unknown id, another user's, or one whose book is outside the caller's current access (never `403`, as for bookmarks) |

### `GET /api/v1/me/bookmarks`

*Session.* Capability `annotations`. The caller's bookmarks across every book
they can still open, newest first (`catalog.ListMyBookmarks`), a page at a time.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `limit` | int | `100` | absent or ≤ 0 is 100; over 500 is 500 (an older server: over 500 falls back to 100) |
| `cursor` | string | - | the previous page's `next_cursor`, passed back verbatim |

```json
{
  "bookmarks": [
    {
      "id": 12,
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "position": 4211.5,
      "note": "great line",
      "label": "quote",
      "created_at": "2026-06-30T21:04:11.000Z",
      "book": { "id": 412, "title": "The Final Empire", "author": "Brandon Sanderson", "…": "…" }
    }
  ],
  "next_cursor": "MjAyNi0wNi0zMFQyMTowNDoxMS4wMDBaADEy"
}
```

Rules shared with [`/me/notes`](#get-apiv1menotes) and
[`/me/history`](#get-apiv1mehistory):

- **Order** is newest first by the row's timestamp (`created_at` here and for
  notes, `ended_at` for history), then by `id`, newest first, to break ties.
- **Paging is keyset**, on that `(timestamp, id)` pair, as for
  [book lists](index.md#pagination): `next_cursor` is present only when more
  rows follow, it is opaque, and a cursor that doesn't decode is
  `400 invalid cursor`. Ties in the timestamp neither repeat nor skip a row.
- **Only what the caller can open now.** A row whose path is outside the
  caller's **current** access (a share since taken away) is kept in the
  database but left out. The filter is in the query, so a page is always full
  of rows the caller can see.
- **`book`** is the book in the [list shape](#get-apiv1librariesidbooks) (no
  `description`), present while the path is indexed; a client renders a row
  without it by its path leaf. A page's books are read in one batch.
- An empty list is `[]`, never `null`.

### `GET /api/v1/me/notes`

*Session.* Capability `annotations`. The caller's notes across books, newest
`created_at` first (`catalog.ListMyNotes`); `limit`, `cursor` and the rules as
[`/me/bookmarks`](#get-apiv1mebookmarks).

```json
{
  "notes": [
    {
      "id": 5,
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "position": 0,
      "body": "re-read ch. 12 for the foreshadowing",
      "created_at": "2026-06-28T10:00:00.000Z",
      "updated_at": "2026-06-28T10:00:00.000Z",
      "book": { "id": 412, "title": "The Final Empire", "author": "Brandon Sanderson", "…": "…" }
    }
  ]
}
```

### `GET /api/v1/me/history`

*Session.* The caller's listening spans across all books, newest `ended_at`
first (`catalog.ListAllHistory`). Spans an
[imported](#admin-listening-imports) history wrote (one per imported session)
are included, in the same shape.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `limit` | int | `100` | absent or ≤ 0 is 100; over 500 is 500 (an older server: over 500 falls back to 100) |
| `cursor` | string | - | `annotations` servers: the previous page's `next_cursor` |

```json
{
  "history": [
    {
      "id": 88,
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "from_pos": 11250.0,
      "to_pos": 12043.6,
      "started_at": "2026-07-01T19:20:00.000Z",
      "ended_at": "2026-07-01T19:42:07.000Z",
      "book": { "id": 412, "title": "The Final Empire", "…": "…" }
    }
  ],
  "next_cursor": "MjAyNi0wNy0wMVQxOTo0MjowNy4wMDBaADg4"
}
```

Every server has this route, without the capability. Without `cursor` it answers
the first page. A server with `annotations` adds each row's `book` and
`next_cursor`, and pages on `cursor` by the [`/me/bookmarks`](#get-apiv1mebookmarks)
rules; one without ignores `cursor`, sends neither, and always returns its one page.

### `GET /api/v1/libraries/{id}/history`

*Session.* History for one book (`?path=` required; `limit` as above), newest
`ended_at` first, ties by `id` newest first. Response: `{ "history": [ … ] }`
(`[]` when there is none).

### `POST /api/v1/libraries/{id}/history`

*Session.* Records a listening span (`?path=` required).

| Body field | Type | Required | Notes |
|---|---|---|---|
| `from_pos` | float | no | span start position (seconds); not validated - defaults to `0` if omitted |
| `to_pos` | float | no | span end position; not validated - defaults to `0` if omitted |
| `started_at` | string | no | RFC 3339 (any offset, any fraction) |
| `ended_at` | string | no | RFC 3339 |

Both times are stored, and returned, in the fixed-width UTC millisecond form
(`2026-07-01T19:42:07.000Z`), so the lists can order them as text. A span is
never refused for its times: when only one of them parses, both take it (a
zero-length span); when neither does (or both are left out), both are the
server's time now.

Response: `201 Created`, empty body.

A player on a server with [`listening_sync`](#post-apiv1melisteningsync) posts no
spans here: the server writes history from its synced listening instead.

### `GET /api/v1/me/favourites`

*Session.* The caller's favourites across all accessible libraries, newest
first, enriched from the index where a book exists at the path (`[]`, never
`null`, for none, from 2.7.0):

```json
{
  "favourites": [
    {
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "is_book": true,
      "title": "The Final Empire",
      "author": "Brandon Sanderson",
      "series": "Mistborn",
      "series_index": 1,
      "duration": 88347.4,
      "cover_version": "3f9a1c07be",
      "created_at": "2026-06-25T18:30:00Z"
    }
  ]
}
```

A favourite may also be a plain navigation folder. Then `is_book` is `false`
and the book fields are empty (render it by its path leaf). A book at a range
position also carries `series_index_end`, as on a [book](#get-apiv1librariesidbooks).
From 2.7.0 a book's favourite carries the book's
[`cover_version`](#get-apiv1librariesidbooks), the same value its book row sends.
It is omitted when `is_book` is `false` or the book has none.

### `POST /api/v1/libraries/{id}/favourites` · `DELETE /api/v1/libraries/{id}/favourites`

*Session.* Heart or un-heart a path (`?path=` required on both; one favourite
per user, library and path). Both are idempotent. `POST` answers `201 Created`
(empty body), and `DELETE` answers `204 No Content`.

From 2.5.0 a `POST` on a book no scan has reached yet (a pending folder) also
indexes it on demand (`indexFavourite`). So it shows on
[`/me/favourites`](#get-apiv1mefavourites), which reads the index, without being
opened first. It is best-effort. The read runs detached from the request, which
waits for it up to 5 s (`favouriteIndexWait`). The favourite is saved either way,
and a path that is no book (an author's folder) stays a bare favourite. Podcast
libraries are never indexed this way.

## Up next, collections and ratings

*Session* (a session token or an API key). The listener's own lists, gated by
capability: `queue` for up next, `collections` for collections and the share
picker, `ratings` for ratings. Rules shared by every route in this section:

- **A reference is a book path.** List entries are addressed as
  `{ "library_id": 1, "path": "…" }`: the book's own `rel_path` (cleaned like
  every path). Entries are stored by path with no link to the index, like
  progress and favourites, so they survive a rescan and follow a moved book.
- **`book`** on an entry is the book in the [list shape](#get-apiv1librariesidbooks)
  (no `description`), present while the path is indexed. A client renders an
  entry without it by its path leaf.
- **Lists show only what the caller can open now.** An entry whose path is
  outside the caller's **current** access (a share since taken away) is kept in
  the database but left out of every response and every count, as favourites
  are. It reappears if access comes back.
- **Adding one book resolves it.** A single add (`POST`) and a rating `PUT`
  accept any path inside a book, like [`/item`](#get-apiv1librariesiditem): a
  part of a folder book or a disc folder resolves to the whole book, a book not
  yet indexed is indexed on demand, and the book's own path is what is stored.
  Ownership (for a collection) and the body are checked first, so a stranger, a
  viewer or a bad request never triggers indexing. A `library_id` of 0 or less
  is `400 invalid library id`; a library or path outside the caller's access is
  `403 no access to this path` (an admin naming a library that doesn't exist
  gets `404`); a path that isn't a book is `404` (`book not found` on a list
  add, `no book at this path` on a rating).
- **Replacing a whole list doesn't.** A `PUT` of a whole list must name its
  list: `items` (or `user_ids` for shares). A missing or `null` key is `400`
  (`items is required`, `user_ids is required`), because a whole replace deletes
  every row not listed. Only an explicit `[]` clears the list. A whole-list body
  may be up to 4 MiB (other bodies keep the default limit).
  - It indexes nothing. Each entry must be a book already indexed at exactly that
    path and inside the caller's current access. Any other entry is **skipped**,
    not an error. The response is the stored result, so a client reconciles with
    what it gets back. Duplicates collapse (the first wins).
  - It is a whole replace. Every stored row not in the list is deleted,
    **including** rows the caller can't currently see, with one exception.
  - **The exception.** A caller that the
    [podcast client gate](../auth-and-security.md#podcast-visibility) hides
    podcasts from (a 2.1.x or older player) keeps the stored podcast episodes it
    could see if it passed the gate. Each stays just after the listed entry it
    followed. When the new order would shuffle them, all go after the new list in
    their stored order. They count toward the list's cap, and the oldest of them go
    when the list and they together exceed it. So an old device reordering Up next
    can't drop a newer player's episodes.
  - Episodes hidden for another reason (a revoked share, an unfollowed private
    show) are deleted as before. A replace from a podcast-seeing client deletes
    every unlisted row.
- **Removing one entry is never scoped.** `DELETE …?library_id=&path=` removes
  only the caller's own row, so it needs no access check and a revoked path can
  still be cleaned up. It matches the path exactly (a part path is not resolved
  to its book, so pass the entry's stored `path`), as does a rating `DELETE`. It
  is idempotent (`204` whether or not the entry existed);
  `400` `invalid library id` or `path is required` when either is missing.
- **Another user's id is a `404`.** Every route addressed by an id answers `404`
  for an id that isn't the caller's, never `403`, so the answer doesn't confirm
  that another user's collection exists.
- **Positions are the list as the caller sees it.** A single add's `position` is
  a 0-based index in the visible, scope-filtered order the `GET` returns: the
  book lands just before the visible entry now at that index, and hidden rows in
  front of that entry stay in front. Absent, or at least the number of other
  visible entries, puts it just after the last visible entry. Negative is
  `400 invalid position`. Hidden rows never move. For a book already listed,
  `position` is where it ends up (visible `[A, B]` plus `{A, "position": 1}` gives
  `[B, A]`); without `position` it stays put.
- **Caps count visible entries.** A new book on a list whose visible entries
  already number its cap (500 for up next, 1,000 for a collection) is `409`
  (`queue_full`, `collection_full`). When only hidden rows push the stored total
  over the cap, the oldest hidden rows (by `added_at`) are deleted to make room,
  for good: if access comes back, only the survivors reappear. A move never
  evicts. A whole-list `PUT` is different: it replaces everything, hidden rows
  included, and more entries than the cap in its body (before duplicates
  collapse) is `400 too many items`.
- **Timestamps** on these rows (`added_at`, `created_at`, `updated_at`), and the
  goal's `updated_at`, are fixed-width UTC with milliseconds, such as
  `2026-10-01T09:01:00.000Z`.
- **No demo or rate-limit special cases**, except the two sharing routes below,
  which refuse demo accounts.

### `GET /api/v1/me/queue`

*Session.* Capability `queue`. The caller's up next, in order.

```json
{
  "queue": [
    {
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Well of Ascension",
      "added_at": "2026-10-04T19:45:02.000Z",
      "book": { "id": 413, "library_id": 1, "rel_path": "Brandon Sanderson/Mistborn/The Well of Ascension", "title": "The Well of Ascension", "…": "…" }
    }
  ]
}
```

### `PUT /api/v1/me/queue`

*Session.* Replaces the caller's whole up next with this order.

```json
{ "items": [ { "library_id": 1, "path": "Brandon Sanderson/Mistborn/The Well of Ascension" } ] }
```

Entries follow the [replace rules](#up-next-collections-and-ratings): duplicates
collapse, entries that aren't an indexed book in the caller's access are
skipped. Every stored row not in the list is deleted, **including** rows the
caller can't currently see, except the podcast episodes a gated (pre-2.2.0)
player keeps (see the [replace rules](#up-next-collections-and-ratings)).
Response `200`: the queue, as `GET`.

| Status | Meaning |
|---|---|
| `400` | `invalid request` (a malformed body); `items is required` (missing or `null`); `too many items` - more than 500 entries in the body, counted **before** duplicates collapse |

### `POST /api/v1/me/queue`

*Session.* Adds one book.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `library_id` | int | yes | |
| `path` | string | yes | any path in the book; the book's own path is stored |
| `position` | int | no | 0-based, in the queue **as the caller sees it**; absent or past the end = after the last visible entry |

A book already queued **moves** to `position` when one is given, and otherwise
stays where it is (so adding twice is harmless). See
[positions and caps](#up-next-collections-and-ratings) for hidden rows. Response
`200`: the whole queue, as `GET`.

| Status | Meaning |
|---|---|
| `400` | `invalid request` (a malformed body or a missing path); `invalid library id`; `invalid position` (negative) |
| `403` | `no access to this path` |
| `404` | `book not found` - no book at that path |
| `409` | `code: "queue_full"` (`the queue holds at most 500 books`) - the caller already sees 500 books in it |

### `DELETE /api/v1/me/queue`

*Session.* Removes one book (`?library_id=&path=`). `204 No Content`,
idempotent, with no access check. A `path` over 4096 bytes is `400 path is too long`.

### `GET /api/v1/me/collections`

*Session.* Capability `collections`. The collections the caller owns, then the
ones shared with them, each group most recently updated first.

```json
{
  "collections": [
    {
      "id": 7,
      "name": "Long drives",
      "description": "Big books for the summer trip",
      "owner": { "id": 4, "username": "sam" },
      "owned": true,
      "shared_with": [ { "id": 6, "username": "alex" } ],
      "item_count": 12,
      "preview": [ { "id": 412, "library_id": 1, "rel_path": "Brandon Sanderson/Mistborn/The Final Empire", "title": "The Final Empire", "…": "…" } ],
      "created_at": "2026-09-30T18:02:11.000Z",
      "updated_at": "2026-10-04T20:15:40.000Z"
    }
  ]
}
```

- `owned` - the caller owns it. Otherwise it was **shared with** the caller,
  read-only, and `owner` names who did.
- `shared_with` - who the owner shares it with (`[]` when nobody). Sent to the
  owner only, never to a viewer.
- `item_count` - the items **the caller** can open now; a viewer never learns
  how many of the owner's items are out of their reach.
- `preview` - the first (up to) four of those items that are indexed, as list
  books, for a cover mosaic.
- `updated_at` moves on a rename, a new description, and any change to the
  items. Sharing doesn't move it.
- `shared_with` is read only for the owner: a viewer's response never reads the
  share list at all.

Collections are **shared read-only**: only the owner renames, describes, edits
the items or the shares; a viewer can read the collection and leave it. A viewer
sees only the items their **own** current access allows, never the owner's.

### `POST /api/v1/me/collections`

*Session.* Creates a collection owned by the caller.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | trimmed; 1 to 100 characters (Unicode characters, not bytes); invalid UTF-8 or any control character is refused |
| `description` | string | no | trimmed; up to 1,000 characters; invalid UTF-8 or a control character other than a line break (`\n`, `\r`) or tab is refused |

Response `201`: `{ "collection": { … } }`.

| Status | Meaning |
|---|---|
| `400` | `invalid request` (a malformed body); `the name must be 1 to 100 characters, with no control characters`; `the description must be at most 1000 characters, with no control characters but line breaks and tabs` |
| `409` | `code: "collections_full"` - the caller already owns 100 collections |

### `GET /api/v1/me/collections/{id}`

*Session.* One collection and its items, in order, filtered by the **caller's**
current access.

```json
{
  "collection": { "id": 7, "name": "Long drives", "owned": true, "…": "…" },
  "items": [
    {
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "added_at": "2026-09-30T18:03:00.000Z",
      "book": { "id": 412, "title": "The Final Empire", "…": "…" }
    }
  ]
}
```

`404` `collection not found` when the caller neither owns it nor has it shared
with them; `400 invalid collection id` for an id that isn't a number.

### `PATCH /api/v1/me/collections/{id}`

*Session.* Renames or re-describes a collection (owner only): any subset of
`name` and `description`, with the rules of `POST` (a body with neither changes
nothing). Who may change it is settled before the fields are checked: a stranger
gets `404` and a viewer `403 not_owner` whatever the name or description. Response
`200`: `{ "collection": { … } }`.

| Status | Meaning |
|---|---|
| `400` | a malformed body, or a name or description outside the rules of `POST` |
| `403` | `code: "not_owner"` (`only the collection's owner can change it`) - the collection is shared with the caller, who can't change it |
| `404` | not the caller's collection and not shared with them |

### `DELETE /api/v1/me/collections/{id}`

*Session.* For the owner, deletes the collection with its items and shares. For
a viewer, **leaves** it: only their own share is removed, and the owner's
collection is untouched. `204 No Content`; `404` for anyone else.

### `PUT /api/v1/me/collections/{id}/items`

*Session.* Replaces the collection's items with this order (owner only), body
`{ "items": [ { "library_id": 1, "path": "…" } ] }`, by the
[replace rules](#up-next-collections-and-ratings) of up next (a whole replace:
rows the owner can't currently see are deleted too, except the podcast episodes
a gated, pre-2.2.0 player keeps). Response `200`: the
collection and its items, as `GET /me/collections/{id}`. Ownership is checked
before the size and the entries, so a stranger gets `404` (and a viewer `403`)
rather than `too many items`; only a malformed body or a missing `items` is
refused before it.

| Status | Meaning |
|---|---|
| `400` | `invalid request` (a malformed body); `items is required`; `too many items` - more than 1,000 |
| `403` | `code: "not_owner"` |
| `404` | not the caller's collection and not shared with them |

### `POST /api/v1/me/collections/{id}/items`

*Session.* Adds one book (owner only), with the body and semantics of
[`POST /me/queue`](#post-apiv1mequeue): `library_id`, `path` and an optional
`position`; a book already in it moves to `position` when one is given.
Response `200`: the collection and its items, as `GET /me/collections/{id}`.
Ownership is checked first, before the body: a stranger gets `404` and a viewer
`403 not_owner` before any `400`, and neither triggers indexing. `position` is in
the collection as the owner sees it, with the queue's
[position and cap rules](#up-next-collections-and-ratings).

| Status | Meaning |
|---|---|
| `400` | `invalid request` (a malformed body or a missing path); `invalid library id`; `invalid position` |
| `403` | `code: "not_owner"`; or `no access to this path` |
| `404` | `collection not found` - not the caller's collection and not shared with them; or `book not found` |
| `409` | `code: "collection_full"` (`a collection holds at most 1000 books`) - the owner already sees 1,000 books in it |

### `DELETE /api/v1/me/collections/{id}/items`

*Session.* Removes one book (`?library_id=&path=`, owner only). `204 No
Content`, idempotent, with no access check on the path (one over 4096 bytes is
`400 path is too long`). `403`
`code: "not_owner"` for a viewer, `404` for anyone else.

### `PUT /api/v1/me/collections/{id}/shares`

*Session.* Replaces who the collection is shared with (owner only), body
`{ "user_ids": [6, 9] }` (`[]` stops sharing it; a missing or `null` key is
`400 user_ids is required`). Each id must be an existing, enabled, non-demo
account other than the owner, or someone it is already shared with. A viewer
disabled since stays valid, so the `shared_with` the owner was shown can be sent
back. A new disabled, demo or unknown id rejects the whole request.

A kid (a [household member](#household-members) with `member_kind: "kid"`) is a
valid id only for their own owner. From anyone else it is `unknown user`, whatever
the collection held before, so the answer never says who is a kid. A kid caller
can't share at all. After the demo check and the body, ownership is settled before
the ids are checked.

Response `200`: `{ "collection": { … } }`, its `shared_with` updated
(`updated_at` doesn't move).

| Status | Meaning |
|---|---|
| `400` | `invalid request` (a malformed body); `user_ids is required`; `unknown user`; `a collection can be shared with at most 50 users` (distinct ids) |
| `403` | `code: "demo_account"` - the caller is a demo account (checked first, so even for a collection that isn't theirs); `code: "kid_account"` - the caller is a kid; or `code: "not_owner"` |
| `404` | not the caller's collection and not shared with them |

A viewer sees the owner's username and the items **they** can open; nothing of
the owner's access is shared with them, except with the owner's own
[household member](#household-members) on `access: "collections"`, whose access is
the books of the collections their owner shares with them.

### `GET /api/v1/me/share-targets`

*Session.* Capability `collections`. Who the caller can share a collection
with: every enabled, non-demo account other than the caller, by username. A kid
household member is listed only to their own owner.

```json
{ "users": [ { "id": 6, "username": "alex" }, { "id": 9, "username": "robin" } ] }
```

This is the one place a non-admin can list every other account's username (a
shared collection also shows its owner, and
[`GET /household/listening`](#get-apiv1householdlistening) the other people who
share). A demo
account gets `403` `code: "demo_account"`, so a public demo can't
list the server's usernames.

### `GET /api/v1/libraries/{id}/rating`

*Session.* Capability `ratings`. The caller's rating of a book (`?path=`, the
exact path as given, scope-checked like progress but never moved to a book's path
as [progress is](#the-progress-path): use the book's own `rel_path`).

```json
{
  "rating": {
    "library_id": 1,
    "path": "Brandon Sanderson/Mistborn/The Final Empire",
    "rating": 5,
    "note": "The heist that becomes a revolution.",
    "created_at": "2026-10-02T21:14:00.000Z",
    "updated_at": "2026-10-03T08:01:37.000Z"
  }
}
```

`{ "rating": null }` when the caller hasn't rated it. `400` missing path; `403`
out of scope.

### `PUT /api/v1/libraries/{id}/rating`

*Session.* Rates a book (`?path=`, any path in it: it resolves to the book and
is stored on the book's own path, by the
[add rules](#up-next-collections-and-ratings)).

| Body field | Type | Required | Notes |
|---|---|---|---|
| `rating` | int | yes | a JSON integer from `1` to `5` (`4.5` and `"4"` are refused) |
| `note` | string | no | a short private note; trimmed; up to 500 characters after trimming |

The `PUT` **replaces the whole rating**: leaving `note` out clears a note saved
before. One rating per book per user; rating again moves `updated_at`. The body
is checked before the book is resolved, so a bad body never triggers indexing.
Response `200`: `{ "rating": { … } }`, `note` `""` when there is none.

| Status | Meaning |
|---|---|
| `400` | missing path; `invalid request` (a malformed body); `rating must be a whole number from 1 to 5` (also when absent or `null`); `the note is longer than 500 characters` |
| `403` | `no access to this path` |
| `404` | `no book at this path` |

### `DELETE /api/v1/libraries/{id}/rating`

*Session.* Removes the caller's rating of a book (`?path=`, exact, scoped like
`GET`). `204 No Content`, idempotent.

### `GET /api/v1/me/ratings`

*Session.* Capability `ratings`. Every rating the caller has made that they can
still open, most recently updated first, each with its `book` when indexed.

```json
{
  "ratings": [
    {
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "rating": 5,
      "note": "The heist that becomes a revolution.",
      "created_at": "2026-10-02T21:14:00.000Z",
      "updated_at": "2026-10-03T08:01:37.000Z",
      "book": { "id": 412, "title": "The Final Empire", "…": "…" }
    }
  ]
}
```

## Your listening

*Session.* Capability `user_stats`. The caller's own listening, the player-side
counterpart of the admin's [Activity](#range-listening-activity), computed from
the same listening sessions and daily roll-ups but only ever **the caller's**.

`range` is as on the admin routes: `7d`, `30d`, `90d`, `1y` (365 days) ending
now, a calendar year such as `2025`, or `year` (the current calendar year in
server time); empty means `30d`, and anything else is `400`
`code: "invalid_range"`. Days, hours and weekdays are in the **server's** time
zone, as on the admin Activity page.

### `GET /api/v1/me/stats`

*Session.* The caller's listening over a period.

```json
{
  "stats": {
    "range": "30d",
    "from": "2026-09-04T19:42:08Z",
    "to": "2026-10-04T19:42:08Z",
    "timezone": "BST",
    "utc_offset": 60,
    "totals":   { "listened": 102380.5, "sessions": 61, "books": 5, "finished": 2 },
    "previous": { "listened": 88012.0, "sessions": 54, "books": 4, "finished": 1 },
    "estimated": 0,
    "days": [ { "date": "2026-09-04", "listened": 3021.3 } ],
    "hour_weekday": [ [0, 0, "… 24 values …"], "… 7 rows, Monday first …" ],
    "top_books": [ { "library_id": 1, "path": "Brandon Sanderson/Mistborn/The Final Empire",
                     "title": "The Final Empire", "author": "Brandon Sanderson", "listened": 38211.0 } ],
    "top_authors":   [ { "name": "Brandon Sanderson", "listened": 61022.4, "books": 3 } ],
    "top_narrators": [ { "name": "Michael Kramer", "listened": 61022.4, "books": 3 } ],
    "top_series":    [ { "name": "Mistborn", "listened": 52011.9, "books": 2 } ],
    "finished_books": [ { "library_id": 1, "path": "Brandon Sanderson/Mistborn/The Final Empire",
                          "title": "The Final Empire", "author": "Brandon Sanderson",
                          "finished_at": "2026-09-28T22:40:12Z" } ],
    "playback": [ { "transcoded": false, "codec": "aac", "listened": 102380.5, "sessions": 61 } ],
    "clients":  [ { "app": "AudioSilo", "version": "1.4.2", "platform": "ios", "devices": 2 } ]
  }
}
```

The fields mean what they mean in the admin's
[`activity`](#range-listening-activity), for the caller alone:

- `totals` - the caller's figures for the period:
  - `listened` (wall-clock seconds) and `sessions`;
  - `finished`: books finished in the period, by the caller's own finish dates.
    It counts **all** of them, including books they can no longer open. It is a
    count with no paths, so `totals.finished` can exceed `finished_books`' length;
  - `books`: books listened to **or** finished in it. A book marked finished with
    no listening recorded still counts, so `finished` is never more than `books`.

  `previous` is the same for the period of equal length just before. `estimated`
  is how many of `totals.listened`'s seconds are estimates.
- `days` - every day of the period, oldest first, zero days included;
  `hour_weekday` - 7 rows (0 = Monday) of 24 hours, raw sessions only.
- `top_books`, `top_authors`, `top_narrators`, `top_series` - up to 10 each, by
  listened time. `top_series` is only here; the admin `activity` has none.
- `finished_books` - the books the caller finished in the period,
  newest first, up to 100.
- `playback` and `clients` - the caller's listening by codec and transcoding,
  and the caller's devices that listened, by app build. `clients` is never split
  by API key. A key that named no app counts in the `app: ""` row, and no row has
  the `api_key` field the admin
  [Activity page](#range-listening-activity) adds.

**Only the caller, and only what they can open now.** Nothing about other
people is computed or sent: no `listeners`, `by_user`, `top_users`, funnel,
drop-offs, storage, coverage, growth, peak concurrency, inactive users or any
username. The top lists and `finished_books` pass through the caller's
**current** access: a book they can no longer open is dropped from `top_books`
and `finished_books`, and authors, narrators and series are ranked from the
books they can still open, so a path, title or author from a share since taken
away never comes back. `totals`, `days` and `hour_weekday` are the caller's own
time and counts, and include everything.

`400` `code: "invalid_range"` (`range must be 7d, 30d, 90d, 1y or a year`).

### `GET /api/v1/me/listening`

*Session.* The caller's listening per day over a period, without the rest of
the stats: the same `days` as `/me/stats`, for a year calendar or streaks
(which the client works out from `days`).

```json
{
  "range": "2026",
  "from": "2025-12-31T23:00:00Z",
  "to": "2026-10-04T19:42:08Z",
  "timezone": "BST",
  "utc_offset": 60,
  "days": [ { "date": "2026-01-01", "listened": 3120.4 } ]
}
```

As [`GET /admin/listening`](#get-apiv1adminlistening) with `user_id` set to the
caller, without `by_user`. `400` `code: "invalid_range"`.

### `GET /api/v1/me/goal` · `PUT /api/v1/me/goal` · `DELETE /api/v1/me/goal`

*Session.* The caller's listening goal: a number of books to finish each
calendar year, one per account, kept on the server so every device shows the
same goal.

`GET` answers:

```json
{
  "goal": { "books_per_year": 24, "updated_at": "2026-01-02T09:00:00.000Z" },
  "year": "2026",
  "finished": 17
}
```

`goal` is `null` when none is set. `year` is the server's current calendar year
and `finished` the books the caller has finished in it (server time, counted
like `totals.finished`: every finish, including books they can no longer
open), there whether or not a goal is set.

`PUT` sets the goal, body `{ "books_per_year": 24 }`, and answers `200` as
`GET`: `400` `books_per_year must be a whole number from 1 to 1000`, or
`invalid request` for a malformed body or an unknown field. `DELETE` clears it:
`204 No Content`, idempotent.

## Upcoming releases

*Session.* Capability `upcoming` (2.6.0). What is coming and what is missing in the
series the caller holds: preorders, recent releases and missing volumes, worked out
from the community metadata by a background job (`internal/upcoming.Runner`), so a
request reads only what the job stored and never asks the metadata service itself.
No Bridge is needed.

The player (2.6.0) shows it as Home's Coming up in your series, an Upcoming page and the
You hub's Upcoming section, merged across the listener's servers one row per work
([Upcoming releases](../../frontend/state-and-data.md#upcoming-releases)), and dates the
series page's ghost volumes from `release_date` on [`/meta`](#get-apiv1librariesidmeta).

**The job.** It runs about an hour after the server starts, then once a day (give
or take an hour), and a light pass once a burst of new or edited books settles (it
looks up the new books' works and reads only community series it has never read). A
run:

1. gives each owned book with an ASIN or ISBN its community work id (the metadata
   cache's answer, else a lookup under the service's own budget), and looks again
   after 30 days (at most 500 of those month-old re-checks a run; a new or
   changed book is always looked up);
2. gives each local series (library and folded series name) the community series it
   is (one or more), from its books' works' series named like it (the `/meta` rails' naming rule,
   then give or take a leading article or a trailing "Series"), looked up again
   after 30 days or when the series gains books. A work held in several
   libraries has its series looked up once a run;
3. asks the metadata service's watch feed, 50 series a request, which series have
   news;
4. reads `series/{id}` for a series it has never read, one with news, or one read
   over a week ago; a `404` marks the series gone, dropped a week later;
5. classifies each local series against the community series (below) and replaces
   its items. From 2.7.0 a series whose items come out as stored, and whose
   community series were all classified before, is not written again, so a
   run that finds nothing new writes no items.

A failed read keeps what earlier runs stored (a series is replaced only by a read
that worked), and a failed run is tried again an hour later, up to three times.
With metadata off or the switch off, the job makes no call at all, and switching it
off stops a run in flight. In [mirror mode](../configuration.md#mirror-mode-metadatamode-mirror)
the local copy answers every read. The job's status (last run, last success, last
error, next run, series and item counts) is the read-only `metadata.upcoming_status`
on [`GET /admin/settings`](#get-apiv1adminsettings). An admin can
[request a full check](#post-apiv1adminupcomingcheck) at any time while the job is on.

**What counts.** For each local series, a member of the community series the series
doesn't hold is:

- `preorder` when its first release is still ahead (at the precision the date
  states: `2026-11` is ahead for all of October);
- `released` when it came out within the window (`upcoming.window_days`, 90 days by
  default);
- `missing` when it is below the highest volume the series holds (an interior gap),
  or the single next volume after that highest one when it is out and is no preorder
  or recent release already.

A book whose community work is known holds that work's entry (a range: every entry
inside it), whatever its own series number says. A book whose work isn't known holds
the entry at its own series number. From 2.7.0, a book with no known work, no console
match and no series number of its own goes by its title (the title fallback,
`upcoming.titleMatch`). It goes by [the position its title states](#a-titles-number)
only when the title names no member. A title names a member like this:

- **Keys.** A title's key is its letters and digits, lower case (`match.SeriesKey`).
  Its rest (`meta.ReadSeriesTitle`) is the key after three cuts:
  1. the longest series name that begins it: the community series' name or the book's
     own series name, each with and without a leading "The". It counts only as whole
     words, except in a script written without spaces;
  2. a trailing "Book N", or one with only the series' name after it;
  3. one of the same series names at the end, when something stays. It counts only as
     whole words after another word, whatever joins them (" - ", ": ", ", ", a space).

  A combining mark is part of its word, so a decomposed (NFD) title reads as its NFC
  spelling. So "Hard Luck - Diary of a Wimpy Kid, Book 8" has the rest `hardluck` and
  Book 8, while "Wing" in "Redwing" or a name mid-title ("Hard Luck: Diary of a Wimpy
  Kid Extras") is never cut. "Book" must be a word of its own: "(Book 8)", ", Book #8."
  and "Book Eight" carry 8, "Notebook 2" none.
- **Exact** when the two keys are equal.
- **Loose** when the rests are equal and not empty, and the two titles carry no
  different Book numbers. Two titles that are only the series' name and the same number
  match loosely too ("The Primal Hunter: Book Two"). A book whose title carries Book N
  names only a member at position N or with no position, never a range. A bare number is
  never dropped, so "Primal Hunter 15" never names "Primal Hunter 16".
- **One work per book.** The first member the title names exactly, in any of
  the local series' community series in their order, else the first it names
  loosely. That work is held in every series that lists it.
- **A cleared number.** A book whose number an admin cleared can still name a member by
  a name of its own or by the member's whole title. The series' name and a number alone
  name none.
- **A title that states a position** names a member in this order:
  1. the member of that whole title, "Book N" included, wherever it sits
     (`meta.WholeTitleWork`). "The Lion Mistress: Book 3" is number 7 of The Eburosi
     Chronicles, since the 3 is its trilogy's. Of several works of that title, it is
     the one at the stated number, else the title names none;
  2. a member at the stated number;
  3. an unnumbered member, when no series has one at that number.

So "Diary of a Wimpy Kid: Hard Luck (Book 8)" and "Hard Luck - Diary of a Wimpy
Kid, Book 8" hold "Hard Luck" at 8, and
"Azarinth Healer: A LitRPG Adventure (Book 5)" never holds the member at 1 of
that title. The player's series page places a book the server didn't place by
the same title match
([Upcoming releases](../../frontend/state-and-data.md#upcoming-releases)).

A box set counts as held when every volume inside it is. Only whole-number positions
(and ranges starting on one) can be `missing`: a novella at 2.5 is never a gap, though it
is a preorder or a release like any other member.

#### A title's number

From 2.8.0, a book with no series number of its own, in one series only, takes the
whole "Book N" its title states as its position there (`meta.BookPosition`,
`meta.TitlePosition` in `internal/meta/seriestitle.go`). A book's own number always
wins. A number an admin cleared stays cleared, so the title then gives none
([`series_unnumbered`](#get-apiv1librariesidbooks)). Upcoming, `/meta`'s
[`local`](#owned-entries-local), [`/next`](#get-apiv1librariesidnext) and the `positions`
of [`/series`](#get-apiv1librariesidseries) with `memberships=1` go by this position.
The stored `series_index` doesn't change.

N is up to three digits, or `one` to `twenty` in English. "Diary of a Wimpy Kid, Book
8", "Hard Luck (Book Eight)" and "Hard Luck (Book 8) - Diary of a Wimpy Kid" all state
8. A wrong position would hide a release the listener lacks, so an unclear title states
none:

- The "Book N" must end the title, or have only the series' name after it, and be one
  whole number. "Book 2.5", "Book 1 & 2" and "Books 1-3" state none.
- A separator, the series' name or nothing must come before it. "The Jungle Book 2" is a
  title.
- In a title of several parts, the last part before the number must be the series'
  name, or the series' name must begin the title with one part between them. Otherwise
  the number may be another series'. "Star Wars: Dark Force Rising (The Thrawn Trilogy,
  Book 2)" states none in Star Wars.
- Another count ("1 of 5", "Era 2"), a box set or an omnibus before it means it states
  none, unless the count is in the series' own name ("Mistborn: Era 2").

#### Held across libraries

From 2.8.0, each book also holds the works the last classification placed on it by title
or by position. The job
stores them in `upcoming_held` ([data model](../data-model.md#upcoming-releases)),
so a copy held that way in one library drops the item from the same series in another
library the caller can see.

Two libraries can match one series name to different community series. So the server
also places each local series on any community series its name has in another library
and not in its own. That is a **borrowed** series (`sharedWith`, `heldElsewhere` in
`internal/upcoming/borrowed.go`). It decides only which works the local books hold, and
never gives the local series an item.

Two guards apply to every series:

- a range that only several books cover together is held by none of them;
- a book placed only by its position holds nothing on a series that its local books
  number otherwise (`numberedAlike`). That is so when a book of a known work has another
  position there (its own number or its title's), or when no book of a known work has a
  position. A series that numbers no book of a known work passes. The guard covers the
  holds only. The series' own items keep the position rule.

A borrowed series is matched by its name alone, so it has stricter guards. Without
enough evidence a book holds nothing there, and the work stays listed:

- **Numbered differently.** The server doesn't borrow a series when another library
  files a book of a known work at a different number on it. The local books then
  hold nothing there, not even by title.
- **By the book's author.** A book holds only works by a person its author credit names
  (`borrowedSeries.by`). So in a series by many authors, one author's book 3 never holds
  another's. The server compares credits person by person (`creditPeople`), so "Jeff
  Kinney" doesn't match "Jeff Smith & Bob Kinney".
- **An author spelled another way.** The community may credit none of the book's people.
  The server then looks for another library's book of a known work in the series by one
  of them. The people the community credits with that work count as the book's author.
- **By title only.** A book holds by its title, never by its position, in three cases:
  - the known works in the other libraries, or in this one, don't show that the series
    numbers them alike. None is filed at the same number, this library files one at a
    different number, or a title gives a different one;
  - this library has no book of a known work that the series numbers, and the series has
    a work at another position than the local series' own community series does;
  - the server has not read one of the local series' own community series yet.
- **A book with a place already.** A book that its own community series places holds at
  most the work its title names. A book filed at a number is never read by its title, so
  it holds nothing there. The same goes for a book whose work a borrowed series lists,
  and for one that two borrowed series place at different works (`placedApart`).
- **A box set the community knows.** When a borrowed series lists a book's known work at
  a range, such as `1-3`, the book holds the author's works inside that range, even when
  the two guards above allow only a title.
- A book never holds a work its own series' items list.

### `GET /api/v1/me/upcoming`

*Session.* Requires the `upcoming` capability; a kid's account gets `403`
`code: "kid_account"`. A demo account reads it like anyone else.

A console-matched book counts as owned by its recorded work. Changing or unlinking the match updates ownership on the next resolution run.

```json
{
  "status": "ok",
  "generated_at": "2026-10-30T04:12:00.000Z",
  "window_days": 90,
  "items": [
    {
      "kind": "preorder",
      "release_date": "2026-11-12",
      "first_seen_at": "2026-10-29T04:10:41.000Z",
      "work": {
        "id": "the-expanse-10",
        "title": "Book Ten",
        "authors": [{ "id": "james-s-a-corey", "name": "James S. A. Corey" }],
        "cover_url": "https://…",
        "web_url": "https://meta.audiosilo.app/work?id=the-expanse-10"
      },
      "series": { "id": "the-expanse", "name": "The Expanse", "position": "10" },
      "local": { "library_id": 3, "series": "The Expanse" }
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `status` | `ok` (a run succeeded within the last 48 hours), `pending` (no run has succeeded yet: `items` is empty or what a light pass found) or `stale` (none has for 48 hours: the items are the last ones stored) |
| `generated_at` | the last successful run; absent while `pending` |
| `window_days` | the recent-release window the server counts by |
| `items[].kind` | `preorder`, `released` or `missing`, as above. A preorder whose day has come since the last run already reads `released` |
| `items[].release_date` | the work's first release (the earliest across its recordings and marketplaces), at the precision the community states it: `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; absent when unknown |
| `items[].first_seen_at` | when the job first listed the item (a client's "new" badge) |
| `items[].work` | the community work: `id`, `title`, `authors` (`{id, name}`), `cover_url` (absent when none) and `web_url` (its page on the metadata site) |
| `items[].series` | the community series and the work's `position` in it (a string: `"10"`, `"2.5"`, `"1-3"`) |
| `items[].local` | the caller's series view the item belongs to: `library_id` and the series' local spelling (`series`), to open it by name. No other DB id is sent |

**Who sees what.** A series is the caller's only through a book of it they can see
(their libraries and shares, `catalog.UserScopes`; the book's main series or one of
its other series). An item is dropped when the caller can see a copy of that work
anywhere (from 2.8.0 also a visible book
[held by its title or position](#held-across-libraries), read from `upcoming_held` in the
caller's scopes, so a copy the caller cannot see does not count; the covers follow the
same rule, while the `book_released` announcement counts a copy in any books library),
and each work is listed once (the first library in sort order). Podcast
libraries never count. Items come in order: preorders soonest first, then releases
newest first, then missing volumes by series and position.

Errors: a kid's `403` `kid_account` comes first (the route's own check), then `404`
`code: "metadata_off"` while community metadata is off, `404` `code: "upcoming_off"` while the job is switched off
(`upcoming.enabled`, the console's Settings > Metadata). Either way the capability
is `false`, so a client that honours it never asks.

### The calendar feed

Capability `upcoming_calendar` (from 2.6.0; `true` exactly when `upcoming`
is). A listener subscribes a calendar app to their own upcoming releases through
one secret link per user per server: `GET /me/upcoming/releases.ics?token=<secret>`.
The secret is a token of its own kind, `feed`, accepted on that route **only**
(see [Calendar feed tokens](../auth-and-security.md#calendar-feed-tokens)), so a
leaked link reads that one person's release list and nothing else. The player's
card: [The upcoming calendar](../../frontend/state-and-data.md#the-upcoming-calendar).

#### `GET /api/v1/me/upcoming/calendar`

*Session* (an API key may read it). Whether the caller has a calendar link, never
the link itself (the server keeps only its hash):

```json
{ "active": true, "created_at": "2026-10-30T09:14:02.517Z" }
```

`created_at` (RFC 3339, UTC, milliseconds) is absent while `active` is `false`.
It is the mint's own `created_at` exactly, and later than the link it replaced,
so a client that kept a copy of a link compares the two to tell whether its copy
is still the live one (a link reset or turned off on another device is not).

Errors, in order: `401`; `403` `kid_account`; `404` `metadata_off`; `404`
`upcoming_off`.

#### `POST /api/v1/me/upcoming/calendar`

*Session only.* Makes the caller's calendar link, ending the one they had in the
same transaction (a reset). No body. `201`, with `Cache-Control: no-store`:

```json
{
  "path": "/api/v1/me/upcoming/releases.ics?token=<secret>",
  "created_at": "2026-10-30T09:14:02.517Z"
}
```

`path` is server-relative, not a URL: the server knows no reliable public
address, so the client puts it on the address a calendar app should fetch it
from (the player uses the server's away address when it has one, else the address
it reaches the server at). This is the only time the secret is answered: a client
that wants to show the link again keeps it as it keeps a session token.

Errors, in order: `401`; `403` `kid_account`; `403` `demo_account` (a demo
account can't make a credential); `403` for an API key (a key never mints a
credential, [Personal API keys](#personal-api-keys)); `404` `metadata_off`; `404`
`upcoming_off`. A session signed out after the request was checked is `401`
too, from inside the write.

#### `DELETE /api/v1/me/upcoming/calendar`

*Session only.* Ends the caller's calendar link: `204` whether there was one or
not. Not gated on the two switches (ending a link only takes access away), so it
works while upcoming releases are off. Errors: `401`; `403` `kid_account`; `403`
for an API key.

#### `GET /api/v1/me/upcoming/releases.ics`

*Feed token only*, as `?token=` (a calendar app can't set a header) or the
`Authorization` header. A session, API key, cast, bridge or pairing token is
`401` here, and a feed token is `401` on every other route. It runs under the
media rate limit, per credential.

The token owner's [`GET /me/upcoming`](#get-apiv1meupcoming) list, read with their
scopes at this request (a share taken away is felt at once), as an iCalendar
document (RFC 5545):

```text
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//AudioSilo//Upcoming releases//EN
CALSCALE:GREGORIAN
X-WR-CALNAME:AudioSilo: upcoming releases (Den\, upstairs)
REFRESH-INTERVAL;VALUE=DURATION:PT12H
X-PUBLISHED-TTL:PT12H
BEGIN:VEVENT
UID:the-expanse-10@kx8Qz1c7m2Vw0aB3dEfGh
DTSTAMP:20261030T041200Z
DTSTART;VALUE=DATE:20261112
DTEND;VALUE=DATE:20261113
SUMMARY:Book Ten (The Expanse #10)
DESCRIPTION:By James S. A. Corey\nFirst release: 2026-11-12\nhttps://meta.a
 udiosilo.app/work?id=the-expanse-10
URL:https://meta.audiosilo.app/work?id=the-expanse-10
TRANSP:TRANSPARENT
END:VEVENT
END:VCALENDAR
```

- **Events.** One all-day `VEVENT` per `preorder` or `released` item whose
  `release_date` is a whole day (`YYYY-MM-DD`). A `missing` item (its date is a
  back-catalogue first release, often years past) and a `YYYY` or `YYYY-MM` date
  (no honest all-day event) are left out. `DTSTART;VALUE=DATE` is the day and
  `DTEND` the next. `UID` is `<work id>@<server_id>` (`audiosilo` when the server
  has none), so a date that slips moves the event rather than adding one. `DTSTAMP`
  is the list's `generated_at` (else now), in UTC. `SUMMARY` is "Title (Series
  #position)", the same label as the `book_released` notification; `DESCRIPTION`
  is "By *authors*", "First release: *date*" and the work's `web_url`, which is
  also the `URL`. `TRANSP:TRANSPARENT`: an event never shows the listener as busy.
- **The calendar.** `X-WR-CALNAME` is "AudioSilo: upcoming releases", with the
  server's name in brackets when it has one; `REFRESH-INTERVAL` and
  `X-PUBLISHED-TTL` ask for a poll every 12 hours. There is no `METHOD` (a
  subscription needs none; with one, RFC 5545 asks the `Content-Type` for a
  matching `method` parameter and iTIP's `PUBLISH` an `ORGANIZER`). A server whose
  job never ran (`pending`), or a list with no such item, answers a calendar with
  no component, which calendar apps read as empty.
- **Text.** CRLF line ends; lines folded at 75 octets, never inside a UTF-8
  sequence; TEXT values escaped (`\\`, `\;`, `\,`, `\n`; a CR, an LF or a CRLF is
  one line break; a tab is kept; other control characters and invalid UTF-8 are
  dropped); a URI
  with a space or a control character is left out.
- **Headers.** `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition:
  inline; filename="releases.ics"`, `Cache-Control: private, max-age=3600` and an
  `ETag` (`"ics-"` and the first 16 hex digits of the body's SHA-256): a poll that
  sends it back in `If-None-Match` gets a `304`. Never gzipped.

Errors, in order: `401` (no token, an unknown or ended one, or another kind);
`403` `kid_account` (a leftover token of a person who is now a kid); `404`
`metadata_off`; `404` `upcoming_off`. A disabled account's token is refused
(`401`) while it is disabled.

#### `GET /api/v1/me/upcoming/cover`

*Session (media)*: a session token or API key, as the header or `?token=` (never a
cast or feed token). Capability `upcoming_covers` (`true` exactly when `upcoming`
is). A JPEG thumbnail of the cover the caller's own `/me/upcoming` list hands out
for a work **right now**, so a client shows community covers from its own server
(the web player's CSP refuses another host, and the device never contacts the
cover's host).

| Param | Meaning |
|---|---|
| `work` | required: the item's `work.id` |
| `size` | optional: one of the [cover sizes](#get-apiv1librariesidcover) (96, 160, 320 or 640), 320 when unset |

It is not an image proxy: the server reads the caller's list for that one work
(the list's own rules: the caller's scopes, a work they hold a copy of dropped)
and serves only the `cover_url` it holds, from the database alone (no metadata
traffic). Then it is [`/meta/cover`](#get-apiv1librariesidmetacover)'s tail: the
same guarded fetch (16 MiB cap, one fetch at a time per image), thumbnail cache,
and URL/size-based `ETag`. Its `Cache-Control` is `private, no-cache`: an unchanged
cover revalidates with `304`, while a changed stored `cover_url` produces a new
image and ETag at the same work/size route. A client cache-buster is not required.

Errors, in order: `401`; `403` `kid_account`; `404` `metadata_off`; `404`
`upcoming_off`; `400` without `work` or with a `size` outside the list; `404`
`not_found` for a work not in the caller's list (another person's series, one the
caller holds, none at all) or listed without a cover, before any fetch; `502`
`cover_unavailable` when the image couldn't be fetched (also for a minute after a
failed fetch, as on `/meta/cover`); `404` (no code) when the fetched file is no usable
image, or the cover URL or a redirect target carries user info.

## Listening in the house

*Session.* Capability `household`. People on one server who choose to share see
what the others who share are listening to (the player's Home row and the book
page's "In the house" card). The rules live in `catalog.HouseListening`
(`internal/catalog/household.go`): opt-in and reciprocal (a caller who doesn't
share gets an empty `listening` list), with every privacy rule in
[what other people see](../auth-and-security.md#listening-in-the-house-what-other-people-see).

Polling only: there is no realtime channel (the player asks every minute while it
is in the foreground). No admin route reads or changes anyone's choice.

### `GET /api/v1/me/household` · `PUT /api/v1/me/household`

*Session.* The caller's own choice.

```json
{ "share_listening": false }
```

`PUT` takes the same shape, `{ "share_listening": true }`, and answers `200` as
`GET`. The others see only listening done since sharing was last turned on
([`GET /household/listening`](#get-apiv1householdlistening)); saving the same
choice again does not reset that. The field is required and the body is decoded
strictly: a missing field (`{}`), an unknown field or a wrong type is `400`
`invalid request`. A demo account's `PUT` is `403` (`code: "demo_account"`; its `GET` works and reads
`false`), so a public demo never shows up in anyone's house. A personal API key may
set it: it is the person's own credential and mints nothing. A kid's account
(a [household member](#household-members)) gets `403` `code: "kid_account"` on `PUT`,
and its `GET` always reads `false`, even if it shared before it was made a kid.

### `GET /api/v1/household/listening`

*Session.* What the other people who share are listening to, newest first. Only
listening done since a person last turned sharing on is shown.

```json
{
  "sharing": true,
  "listening": [
    {
      "user_id": 3,
      "username": "sam",
      "library_id": 1,
      "path": "Will Wight/Cradle/Unsouled",
      "title": "Unsouled",
      "author": "Will Wight",
      "state": "playing",
      "position": 5123.4,
      "duration": 36120.5,
      "chapter": "Chapter 4",
      "chapter_index": 3,
      "updated_at": "2026-10-09T19:59:30.000Z",
      "cover_version": "3f9a1c07be"
    }
  ]
}
```

- `sharing` - whether the caller shares. While it is `false`, `listening` is `[]`.
  A kid household member never shares and never sees anyone (`{ "sharing": false,
  "listening": [] }`), and never appears as a row.
- `state` - from the age of the person's newest save: `playing` within 150 seconds,
  `paused` within 10 minutes (the session gap), else `recent`. The window covers a
  player that saves every 60 s in the background or on a download
  ([data model](../data-model.md#listening-sessions-how-they-are-derived)).
- `title` comes from the indexed book. From 2.7.0 a session saved on a disc
  folder such as `Book/CD1` takes the joined book's title and author if the
  caller can read it. Otherwise the title falls back to the path's last
  segment. The server uses the session's duration if the index has none. Unknown values for
  `author` and `duration` are `null`.
- `outside_grant` is an optional boolean. In a book library, the server sends
  `true` when the session path is in scope but the caller can't read any indexed
  book at or above that path. For example, the grant may cover only one disc
  of a joined book, or the book may have left the index. Clients should show
  the row without requesting artwork or opening the book. Treat an absent
  field as `false`, including on older servers.
- `position` - seconds into the whole book; `chapter` and `chapter_index` (0-based)
  are the chapter at that position, as the admin's live sessions show it: both
  `null` for a book with one chapter or none, and `chapter` alone `null` for a
  chapter whose title names nothing (`Track 01`), where `chapter_index` still says
  which.
- `updated_at` - the newest save, fixed-width millisecond UTC.
- `cover_version` (from 2.7.0) - the book's
  [`cover_version`](#get-apiv1librariesidbooks) when the session path is itself an
  indexed book, the same value its book row sends. It is omitted otherwise,
  including a disc folder named by its joined book. Treat an absent field as no
  version.

## Household members

*Session.* Capability `household_members`. Any non-demo person who isn't a member
themselves (the **owner**) adds the people they live with from the player, with no
admin and no invite, while the server's and the admin's switches allow it (below). A
**member** is a real account (`role: "user"`, made with no password; a grown-up may
set one later, a kid never holds one) whose `users.managed_by` is the owner, with a
`member_kind` (`kid` or `grownup`) and a `member_access` (`all` or `collections`) that
the owner sets (the admin can too, with
[Assign to someone](#patch-apiv1adminusersid)). What a member may listen to (the owner's
current access for `all`, the collections the owner shares with them for
`collections`, plus their own grants), and the one-level rule, are the member rule in
[Auth & security](../auth-and-security.md#household-members).

**Guards, in the order they answer:**

1. Anonymous is `401` (`requireAuth`).
2. On the `{id}` routes the ids are read first. One that isn't a number is `400`
   (`invalid member id`, `invalid device id` for `{device_id}` or `invalid e-reader
   token id` for `{token_id}`).
3. Then `memberOwner`: an API key is `403` (`denyAPIKey`; the list too), a demo
   account `403` `code: "demo_account"`, a member caller `403`
   `code: "member_cannot_manage"`.
4. Create, session and pair then spend the account
   [rate limit](../auth-and-security.md#rate-limiting) (`429`).
5. The body comes next, decoded strictly: an unknown field, such as `role`, is
   `400 invalid request`.
6. Last comes the route's own transaction.

Someone else's member (or no such account) is `404` `member not found` on every
`{id}` route, so the answer never says whether the id exists. Only **adding**
checks the server's switch, the owner's switch and the cap. Every other route keeps
working on the caller's existing members when the feature is off, so an owner can
always rename, sign out and delete them.

**The member object** (`HouseholdMember`), as the list, the create and the `PATCH`
answer it:

```json
{
  "id": 12,
  "name": "Evie",
  "username": "evie",
  "kind": "kid",
  "access": "collections",
  "created_at": "2026-10-13T10:00:00.000Z",
  "devices": 1,
  "collections": [ { "id": 4, "name": "Evie's books", "items": 2 } ],
  "last_listened_at": "2026-10-13T18:00:00.000Z"
}
```

- `name` - the name the owner typed (`users.display_name`), else the username.
  `username` is derived from it at create (below) and never changes with a rename.
- `collections` - present (maybe `[]`) for `access: "collections"`, absent for `all`:
  the owner's collections shared with the member, `items` counting the books the
  **owner** can reach now.
- `devices` - how many live sessions and API keys the member has.
- `last_listened_at` - the member's newest listening, `null` when never.
- `created_at` - fixed-width millisecond UTC. The list is ordered by it, then `id`.

### `GET /api/v1/me/household/members`

The caller's members and whether they may add one:

```json
{ "allowed": true, "max": 6, "members": [ { "id": 12, "name": "Evie", "…": "…" } ] }
```

It never refuses a signed-in session: a demo account and a member get `200` too.
When the caller may not add, `allowed` is `false` with a `reason`, checked in this
order (`auth.MayAddMembers`, the one ladder the create runs as well):

| `reason` | Why |
|---|---|
| `demo` | a demo account (`members` is `[]`) |
| `member` | the caller is a household member (`members` is `[]`) |
| `feature_off` | the server's `household.members_enabled` is off |
| `not_allowed` | the admin turned off the caller's `can_add_members` |

Anyone else's `members` are listed whatever `allowed` says. `max` is
`household.max_members`. Being at the cap is **not** a reason: the client compares
`members.length` with `max`. An API key gets `403`.

### `POST /api/v1/me/household/members`

Adds a member.

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | trimmed; 1-40 characters with something visible, no control or invisible characters (bidi controls and marks, zero-width spaces, the BOM, fillers; right-to-left scripts, ZWJ emoji and ZWNJ are fine); else `400 invalid_name` |
| `kind` | string | yes | `"kid"` or `"grownup"` |
| `access` | string | yes | `"all"` or `"collections"` |
| `sign_in_here` | bool | no | also sign the member in on the caller's device |
| `collection_ids` | int[] | no | the caller's own collections to share with the member (below) |

In one transaction (`auth.CreateMember`) it checks the caller may add (demo, member,
the server's switch, the caller's switch, then the cap, in that order), then the name,
`kind` and `access`, derives the username, inserts the account (`role` user, an empty
password hash, the three member columns and the typed name), shares the collections
and, with `sign_in_here`, issues a session. Anything refused changes nothing.

- **The username** is the name lowercased and folded to ASCII letters and digits:
  `Évie Marie` becomes `evie-marie`. Any run of anything else becomes one `-`, the
  result is at most 24 bytes, and it is `member` when nothing is left. The server
  tries, in order:
  1. that name;
  2. if it is taken, that name with the owner's username folded the same way
     (`evie-sam`), skipped when nothing is left of it;
  3. then the first part numbered (`evie-2`, `evie-3` and on), with no cap.

  It takes the first one no account has, ignoring case, read once inside the
  transaction. So there is always a free one, and the create never answers
  `username_taken`.
- **`sign_in_here`** issues a session for the member named as the caller's own
  device, recording the caller's token as its `created_on_token_id` (so the caller's
  [device list](#get-apiv1medevices) names the member under `member_sign_ins`, and
  [`?also_members=1`](#delete-apiv1medevicesid) can sign it out).
- **`collection_ids`** is the full set of the caller's collections to share with the
  member (any `access`; the player sends it for `collections`), applied inside the same
  transaction (`catalog.SetMemberCollections` through `auth.ShareFunc`). An id that
  isn't one of the caller's own collections is `400 invalid_collections` and nothing is
  applied. The [50-person share cap](#put-apiv1mecollectionsidshares) applies. `[]` is
  allowed: a kid can start with nothing.

Response `201`:

```json
{ "member": { "id": 12, "name": "Evie", "…": "…" },
  "session": { "token": "…", "user": { "id": 12, "username": "evie", "managed_by": { "id": 4, "username": "sam" }, "member_kind": "kid", "display_name": "Evie", "…": "…" }, "server_id": "…" } }
```

`session` (only with `sign_in_here`) is the usual session envelope, the same shape as
[`/auth/exchange`](#post-apiv1authexchange)'s, `addresses` included where the server
has them. A kid is meant to be signed in here; a grown-up is usually shown a pairing
code instead.

| Status | Meaning |
|---|---|
| `201` | `{ member, session? }` |
| `400` | `invalid request` (malformed, an unknown field, a wrong type); `code: "invalid_name"`; a `kind` or `access` that isn't one of the two values (no `code`); `code: "invalid_collections"`; `a collection can be shared with at most 50 users` (a chosen collection already has 50 other people) |
| `401` | anonymous |
| `403` | API key; `demo_account`; `member_cannot_manage`; `code: "feature_off"`; `code: "not_allowed"` |
| `409` | `code: "member_limit"` (at `max`) |
| `429` | the self-service rate limit |

### `POST /api/v1/me/household/members/{id}/session`

No body. Signs the member in on the caller's device, as `sign_in_here` does (named as
the caller's device, `created_on_token_id` the caller's token). This route and
`sign_in_here` both raise the `new_device` notification for the member, as any sign-in does (see
[Notifications](../backups-and-notifications.md#events)). Response `201`: the
session envelope. Used for "They'll also use this phone" and "Sign in on this
device".

| Status | Meaning |
|---|---|
| `201` | the member's session envelope |
| `400` | `invalid member id` |
| `403` | API key; `demo_account`; `member_cannot_manage` |
| `404` | not the caller's member |
| `409` | `code: "member_disabled"`: the admin disabled the member's account, so no token of theirs would work (nothing is issued) |
| `429` | the self-service rate limit |

### `POST /api/v1/me/household/members/{id}/pair`

No body. Response `200`: a `PairingPayload` for the **member's** own device, built like
[`/auth/pair`](#post-apiv1authpair)'s, with the same lifetime (`pairingTTL`, 10
minutes): single use, unlinked. It works for a kid (who can't call `/auth/pair`
itself). A device that signs in with it is the member's own: it records no
`created_on_token_id`.

| Status | Meaning |
|---|---|
| `200` | the pairing payload |
| `400` | `invalid member id` |
| `403` | API key; `demo_account`; `member_cannot_manage` |
| `404` | not the caller's member |
| `409` | `code: "member_disabled"` (as above; no pairing token is minted) |
| `429` | the self-service rate limit |

### `GET /api/v1/me/household/members/{id}/devices`

Response `200`: a bare array of the member's live sessions and API keys, each shaped as
a [`GET /me/devices`](#get-apiv1medevices) row with `current` always `false` and no
`member_sign_ins` (`[]` when none). For a grown-up member every `last_ip` is `""`:
an owner sees only a kid's addresses. The member and their devices are
read in one snapshot (`auth.MemberDevices`), and ownership is checked before any
device is read. `400` `invalid member id`, `403` as above, `404` not the caller's
member. No rate limit.

### `DELETE /api/v1/me/household/members/{id}/devices/{device_id}`

Signs the member out of one device, in one transaction. `204`; `404` `member not
found` for anyone but the caller's member, then `404` `device not found` for a device
that isn't the member's live session or API key; `400` for an id that isn't a number;
`403` as above. Audited `member.device_revoke` (`device_id`).

### `GET /api/v1/me/household/members/{id}/reader-tokens`

From 2.8.0, with capability `kosync` (no flag of its own). The member's live
[e-reader tokens](#e-reader-tokens), a kid's and a grown-up's alike, newest first,
never a secret:

```json
{
  "readers": [
    { "id": 41, "name": "Kobo Clara", "created_at": "2026-12-21T10:00:00Z", "last_seen": "2026-12-22T08:10:00Z" }
  ]
}
```

`readers` is `[]` when there are none. The username and the paths stay on the
member's own [`GET /me/reader-tokens`](#get-apiv1mereader-tokens): the owner only
sees and ends the tokens, and never makes one for a member. The member and the
tokens are read in one snapshot (`auth.MemberReaderTokens`), with ownership
checked first. Like `GET /me/reader-tokens`, the answer is never compressed. `400`
`invalid member id`, `403` as above, `404` not the caller's member. No rate
limit.

### `DELETE /api/v1/me/household/members/{id}/reader-tokens/{token_id}`

Ends one of the member's e-reader tokens, in one transaction
(`auth.RevokeMemberReaderToken`). It stops working at once, and the server forgets
what that token last pushed and saw, as when the member ends it. Response `204`.

| Status | Meaning |
|---|---|
| `400` | `invalid member id`, `invalid e-reader token id` |
| `403` | API key; `demo_account`; `member_cannot_manage` |
| `404` | `member not found`: not the caller's member, whatever token id is sent; then `e-reader token not found`: not that member's live e-reader token (an API key's or a session's id, another person's token, one already ended) |

It spends no rate limit. Audited `member.reader_revoke` (`member`, `token_id`).

### `PATCH /api/v1/me/household/members/{id}`

Changes a member: any of `name`, `kind`, `access` and `collection_ids` (the same rules
as the create; `collection_ids` replaces the full set: a share on each listed
collection, and the member removed from every other collection the caller owns;
other people's collections are never touched). `{}` is `400` `nothing to change`.
Response `200`: the member object. Everything runs in one transaction
(`auth.UpdateMember`), with the ownership settled before the input is checked, so a
refused field changes nothing.

Switching a grown-up to a **kid** clears, in the same transaction, everything a kid
can't hold ([Kids](../auth-and-security.md#household-members)); their signed-in
sessions stay signed in. Switching kind leaves `access` as it was.

| Status | Meaning |
|---|---|
| `200` | the member, as it is now |
| `400` | `invalid member id`, `invalid request`, `nothing to change`, `invalid_name`, a bad `kind` or `access`, `invalid_collections`, `a collection can be shared with at most 50 users` |
| `403` | API key; `demo_account`; `member_cannot_manage` |
| `404` | not the caller's member |

### `DELETE /api/v1/me/household/members/{id}`

Deletes the member's account and all of its state (the schema's cascade, as
[`DELETE /admin/users/{id}`](#delete-apiv1adminusersid)). `204`; `400` `invalid
member id`, `403` as above, `404` not the caller's member.

### What a member may and may not do

| Route | A grown-up member | A kid |
|---|---|---|
| browse, search, play, progress, bookmarks, notes, Up next, ratings, a cast token | yes, within their access | yes, within their access |
| their own collections (`POST /me/collections`, items) | yes | yes |
| `PUT /me/collections/{id}/shares` | yes | `403 kid_account` |
| `POST /auth/password`, `POST /auth/tokens`, `POST /auth/pair`, `POST /auth/recovery` | yes | `403 kid_account` |
| `PUT /me/household` | yes | `403 kid_account` (`GET` reads `false`) |
| `/me/reader-tokens` (their own e-reader tokens) | yes | yes |
| `/me/household/members/**` | `403 member_cannot_manage` (the list: `200`, `reason: "member"`) | the same |
| `/admin/**` | `403` (role `user`) | `403` (role `user`) |

Where the `kid_account` refusals are enforced, including a request that races the
owner's switch to kid: [Kids](../auth-and-security.md#household-members).

A kid's password sign-in fails like any password-less account's (`401` on
[`/auth/login`](#post-apiv1authlogin)). A member the admin disabled can't sign in at
all, like any disabled account, and their owner's session and pair routes answer
`409 member_disabled`. **Audit:** each route that changes something writes a
`member.*` event with the owner as actor and the member as target (see
[Audit log](../backups-and-notifications.md#audit-log)).

## Casting

*Session.* Capability `cast`. A Chromecast receiver plays a book from URLs the
player hands it; those URLs carry a short-lived, book-scoped, media-only **cast
token** instead of the player's session token (`internal/auth/cast.go`,
`internal/api/handlers_cast.go`). Where the token is accepted is
[Cast tokens as media auth](#cast-tokens-as-media-auth). For the web player to
cast, the per-document CSP of `/web` admits Google's Cast Web Sender:
`script-src` names its three scripts on `https://www.gstatic.com` by path, the only
remote sources in the policy (see [Web UI](../web-ui.md#per-document-csp-htmlcsp)).

### `POST /api/v1/cast/token`

*Session.* Mints a cast token for one book.

```json
{ "library_id": 1, "path": "Will Wight/Cradle/Unsouled" }
```

Response `201`:

```json
{
  "token": "q3Xb0m…",
  "expires_at": "2026-10-10T20:00:00.000Z"
}
```

The path resolves exactly as on the media routes, and a part path (one file, or a
disc folder) resolves to its book: the grant is recorded on the book's path, never
the part's, so the token covers every file of that book and no other book's.
The secret is returned once. `expires_at` falls on a whole second. A demo account
may mint (it can play); an API key may not. How long a cast token lives, how many a
person keeps, what ends it and how dead ones are pruned:
[Cast tokens](../auth-and-security.md#cast-tokens).

The optional `"editor": true` mints an **editor token**: the same one-book,
media-only token, for the `<audio>` element of the console's chapter editor. A
player never sends it. Its own life and cap:
[Cast tokens](../auth-and-security.md#cast-tokens).

| Status | Meaning |
|---|---|
| `201` | `{ token, expires_at }` |
| `400` | `invalid request` (a malformed body or an unknown field), `path is required`, `path is too long` (over 4096 bytes, before the library is looked up) |
| `401` | no session (a cast token can't mint another: it is never a bearer credential) |
| `403` | the library or the path is outside the caller's access; `error.code: "not_a_book"` (`Only books can be cast.`) for a path in a podcast library, since episodes are not cast (from 2.4.0; before, the same 403 with no code); or `not available when authenticating with an API key` (a key never mints another credential) |
| `404` | `book not found` (no book at the path), or `library not found` (an admin naming an unknown library; anyone else gets the `403`) |
| `500` | `could not start casting`; `access check failed`, `could not load library` or `could not load book` on a database failure |

## Admin: users & auth codes

All *Admin*. Plaintext codes/passwords are never retrievable after creation -
responses that include a code are the one time you see it.

### `GET /api/v1/admin/users`

All accounts, wrapped as `{ "users": [ … ] }`:

```json
{
  "users": [
    {
      "id": 4,
      "username": "sam",
      "role": "user",
      "disabled": false,
      "has_password": false,
      "has_recovery": true,
      "is_demo": false,
      "last_seen_at": "2026-07-02T08:15:00Z",
      "managed_by": null,
      "member_kind": null,
      "member_access": null,
      "can_add_members": true,
      "members_count": 2,
      "display_name": "",
      "email": "sam@example.org",
      "sign_in_provider": "Authentik"
    },
    {
      "id": 12,
      "username": "evie",
      "role": "user",
      "…": "…",
      "managed_by": { "id": 4, "username": "sam", "display_name": "" },
      "member_kind": "kid",
      "member_access": "collections",
      "can_add_members": true,
      "members_count": 0,
      "display_name": "Evie"
    }
  ]
}
```

Each user is the [`/me`](#get-apiv1me) object plus the household member fields
(capability `household_members`) only the admin sees (`api.adminUser`):

| Field | Meaning |
|---|---|
| `managed_by` | `{ id, username, display_name }` of the owner for a [household member](#household-members), else `null`. The owner's `display_name` is their own typed name (`""` unless they were once a member themselves): the console names an owner by it, else the username. The player's `managed_by` never carries it |
| `member_kind` | `"kid"` or `"grownup"` for a member, else `null` |
| `member_access` | `"all"` or `"collections"` for a member, else `null` |
| `can_add_members` | the admin's per-person switch (default `true`) |
| `members_count` | how many members this person has |
| `display_name` | the name the owner typed for a member, always present (`""` for everyone else; kept when the member is made independent, though `/me` then leaves it off) |
| `email` | the account's email, `""` for none. Only the admin sees it, never `/me` or the audit log. A [single sign-on](#single-sign-on) with a verified email links to the one ordinary account that has it. Not unique |
| `sign_in_provider` | the name of the [single sign-on](#single-sign-on) this person signs in with now (`auth.oidc.name`), `""` for none. Set when single sign-on runs and the account holds an identity from the configured provider. Always `""` for a household member or a demo account, which single sign-on never signs in. Always present. The console treats it like a password: a way into the account |

The same fields are on `GET /admin/users/{id}`'s `user`, on the `PATCH` answer and on
the create's.

### `POST /api/v1/admin/users`

Create an account.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `username` | string | yes | |
| `password` | string | admins only | optional for non-admins (pairing-only accounts); required for `role: "admin"` |
| `role` | string | yes | `"admin"` or `"user"` |
| `email` | string | no | trimmed, at most 254 bytes, an `@` with text before and after it, and no spaces or control characters, else `400 invalid_email`. `""` or absent is none |

Response `201`: the created account as the admin's user object above (re-read after
the insert, so its stored defaults, `can_add_members` among them, are there). `409`
`username already taken` (`code: "username_taken"`) on a duplicate username; `400`
with a specific message on a validation failure: `username_required` (an empty
`username`; 2.7.0 adds the code to the old message), `admin_needs_password`,
`password_too_short` (see [error codes](index.md#error-envelope-and-status-conventions)).

### `GET /api/v1/admin/users/{id}`

The top-level `calendar_link` is always present: `active`, and the creation time `created_at` only when there is a link (`{ "active": false }` without one). From 2.8.0 so is `reader_tokens`, how many live [e-reader tokens](#e-reader-tokens) the person holds (a count, never a secret), which the console's End API keys button reads.

One account plus everything the console needs to manage it:

```json
{
  "user": { "id": 4, "username": "sam", "role": "user", "disabled": false,
            "has_password": false, "has_recovery": true, "is_demo": false, "…": "…" },
  "accessible_libraries": [ { "id": 1, "name": "Audiobooks", "root": "/srv/audiobooks",
                              "default_view": "hybrid", "sort_order": 0 } ],
  "shares": [ { "id": 2, "name": "Fantasy shelf", "description": "", "read_only": true,
                "paths": [ { "library_id": 1, "path": "Brandon Sanderson" } ] },
              { "id": 5, "name": "Library: Audiobooks", "description": "Whole library",
                "read_only": false, "whole_library_id": 1,
                "paths": [ { "library_id": 1, "path": "" } ] } ],
  "auth_codes": [
    {
      "id": 9,
      "label": "Invite for sam",
      "max_uses": 5,
      "uses": 1,
      "expires_at": "2026-07-03T10:00:00Z",
      "redeemed_at": "2026-07-02T11:20:31Z",
      "created_at": "2026-07-02T10:00:00Z"
    }
  ],
  "members": [ { "id": 12, "name": "Evie", "username": "evie", "kind": "kid", "access": "collections",
                 "created_at": "2026-10-13T10:00:00.000Z", "devices": 1, "disabled": false } ],
  "member_collections": [],
  "identities": [
    {
      "id": 3,
      "issuer": "https://auth.example.org/application/o/audiosilo/",
      "subject": "8d1f0c2e",
      "email": "sam@example.org",
      "username": "sam",
      "link_method": "admin",
      "linked_by": { "id": 1, "username": "admin" },
      "linked_at": "2026-11-15T10:00:00.000Z",
      "last_sign_in_at": "2026-11-15T10:02:11.000Z",
      "provider": "Authentik"
    }
  ]
}
```

- `identities` - the account's [single sign-on](#single-sign-on) identities,
  oldest first (`[]` for none). `email` and `username` are the provider's as last
  seen. `provider` is the configured provider's name when the identity is from
  the single sign-on the server runs now, and `""` for an identity from another
  issuer (the console then names it by the issuer's host). `link_method` is `auto_email` (its verified email matched this account),
  `admin` (an admin linked it) or `created` (the account was made for it).
  `linked_by` is the admin who linked it, `null` when the server did it on its own
  or that admin's account is gone. `last_sign_in_at` is `null` before its first
  sign-in.

- `members` - this person's own household members, oldest first (`[]` for none):
  each the owner's list's member (`id`, `name`, `username`, `kind`, `access`,
  `created_at`, `devices`; without `collections` and `last_listened_at`) plus
  `disabled`.
- `member_collections` - for a member on `access: "collections"`, the owner's
  collections shared with them (`{ id, name, items }`, `items` counted by the owner's
  current access), else `[]`.
- `accessible_libraries` includes a member's **derived** access (the owner's libraries
  for `all`, the libraries their shared collections reach for `collections`), read
  through the same member rule as the member's own requests, while `shares` stays the
  admin's direct grants only.
- For a household member only, `owner_libraries` (the libraries the owner reaches
  now, as the member's `all` access would follow them) and `owner_is_admin` (an admin
  owner gives every library), so the console's Access tab needs no second detail.
  `[]` and `false` for a member whose owner derives nothing (bad data). Absent for
  everyone else.

`shares` marks whole-library grants with `whole_library_id` (see
[`GET /admin/shares`](#get-apiv1adminshares)). `auth_codes` is **invite metadata only** (never the code itself, and never
recovery codes; recovery presence surfaces as `user.has_recovery`).
`expires_at` empty/omitted = no expiry; `max_uses: 0` = unlimited;
`redeemed_at` omitted = never redeemed. `404` if the user doesn't exist.

### `PATCH /api/v1/admin/users/{id}`

Edit an account in place. Any subset of:

| Body field | Type | Notes |
|---|---|---|
| `username` | string | 2.7.0: renames the account, by the rule a new account's name follows: not `""` (`400 username_required`), not another account's (`409 username_taken`). The account keeps its sessions, since tokens name the user by id. The console's first-run Your account step uses it |
| `role` | string | `"admin"` \| `"user"` |
| `password` | string | `""` clears the password (for an admin only when they have an identity from the single sign-on that can run now); a non-empty one is refused when the request leaves the account a kid (beside Make independent, or an assign as a grown-up, it is fine). Replacing or clearing a password the account had ends its sessions (below) |
| `disabled` | bool | reversible lockout; disabling revokes nothing but blocks all token use |
| `email` | string | the account's email, checked as on create (`400 invalid_email`); `""` clears it. Recorded in the audit log only as `set` or `cleared` |
| `can_add_members` | bool | the per-person switch: may this person add household members |
| `managed_by` | int \| `null` | an owner's id: "Assign to someone", with `member_kind` and `member_access` beside it. `null`: "Make independent" |
| `member_kind` | string | `"kid"` \| `"grownup"`; only with a `managed_by` id |
| `member_access` | string | `"all"` \| `"collections"`; only with a `managed_by` id |

The body is decoded strictly, and the whole of it is **one transaction**
(`auth.UpdateUser`): every field is checked against the account before anything is
written, so a refused field changes nothing, not even the fields before it. The
checks run in this order, each against the account as the ones before it leave it:
the password, the household, the role, the disabled state, then `can_add_members`.
So a password and "make admin" work in one request on a password-less account, and
"Make independent" and "make admin" work in one request on a member (with a
`password` beside them when the member has none, as every member starts and a kid
always is, or it is `400 admin_needs_password`).

- **Assign to someone** (`managed_by: <id>`) makes the account a member of that owner
  with the given kind and access. Its own grants stay (the member rule is a union).
  Neither the owner's cap nor their switch applies: the admin decides. Moving a member
  to another owner works the same way.
- **Joining another owner's household** (an assign to an owner the account doesn't
  already have: a first assign, or a move) signs the person out of what someone else
  set up for them ([Moving between households](../auth-and-security.md#household-members)).
- **Assigning as a kid** clears what a kid can't hold, as the owner's
  [switch to kid](#patch-apiv1mehouseholdmembersid) does. A non-empty `password`
  beside it is `400 kid_no_password`; `""` is fine.
- **Make independent** (`managed_by: null`) clears the three member columns: the
  account keeps only its direct grants, and `display_name`. What it signs out is in
  [Moving between households](../auth-and-security.md#household-members). A no-op on
  an account that isn't a member.

- **A password reset ends the person's sessions.** Replacing or clearing
  a password the account had ends their sessions exactly as a
  [self-service change](#post-apiv1authpassword) does, in the same transaction. Only
  the admin's own session survives, when the account is the admin's. A non-empty
  password set on an admin account ends the first-run sign-in hint, and one set
  on the first-run admin (or cleared), by any admin, also turns `printed_password`
  false and deletes the auth code the first start printed (`auth.UpdateUser`).

Response `200`: the updated user object (with the fields above).

| Status | Meaning |
|---|---|
| `400` | `username_required` (an empty `username`); admin must keep a password (`admin_needs_password`) / password too short (`password_too_short`); `managed_by` that isn't a positive id or `null`; `code: "member_fields_required"` (`managed_by: <id>` without both `member_kind` and `member_access`, or either of those without it); a `kind` or `access` that isn't one of the two values; `code: "kid_no_password"` (a non-empty `password` when the request leaves the account a kid: a kid with no household change in it, or an assign as a kid) |
| `404` | user not found (the account, or the owner named by `managed_by`) |
| `409` | `username_taken` (a rename to another account's name); would demote/disable the last enabled admin (`last_admin`); `code: "member_not_admin"` (making a member an admin, or assigning an admin as a member); `code: "owner_is_member"` (the owner is a member); `code: "owner_is_demo"` (the owner is a demo account); `code: "member_is_demo"` (the account being assigned is a demo account); `code: "self_managed"` (`managed_by` is the account itself); `code: "has_members"` (the account has members of its own) |

What `user.update` records: [Audit log](../backups-and-notifications.md#audit-log).

### `DELETE /api/v1/admin/users/{id}`

Permanently deletes an account and **all** its durable state (sessions, auth
codes, progress, bookmarks, notes, history, listening sessions and daily
listening totals, share grants) via cascade; files on
disk are untouched. By default the server returns `204 No Content`.
With `?detail=1`, it returns `200 OK` and the integer counts from the deletion
transaction, for example `{"members_deleted": 2, "members_kept": 1}`. The counts
cover household members only and can both be zero.

The person's [household members](#household-members) are deleted with them, in the
same transaction, except those named in `keep_members`, as comma-separated ids
(`?keep_members=3,7`), the parameter repeated (`?keep_members=3&keep_members=7`), or
both: every value counts. Each kept member becomes an ordinary account (the three
member columns cleared, so only their direct grants remain), as with Make
independent ([audited](../backups-and-notifications.md#audit-log) on `user.delete`).

With `delete_members` (comma-separated ids or repeated, like `keep_members`;
present, even empty), only the members it names are deleted and every other
member is kept as above, so one added after the caller read the list is never
deleted unseen. The console always sends it, with the members its dialog showed
and left ticked. An id that isn't one of this person's members, or one
`keep_members` also names, is `400 invalid_delete_members` and nothing is
deleted.

The server cancels open Audible polls, syncs and backups only for accounts removed
with the person or their deleted household members. Members kept as independent
accounts keep their jobs.

The checks answer in this order: an id that isn't a number, then a malformed
`keep_members` (`400 invalid_keep_members`) or `delete_members` (`400
invalid_delete_members`), then a self-delete (`400 cannot_delete_self`), then
the account (`404`), then, inside the transaction, the last-admin rule and the
keep and delete lists.

| Status | Meaning |
|---|---|
| `400` | self-delete refused (disable your own account instead) - `cannot_delete_self`; `code: "invalid_keep_members"` (a `keep_members` entry that isn't a positive id, or isn't one of this person's members: nothing is deleted); `code: "invalid_delete_members"` (a `delete_members` entry that isn't a positive id, isn't one of this person's members, or is also in `keep_members`: nothing is deleted) |
| `404` | user not found |
| `409` | last enabled admin - `last_admin` |

### `POST /api/v1/admin/users/{id}/authcode`

Mints an invite code for a user. Minting atomically **supersedes** the user's
other still-redeemable invites (one active invite per user; spent/expired ones
remain as history). Body optional:

| Body field | Type | Default | Notes |
|---|---|---|---|
| `label` | string | `""` | display label |
| `max_uses` | int | `5` | explicit `0` = unlimited (negative values are clamped to 0) |
| `ttl_days` | int | `1` | explicit `0` = never expires. The console's invite dialog asks for `7` unless changed |

Response `201`, shown once:

```json
{
  "auth_code": "9M4K-P2TQ-WX7V-3RHD",
  "invite_url": "https://books.example.com/connect#code=9M4K-P2TQ-WX7V-3RHD",
  "max_uses": 5,
  "expires_at": "2026-07-03T10:00:00Z"
}
```

`max_uses` is the device limit the invite was given (`0` = unlimited) and
`expires_at` its expiry (RFC 3339, omitted when it never expires), so a client
shows the server's numbers rather than re-deriving them.

The code rides in the `invite_url` **fragment**, so it never reaches server
logs; the connect page auto-redeems it client-side.

Creation and rotation include `external_https: true` when the configured
public URL uses HTTPS or, with no public URL, a trusted proxy reports HTTPS in
an unambiguous protocol header. `invite_url` uses the same base as the
[pairing payload](#post-apiv1authredeem).
What the console does with it is in [Admin web UI](../web-ui.md#people--people-invites-shares-and-devices).

`404` if the user doesn't exist. `409 code: "kid_account"` (`not available for a kid's
account`) for a kid household member: a kid holds no invite, only their owner sets up
their devices (from the player). The refusal is read inside the minting transaction
(`auth.refuseKid`), so an owner's switch to kid can't slip between the check and the
invite.

### `POST /api/v1/admin/users/{id}/sign-out`

The console's **Sign out everywhere**. It ends the person's sessions as a
[password change](#post-apiv1authpassword) does (the same tokens end and stay),
without changing the password. It keeps the admin's own session when the account
is the admin's. It also forgets the browsers they signed in from, so each one's next
password sign-in is announced as a `new_device`. API keys stay, revoked one at a time
with [`DELETE /admin/devices/{id}`](#delete-apiv1admindevicesid). No body.

Response `200`, the number of the person's own sessions it ended (`0` when there
were none; household members' sessions it also ended aren't counted):

```json
{ "signed_out": 3 }
```

| Status | Meaning |
|---|---|
| `400` | `invalid user id` |
| `404` | `user not found` |

Audited as `user.sign_out_everywhere` with `signed_out` in the details
([Audit log](../backups-and-notifications.md#audit-log)).

### `POST /api/v1/admin/users/{id}/end-keys`

*Admin.* Ends this person’s active API keys, e-reader tokens and calendar link together, in one
write. Their signed-in devices keep working. The response is
`200 { "api_keys": 2, "reader_tokens": 1, "calendar_link": true }`, what it ended
(`reader_tokens` from 2.8.0). The audit entry `user.end_keys` records the same counts and boolean.
An unknown user returns 404.

### `DELETE /api/v1/admin/users/{id}/recovery`

*Legacy, being retired alongside `POST /auth/recovery` once old clients age
out.* Revokes a user's recovery code (the admin's lever for a leaked one, since
recovery codes are not listable; a password reset or
[Sign out everywhere](#post-apiv1adminusersidsign-out) removes it too). No-op if none. `204 No Content`.

### `POST /api/v1/admin/authcodes/{id}/rotate`

Regenerates an existing invite's secret in place (the console's **Rotate**): the old
code dies, no new row is created, the use counter resets, and `max_uses` is
preserved with the expiry renewed for the invite's original window. The old code's
pairing tokens are revoked. From 2.8.0 the invite also forgets which devices used it,
so every device takes a fresh use of the renewed invite. In the same
transaction it retires the user's **other** still-redeemable invites, so the
rotated invite is their one active invite. Rotating an expired (or used-up)
invite revives it as that one. No body. Response `200`: the same shape as
creation, including the optional `expires_at` and `external_https`. `404` if the
invite doesn't exist. `409 code: "kid_account"` when the invite's account is a kid's
(a used-up or expired invite kept as history from before the switch to kid can't be
revived into it).

### `DELETE /api/v1/admin/authcodes/{id}`

Revokes (deletes) an issued invite immediately. `204 No Content`.

### `GET /api/v1/admin/invites`

Every account's invite codes in one list (the console's People > Invites page),
newest first, wrapped as `{ "invites": [ … ] }`:

```json
{
  "invites": [
    {
      "id": 9,
      "label": "Invite for sam",
      "max_uses": 5,
      "uses": 1,
      "expires_at": "2026-07-03T10:00:00Z",
      "redeemed_at": "2026-07-02T11:20:31Z",
      "created_at": "2026-07-02T10:00:00Z",
      "user_id": 4,
      "username": "sam"
    }
  ]
}
```

Each entry is the same invite metadata as `auth_codes` in
[`GET /admin/users/{id}`](#get-apiv1adminusersid) plus the account it pairs
(`user_id`, `username`). It **never** includes the code itself (only its hash
is stored) and never lists recovery codes. `expires_at` / `redeemed_at` are
omitted when unset; `max_uses: 0` = unlimited. An empty server returns
`{ "invites": [] }`. `401` anonymous, `403` non-admin.

## Admin: single sign-on

All *Admin*. What the console's Settings > Sign-in and People's Waiting sign-ins
card read and do. The rules behind them are in
[Single sign-on](../auth-and-security.md#single-sign-on-openid-connect).

### `GET /api/v1/admin/oidc/status`

Single sign-on as it runs now. When discovery is due, the call tries it first.

```json
{
  "enabled": true,
  "configured": true,
  "name": "Authentik",
  "issuer": "https://auth.example.org/application/o/audiosilo/",
  "client_id": "audiosilo",
  "client_secret_set": true,
  "redirect_uri": "https://books.example.org/api/v1/auth/oidc/callback",
  "scopes": ["openid", "profile", "email", "groups"],
  "username_claim": "preferred_username",
  "groups_claim": "groups",
  "discovery": { "state": "ok", "checked_at": "2026-11-15T10:00:00Z" }
}
```

| Field | Meaning |
|---|---|
| `enabled` | `auth.oidc.enabled` was on at start |
| `configured` | it can run: the same value as the `oidc` capability |
| `problem` | why it can't run, in words, absent when it can |
| `redirect_uri` | the address to register at the provider, `""` without a `public_url` |
| `scopes`, `username_claim`, `groups_claim` | the values in use, defaults filled in |
| `discovery` | absent while single sign-on can't run. `state` is `ok`, `error` (with `error`) or `pending` (not tried yet). `checked_at` is the last try, absent before the first |

### `GET /api/v1/admin/oidc/pending`

The waiting sign-ins seen in the last 30 days, the newest first, and the accounts
that already hold an identity from each issuer among them.

```json
{
  "pending": [
    {
      "id": 7,
      "issuer": "https://auth.example.org/application/o/audiosilo/",
      "subject": "5b0e7a91",
      "email": "jo@example.org",
      "email_verified": false,
      "username": "jo",
      "name": "Jo Reed",
      "groups": ["family"],
      "reason": "unverified_email",
      "first_seen_at": "2026-11-15T09:40:00.000Z",
      "last_seen_at": "2026-11-15T09:55:12.000Z",
      "attempts": 2
    }
  ],
  "linked_user_ids": { "https://auth.example.org/application/o/audiosilo/": [4] }
}
```

`reason` is why no account took the sign-in: `unverified_email`, `no_match`,
`several_matches`, `not_eligible`, `not_allowed`, `auto_create_off` or
`admin_account` ([what each means](../auth-and-security.md#who-signs-in-as-whom)).
`groups` holds at most 50. The console's Link leaves out the accounts in
`linked_user_ids` for the row's issuer, which Link would refuse.

### `POST /api/v1/admin/oidc/pending/{id}/link`

Links a waiting sign-in to an account, which then signs in with it. Body
`{ "user_id": 4 }`. An admin may link one to an admin's account here, which the
server never does on its own. The row goes, and `user.oidc_link` is audited with
`method: "admin"`.

Response `200`: the account as the [admin's user object](#get-apiv1adminusers).

| Status | Meaning |
|---|---|
| `400` | an id that isn't a number, or no `user_id` |
| `404` | the waiting sign-in or the account is gone |
| `409` | `code: "not_linkable"`: a household member or demo account. `code: "user_has_identity"`: the account has an identity from this provider. `code: "identity_linked"`: the sign-in was linked to an account meanwhile |

### `POST /api/v1/admin/oidc/pending/{id}/create`

Makes an ordinary, password-less account for a waiting sign-in and links it.
Optional body `{ "username": "jo" }`; without one the server makes a username
from the sign-in as an automatic account would get. A verified email is copied
onto the account. The row goes, and `user.oidc_create` is audited.

Response `201`: the new account as the admin's user object.

| Status | Meaning |
|---|---|
| `400` | an id that isn't a number, or a body that isn't valid JSON |
| `404` | the waiting sign-in is gone |
| `409` | `code: "username_taken"`; `code: "identity_linked"`: the sign-in was linked to an account meanwhile |

### `DELETE /api/v1/admin/oidc/pending/{id}`

Dismisses a waiting sign-in. The person's next attempt records it again, as a
new row. Response `204`; `404` when it is gone. Audited as
`oidc.pending_dismiss`, never with the email.

### `DELETE /api/v1/admin/users/{id}/identities/{identity_id}`

Unlinks one of an account's identities. The person can't sign in with it until it
is linked again. Their devices stay signed in. Response `204`. Audited as
`user.oidc_unlink`.

| Status | Meaning |
|---|---|
| `400` | an id that isn't a number |
| `404` | no such account, or no such identity on it |
| `409` | `code: "admin_needs_password"`: the account is an admin with no password, and this is an identity from the single sign-on that can run now, their way in. Set a password first |

## Admin: libraries & shares

All *Admin*.

### `GET /api/v1/admin/libraries`

All libraries in display order, wrapped as `{ "libraries": [ … ] }`, the
library object of [`GET /api/v1/libraries`](#get-apiv1libraries) plus
admin-only fields:

```json
{
  "libraries": [
    { "id": 1, "name": "Audiobooks", "root": "/srv/audiobooks",
      "kind": "books", "default_view": "hybrid", "sort_order": 0,
      "book_count": 812, "available": true, "from_config": true,
      "scan": { "running": false, "total": 812, "done": 812, "indexed": 3,
                "added": 1, "updated": 2, "moved": 0, "removed": 1 },
      "scan_schedule": "every:6h",
      "ignore_patterns": ["# publisher samples", "*.sample.mp3", "Extras/"],
      "metadata_source": "tags",
      "next_scan_at": "2026-10-04T15:00:00Z" }
  ]
}
```

- `book_count` (int) - books indexed in the library.
- `from_config` (bool) - whether `config.yaml` or the environment declares the
  library by name, so its name, root and deletion are locked (`409 config_library`).
- `available` (bool) - whether the root folder is reachable right now. It is
  `false` when the root is missing, unreadable, or doesn't answer within
  **2 seconds**; when it is an empty folder while books are still indexed
  under it (what an unmounted network share looks like); or when the last scan
  stopped at the [unavailable-root guard](../scanner.md#the-unavailable-root-guard)
  (a successful rescan clears that). A hung network mount can't stall the list:
  roots are probed in parallel, at most one probe per root runs at a time,
  each answer is cached for 15 seconds, and a probe already stuck past the
  timeout answers "not responding" at once for later requests.
- `folder_access` is an optional object on an offline admin library.
  For example, `{"server_user":"1234:2345","owner":"0:0"}` identifies the
  server account and the folder owner as numeric UID:GID strings. The bounded
  root check supplies `owner` when it can read it. A missing or unresponsive
  folder may have only `server_user`. Online libraries and systems without
  Unix IDs omit `folder_access`. The player library list also omits it.
- `scan` - the library's scan progress, the same object as
  [`GET /admin/libraries/{id}/scan`](#get-apiv1adminlibrariesidscan). The
  console polls this list (every second while any library is scanning or
  waiting in the queue) instead of each library's scan endpoint, which
  remains available.
- `scan_schedule` (string) - the library's scan schedule: `""` (none),
  `every:<N>h` (N = 1, 3, 6, 12 or 24 hours after the last scan started) or
  `daily:HH:MM` (server time zone). See
  [Scheduled scans](../scanner.md#scheduled-scans).
- `ignore_patterns` (string array, `[]` when none) - the library's
  [ignore rules](../scanner.md#ignore-rules), one pattern per entry, comments
  (`#` lines) included.
- `metadata_source` (string) - where the library's books take their title,
  author, series and series position from first: `"tags"` (the default: the
  files' tags, with the path filling what they leave empty) or `"path"` (the
  folder layout, `Author/Series/03 - Title`, with the tags filling what it
  leaves empty). See
  [Data model](../data-model.md#metadata-overrides-and-effective-values). Like
  the scan settings, it is not on the player's
  [`GET /api/v1/libraries`](#get-apiv1libraries).
- `readalong_from_narration` (boolean) - from 2.8.0, whether the Bridge may
  write an EPUB from the narration of a book with no ebook and make its
  read-along (see
  [Read-along from the narration](../../bridge/readalong.md#from-the-narration)).
  Always `false` for a podcasts library. Not on the player's library JSON.
- `next_scan_at` (RFC 3339, UTC) - when the next scheduled scan is due; omitted
  without a schedule.

### `POST /api/v1/admin/libraries`

Creates a library and queues its first scan in the
[job queue](../scanner.md#the-job-queue) (trigger `manual`; browsing via `/fs`
works immediately; the index fills in behind).

| Body field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | unique |
| `root` | string | yes | **server-local** filesystem path (mount network shares first) |
| `kind` | string | no | `books` (default) or `podcasts`; fixed after create |
| `default_view` | string | no | defaults to `"hybrid"` |
| `scan_schedule` | string | no | `""` (default), `every:<N>h` or `daily:HH:MM` - see `GET /admin/libraries`. Stored in canonical form (`every:06h` is saved as `every:6h`) |
| `ignore_patterns` | string array | no | ignore rules, one pattern per entry (an entry with line breaks is split into one pattern per line); lines are trimmed and blank ones dropped. At most 100 patterns of 200 bytes |
| `metadata_source` | string | no | `"tags"` (default) or `"path"` - see `GET /admin/libraries` |
| `readalong_from_narration` | boolean | no | from 2.8.0, `false` by default; a books library only (`true` on a podcasts library is `400 invalid_library_kind`). An older server refuses the field (`400 invalid request`) |

A new library goes last in the display order (`sort_order` one past the
highest, from 2.5.1). Response `201`: the created library (the player's library object; the scan
settings are not echoed; read them from
[`GET /admin/libraries`](#get-apiv1adminlibraries)). From 2.8.0 it carries
`readalong_from_narration`.

| Status | Meaning |
|---|---|
| `400` | `name and root are required`; `invalid request`; `code: "invalid_schedule"` (a schedule that isn't one of the forms above); `code: "invalid_pattern"` (too many patterns, one too long, one that matches nothing, or a malformed wildcard - the message names the line); `code: "invalid_metadata_source"` (a `metadata_source` other than `"tags"` or `"path"`) |
| `409` | `name already taken` (`code: "name_taken"`); also `name_taken` when the server's config declares a library by this name at another folder (the next start would give it the declared folder; the library is deleted, say, and not back yet) |

Invalid `kind` is `400 invalid_kind`. If either library is a podcast library,
equal, ancestor or descendant roots conflict (`409 root_overlaps`). From 2.7.0
the roots are compared as written and with their links resolved, by the
platform's rule for names (macOS and Windows ignore case, macOS a name's Unicode
spelling too), and a volume's root (`/`, `C:\`) holds every folder on it. A
rename that keeps the root skips the check, and overlaps already stored are
only logged at start. This also applies when moving a books root over a
podcast root. Two books libraries may share a folder or nest one inside the
other (their books are then listed twice, once in each): the server allows it,
and from 2.7.0 the console's Add library and folder edit ask first.

From 2.8.0 a podcasts library on a folder that already holds audio is
`409 folder_has_books`, and nothing is created (`library.CheckPodcastRoot`):

- An empty or missing folder is allowed. So is one whose audio is all in show
  folders, the top-level folders with a `feed.json` in them.
- The server runs the overlap check first, so a folder another library uses answers
  `root_overlaps`.
- The walk looks at most 4 folders deep, at 10,000 entries and for 5 seconds. It
  skips hidden folders, links to folders and a NAS's own folders (a recycle bin,
  snapshots). The server allows a folder it can't read or can't finish reading in
  that time.

Podcast libraries stay in this admin list regardless of the
player gate; book detection/export and admin book tools require books libraries
(`409 not_book_library` where applicable).

### `PUT /api/v1/admin/libraries/order`

Sets display order from an ordered id list (position 0 first); ids not listed
keep their order. This order is also the final de-duplication tiebreaker between
otherwise-equal copies of the same book (see [`GET /api/v1/search`](#get-apiv1search)).

Body: `{ "ids": [2, 1, 3] }`. Response `200`: `{ "libraries": [ … ] }` in the
new order. Each entry has the same fields as
[`GET /admin/libraries`](#get-apiv1adminlibraries), including optional
`folder_access` on offline entries.

### `PATCH /api/v1/admin/libraries/{id}`

Edits `name`, `root`, `default_view`, `scan_schedule`, `ignore_patterns`,
`metadata_source` and/or `readalong_from_narration` (the body fields of create).
An empty or omitted `name`, `root` or `default_view` keeps its current value; an
omitted `scan_schedule`, `ignore_patterns`, `metadata_source` or
`readalong_from_narration` keeps it too, while `""` / `[]` clears a
schedule or the ignore rules (`sort_order` is managed via `/order`).

Sending the existing `kind` is accepted; a different kind is
`400 kind_immutable`. Root changes enforce the same `409 root_overlaps` and
`409 folder_has_books` rules as create. An edit that keeps the folder is never
checked for audiobooks.

A library the server's config declares (`config.yaml`; no environment variable
declares one) keeps the name and
folder declared there, since every start upserts it by name
(`launcher.syncLibraries`) and the server never writes a library to
`config.yaml`. A different `name` or `root` on such a library is
`409 config_library`; the same values
resent write nothing, and its other settings stay editable. The console locks
the fields when the admin library row has `from_config: true`.
Renaming another library to a declared name at another folder is
`409 name_taken`.

`readalong_from_narration: true` on a podcasts library is
`400 invalid_library_kind`. Switching it off stops new read-alongs from the
narration only: what exists stays indexed and served. The console sends the field
only when it changes, since an older server refuses it.

A rescan is queued (trigger `change`) **only** when the root or the ignore rules
change, since those make the index stale. A rename, a new default view or a new
schedule doesn't rescan. Changing `metadata_source` updates the books from
their stored metadata. Admin edits and accepted community values stay on top.
See [A library's metadata source](../data-model.md#a-librarys-metadata-source).

Response `200`: the updated library (without the scan settings, as for
create, with `readalong_from_narration` from 2.8.0). When the edit queued a scan it adds `job`, the queued scan, as for
[`POST …/scan`](#post-apiv1adminlibrariesidscan); otherwise `job` is omitted.
On server version 2.7.0 or later, a PATCH that changes `metadata_source`
waits up to 20 seconds for the books to take the new source. Sending the
current source again returns immediately, even during that update. The
response includes `"resolving": true` while work is pending, including a
failed run awaiting retry, and omits the field otherwise. The console then
reports a pending switch as finishing in the background.
Errors are `400` (including `invalid_schedule`, `invalid_pattern` and
`invalid_metadata_source`), `404` and `409`, as for create.

### `DELETE /api/v1/admin/libraries/{id}`

Removes the library and everything indexed under it (books, files, chapters,
FTS rows). The cascade also removes every user's state keyed to it (progress,
bookmarks, notes, listening history and favourites), plus its folder overrides,
enrichment, metadata edits, custom covers and any share path rules pointing into
it. Its whole-library grant shares (`whole_library_id` = this library) are deleted
too, unless one also holds rules for another library, which it keeps granting as
an ordinary share (from 2.7.0 its grant mark is cleared). Audio files on disk are
untouched. `204 No Content`.

A library the server's config declares (see
[`PATCH`](#patch-apiv1adminlibrariesid) above) is `409 config_library` (from
2.4.1). Every start upserts it by name, so it would come back empty, with
everyone's progress, bookmarks and notes in it gone. Remove it from
`config.yaml` (or the app embedding the server) and restart instead. The console
disables its **Delete library...** with the reason.

An id with no library is `404 not_found` (`library not found`), with no audit row
(from 2.5.0; before, the delete answered `204` and recorded one).

### `PUT /api/v1/admin/libraries/{id}/folder-override`

Forces how the auto-detector classifies a folder, then rescans. `?path=`
required (must resolve inside the root).

Body: `{ "mode": "collection" }`. `"book"` = the folder is one multi-file
book; `"collection"` = one book per file inside it. On a folder with no audio
of its own whose audio is only in two or more disc folders directly in it,
`"book"` joins the discs into one book and the rescan carries their listening
state onto it (see [Joined books](../scanner.md#joined-books-disc-sets)); on
any other folder without audio it changes nothing. Clearing it splits the discs
out again.

`"book"` is refused, and nothing saved, while an Audible title's destination, an
account's template or an open backup in this library places audio in a disc
folder directly under `path`: `400 invalid_dest_path` with `reason:
"book_override"` ([Audible disc destinations](#audible-disc-destinations)).

Response `200`: `{ "status": "override set", "path": "…", "mode": "collection" }`.
`400` for any other mode or a path over 4096 bytes (`path is too long`, before
the library is looked up); `404` library not found. `503 share_not_answering`
(`Retry-After: 30`) when the library's drive or share doesn't answer. From 2.8.0 that look is
given up on after 10 seconds.

### `DELETE /api/v1/admin/libraries/{id}/folder-override`

Clears the override (back to auto-detection) and rescans. `?path=` required
(over 4096 bytes is `400 path is too long`).
Response `200`: `{ "status": "override cleared", "path": "…" }`.

### `GET /api/v1/admin/libraries/{id}/export`

Downloads the library's book list as a JSON **file**, in the envelope the
community metadata site ([meta.audiosilo.app](https://meta.audiosilo.app)) imports
on its Watching page, so a user can mark which entries of a series they own.
Advertised by the `export` [capability](#get-apiv1server). From 2.7.0 the export
reads everything on one database snapshot (`store.DB.WithReadTx`), so a scan
writing meanwhile can't make it skip or repeat a row.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `include` | string | - | A comma list, for the admin's own scripts: `paths` adds each row's `paths`, `tags` its `tags`, `description` its `description` (see below); `include=paths,tags,description` asks for all three, and repeating the param (`?include=paths&include=tags`) counts too. Any other value is `400` `include must be a comma list of "paths", "tags" and "description"`, so a typo never silently drops what was asked for |
| `copies` | string | `merged` | `merged` writes copies of the same book as one row (see the per-book notes); `separate` writes one row per copy (see below). Any other value is `400` `copies must be "merged" or "separate"` |

Unlike every other endpoint this one answers with a file download rather than a
plain JSON body:

| Header | Value |
|---|---|
| `Content-Type` | `application/json; charset=utf-8` |
| `Content-Disposition` | `attachment; filename="audiosilo-<library-slug>-<YYYY-MM-DD>.json"`, with `-private` before `.json` when the export holds paths or tags (`include=description` alone keeps the shareable name) |

```json
{
  "format": "audiosilo-books",
  "version": 1,
  "source": "audiosilo-server",
  "server_version": "1.4.2",
  "library": { "id": 1, "name": "My Books" },
  "exported_at": "2026-09-21T10:00:00Z",
  "books": [
    {
      "title": "Die Trying",
      "subtitle": "A Jack Reacher Novel",
      "authors": ["Lee Child"],
      "narrators": ["Dick Hill"],
      "series": "Jack Reacher",
      "series_position": "2",
      "published": "1998-07-13",
      "publisher": "Brilliance Audio",
      "language": "English",
      "abridged": false,
      "genres": ["Thriller"],
      "asin": "B002V0QK4C",
      "isbn": "9780553505405",
      "runtime_min": 612,
      "chapters": 24
    }
  ]
}
```

**The file is meant to leave the server**, so by default it carries
bibliographic facts only. It contains **no path, size, codec, format or any
other filesystem detail**, not even the library's root, and **not the
book's tags**, which are the owner's own notes ("Owned", "Read"). Genres are
facts about the book and stay. A regression test pins that, both ways: no path
or tag without its `include`, each with it.

With `?include=paths` each row also carries `paths`, the path of every copy that
collapsed into the row (index order), so a script can tie it back to the books;
the envelope's `library.id` names the library they are in (one export is one
library, so no row repeats it). With `?include=tags` each row carries its
`tags`:

```json
{ "title": "Die Trying", "…": "the facts above", "tags": ["Owned"],
  "paths": ["Lee Child/Jack Reacher/02 Die Trying", "Lee Child/Die Trying (MP3)"] }
```

With `?include=description` each row carries its `description`. It is opt-in
for size rather than privacy: a description is long and usually a publisher's
blurb, so the file to share stays lean.

With `?copies=separate` copies of the same book are not merged: each indexed
book is its own row with its own facts and (with `include=tags` /
`include=paths`) its own `tags` and a `paths` holding its own path alone, so a
script can act on one copy (move it, rewrite its tags) without the item
endpoint. A server from before `copies` ignores the param and answers merged
rows (it refuses `include=description` with a `400`, though), so a script that
needs one copy per row checks that each row's `paths` holds one path:

```json
{ "title": "Die Trying", "…": "this copy's facts", "tags": ["Owned"],
  "paths": ["Lee Child/Jack Reacher/02 Die Trying"] }
{ "title": "Die Trying", "…": "that copy's facts", "tags": ["To check"],
  "paths": ["Lee Child/Die Trying (MP3)"] }
```

The paths describe the server's folders (people's names, a share's layout) and
the tags are personal, so such a file is for the admin alone (hence the
`-private` filename): the console's **Export with file paths and tags...** asks
for `include=paths,tags,description&copies=separate` and warns not to attach it
to a public issue or upload it to the community site.

Per-book notes:

- Every field except `title` is omitted when it is unknown or empty, so a
  sparsely-tagged library yields short entries rather than blank ones.
- `authors` / `narrators` are lists. The index stores one string per book, so it
  is split only where it clearly holds several names: on `;`, ` & ` and ` and `
  always, and on a comma **only** when every resulting part still has at least
  two words. That keeps suffixed names such as `Alexandre Dumas, pere` and
  surname-first forms such as `Dumas, Alexandre` whole.
- `series_position` is a string so half-positions survive: `2` for book two,
  `2.5` for a novella between books, `1-3` for an omnibus numbered as a range
  (the metadata site's importer reads it as one). Omitted when there is no position.
- `series` / `series_position` are the book's main series. `series_list` is
  every series the book is in, the main one first when it has one, as
  `[{ "name", "position" }]` (`position` in the same string form, omitted when
  the book has none in that series). Present exactly when the player's
  [`Book.series_list`](#get-apiv1librariesidbooks) is, so a book in only its
  main series carries just `series`. In a merged row the main series and its
  position come from one copy (a later copy only fills a missing position in the
  same series), and `series_list` is every series any copy lists, the main one
  first, each once:

  ```json
  { "title": "The Colour of Magic", "authors": ["Terry Pratchett"],
    "series": "Discworld", "series_position": "1",
    "series_list": [ { "name": "Discworld", "position": "1" },
                     { "name": "Rincewind", "position": "1" } ],
    "published": "1983-11-24" }
  ```
- `runtime_min` is the book's duration in whole minutes (rounded);
  `chapters` is the number of indexed chapters. Both are omitted when unknown.
- `asin` / `isbn` come from the book's identifiers, including any a Bridge
  attached ([`PUT /bridge/libraries/{id}/enrichment`](#put-apiv1bridgelibrariesidenrichment)).
- `subtitle`, `published` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`), `publisher`,
  `language`, `abridged`, `genres`, (with `include=description`) `description`
  and (with `include=tags`) `tags` are the effective values, as on the player's
  [`Book`](#get-apiv1librariesidbooks) (`abridged` absent while unknown;
  `description` as [`/item`](#get-apiv1librariesiditem) sends it). The
  metadata site's importer reads `subtitle`, `publisher`, `language` and
  `abridged` and ignores keys it doesn't know (`genres`, `series_list`,
  `published`, `description`, `tags`, `paths`), so the envelope's `version`
  stays `1`.
- A multi-file (folder) book is **one** entry. By default (`copies=merged`)
  copies of the same book within the library also collapse to one entry, the
  same grouping search and "recently added" de-duplicate on. The entry takes
  each fact (`published`, `description` and `series_list` included) from
  whichever copy has it, and holds every copy's paths and tags.

`404 { "error": "library not found" }` for an unknown library; `403` for a
non-admin caller; `401` unauthenticated. The bearer token must be sent in the
`Authorization` header (the media-only `?token=` fallback does not apply here).

```sh
curl -OJ -H "Authorization: Bearer $TOKEN" \
  https://books.example.com/api/v1/admin/libraries/1/export

# For your own scripts: one row per copy, with paths, tags and descriptions
curl -OJ -H "Authorization: Bearer $TOKEN" \
  "https://books.example.com/api/v1/admin/libraries/1/export?include=paths,tags,description&copies=separate"
```

### `POST /api/v1/admin/libraries/{id}/scan`

Queues a rescan in the [job queue](../scanner.md#the-job-queue) (trigger
`manual`, started by the caller). Returns immediately: `202 Accepted` with the
job that will scan the library: the waiting one if the library already waits,
or a new one queued behind a running scan of it:

```json
{ "status": "scan started",
  "job": { "id": 7, "kind": "scan", "library_id": 1, "library_name": "Audiobooks",
           "trigger": "manual", "started_by": 1, "queued_at": "2026-10-04T09:12:44Z" } }
```

The job object is described under [`GET /admin/jobs`](#get-apiv1adminjobs).
`404` library not found. (The `job` key is new; the `status` text is unchanged.)

### `POST /api/v1/admin/scan`

Queues a scan of **every** library, in display order (trigger `manual`, started
by the caller); the queue runs them one at a time, with the same coalescing as
a single rescan. The console's "Check again" and "Rescan every library" are
this. No body. `202 Accepted`: `{ "jobs": [ … ] }`, one job per library (the
objects of [`GET /admin/jobs`](#get-apiv1adminjobs)).

### `GET /api/v1/admin/libraries/{id}/scan`

Progress of the library's (possibly running) scan:

```json
{ "running": true, "queued": true, "total": 812, "done": 394, "indexed": 6,
  "added": 2, "updated": 4, "moved": 1, "removed": 0 }
```

- `running` - a scan of the library is running now.
- `queued` (omitted when false) - a scan of the library waits in the job queue:
  behind another library's scan, or to run again after the current one.
- `total` / `done` - books discovered / books checked so far (`0` until
  discovery finishes).
- `added` / `updated` / `moved` / `removed` - what the scan has changed so far;
  `indexed` is `added + updated` (books written to the index, unchanged books
  are skipped).
- `unavailable` (omitted when false) - the last finished scan stopped at the
  [unavailable-root guard](../scanner.md#the-unavailable-root-guard), so
  nothing was pruned.

A scan an admin request queues (`POST …/scan`, creating a library, an edit
that changes the root or ignore rules, or setting or clearing a folder
override) reads as `queued` (or `running`) before that request
returns, so a status poll made right after it sees the scan.

### `GET /api/v1/admin/fs/dirs`

The add-library folder picker: the subfolders of an absolute path on the
**server's** filesystem. `?path=` is the folder to list; empty means the
filesystem root (`/`, or the working directory's drive on Windows).

```json
{
  "path": "/srv",
  "parent": "/",
  "dirs": [
    { "name": "audiobooks", "path": "/srv/audiobooks" },
    { "name": "Podcasts", "path": "/srv/Podcasts" }
  ]
}
```

- **Folders only**, never files: no sizes, owners or timestamps. Hidden
  (dot) folders are skipped; symlinks that resolve to folders are included.
- Sorted case-insensitively by name; `path` values are absolute, in the
  server's own path syntax, and `path` itself is the cleaned request path.
- `parent` is omitted at a filesystem root.
- At most **1,000** entries; `truncated: true` (otherwise omitted) when there
  were more.
- From 2.7.0 the listing runs behind a bounded lister (`library.DirLister`: 4
  listings at once on each mount, 5 seconds each), so a folder on a hung mount
  answers `404 folder_unreadable` at the time-out rather than holding the
  request. A hung listing keeps its slot until it returns, and folders on the
  other mounts list as usual. The
  [setup preview](#post-apiv1adminsetuppreview)'s root check shares it.

| Status | Meaning |
|---|---|
| `400` | `path must be absolute` (`code: "path_not_absolute"`) - a relative `path` |
| `404` | `folder not found or not readable` (`code: "folder_unreadable"`) - missing, not a folder, unreadable by the server, or not answering within 5 seconds (the OS error is not echoed) |
| `401` / `403` | anonymous / non-admin |

On a `404 folder_unreadable`, the response can include the same
`folder_access` object as an [offline admin library](#get-apiv1adminlibraries).
For example:

```json
{
  "error": "folder not found or not readable",
  "code": "folder_unreadable",
  "folder_access": { "server_user": "1234:2345", "owner": "0:0" }
}
```

Bounds rationale: an admin can already point a library at any folder and then
browse it, so listing folder names reveals nothing new to that role.

### `GET /api/v1/admin/shares`

All shares (with their path rules and who has them):

```json
{
  "shares": [
    {
      "id": 2,
      "name": "Fantasy shelf",
      "description": "Sam's corner",
      "read_only": true,
      "paths": [ { "library_id": 1, "path": "Brandon Sanderson" } ],
      "member_ids": [4, 7]
    },
    {
      "id": 5,
      "name": "Library: Audiobooks",
      "description": "Whole library",
      "read_only": false,
      "paths": [ { "library_id": 1, "path": "" } ],
      "whole_library_id": 1,
      "member_ids": [4]
    }
  ]
}
```

A rule's `path: ""` means the whole library. `member_ids` lists the ids of the
users the share is granted to (`[]`, never `null`, when none). The single-share
`GET /admin/shares/{id}` does not carry it.

`whole_library_id` (omitted for ordinary shares) marks the shares a
whole-library grant ([`POST /admin/library-access`](#post-apiv1adminlibrary-access))
creates: the id of the library it grants whole. Clients list those as library
access rather than as named shares, by this field, not by the share's name or
rules (a share an admin fills with a whole library stays an ordinary share).
`GET /admin/shares/{id}` and the `shares` of
[`GET /admin/users/{id}`](#get-apiv1adminusersid) carry it too. Migration 0015
added the column and backfilled the existing `Library: <name>` grant shares.
The mark stays only while the share holds that library's `""` rule (from 2.7.0,
see `0081` in [Data model](../data-model.md#migration-policy-append-only)), so the console lists
a grant without it among the named shares.

### `POST /api/v1/admin/shares`

Creates a share, optionally with initial path rules (inserted atomically; a
bad rule rolls the whole thing back).

A name can contain up to 200 characters. A share description can use up to 1 MiB. A longer name
returns 400 `invalid_name`. A path selection accepts up to 1,000 paths of at most 4,096 bytes
each. An oversized body (over 4,225,536 bytes) or selection returns 400 `too_large`. A single
overlong path returns 400 `path is too long`. The server shortens a whole-library grant’s
generated name on a character boundary.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | unique |
| `description` | string | no | |
| `read_only` | bool | no | |
| `paths` | array | no | `[ { "library_id": 1, "path": "Brandon Sanderson" } ]` |

Response `201`: the full share (with `paths`). `409` `name already taken`
(`code: "name_taken"`).

### `GET /api/v1/admin/shares/{id}`

One share with its `paths`. `404` if missing.

### `PATCH /api/v1/admin/shares/{id}`

Updates share metadata. An empty `name` keeps the current one, but
`description` and `read_only` are **replaced with whatever the body says**
(send the full desired values). Path rules are *not* editable here; use the
`/paths` sub-routes. Response `200`: the updated share. `404` / `409`
(`name_taken`).

### `DELETE /api/v1/admin/shares/{id}`

Deletes the share; its path rules and user grants cascade. `204 No Content`.

### `POST /api/v1/admin/shares/{id}/paths` · `DELETE /api/v1/admin/shares/{id}/paths`

Adds / removes one path rule. Body for both:

| Body field | Type | Required | Notes |
|---|---|---|---|
| `library_id` | int | yes | |
| `path` | string | no | `""` = whole library |

`POST` also takes several rules at once, `{ "rules": [{ "library_id": 1, "path": "…" }, …] }`
(1 to 1000), added in one transaction: all or none. The console uses it to add a
selection of books to a share.

Response: `204 No Content`. `400` when a `library_id` is missing/zero (nothing is
added), or with code `too_large` for more than 1000 rules. `409` with code
`library_grant` on a whole-library grant (a share with `whole_library_id`): its
rules change only by granting or revoking the library
([`POST /admin/library-access`](#post-apiv1adminlibrary-access)). From 2.7.0 a
`DELETE` of a **stray** rule on a grant (any rule but the grant's own whole
library, which older versions let an admin add) removes it like any other;
only the grant's own rule is `409 library_grant`. A grant share that no longer
holds its own rule is an ordinary share: deleting its library clears the mark,
and migration `0081` cleared the marks older versions left.

### `POST /api/v1/admin/share-access` · `DELETE /api/v1/admin/share-access`

Grants / revokes a share to/from a user. Body:
`{ "user_id": 4, "share_id": 2 }`. Response: `204 No Content`.

### `POST /api/v1/admin/library-access`

Convenience sugar: grants a user an entire library by creating/granting a
whole-library share under the hood. Body:
`{ "user_id": 4, "library_id": 1 }`. Response: `204 No Content`.

The grant share is found by `whole_library_id` first, so it survives a library
rename. Failing that, an **unmarked** share the grant itself could have made is
reused as a fallback (and then marked). Such a share has the description
`Whole library` and is named `Library: <name>` (made before the column existed) or
`Library: <name> (<library id>)` (left by an interrupted grant).

Marked or not, a share is reused only when its one path rule is this library's
whole-library rule (`""`), or when it has no rules and nobody holds it. Anything
else is left exactly as it is, because adding the whole-library rule to it would
widen what its holders see or hand its other rules to the new user. That covers:

- an admin's own share that happens to be named `Library: <name>` and covers a
  folder;
- a grant since narrowed to a folder;
- a share that also covers another library;
- an empty share someone holds.

A share marked for a *different* library is never reused either, because that
would hand this library to everyone who has that one.

When no share qualifies, a new grant share is made. If `Library: <name>` is
already taken (by a share that didn't qualify, or by another library's grant
after a rename), it is named `Library: <name> (<library id>)` instead. From
2.5.0, when that is taken too, it is named `Library: <name> (<library id>) 2`,
`3` and so on (`grantName`, up to 20 names); the name is internal, since clients
show the library's own name. From 2.5.0 the new share is created with its
whole-library rule and its `whole_library_id` mark in one transaction
(`createWholeLibraryShare`), so an interrupted grant never leaves a share without
its rule, and the transaction looks for a grant share again first, so first grants
sent together share one share. Errors: `404` for an unknown library; `409` with
`code: name_taken` only if every one of those names is taken.

## Admin: catalog

All *Admin*. The queries behind the admin console's Library and Book screens
(see [Built-in web UI](../web-ui.md#what-the-console-has-today)). They
see **every** library (no share scoping) and address books by
`(library_id, path)` like everything else. The internal book id only ever
travels inside an opaque cursor.

Metadata edits are **overrides stored in the database**, keyed by path: no file
on disk is ever modified. Each edit is a lock: a rescan re-reads the file but
re-applies the edit in the same transaction, so the edited value is what players,
search and the export see until it is reverted. See
[Data model](../data-model.md#metadata-overrides-and-effective-values) for how
the layering works.

The overridable fields, with the rules a value must pass. Setting a field to
`""` is an edit too (the field is held blank, whatever the scan finds); to go
back to the scanned value, **revert** it instead.

| Field | Rule |
|---|---|
| `title` | required (cannot be emptied), at most 500 characters, no control characters |
| `subtitle`, `author`, `narrator`, `series`, `publisher` | at most 500 characters, no control characters |
| `language` | a language name or code (`English`, `en-GB`), at most 64 characters, no control characters. Refused: `must be a language name or code, at most 64 characters` |
| `abridged` | `"true"`, `"false"` or `""` (unknown; stored as `NULL`), any case. Refused: `must be "true", "false" or empty` |
| `genres`, `tags` | a JSON list of strings (`["Fantasy","Epic"]`), `""` for none. Each label is trimmed with its inner spacing collapsed, blanks dropped, and kept once by its key (lowercased, spacing collapsed), the first spelling winning; at most 64 characters each, no control characters, at most 50 labels. Stored as canonical JSON without HTML escaping, `""` for an empty list. Refused: `must be a list of names`, `a label must be at most 64 characters, with no control characters`, `too many labels (at most 50)`. To change a list without replacing it, use `add` / `remove` ([bulk edit](#post-apiv1adminbooksbulk)) |
| `series_index` | a number from 0 to 100000 (`2`, `2.5`), or a **range** for an omnibus: two numbers apart by a hyphen or an en dash, spaces allowed (`1-3`, `1 - 3`, `1–3`), with 0 < start < end ≤ 100000 and end - start ≤ 100. Stored in its shortest form (`2.5`, `1-3`), `""` for none. Refused: `invalid_override` with the reason `must be a number from 0 to 100000, or a range like 1-3` |
| `more_series` | the other series the book is in beyond `series`: a JSON list of `{"name": string, "position": number, "position_end"?: number}` (position 0 = none, else 0 to 100000; `position_end` a range's end, by the `series_index` rules), at most 20; names trimmed and checked like `series`, blank names dropped, each name kept once (the first). Stored as canonical JSON (`[{"name":"City Watch","position":1}]`, `[{"name":"Box Sets","position":1,"position_end":3}]`), `""` for none. Only an edit or a community match sets it; tags give one series |
| `published` | `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, and a real date |
| `description` | at most 20000 characters; line breaks and tabs kept, other control characters refused |
| `asin` | 10 letters or digits (uppercased) |
| `isbn` | an ISBN-10 or ISBN-13; hyphens and spaces are stripped, `x` uppercased |

Values are trimmed. From 2.7.0 a value made only of invisible characters (such as
U+200B, U+FEFF or U+3164) is empty: a title is refused, and a genre, tag or other
series name is dropped. Visible text is kept whole (an inner joiner, an emoji's
variation selector). The player's book JSON carries the effective `published`,
`subtitle`, `publisher`, `language`, `abridged`, `genres` and `tags` on every
book and `description` on [`/item`](#get-apiv1librariesiditem) only.

Every field reports a **source**: `path` (a scanned value equal to what the
folder and file names yield), `tag` (any other scanned value, from the
file's embedded tags), `abs` (from an Audiobookshelf `metadata.json` in the
book's folder), `edited` (typed by an admin), `community` (accepted from
a community-metadata match, or an ASIN/ISBN attached through
[enrichment](#put-apiv1bridgelibrariesidenrichment)), or `""` when the field has
no value. The scan does not store sources; `path` vs `tag` is worked out when
the book is read, by the same rule for every book, so a tag that happens to
match the folder name reads as `path`.

### `GET /api/v1/admin/books`

A page of books across every library, filtered, searched and sorted,
keyset-paginated over the chosen ordering (never OFFSET, so a deep page costs
what the first does).

With `issue=no_chapters`, eligible book rows can carry `detect_job` so Health can show the state of chapter detection.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `library_id` | int | - | one library; a non-positive or non-integer id is `400` |
| `q` | string | - | full-text search over title/author/series/narrator/genres/tags, the same prefix matching as [`/search`](#get-apiv1search); punctuation-only input filters nothing |
| `author` · `series` · `narrator` | string | - | the effective value: `series` the main series, or one its `more_series` names, in any spelling (case, accents, punctuation and spacing aside, as [`/series`](#get-apiv1librariesidseries) groups them); `author` and `narrator` the whole credit or one of the people it names, exactly (as the [player's list](#get-apiv1librariesidbooks)) |
| `genre` · `tag` | string | - | a genre (tag) the book has, one value each, case-insensitive with spacing collapsed, as on the [player's list](#get-apiv1librariesidbooks) |
| `format` | string, repeatable | - | `?format=m4b&format=mp3`; at most 50 values |
| `codec` | string, repeatable | - | ffprobe codec name (`aac`, `mp3`, …); at most 50 values |
| `direct_playable` | `true`\|`false` | - | the book's codec plays in browsers (an unknown codec counts as playable) and no file of it is in a container no browser plays (`.mka`), judged on the stored files: an MP3-in-`.mka` book the stream remuxes still counts as `false` here |
| `has_cover` | `true`\|`false` | - | a sibling image, embedded art or a custom cover |
| `has_chapters` | `true`\|`false` | - | **more than one** chapter (every single-part book has one) |
| `matched` | `true`\|`false` | - | the book has an ASIN or an ISBN, or (from 2.6.0) a recorded community match without one (a `book_matches` row, see [`community_match`](#get-apiv1adminlibrariesidbook)) |
| `edited` | `true`\|`false` | - | the book has a metadata edit, a chapter-title edit on a chapter it still has (one on an index a rescan dropped is dormant and doesn't count), or an edited chapter list that applies (`chapters_source` `edited`; a dormant one doesn't count) |
| `min_duration` · `max_duration` | number (seconds) | - | inclusive bounds; `0` means no bound |
| `added_after` | date | - | inclusive lower bound on `added_at`: `YYYY-MM-DD` (used as is) or an RFC 3339 time (any offset; converted to UTC before comparing) |
| `added_before` | date | - | exclusive upper bound, same formats |
| `issue` | string | - | one [Health issue](#get-apiv1adminissues) kind's books: `scan_error`, `suspect`, `split_discs` (one row per split book: its first disc), `no_cover`, `unmatched`, `unknown_asin`, `series_spellings`, `no_chapters`, `detailed_chapters` or `transcode` (not `duplicate`, which comes as groups from [`/admin/issues/duplicates`](#get-apiv1adminissuesduplicates)). Books an admin ignored for that kind are left out. An ignored `split_discs` set leaves out its first disc, whichever disc that is. Any other value is `400 unknown issue` |
| `issue_ignored` | `true`\|`false` | - | with `issue`, list **only** the books an admin ignored for it; without `issue` it is `400 issue_ignored needs an issue` |
| `sort` | string | `title` | `title` \| `author` \| `surname` \| `series` \| `narrator` \| `published` \| `added` \| `duration` \| `size` |
| `order` | string | `asc` | `asc` \| `desc` |
| `limit` | int | `60` | ≤ 0 or > 200 falls back to 60 |
| `cursor` | string | - | `next_cursor` from the previous page |

Text sorts are case-insensitive. The `author`, `surname`, `series`, `narrator`
and `published` sorts put books with that field blank **last** in either
direction (`order=desc` reverses the named books, not where the blanks go). They
break ties as follows:

- `author`: by author, then series, series position and title.
- `surname`: by the author's surname first (the first name of a co-credit;
  "Ursula K. Le Guin" and "Le Guin, Ursula K." under L, a "Jr." ignored), then
  author as written, series, position and title.
- `series`: by series, position, then title.
- `narrator`: by narrator, then title.
- `published`: oldest first by the book's release date, then series, position and
  title, with a bare year before that year's dates. The release date is its
  `published` value, else the date its file tags give (usually the recording's,
  never shown on the wire). With `series=`, `sort=series`
orders by each book's position *in that series* (its main one or one of its
`more_series`), unnumbered last, then title.

A filter that can't be parsed (`has_cover=yes`, `min_duration=-1`,
`added_after=last week`, an unknown `sort` or `order`) is a `400` with a message
naming the parameter. It is never silently dropped, which would show an
unfiltered list as if it were filtered. More than 50 `format` or `codec` values
is a `400` too (`too many format or codec values`).

```json
{
  "books": [
    {
      "library_id": 1,
      "library_name": "Audiobooks",
      "path": "Andy Weir/The Martian",
      "is_folder": true,
      "title": "The Martian",
      "subtitle": "",
      "author": "Andy Weir",
      "narrator": "R. C. Bray",
      "authors": ["Andy Weir"],
      "narrators": ["R. C. Bray"],
      "series": "",
      "series_index": 0,
      "series_list": [],
      "published": "2011",
      "publisher": "Podium Audio",
      "language": "English",
      "abridged": null,
      "genres": ["Science Fiction"],
      "tags": ["Owned"],
      "duration": 38040.5,
      "format": "m4b",
      "codec": "aac",
      "direct_playable": true,
      "size": 304112640,
      "added_at": "2026-05-14T09:12:44Z",
      "has_cover": true,
      "custom_cover": false,
      "cover_color": { "bg": "#1d2a44", "accent": "#e8a33c", "on_accent": "#000000" },
      "cover_version": "3f9a1c07be",
      "chapter_count": 27,
      "file_count": 1,
      "asin": "B00B5HZGUG",
      "isbn": "",
      "matched": true,
      "edited": true,
      "edited_fields": ["narrator"],
      "scan_error": "probe_failed",
      "scan_error_file": "Andy Weir/The Martian/The Martian.m4b",
      "scan_error_detail": "[mov,mp4,m4a,3gp,3g2,mj2] moov atom not found; Invalid data found when processing input",
      "chapters_source": "files",
      "chapters_check": "refine"
    }
  ],
  "next_cursor": "eyJzIjoidGl0bGUiLCJ2IjpbIlRoZSBNYXJ0aWFuIl0sImlkIjo0MTJ9"
}
```

- Every field is always present (empty string / `0` / `false` when unknown),
  except `cover_color`, `cover_version`, the four Health fields below, `chapters_check`,
  `chapter_choice` and `ebook`, which are omitted when empty or `0`.
  `path` is the book path (the player's `rel_path`).
- `custom_cover` - an admin uploaded a cover; `has_cover` includes it.
- `series_list` - every series the book is in, `[{"name", "position", "position_end"?}]`: its main
  `series` first (at `series_index`), then its `more_series`, each name once; `[]`
  for none. `series_index_end` (omitted otherwise) and an entry's `position_end`
  are a range's end, as on the player's `Book`.
- `cover_color` - the colours read from the cover art, as on the player's `Book`
  (`bg`, plus `accent` and `on_accent` when the art has a vibrant colour that
  reads on it). Omitted until the server has read the current art's colour, from a
  thumbnail or in the [background colour pass](../media.md#the-background-colour-pass).
  The book page (`GET /admin/libraries/{id}/book`) carries it too.
- `cover_version` - from 2.5.1, the book's
  [`cover_version`](#get-apiv1librariesidbooks), the same value the player's
  `Book` has: a short token that moves when the cover art does, so a client can
  key cached thumbnails by it. Omitted for a book with no art identity yet. The
  duplicates groups' copies and the book page's `book` carry it too.
- `matched` - the book has an ASIN or ISBN, or a recorded community match (a store
  listing with neither, from 2.6.0): the same rule as the `matched` filter
  (`catalog.matchedExpr`). The community chapter check finds a book by its ASIN or
  ISBN alone, so check `asin` / `isbn` for it, not `matched`. `/meta` also reads
  the recorded match, so it can answer a `matched` book with neither identifier.
- `abridged` - `true`, `false`, or `null` while nothing says (always present,
  unlike the player's `Book`, which omits it). `genres` and `tags` are `[]` for
  none.
- `edited_fields` - the fields with an override (an edit or an accepted community
  value), `[]` when none; `edited` is also true for a chapter-title edit alone,
  or an edited chapter list that applies.
- `file_count` is `1` for a single-file book.
- `scan_error` - the first problem reading the book's files on its last
  indexing:
  - `unreadable`: a file couldn't be opened, or its read was cut short on a share
    that stopped answering (`reading it timed out`, or `too many earlier reads
    from the same drive or share are stuck, so it wasn't tried`);
  - `empty_file`: 0 bytes;
  - `probe_failed`: ffprobe couldn't read it.

  Admin book reads (Health's `GET /admin/books?issue=scan_error` rows, the
  book detail and the re-read answer) add `scan_error_code: "probe_timeout"`
  to a `probe_failed` that was an ffprobe timeout
  ([Read problems](../scanner.md#read-problems)); other problems omit it.

  `scan_error_file` is the library-relative file. `scan_error_detail` is the OS's,
  the scan's or ffprobe's own message, and may be empty for `empty_file`. An
  ffprobe message keeps every distinct line ffprobe printed, joined with `"; "`, at
  most 300 bytes, with FFmpeg's context address (`@ 0x...`) dropped. [Read problems](../scanner.md#read-problems)
  covers which book details a scan can update and when it retries the file.
- `suspect_parts` - set (to 2 or more) when a folder book's parts look like
  that many separate books (see
  [Folders that may hold several books](../scanner.md#folders-that-may-hold-several-books)).
- `chapters_source` - where the book's chapters come from now: `files` (the
  scan's own), `community` (a community chapter list fitted onto the audio),
  `generated` (the chapters a Bridge found in the narration) or `edited` (an
  admin's list from the chapter editor). The console's Health `no_chapters` rows
  offer no **Detect chapters** for an `edited` book.
- `chapter_choice` - the admin's choice of chapter source on the book page,
  `files` or `community`; omitted when it is automatic. Chapters found in the
  narration stand in only with no choice, so the console's Health `no_chapters`
  rows offer no **Detect chapters** for a book with one (and a `chapters.detect`
  job for it is `409 chapters_chosen`).
- `ebook` - from 2.5.0, the book's ebook as on the player's `Book`:
  `{"path", "size"}`, omitted when the book has none. It comes from
  `books.ebook_path` and, since `0058`, `books.ebook_size`, recorded with it. The
  book page's `book` carries it too, for its Files card and hero chip and the
  Read-along card's gate. The book page's `book` also carries `readalong`, as on
  the player's [`/item`](#get-apiv1librariesiditem); a list row never does.
- `chapters_check` - the status of the book's last
  [community chapter check](../community-chapters.md): `fill`, `titles`,
  `refine`, `restructure`, `same`, `length_mismatch`, `structure_mismatch`,
  `crosses_files`, `no_match` or `unavailable`; omitted when it was never
  checked. The console's `no_chapters` rows use it to say why community
  chapters weren't used.
- The cursor names the ordering it was minted for: replaying it with another
  `sort` or `order` (or a malformed one) is `400 invalid cursor`. Changing the
  filters between pages is not detected, so restart from the first page when
  they change. `next_cursor` is omitted on the last page.

### `GET /api/v1/admin/books/facets`

The facet panel for the same filter parameters as
[`GET /admin/books`](#get-apiv1adminbooks) (`sort`, `order`, `limit` and
`cursor` don't apply). Each dimension is counted **with every other filter
applied but its own**, so a facet shows what each choice would give; `total` is
the count with all filters applied.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `only` | string | - | from 2.7.0: `total` answers `{"total": 812}` alone, the count with all filters applied, without counting a facet (the console's "N this week" on Books). Any other value is `400 only must be total` |

```json
{
  "total": 812,
  "libraries": [ { "library_id": 1, "count": 744 }, { "library_id": 2, "count": 68 } ],
  "formats": [ { "value": "m4b", "count": 701 }, { "value": "mp3", "count": 111 } ],
  "codecs": [ { "value": "aac", "count": 690 }, { "value": "mp3", "count": 111 }, { "value": "", "count": 11 } ],
  "direct_playable": { "yes": 806, "no": 6 },
  "has_cover": { "yes": 790, "no": 22 },
  "has_chapters": { "yes": 650, "no": 162 },
  "matched": { "yes": 401, "no": 411 },
  "edited": { "yes": 37, "no": 775 },
  "genres": [ { "value": "Fantasy", "count": 214 }, { "value": "Science Fiction", "count": 98 } ],
  "tags": [ { "value": "Owned", "count": 40 } ]
}
```

`formats` and `codecs` are ordered by count, largest first (a `""` value is a
book whose codec was never probed). `genres` and `tags` count books by label key
(case and spacing aside), each named by the spelling most of its books use (ties
alphabetical), largest first with ties alphabetical, and hold at most the 100
most common; `[]` when no book has one. Each is counted with every filter but its
own (`genre` for `genres`, `tag` for `tags`). The `q`, `author`, `series`,
`narrator`, duration and added-date filters apply to every dimension. `400` for an
unparseable filter, as for the list.

### `POST /api/v1/admin/books/bulk`

Applies the same field edit to every book in the request, in one
transaction: every book is edited or none is.

Select up to 1,000 books. Each path is at most 4,096 bytes. The edit itself can use up to 1 MiB.
The whole body can use 5,274,112 bytes. An oversized list, edit or request returns 400
`too_large`. A single overlong path returns 400 `path is too long`.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `books` | array | yes | `[ { "library_id": 1, "path": "Andy Weir/Artemis" } ]`, at most 1000 |
| `set` | object | one of `set` / `revert` / `add` / `remove` / `chapter_source` | field → value, for the fields above |
| `revert` | array | one of these | field names to put back to what the scan found |
| `add` | object | one of these | label field (`genres`, `tags`) → labels to add to **each book's own** effective list: `{"tags": ["Owned", "Book club"]}`. A label the book already has (any case) is skipped. Cleaned and bounded as an edit of the field is |
| `remove` | object | one of these | label field → labels to take out of each book's list, matched case-insensitively with spacing collapsed: `{"tags": ["read"]}` removes `Read` |
| `chapter_source` | string | one of these | where every book's chapters come from: `"community"`, `"files"` or `"auto"` (as on [`PATCH …/book`](#patch-apiv1adminlibrariesidbook)). The console's Health "Use detailed chapters" sends `"community"` |
| `source` | string | no | `"edited"` (default) or `"community"` |

```json
{
  "books": [
    { "library_id": 1, "path": "Sanderson, Brandon/Elantris" },
    { "library_id": 1, "path": "Brandon Sanderson/Warbreaker" }
  ],
  "set": { "author": "Brandon Sanderson" }
}
```

Response `200`: `{ "updated": 2 }`, the number of distinct books edited
(entries naming the same library and path, after the path is cleaned, count
once).

| Status | Meaning |
|---|---|
| `400` | `books is required`; `nothing to change`; `invalid request` (malformed body or an unknown key); `code: "too_large"` for more than 1000 books; `code: "invalid_override"` with `field` for a value that fails its rule (`field: "chapter_source"` for a source other than the three), or with `field: "chapters"` for any chapter edit (`chapter titles can only be edited one book at a time` - chapter indexes are per book), or with `field: "match"` for a `match` (`a community match is recorded one book at a time`, an unlink included; from 2.6.0) |
| `404` | `code: "book_not_found"` - one of the paths is not an indexed book (nothing was changed) |

A field cannot be both set and reverted in one request (`invalid_override`).
Reverting a field that has no edit is a no-op.

`add` and `remove` exist because a bulk `set` of `tags` would give every book the
same list, wiping each one's own. For each book they merge into its current
effective list: the labels removed, then the new ones appended in the order given.
The result is written as an `edited` (or `community`) override of that field, only
where the list changes. Adding a tag a book already has leaves it untouched, with
no override written.

Each is refused with `400` `code: "invalid_override"` and `field` set when it:

- names a field other than `genres` or `tags` (`only genres and tags take add`);
- names a field the request also sets or reverts
  (`cannot be set or reverted and changed by add at once`);
- names one label in both (`a label cannot be added and removed at once`);
- would leave a book with more than 50 labels (`too many labels (at most 50)`). The
single-book [`PATCH …/book`](#patch-apiv1adminlibrariesidbook) takes `add` and
`remove` too, by the same rules.

```json
{
  "books": [
    { "library_id": 1, "path": "Andy Weir/The Martian" },
    { "library_id": 1, "path": "Andy Weir/Artemis" }
  ],
  "add": { "tags": ["Owned"] },
  "remove": { "tags": ["To buy"] }
}
```

A bulk edit of `series` (without `more_series`) makes the
[series swap](#patch-apiv1adminlibrariesidbook) one book at a time: only the
books whose `more_series` lists the new series swap; the others simply get the
new main series. One book whose old main series can't be listed refuses the whole
request: `400` `code: "invalid_override"` with `field: "series"`, its `error`
ending with that book's path in parentheses.

### `POST /api/v1/admin/books/merge`

Replaces source spellings with a target spelling. In one transaction, the
server selects the matching books and sets the field to the target as an
`edited` override, so every book changes or none does. Audited as
`book.bulk_edit` with `merged`
([Audit log](../backups-and-notifications.md#audit-log)), only when books
changed.

| Body field | Meaning |
|---|---|
| `field` | Required. One of `author`, `narrator` or `series`. |
| `sources` | Required. An array of 1 to 1,000 nonblank spellings. Each must exactly match the whole effective credit or main series name to select a book. For `series`, all sources must have the same series key as the target. |
| `target` | Required. The spelling to keep. The server trims it and requires a nonblank value of at most 500 characters with no control characters. |
| `library_id` | Optional integer. A positive ID selects one book library. Zero or omission selects all book libraries. |

For example, a source of `Weir, Andy` matches that author credit in full. A
longer co-credit containing that name keeps its spelling. Books that already
use the target are excluded.

```json
{
  "field": "author",
  "sources": ["Weir, Andy", "A. Weir"],
  "target": "Andy Weir",
  "library_id": 1
}
```

The `200` response contains only the books that changed, or `{"books":[]}`
if none matched. Keep this list for Undo. Each `previous` is the field's prior
override value, or `null` if it had none. A prior override includes its
`source` (`edited` or `community`).

```json
{
  "books": [
    { "library_id": 1, "path": "Andy Weir/Artemis", "previous": null },
    { "library_id": 1, "path": "Andy Weir/The Martian", "previous": "A. Weir", "source": "community" }
  ]
}
```

| Status | When it applies |
|---|---|
| `400` | `too_large` if more than 5,000 books would change, more than 1,000 sources are supplied or the body exceeds 1 MiB. The server writes nothing. |
| `400` | Malformed JSON or an unknown key returns `invalid request`. A validation failure returns `invalid_override` with `field`: `field` for an unknown field name, `library_id` for a negative ID, `sources` for an empty list, a blank source or unrelated series names, `target` for a blank target, and the merged field's own name (`author`, `narrator` or `series`) for a target that is too long or holds control characters. |
| `401` / `403` | anonymous / non-admin |
| `404` | The supplied library ID is unknown. The response is `{"error":"library not found"}`. |
| `409` | `not_book_library` if the ID belongs to a podcast library. |

### `POST /api/v1/admin/books/merge/undo`

Send the original `field` and `target` with the `books` array
from the merge response. Each book's `library_id` and `path` set the scope.
The server counts a repeated path in the same library once.

```json
{
  "field": "author",
  "target": "Andy Weir",
  "books": [
    { "library_id": 1, "path": "Andy Weir/Artemis", "previous": null },
    { "library_id": 1, "path": "Andy Weir/The Martian", "previous": "A. Weir", "source": "community" }
  ]
}
```

If the current override still equals the target, Undo restores the prior
value with its original source. For `previous: null`, it removes the override
so the field follows its underlying metadata again. Undo restores eligible
books in one transaction, so a write failure restores none. Audited as
`book.bulk_edit` with `revert`, only when it restored books.

The `200` response counts restored books and lists every skip by library,
path and reason. The list is empty when all books were restored.

```json
{
  "restored": 1,
  "skipped": [
    { "library_id": 1, "path": "Andy Weir/Artemis", "reason": "changed" }
  ]
}
```

- `changed` means the field's override now differs from the target or someone
  has removed it. Undo preserves the current value.
- `not_found` means no book is indexed at that library and path, for example
  after a scan found that the book had moved. Other eligible books still go back.

Undo returns `400` with `too_large` for more than 5,000 entries in `books`
or a body over 36,185,536 bytes. Malformed JSON or an unknown key returns `400` with
`invalid request`. An empty list or invalid field, target or prior override
returns `400` with `invalid_override`, and the `401` / `403` rule is the
merge's. An unknown or podcast library is not an error here: its books are
skipped as `not_found`.

### `GET /api/v1/admin/authors` · `GET /api/v1/admin/narrators`

The distinct authors (or narrators) with their book counts and total duration,
plus spellings that look like the same person. `?library_id=` narrows to one
library (all libraries when absent; a non-positive or non-integer id is `400`;
from 2.7.0 a library that doesn't exist is `404 not_found`, not an empty list).
The console treats a stale `?library=` as all libraries.

```json
{
  "authors": [
    { "name": "Brandon Sanderson", "books": 14, "duration": 1204112.6 },
    { "name": "Sanderson, Brandon", "books": 2, "duration": 140221.0 }
  ],
  "merge_suggestions": [
    { "names": ["Brandon Sanderson", "Sanderson, Brandon"], "suggested": "Brandon Sanderson", "books": 16, "other_books": 2 }
  ],
  "unknown": 3
}
```

The narrators route uses the key `narrators` instead of `authors`.

- A name is one **person**: a credit counts for each person it names, so a
  `Michael Kramer & Kate Reading` book counts once for Michael Kramer and once
  for Kate Reading, and the `narrator` filter finds it by either. The split is
  deliberately shy: `;`, ` & ` and ` and ` always split, a comma only when every
  part is a full name (two words or more), so `Alexandre Dumas, pere` and
  `Sanderson, Brandon` stay one person. A name given twice in a credit counts
  once. Names are exact (`kate reading` is another spelling, for a merge) and
  sort case-insensitively.
- `unknown` counts books whose credit names nobody (blank, or only joiners);
  they are not listed.
- A merge suggestion groups names that compare equal once `Surname, Given` is
  turned round (only when the part before the comma is one word, so `Alexandre
  Dumas, pere` stays whole) and case, spacing and punctuation are ignored (so
  `J.R.R. Tolkien` and `J. R. R. Tolkien` group). Suggestions are over **whole
  credits**, since a merge rewrites the whole field of every book whose credit
  is one of the other spellings (never a co-credit that merely names one):
  `other_books` is how many books that is, `books` every spelling's together. Letters of every script are
  kept, so names in non-Latin scripts get suggestions too and two different
  ones never group by accident. `suggested` is the spelling
  with the most books (ties: the `Given Surname` form over `Surname, Given`, then
  alphabetical). To apply a suggestion, send the other `names` as `sources`
  and `suggested` as the `target` to the [merge endpoint](#post-apiv1adminbooksmerge).

### `GET /api/v1/admin/series`

Every series with the books the server holds in it. `?library_id=` as for
authors.

```json
{
  "series": [
    { "name": "Mistborn", "author": "Brandon Sanderson", "books": 3,
      "duration": 284110.2, "positions": [1, 2, 3], "extra_books": 0 }
  ]
}
```

`author` is the most common author among the series' books; `positions` lists
the distinct non-zero series positions held, ascending (so a client can mark the
gaps; a range holds every whole number inside it, as on the player's `/series`). A book counts in every series it is in, its main `series` and each of its
`more_series`, at its position there; `extra_books` is how many of `books` are in
the series through `more_series`. Spellings of one series are one entry, named as
on the [player's `/series`](#get-apiv1librariesidseries); the console loads each
card's books with `series=<name>&sort=series`, which finds every spelling. Sorted
case-insensitively by name. Books with no series are not counted.

### `POST /api/v1/admin/books/works`

Which community work each of many books is. This is how the console's Series cards
place an owned book on a community series rail by identity, whatever its
`series_index` says. Each book's ASIN (preferred) or ISBN is resolved to the id
of the work it belongs to, the same ids as a rail's `series[].works[].id` from
[`GET /libraries/{id}/meta`](#get-apiv1librariesidmeta). Requires the `metadata`
[capability](#get-apiv1server). Display only: no book is changed.

The request body is capped at 1 MiB. A lookup accepts up to 100 book references.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `books` | array | yes | `[ { "library_id": 1, "path": "Andy Weir/The Martian" } ]`, 1 to 100 entries |

```json
{
  "books": [
    { "library_id": 1, "path": "Andy Weir/The Martian" },
    { "library_id": 1, "path": "Andy Weir/Artemis" }
  ]
}
```

Response `200`, one entry per requested book, in request order (`library_id`
and `path` echo the request):

```json
{
  "works": [
    { "library_id": 1, "path": "Andy Weir/The Martian", "work_id": "the-martian", "failed": false },
    { "library_id": 1, "path": "Andy Weir/Artemis", "work_id": "", "failed": false }
  ]
}
```

- `work_id` is `""` when the book has no ASIN or ISBN, the upstream has no
  match for it, its lookup failed, or no book is indexed at the path (an unknown
  `library_id` too).
- `failed` is `true` only when that book's own lookup failed or ran out of
  time, so asking again later may resolve it. A clean "no match" is never
  `failed`, so a client asks again only about the failed books.
- Each distinct identifier is answered from the first of: the book's cached
  enrichment (a book a player has opened carries its work id there, a cached
  "no match" too), the server's own cache of these lookups (the `l:` key space,
  with the enrichment TTLs), then one upstream lookup. Concurrent requests for
  the same identifier share one lookup, upstream lookups from console requests
  are bounded, and the whole batch runs under the enrichment compose deadline,
  so lookups still queued when it fires come back `failed`. A failure is never
  cached here.
- These lookups never slow down or age a player's
  [`/meta`](#get-apiv1librariesidmeta): enrichment never reads the `l:` key space
  nor waits for a console lookup.

| Status | Meaning |
|---|---|
| `400` | `books is required` (an empty list); `invalid request` (malformed body or an unknown key); `code: "too_large"` for more than 100 books |
| `401` / `403` | anonymous / non-admin |
| `404` | `code: "metadata_off"` - community metadata is turned off |
| `500` | `could not load books` - a database failure (an upstream failure is never an error, it is `failed: true`) |

### `GET /api/v1/admin/libraries/{id}/book`

Everything the console's book page shows about one book. `?path=` required (the
book path).

```json
{
  "book": { "library_id": 1, "path": "Andy Weir/The Martian", "title": "The Martian: Classroom Edition", "…": "the same object as a GET /admin/books row" },
  "description": "Six days ago, astronaut Mark Watney became one of the first people to walk on Mars.",
  "fields": {
    "title": { "value": "The Martian: Classroom Edition", "source": "edited", "scanned": "The Martian",
               "scanned_source": "abs", "locked": true, "edited_by": "admin",
               "edited_at": "2026-10-03T09:30:12.48Z" },
    "author": { "value": "Andy Weir", "source": "tag", "scanned": "Andy Weir", "scanned_source": "tag",
                "locked": false },
    "series_index": { "value": "", "source": "", "scanned": "", "locked": false },
    "asin": { "value": "B00B5HZGUG", "source": "community", "scanned": "", "locked": false }
  },
  "chapters": [
    { "index": 0, "title": "Sol 6", "scanned_title": "Chapter 1", "edited": true,
      "file_path": "Andy Weir/The Martian/The Martian.m4b", "start": 0, "end": 1843.2, "book_offset": 0 }
  ],
  "files": [
    { "path": "Andy Weir/The Martian/The Martian.m4b", "seq": 0, "duration": 38040.5,
      "format": "m4b", "codec": "aac", "size": 304112640, "bitrate": 63955 }
  ],
  "listeners": [
    { "user_id": 4, "username": "sam", "position": 12043.6, "duration": 38040.5,
      "finished": false, "updated_at": "2026-10-01T19:42:07Z",
      "started_at": "2026-09-12T20:03:10Z", "finished_at": null }
  ],
  "shares": [
    { "share_id": 2, "name": "Sci-fi shelf", "path": "Andy Weir" },
    { "share_id": 5, "name": "Library: Audiobooks", "path": "", "whole_library_id": 1 }
  ],
  "folder": { "path": "Andy Weir/The Martian", "override": "" },
  "indexed_at": "2026-10-03T09:12:01.33Z",
  "chapter_source": "files",
  "chapter_choice": "",
  "chapter_basis": { "files": [ { "path": "The Martian.m4b", "size": 304112640, "duration_ms": 38040500 } ] },
  "community_chapters": {
    "status": "refine",
    "work_id": "the-martian",
    "recording_id": "the-martian-1",
    "detail": {
      "local_duration": 38040.5, "community_duration": 38052.1,
      "ratio": 0.9997, "worst": 0.9981,
      "local_chapters": 27, "community_chapters": 41,
      "anchors": 26, "snapped": 14, "approximate": 0,
      "omitted": ["Preview: Artemis"]
    },
    "checked_at": "2026-10-03T09:20:44.10Z"
  },
  "community_checking": false,
  "match_query": "The Martian: Classroom Edition Andy Weir",
  "community_match": { "work_id": "the-martian", "recording_id": "the-martian-1", "how": "accepted",
                       "matched_at": "2026-10-03T09:19:57Z",
                       "web_url": "https://meta.audiosilo.app/work?id=the-martian" },
  "generated_description": { "text": "Mark Watney, a botanist on the third crewed mission to Mars, ...",
                             "generated_at": "2026-10-16T09:31:02Z" }
}
```

- `fields` carries **all sixteen** overridable fields, in the order of the
  table above (the example shows four).
  Each has the effective `value`, its `source`, the `scanned` value (what the
  scan found, the revert target unless `enrichment` below names another),
  `scanned_source`, `locked` (an admin edit holds it), and for an
  edit `edited_by` (the username; omitted once that account is deleted) and
  `edited_at`. `series_index` is a string here (`"2.5"`, `"1-3"` for a range,
  `""` for none), `abridged` `"true"` / `"false"` / `""`, and `genres` / `tags`
  their canonical JSON list (`"[\"Owned\"]"`, `""` for none).
  From 2.7.0 an `asin` or `isbn` whose override (edited or community) hides the
  Bridge's enrichment also carries that value as `enrichment`: what the field
  falls back to, ahead of `scanned`, once the override goes.
  From 2.7.0 `scanned_source` says where `scanned` came from, by the
  [source](#admin-catalog) rules: `tag`, `path` or `abs`. It
  is omitted when the scan found nothing, and it stays the scanned value's own
  source while an edit or a community value hides it. The console's Revert hint
  names that source ("Audiobookshelf file: ...", "Folder and file names: ...",
  "File tag: ..."), or "Community: ..." when `enrichment` is the revert target,
  or "Empty once reverted" when there is nothing to go back to.
- `title_position` - from 2.8.0, the number players read from the book's title while
  it has no series number of its own ([A title's number](#a-titles-number)). The
  console's [book page](../web-ui.md#book-page) shows it with a **No number** button. It is
  omitted when:
  - the title states no number, or the book is in several series;
  - an admin cleared the number;
  - players place the book as a work of its community series instead, by its work id or
    its whole title. The server goes by the series the
    [upcoming releases](#upcoming-releases) job last read. With metadata off, this case
    doesn't apply.
- `chapters` - every chapter with its effective `title`, the `scanned_title`
  and whether an edit renames it (never while an edited list applies: its titles
  are its own). Each carries its `file_path`, in-file `start` and `end`, and
  `book_offset`.
- `dormant_renames` - from 2.7.0, the chapter renames that rename no chapter
  the book has now. Each was made for a chapter at a file and start the files
  no longer have (re-encoded with moved chapter marks, say). Each is
  `{file, start, title}`, with the file relative to the book (`""` for a
  single-file book's own file), the chapter's start in seconds in that file, and
  the title it gives. A rename is kept and applies again if its chapter comes
  back. Omitted when there are none, and while an edited list applies
  (`chapter_edit` `state: "applied"`), whose titles are the edit's, so every
  rename waits. The console lists them in a notice on the Chapters card.
- `files` - each audio file (a single-file book lists itself), with its own
  `codec` and a derived `bitrate` in bits per second (`0` when the duration is
  unknown).
- `listeners` - every user's progress on the path, most recent first, with
  the start and finish dates of
  [`GET /admin/users/{id}/progress`](#get-apiv1adminusersidprogress)
  (`started_at` / `finished_at`, `null` when not known).
- `shares` - each share whose rules include the path, with the rule that does
  (`path: ""` = the whole library).
- `folder` - the folder whose detection decides the book's shape (the book's
  own folder, or the folder a single-file book sits in; `""` = the library root)
  and its folder-detection `override` (`"book"`, `"collection"` or `""`).
- `chapter_source` - where `chapters` come from now: `"files"` (the scan's
  own), `"community"` (the community list below, fitted onto the audio),
  `"generated"` (the chapters a Bridge found in the narration, its
  `chapters.json`; see
  [Generated chapters](../community-chapters.md#generated-chapters)) or
  `"edited"` (an admin's list from the chapter editor; see
  [Edited chapters](../community-chapters.md#edited-chapters)).
- `chapter_choice` - the admin's choice of source: `"files"`, `"community"`,
  or `""` when it is automatic (the community's chapters are used only for a
  `fill`: a book with no chapters of its own; chapters found in the narration
  only with no choice, when the community's don't apply). It is never
  `"generated"` or `"edited"`, and a choice made while an edited list exists
  is kept: it decides the chapters while the edit is dormant, and after a
  Revert. It is not a metadata edit, so it is not in `fields` and doesn't make
  the book `edited`.
- `chapter_edit` - the book's edited chapter list, omitted when it has none:
  `state` is `"applied"` (it is `chapters` now) or `"dormant"` (the book's files
  are not the ones it was made on, so `chapters` come from the next source);
  `edited_by` is the username that saved it (`null` once that account is
  deleted) and `edited_at` when.
- `chapter_basis` - always present: the book's audio files in play order, each
  with its `path` relative to the book (a single-file book's is its file name),
  `size` and `duration_ms`. A
  [`PUT …/book/chapters`](#put-apiv1adminlibrariesidbookchapters) sends it back
  as it was read.
- `generated_chapters_fit` - present and `true` when the book has a stored
  `chapters.json` that fits its files as they are now, so it would stand in with
  no choice whenever the community's don't apply: always while `chapter_source` is
  `"generated"`; otherwise it is checked only while a choice is made (the
  community's own fit is not weighed, so with a `community` choice it can be `true`
  while removing the choice would keep the community's). Over a `files` choice the
  console's Chapters card then offers **Use automatic** with a note that found
  chapters are kept out. Omitted otherwise.
- `community_chapters` - the book's last
  [community chapter check](../community-chapters.md), `null` when it has none
  (a book with no ASIN or ISBN is never checked):
  - `status` - a fit (`fill`, `titles`, `refine`, `restructure`, `same`), a
    reason it failed (`length_mismatch`: another edition; `structure_mismatch`:
    the book's own chapters don't line up; `crosses_files`: a community chapter
    runs from one file into the next), `no_match` (no community recording for
    the ASIN/ISBN) or `unavailable` (the recording has no chapter list).
  - `work_id`, `recording_id` - the community recording checked against;
    omitted for `no_match`.
  - `detail` - what the fit found (omitted for `no_match` and `unavailable`):
    - the two timelines' lengths (`local_duration`, `community_duration`,
      seconds);
    - `ratio`, the length-weighted median of local over community length across
      the anchored stretches, and `worst`, the stretch furthest from 1. Both are
      omitted when unmeasured;
    - the two chapter counts (`community_chapters` as fitted, after `omitted`);
    - `anchors`: the book's boundaries pinned to community ones;
    - `snapped`: placed boundaries moved onto a pause;
    - `approximate`: ones that couldn't be, and may be a few seconds off;
    - when they apply: `omitted[]` (community chapter titles not in this copy),
      `title_diffs[]` (`{index, current, community}`, for `titles`) and
      `straddle` (`{title, at, from, to}`, for `crosses_files`). `straddle` is the
      chapter a file boundary falls inside, the boundary's place on the book's
      timeline, and the files either side.
  - `checked_at` - when the check was recorded (or last renewed: a recheck
    that finds the same list for the same audio only moves it). The fitted
    list itself is not sent; once used, it is the book's `chapters`.
  - `stale` - present and `true` when the book has changed since the check
    (other audio, other identifiers): it is not used until the book is checked
    again.
- `community_checking` - a check of this book is running now (`POST
  …/book/community-chapters`, or the background pass); poll the page until it
  is `false`.
- `community_check_failed` - present and `true` when the book's last check
  failed (the community service didn't answer, or the check ran out of its 5
  minutes): `community_chapters` is then the check before it. A pause search
  that runs out of time is not a failure
  ([The pass](../community-chapters.md#the-pass)).
- `match_query` - the text the console's
  [match dialog](#get-apiv1adminlibrariesidbookmatch) opens its search box
  with (`meta.SearchPrefill`). Always present (`""` for a book with nothing to
  say). It is the book's title and author, with these exceptions:
  - Swapped or junk tags use the path reading (`metadata.FromPathLayout`).
    So does a title that repeats the book's own structured file or folder
    name, from a tag or an older scan.
  - Swapped means the title is the author folder's name, or the author, cleaned of
    series and numbering, is the path's title. A tag that matches its own path
    fact is never swapped (`Dune/Dune` by Frank Herbert).
  - A junk title (`Unknown`, `Untitled`, `Track 01`, `03`) or a generic author
    credit (`model.IsGenericCredit`: `Unknown Artist`, `Various Artists`,
    `Anonymous`, `Uncredited`) is replaced on its own.
  - A fact the path doesn't give keeps the tag's value.
  - A path with no title (`Stormlight Archive/03`, or
    `Bruno Miller; Dark Road; Book 01-05`) gives the series and its position or
    range instead (`Dark Road 1-5`; the series alone for `Book XX`).

  It only fills the box. The match itself always sends the book's own facts, and
  `q` is what the admin then searches for.
- `community_match` - the book's recorded community match, from 2.6.0 (the
  `book_matches` row; see the
  [data model](../data-model.md#durable-per-library-config-path-keyed-no-fk-to-books)).
  Omitted when the book has none. There is no backfill, so a book matched before
  2.6.0 has none until it is matched again. Its fields:
  - `work_id` and `recording_id` (omitted for none): what an accept or a match
    run's apply took, or the recording a book was
    [added from LibriVox](#add-from-librivox) as;
  - `how`: `"auto"` for a confident item applied in a bulk run or on add, including
    the first match made by an identifier refresh. The value is `"accepted"` for
    the match dialog, a review item the admin included, or a book added from
    LibriVox;
  - `matched_at`: when the match was recorded;
  - `web_url`: the work's page on the community site, omitted when no service is
    configured.

  From 2.7.0 a run's refresh or repick that updates a match keeps its `how`,
  `matched_at` and the account and run that made it. Only a refresh that follows
  a merged work to its new `work_id` sets `matched_at` again.

  It is recorded whether or not the match gave the book an ASIN or ISBN. For a
  store listing with neither, it is what makes the book `matched`. The console's
  Community card shows it, with Unlink, whenever it is present (from 2.7.0; in
  2.6.0 only for a book with no ASIN or ISBN).
- `generated_description` - the description the [Bridge](#the-bridge) generated
  for the book (its checked `.audiosilo/description.json`), with
  `generated_at` the time `bridge.json`'s `description` object gives (omitted when
  unknown). Omitted when the book has none. It is read only when the book's
  attachment signature names a description, and never the characters or recaps.
  The console's Community card shows it in its Description part.

| Status | Meaning |
|---|---|
| `400` | `invalid library id`; `path is required` (missing, or a path that cleans away to nothing) |
| `404` | `library not found`; `code: "book_not_found"` - no book is indexed at that path |

### `PATCH /api/v1/admin/libraries/{id}/book`

Sets or reverts metadata edits (and chapter titles) on one book, then returns
the updated book page, the same body as
[`GET …/book`](#get-apiv1adminlibrariesidbook). `?path=` required. Everything in
one request is applied in one transaction.

| Body field | Type | Notes |
|---|---|---|
| `set` | object | field → value, for the fields in the table above |
| `revert` | array | field names to put back to what the scan found |
| `add` · `remove` | object | label field (`genres`, `tags`) → labels to add to, or take out of, the book's own list, as on the [bulk edit](#post-apiv1adminbooksbulk) (same rules and refusals) |
| `source` | string | `"edited"` (default) or `"community"` (accepted from a [match](#get-apiv1adminlibrariesidbookmatch)) - recorded on every field this request sets |
| `chapters.set` | object | chapter index (as a string key) → new title; a title cannot be empty, nor (from 2.7.0) only invisible characters (revert it instead), at most 500 characters. The rename is stored against that chapter's file and start, not its index, so it stays on the same chapter if a rescan inserts or drops others. Refused while an edited list applies (change its titles with [`PUT …/book/chapters`](#put-apiv1adminlibrariesidbookchapters)) |
| `chapters.revert` | array | chapter indexes to put back to the scanned title |
| `chapter_source` | string | where the book's chapters come from: `"community"` (the fitted community list, when the last check fitted), `"files"` (the scan's own) or `"auto"` (remove the choice: community only for a `fill`, else chapters a Bridge found in the narration when they fit). Stored as a path-keyed `chapter_choices` row, so it survives rescans and moves with the book; switching back restores the files' chapters exactly, renames included. `"generated"` is not a choice: `"files"` turns found chapters off and `"auto"` brings them back |
| `match` | object | from 2.6.0: `{ "work_id", "recording_id"?, "asin"?, "isbn"?, "basis"? }`, the community match the edit was taken from. Needs `source: "community"`, and may come alone (no `set`). `{ "work_id": "" }` unlinks the book. One book at a time: the bulk edit refuses it. More under the table |

**The `match` field.** The server records `match` as the book's
[`community_match`](#get-apiv1adminlibrariesidbook) (how `accepted`) in the edit's
transaction. The console's dialog sends it:

- with every accept of ticked fields;
- alone (after any ticked cover) for a book with no ASIN or ISBN whose pick
  (work or recording) differs from its recorded match;
- alone (after any ticked cover) for the recorded match itself: with nothing
  ticked, the accept is on only when it offers an ASIN or ISBN.

A cover-only accept of another work or edition, for a book with an ASIN or
ISBN, sends none and leaves the recorded match in place. From 2.7.0, `asin` and `isbn` are
the identifiers the match offered, ticked or not (`""` or absent for none), so a
[refresh](#bulk-community-matching) never fills back one the admin left
unticked or reverted since. One the book holds of its own once the edit is in
(its files', a Bridge enrichment or an admin edit) is not stored as offered, so
a refresh can fill it if the book later loses it. An unlink ignores them.

**A stale proposal** (from 2.8.0). `basis` is the
[proposal's](#get-apiv1adminbooksmatch-proposal) `basis`, sent back as it came.
The server checks it inside the edit's transaction against the book as it is
then: every field's value, where it came from, whether an override holds it and
the scanned value under it, and the recorded match with its offered
identifiers, but not the cover. When the book changed since the proposal was
made (another tab, another admin, a match run's apply, a rescan that read new
tags), the whole request is refused with `409 book_changed` and nothing is
written. The console's dialog then reads the book and the proposal again and
says so, except after a ticked cover it already wrote for a match accepted
alone: it then says the cover was taken but the match wasn't recorded, and
closes. An absent or
empty `basis` (a console tab open across an upgrade) writes as before. The cover
is left out because the dialog writes a ticked cover before a match accepted
alone, and that match's own edit must not read the cover as a change; a cover
changed in another tab meanwhile is not caught.

**Unlinking** (from 2.6.0). `match: { "work_id": "" }`, from any edit (no
`source` needed), removes the book's recorded match, every `source: "community"`
override and its community cover (as [clearing the community
matches](#delete-apiv1admincommunity-matches) does for a library, before the rest
of the edit applies), so it is `matched: false` again unless it has an ASIN or
ISBN of its own: its files', an admin's edit, or the Bridge's enrichment (which
reads as `source: "community"` but is no override, and stays). An admin's own
edits and uploads stay. There is no undo. From 2.7.0 the book's applied items in
the runs covering its library are marked
[`detail: "unlinked"`](#get-apiv1adminmatch-runsiditems).

Only an explicitly empty `match.work_id` unlinks. Both ids lose leading and
trailing whitespace and other invisible characters (from 2.7.0: format characters
such as U+200B, U+FEFF and U+2060, variation selectors, default-ignorables such
as U+3164, and U+2800); interior ones are kept. A nonempty `work_id` that holds
nothing else is `400 invalid_override` with `field: "match"`; nothing in the
request is written. A `recording_id` that holds nothing else is stored as none.

Unlink returns `409 match_run_busy` only while a run that covers the book's
library (or every library) is `applying` (from 2.7.0). In 2.6.0 it did so for any run that was
`matching` or `applying`. The message is "a match run is applying to this library;
stop it or wait for it to finish before unlinking".

- A run that is only `matching`, or one over another library, doesn't block it.
  Every apply checks each item against the book as it is then, and a community
  cover is written only to the book it was planned for (`cover_superseded`, see
  [the items](#get-apiv1adminmatch-runsiditems)).
- The status check and clear share the edit's writer transaction, so a refused
  Unlink also refuses any other edits in the request. Ordinary field edits remain
  allowed.
- After a stop request, Unlink stays blocked until the apply's workers finish,
  including cover writes.
- A stuck run (see the [statuses](#bulk-community-matching)) is settled first and
  the Unlink tried once more, so a stuck run never blocks it. A failed settle
  still answers `409`.

```json
{
  "set": { "title": "The Martian: Classroom Edition", "published": "2011" },
  "revert": ["narrator"],
  "chapters": { "set": { "0": "Sol 6" }, "revert": [3] }
}
```

A revert restores the underlying value from the database, with no rescan and
no disk access. Reverting a community title in an `edited` request (the
default `source`) stores the restored title as an `edited` value when it passes
title validation, so later fills keep it (see
[Metadata overrides](../data-model.md#metadata-overrides-and-effective-values)).
Reverting an ASIN/ISBN falls back to any enrichment for it.

**Making an other series the main one swaps them.** When an edit sets `series` to a
series the book's `more_series` lists, in any spelling (case, accents, punctuation
and spacing aside), and does not set or revert `more_series` itself, the server
swaps the two:

- The old main series, at its old `series_index`, takes that entry's place in
  `more_series`. A book with no main series just drops the entry, and another entry
  already naming the old main series gives way.
- `series_index` becomes the entry's position, unless the edit sets or reverts
  `series_index` itself.
- A range moves with it both ways. A main series at `1-3` becomes an entry with
  `position_end` 3, and an entry with one becomes `series_index` `"1-3"`.
- Reverting `series` swaps back the same way when the series it returns to is
  listed.

The swapped `more_series` and `series_index` are written as the edit's own
overrides, so they read as edited and can be reverted like any other edit. The
exception is a value equal to what the book has without an edit, which goes back
to following the scan instead. For `series_index` that holds only when the new
main series is the series the file's number belongs to, or when neither has a number.
So swapping and reverting `series` leaves the number read off the file again, as it was.
Swapping to a series with no position, over a file that has a number for its own series,
writes a blank `series_index` edit. That blank reads as a number an admin cleared
(`series_unnumbered`).

- An edit that sets `more_series` never swaps, and neither does a community edit
  (`source: "community"`), because a match lays out the series itself.
- If the old main series can't be listed (a name too long for a list entry, or a
  position out of range), the edit is refused with `400` `invalid_override` and
  `field: "series"`.
- The console's Book page drafts the same swap before saving, so the fields and the
  save dialog show it, and its save sends the drafted `more_series` and
  `series_index` itself. As that edit names `more_series`, the server swaps nothing
  and writes the values as edits, even one equal to the file's. Reverting `series`
  afterwards is an ordinary revert, so it swaps back as above.

| Status | Meaning |
|---|---|
| `200` | the updated book page |
| `400` | `nothing to change` (empty body); `invalid request` (malformed JSON or an unknown key); `code: "invalid_override"` with a `field` key for an edit the server refuses - see below |
| `404` | `library not found`; `code: "book_not_found"` |
| `409` | `code: "match_run_busy"` - Unlink while a run covering the book's library is `applying`; the whole request is refused. `code: "book_changed"` (from 2.8.0) - a `match.basis` the book no longer has; nothing is written |

```json
{ "error": "asin: must be 10 letters or digits", "code": "invalid_override", "field": "asin" }
```

`invalid_override` covers:

- an unknown field (`field` names it, e.g. `cover_path`);
- a value that fails its rule;
- a field both set and reverted;
- a series swap whose old main series can't be listed (`field: "series"`);
- a `source` other than the two above (`field: "source"`);
- a `chapter_source` other than the three above (`field: "chapter_source"`);
- chapter problems (`field: "chapters"`): a chapter the book doesn't have, an empty
  title, one index both renamed and reverted, or any rename or revert while an
  edited chapter list applies;
- a `match` the server refuses (`field: "match"`): a nonempty work id without
  `source: "community"`, a whitespace-only work id, a `match` with no `work_id`
  (absent or null), an id over 200 characters or holding a control character, or
  from 2.7.0 a `match.asin` or `match.isbn` its field would refuse.

An unknown key inside `match` is `invalid request`.

An edit is audited as `book.edit` (`chapter_source` in its details when
sent, and `match`, the work id, `""` for an unlink). It also wakes the [community chapter checks](../community-chapters.md#when-a-book-is-checked),
so a newly set ASIN or ISBN is checked soon after.

### `PUT /api/v1/admin/libraries/{id}/book/chapters`

Saves an admin's own chapter list for one book (the console's chapter editor),
then returns the updated book page, the same body as
[`GET …/book`](#get-apiv1adminlibrariesidbook). `?path=` required. The list
becomes the book's first chapter source while its files are the ones it was made
on (see [Edited chapters](../community-chapters.md#edited-chapters)). A second
`PUT` replaces it.

```json
{
  "basis": { "files": [
    { "path": "01 - Down the Rabbit-Hole.mp3", "size": 7340032, "duration_ms": 917560 },
    { "path": "02 - The Pool of Tears.mp3", "size": 6815744, "duration_ms": 851200 }
  ] },
  "chapters": [
    { "start": 0, "title": "Down the Rabbit-Hole" },
    { "start": 412.5, "title": "The Little Door" },
    { "start": 917.56, "title": "The Pool of Tears" }
  ]
}
```

- `basis` - the book page's `chapter_basis`, sent back unchanged. The server
  compares it with the book's files now (path, size and `duration_ms`, in play
  order) and refuses a list made on other files.
- `chapters` - each chapter's `start` on the whole-book timeline in seconds (kept
  to the millisecond) and its `title`. Every file's start must begin a chapter: a
  start within 50 ms of a file's start counts as that file's start. A file's start
  is the sum of the `duration_ms` before it in `basis`.

The chapters are stored with the basis, in the shape of a `chapters.json`. Saving
is audited as `book.chapters_edited`, with `chapter_count` in its details.

| Status | Meaning |
|---|---|
| `200` | the updated book page, `chapter_source: "edited"` and `chapter_edit.state: "applied"` |
| `400` | `invalid library id`; `path is required`; `invalid request` (malformed JSON, an unknown key, no `basis`, or a body over 4 MiB); `code: "chapters_invalid"` with a `detail` key, below |
| `401` / `403` | anonymous / non-admin |
| `404` | `library not found`; `code: "book_not_found"` - no book is indexed at that path |
| `409` | `code: "chapters_basis"` - `basis` is not the book's files now (read the book page again); `code: "not_book_library"` - a podcast library, whose episodes take their chapters from their feed |

```json
{ "error": "chapters_invalid", "code": "chapters_invalid", "detail": "order" }
```

`detail` names the first rule the list breaks:

| `detail` | Refused when |
|---|---|
| `empty` | there are no chapters |
| `too_many` | there are more than 2000 |
| `out_of_range` | a start is below 0, or at or past the book's end |
| `title` | a title is empty once trimmed (or, from 2.7.0, made only of invisible characters), longer than 200 bytes, or holds a control character |
| `file_start` | a file's start begins no chapter |
| `order` | the starts are out of order, or two are less than 1 s apart |

### `DELETE /api/v1/admin/libraries/{id}/book/chapters`

Reverts the book's edited chapter list: the server deletes it, and the book's
chapters come from the next source again (with its chapter renames). Returns the
updated book page. `?path=` required. A book with no edit is answered as it is.
Audited as `book.chapters_reverted`, only when there was an edit.

| Status | Meaning |
|---|---|
| `200` | the updated book page, with no `chapter_edit` |
| `400` | `invalid library id`; `path is required` |
| `401` / `403` | anonymous / non-admin |
| `404` | `library not found`; `code: "book_not_found"` |

### `POST /api/v1/admin/libraries/{id}/book/community-chapters`

Checks the book against its community recording's chapter list **now**, in the
background, and returns the book page (the same body as
[`GET …/book`](#get-apiv1adminlibrariesidbook)) with `community_checking:
true`. `?path=` required. A long book's pause search takes a while, so poll the
book page until `community_checking` is `false`; the check's outcome is then in
`community_chapters`, and `chapters` / `chapter_source` reflect it (a `fill`
is used at once unless the admin chose the files' chapters). A book already
being checked is not checked twice. Not audited: it changes nothing an admin
chose (picking a source is a `PATCH`).

| Status | Meaning |
|---|---|
| `200` | the book page, `community_checking: true` |
| `400` | `invalid library id`; `path is required` |
| `401` / `403` | anonymous / non-admin |
| `404` | `code: "metadata_off"` - community metadata is turned off; `library not found`; `code: "book_not_found"` - no book is indexed at that path |

### `GET /api/v1/admin/libraries/{id}/book/match`

Community works a book might be, from the community metadata service, for the
console's match dialog. Requires the `metadata` [capability](#get-apiv1server).
`?path=` required.

| Query param | Type | Notes |
|---|---|---|
| `q` | string | free text, matched alongside the book's own facts; at most 300 characters |
| `asin` · `isbn` | string | look an identifier up directly, at most 20 characters each; normalized first (an ASIN uppercased, an ISBN without hyphens and spaces) |

The server asks the community service's **structured match**,
[`GET /api/v1/works/match`](../../meta/api.md#apiv1worksmatch), with the
book's facts as separate guesses, since tags and folder names are each often
wrong:

- what the book's **library path** says (`metadata.ReadPathLayout`, layout only): the
  top folder as an `author` guess, the folder holding the book as a `series`
  guess, and the book's folder or file name as a `title` guess, sent as named
  (metaserve reads numbering such as `Sharpe - 08 - ` and takes the position
  from it). Disc and track folders (`CD1`, `Track 01`) are dropped first, and a
  plain-number leaf (`Stormlight Archive/03`) is the series' volume rather than
  a title;
- the book's tagged title, author and series (the tagged series only when it
  names another series than the folder), the tagged position (only when no
  different series folder goes up with it, since one position applies to every
  series guess), and its runtime;
- `language`: the book's, else its language tag (`meta.NormalizeLanguage`: the
  first of several, a BCP-47 tag's primary subtag, a placeholder such as `und` or
  `N/A` read as none), else, from 2.6.0, its library's (below), else none. Never the
  marketplace's: `metadata.region` names a store, not what language a library is in.
  A library's language is derived, with no setting (`matchrun.LibraryLanguage`): the
  one at least 90% (`LanguageMinShare`) of its books stating a language agree on, at
  least 20 (`LanguageMinBooks`) of them, counting every book of the library by its own
  language else its tag's (`catalog.LanguageCounts`), with spellings folded to one
  ISO 639-1 code (`English`, `eng`, `en`; `Multilingual` says none). A wrong guess
  would score the book's own work as another language's, hence the high bar;
- up to 4 `narrator`: the narrator credit's names (`names.Split`), less a name that
  is the book's author (mostly a composer tag filled with the author, which says
  nothing of the recording);
- `q`, and the ASIN/ISBN: the typed ones, or the book's own when nothing was
  typed, or, with neither of its own, its hints from an Audiobookshelf import and
  its [tags](../data-model.md#tag-hints) (`matchrun.QueryFor`,
  [the order](../data-model.md#match-hints-from-an-import)). metaserve looks them
  up itself.

An older metaserve ignores `language` and `narrator`.

Each value is cut to 256 bytes, as metaserve reads it. A typed `asin`/`isbn`
with no `q` only looks that identifier up. A search with no title, author, series
or usable identifier yields no search hits. The server expands at most **6**
search hits into full works with their recordings. Work fetches share the same
concurrency limit as `GET /meta/work`. The server does not cache search results. The
[series rules](#series-rules) read each candidate series' record once (at most 16
per request, within 5 seconds, none for a work with no language and one series),
and those facts are cached.

**Older community service.** A metaserve that predates `works/match` answers it
as a missing route (a `404`, since it reads `match` as a work id; a `405`; or a
`200` without `results`). The server then runs the previous lookup and
`works/search` (the typed text, else the tagged title cleaned of its series name
and edition fluff plus the author), concurrently, scored as described below, and
remembers the missing route for **15 minutes** before trying `works/match`
again. A `503` (over metaserve's match budget) or any other `5xx` from
`works/match` is an outage, answered `502`, never a fallback.

```json
{
  "candidates": [
    {
      "work_id": "the-martian",
      "title": "The Martian",
      "authors": [ { "id": "andy-weir", "name": "Andy Weir" } ],
      "language": "en",
      "first_published": "2011",
      "description": "Stranded.",
      "series": [],
      "cover_url": "https://meta.audiosilo.app/covers/the-martian.jpg",
      "web_url": "https://meta.audiosilo.app/work?id=the-martian",
      "recordings": [
        {
          "id": "rec1",
          "narrators": [ { "id": "r-c-bray", "name": "R. C. Bray" } ],
          "runtime_min": 634,
          "release_date": "2013-03-22",
          "publisher": "Podium Audio",
          "asins": ["B00B5HZGUG"],
          "asin_refs": [
            { "region": "uk", "asin": "B00B5HZGUG" },
            { "region": "us", "asin": "B00B5HZGUG" }
          ],
          "asin_region": "uk",
          "isbns": ["9780553418026"],
          "series": []
        }
      ],
      "recording_id": "rec1",
      "default_recording_id": "rec1",
      "score": 100,
      "reasons": { "identifier": "asin" }
    }
  ]
}
```

- The default search (no `q`, `asin` or `isbn`) also looks up the book's recorded
  work by ID if the search missed it. If that lookup succeeds and the resolved
  work is still missing from the list, the server appends it with `recorded: true`.
  Only this extra candidate carries the flag. Its `score` is not a match score,
  so the console shows **Current match** in its place. Its `recording_id` names the recorded edition if the
  work still lists it. If the lookup fails or the work is gone, the server
  returns the search hits alone.
- Search hits are sorted by `score` (0-100), best first. For `works/match`,
  metaserve scores an identifier hit at 100. Otherwise it uses the higher of its
  structured-facts and typed-text scores. `reasons` (optional) passes metaserve's
  account through unchanged, each field present only when the request let it be
  judged: `title` and `text` (similarity, 0-1), `author` (`full`, `surname` or
  `none`), `series` (`position`, `name`, `conflict` or `none`), `runtime` (the
  relative difference of the closest recording, `0.02` = 2%), `identifier`
  (`asin` or `isbn`), `narrator` (`full`, `surname` or `none`, sent narrators only)
  and `language` (`same` or `other`, when both are known). `recording_id` is the
  recording an identifier named. At one score an identifier hit comes first.
- From 2.8.0, with no `language` sent (neither the book, its tag nor its library
  states one) and nothing typed, a work in another language than the one the
  book's title clearly is in is left out when it scored on its series listing
  alone: `reasons.series` `position`, a `reasons.title` under 0.3 and no
  identifier hit (`otherLanguageListing`). The title's language comes from its
  function words (`match.TitleLanguage`: two or more of one language and none of
  another, so "The Sign of the Four" is English and "Die Another Day" says
  nothing). Such a work is another language's volume at the book's position in a
  series of the same name: "Der Avalon-Ritus", the second volume of a German
  "Sherlock Holmes" series, scored 83 for "The Sign of the Four". A work whose
  language is unknown, or whose title agrees, is kept, and a typed search shows
  every work.
- From 2.8.0, with nothing typed, a book that states a pack of volumes leaves
  out a single volume of its series (`packVolume`). The book states one by a
  range series position (books 1-3), or by its title or a folder book's folder
  name (a file book never reads its folder) through `match.PackOf`: a span that
  is the first number once the series is out, stands in the title as written,
  rises from above 0 and has no part word (part, chapter, disc, episode, track,
  act) before it ("Dragon Heart 1-3", "Books 01 - 03"), or, when the title names
  no volume number, a box-set form ("Box Set", "Box-Set", "Omnibus", "The
  Complete Collection"). A work with no identifier hit is left out when
  metaserve ties it to the book's series (`reasons.series` `position` or
  `conflict`, or `name` while it holds a single position there), unless it is
  itself the same pack: a range position in any of its series, its title or its
  subtitle stating a pack, with the same span when both name one. So a work
  tied by the series' name alone with no position ("The Mistborn Trilogy") is
  kept. metaserve reads a span's first number as the book's volume, so
  "Dragon Heart 1-3" at volume 1's length was proposed as "Dragon Heart - Book 1:
  Stone Will" at 91. A work whose details weren't read (a run's runner-up stub)
  is kept.
- A match run asks for more hits than it keeps while a rule above may leave one
  out (`askLimit`): one more for the language rule, 6 more for the pack rule,
  which leaves out every volume ranked above the pack (metaserve answers at
  most 20). So a work left out still leaves a runner-up for the best's lead.
- On the fallback search an identifier hit scores 100 (with
  `reasons.identifier`) and names the recording it resolved to in
  `recording_id`; a search hit has no `reasons`, and its score weighs
  title agreement (55), author (30) and runtime (15: within 3% of a recording's
  runtime counts fully, within 10% half); a fact the book or the work lacks is
  left out rather than counted as a mismatch. The title is compared both as
  tagged and cleaned of series name and edition fluff, whichever fits better
  (only the book's side is cleaned, so a work's own "(Dramatized Adaptation)"
  still tells it apart). An author credit counts as a full match when it folds
  equal to one of the work's authors or contains every word of a multi-word
  name (so `Brandon Sanderson, Mary Robinette Kowal` matches both); otherwise
  the word overlap counts. Comparisons keep letters of every script.
- `series` lists the series a book of the work is in whatever its recording
  (`{ "id", "name", "position" }`, each once, at its first position), by the
  [series rules](#series-rules): no alternate reading orders, translations,
  other-language series or editions. Each recording's `series` is the list for a
  book that is that recording, its main series first: an edition named for it
  ("Harry Potter (Full-Cast Editions)" for the full-cast recording) in front of the
  work's series. The console's dialog offers the chosen recording's list, the book's
  own series first when the work is in it. `subtitle`, `language`,
  `first_published`, `description`, `cover_url`, `recording_id` and the
  recordings' optional fields are omitted when empty; `asins`/`isbns` are always
  arrays.
- A recording's `asins` are its distinct ASINs **best first for this server**:
  the preferred marketplace's ([`metadata.region`](../configuration.md#community-metadata-metadata)),
  then the US store's, then the rest in the service's order (by region), so
  `asins[0]` is the one to attach. `asin_refs` keeps each with its Audible
  marketplace (`us`, `uk`, `ca`, `au`, `de`, `fr`, `es`, `it`, `jp`, `in`,
  `br`), as the service lists them; a publisher-direct ASIN sold under one id
  in several stores appears once per region. `asin_region` names the store of
  `asins[0]`.
  When an identifier lookup finds an ASIN, that ASIN comes first among those
  for its marketplace.
- For the edition the server proposes, see [Default recording](#default-recording).
- No hits is `200 { "candidates": [] }`.

`cover_url` is an image on its own host (Audible's CDN, Open Library), which
the console's CSP doesn't load, so the console shows it through
[`POST /admin/meta/covers`](#post-apiv1adminmetacovers).

The dialog requests a [field comparison](#get-apiv1adminbooksmatch-proposal)
when the admin clicks **Compare fields**.

Accepting a candidate takes up to two existing writes: the fields you take
from it, the ASIN and ISBN included, with
[`PATCH …/book`](#patch-apiv1adminlibrariesidbook) and `source: "community"`,
and, when the cover is taken too, keeping it as the book's custom cover with
[`PUT …/cover/community`](#put-apiv1adminlibrariesidcovercommunity). To match
many books at once, see [Bulk community matching](#bulk-community-matching).

| Status | Meaning |
|---|---|
| `400` | `query too long`; `invalid library id`; `path is required` |
| `404` | `code: "metadata_off"` - community metadata is turned off; `library not found`; `code: "book_not_found"` |
| `502` | `metadata service unavailable` - the community service failed (including a `503` or `5xx` from `works/match`) and no candidate could be returned. Partial failures still return what was found: on the fallback, if the identifier lookup or the text search fails but the other leg yields candidates, those are returned, and a candidate whose work fails to load is left out. When nothing is returned, any failure along the way (either leg, or loading a hit's work) is a `502`, not an empty list - the failed leg may well have found the book |

#### Default recording

On server version 2.7.0 or later, `meta.ProposedRecording` sets each
candidate's `default_recording_id`, and a match run proposes the same recording
for that candidate. The dialog opens on the book's recorded
match if it has one, otherwise on the proposed edition.

- **Identifier hit.** `recording_id` identifies the recording the lookup found.
  A typed ASIN or ISBN keeps that recording, as does a book's own identifier
  during a refresh, a repick or an `unknown_asin` run.
- **Tag or import hint.** If the hit came from a file tag or an Audiobookshelf
  import, `meta.FitRecording` checks the length. When the difference exceeds
  10% of the book's runtime, it prefers an eligible edition of the same work
  within 10%. It keeps the original if a named reader agrees, either length
  is unknown or no replacement fits. The lookup's `recording_id` can therefore
  differ from `default_recording_id`.
- **No identifier names a recording.** `meta.DefaultRecording` gives priority
  to a reader or ensemble credited on both the book and the recording
  (`meta.ReadBy`) when the difference is at most 20% or either length is
  unknown. Within that group, or among all eligible recordings if none
  qualifies, it favours the closest known length. The preferred marketplace
  breaks a tie.

For both the hint check and narrator priority, `meta.PersonNarrator` accepts
a named reader or ensemble such as “The Hollywood Theater of the Ear”.
It excludes generic and production credits on either side, including “Various”,
“BBC Full-Cast Dramatisation” and “the Full Cast Family”.

**Dramatizations.** The search text, title, series, folder names, author or
narrator credits, or a genre such as “Radio Drama” can say the book is a
dramatization (`meta.MatchQuery.statesDramatization`). For a plain book (no
such statement), an identifier can name a production, and so can a qualifying
named reader, a plain reading winning when that reader qualifies for both. A
hint names only its own recording: when `meta.FitRecording` replaces an
off-length hint, in the dialog or a run, the replacement follows the
plain-book rule.

For a plain book whose work offers only dramatizations, runtime alone can
identify one. The allowed difference is the greater of two minutes and 1% of
the book's length, capped at 15% of that length (`lengthSays`). If none
qualifies, the server omits `default_recording_id` and returns
`dramatization_only: true`. The dialog can offer the work alone and the run
holds it for review.

### `GET /api/v1/admin/books/match-proposal`

Previews matching one indexed book to a community work: the `overwrite` plan a
match run would make for the chosen work and recording.

| Query parameter | Meaning |
|---|---|
| `library_id` | Required. The book's library ID, a positive integer. |
| `path` | Required. The indexed book's path relative to that library. |
| `work_id` | Required. The selected candidate's community work ID, up to 200 bytes with no ASCII control characters. |
| `recording_id` | Optional. The recording ID within that work, under the same limits. Omit it or pass an empty string to compare the work alone. |
| `q`, `asin`, `isbn` | Optional. Pass the search text or identifier used to find the candidate. The server trims these values and accepts up to 300 characters for `q` and 20 bytes each for `asin` and `isbn`. |

The server repeats the [candidate search](#get-apiv1adminlibrariesidbookmatch),
using the book's own facts when the search parameters are absent. If the work
is missing from those results, it looks up `work_id` with the same book facts.

The `200` response is a single JSON object.

| Field | Meaning |
|---|---|
| `work_id`, `recording_id` | The selected work and recording IDs. A work-only comparison returns `recording_id: ""`. |
| `values` | An object mapping field names to the community values available for comparison, as strings in the form the server stores. A value can appear here even when the plan keeps the book's own value. |
| `set` | An object mapping field names to the strings the plan would write. It omits fields marked `edited`, including a community title the admin reverted to the library's title. |
| `revert` | An optional array naming the series fields the plan would restore to their scanned values by removing stale community overrides. |
| `alternate_series` | When switching the main series checkbox would change which series the book keeps, this object supplies `values`, `set` and optional `revert` for `series_index` and `more_series` under the other choice. |
| `cover_url`, `cover` | The recording's cover URL, falling back to the work's, or `""` if neither has one. The boolean is true when the plan would take that cover for a book known to have none. |
| `match` | True when the work or recording differs from the book's recorded match, including when the book has no recorded match. |
| `match_alone` | True when `match` is true and the book has neither an ASIN nor an ISBN from any source, including one an earlier community match wrote. The dialog can then record the new match with all fields and the cover unticked. |
| `cover_version` | From 2.8.0. An opaque string standing for the book's cover as this proposal saw it. Send it back with the [community cover](#put-apiv1adminlibrariesidcovercommunity), which is refused with `409 book_changed` when the cover changed since (another admin's upload, say). |
| `basis` | From 2.8.0. An opaque string standing for the book as this proposal was planned against it. Send it back as the accept's [`match.basis`](#patch-apiv1adminlibrariesidbook), which is refused with `409 book_changed` when the book changed since. |
| `records_offered` | Present and true when accepting the same work and recording with nothing ticked would add or change an offered ASIN or ISBN. The server remembers the offer without changing either book field. Reaccepting that recording preserves an earlier offer when the new proposal omits it. |

| Status | Meaning |
|---|---|
| `400` | A parameter is missing, invalid or too long. |
| `401` | The request lacks valid authentication. |
| `403` | The caller is signed in without the admin role. |
| `404` | `book_not_found`: no indexed book at the path. `not_found`: no such work, or no such recording in it. A retired work ID that the search doesn't list is also `not_found`, because the lookup follows its redirect to another ID. `metadata_off`: community metadata is off. An unknown library is also a `404`. |
| `502` | The community metadata service is unavailable. |

### Bulk community matching

The console's **Match automatically** (Health > Not matched). A **match run**
uses the same book facts and preferred marketplace as
[`…/book/match`](#get-apiv1adminlibrariesidbookmatch). It asks for the two best
works per book, reads the details of the best and checks six books at a time (see
[What a run asks of the community service](#what-a-run-asks-of-the-community-service)).

A run records each book's best candidate and the fields it offers. An
admin-started run waits for the admin to review and apply those proposals. Applying
writes community overrides (as [`PATCH …/book`](#patch-apiv1adminlibrariesidbook)
with `source: "community"` does) and, for a book with no cover, the community
cover (as [`PUT …/cover/community`](#put-apiv1adminlibrariesidcovercommunity)).

With `metadata.auto_match` on, the server starts a run over newly indexed books
after scans settle. It skips ignored books, podcasts and books already linked
to a community work. A new book with an ASIN or ISBN of its own (one from an
Audiobookshelf `metadata.json` included) gets a `refresh` by that identifier.
An unknown identifier yields `none`. A book whose only ASIN or ISBN is in its
file tags goes through a `match` run, where the tag is a hint as in any match
run: confident only while the title and series agree, and an unknown one still
leaves the title search. A mixed batch starts a `match` run for the books that
need a search, then a `refresh` for those with their own identifiers. An
accepted LibriVox fetch gets a `refresh` by the chosen work and recording even
when matching on add is off.

The server automatically applies only `auto` items, using `overwrite` and
preserving admin edits and locks. A completed apply leaves the run `ready`
while it has held `review` items, or `applied` otherwise. The system audit
action `book.match_auto` records `run`, `mode`, `books`, `applied` and `held`.

A new book whose automatic lookup or apply failed, without an outage, is asked
for again by later automatic runs: 10, 20, then 30 minutes after each failure,
three times at most, then it is left to Health's Not matched list. That
includes a book whose identifier refresh fails. In a batch of only retried
books, each failure uses a try, even when the batch ends as an outage. An
automatic run whose every lookup fails ends `metadata_unavailable`, however few
books it has. Such an outage over retried books backs off for an hour unless
only one book failed. Over new books, an outage (the run ends
`metadata_unavailable`, `failed` or `interrupted`) uses no try: the books wait
and automatic matching tries again after an hour. After an admin's
[Stop](#post-apiv1adminmatch-runsidcancel) of an automatic run, no automatic run
starts until a book is added or changed, an admin switches `metadata.auto_match`
or `metadata.enabled`, or the server restarts. The stopped run's books are left
in Health.

A book belongs to at most one automatic run with something to apply. A new
automatic run marks the unapplied `auto` and `review` items of its books in
older `ready` automatic runs `skipped`, with `detail: "retaken"`. Only a run
cut short before its own apply finished (a restart, community metadata switched
off, an outage) has its books taken again, so a run an admin stopped, or one
that finished with held items, keeps its review. Switching `metadata.auto_match`
off drops the cursor, so the books of a run it cut short are not taken again.

From 2.6.0 a `match` run's apply also records each book's match (its
[`community_match`](#get-apiv1adminlibrariesidbook), as the dialog's `match`
does), under every scope, whenever the proposal's work or recording isn't the
book's already. `how` is `auto` for a confident item and `accepted` for an included
review item. A `refresh` or `repick` can update a match the book already has,
preserving its provenance as described under [`community_match`](#get-apiv1adminlibrariesidbook).

Admin only. Every endpoint answers `404 code: "metadata_off"` while community
metadata is off. One run works at a time across the server. The catalog keeps
the newest ten admin-started runs and ten automatic runs, with their items. An
automatic `ready` run is also kept past the ten while its review still holds
an unapplied `auto` or `review` item whose book is not linked to a community
work.

For admin-started runs, the mode selects the books to check (`unknown_asin` is
described under [POST match-runs](#post-apiv1adminmatch-runs)).

- **`match`**: the books not matched. That is no ASIN, no ISBN and, from 2.6.0, no
  recorded community match: the Health page's "Not matched", less those ignored
  there.
- **`repick`**: the books whose ASIN is a **community** override, never one from an
  Audiobookshelf `metadata.json`, an admin's edit or an enrichment write. Each is
  looked up, and when its recording now sells in the preferred marketplace under
  another ASIN, that is offered.
- **`refresh`**: every matched book.
  - A book with an ASIN or ISBN, whoever set it, is looked up by its own
    identifier first, the ISBN when the ASIN finds nothing.
  - From 2.6.0, a book with neither, or whose identifiers are all unknown and none
    is an admin edit, is looked up by its recorded community match when present
    (see the refresh by the recorded match, below).
  - The record the lookup names is the book. It is `auto` whatever its score,
    unless its recording's length is more than 10% from the book's, which makes it
    `review`. From 2.6.0 the limit is 20% when the book's own narrator credit names
    a reader of that recording (`matchrun.readsRecording`). A placeholder credit
    never counts, as the lookup sends no narrator. So a book a run applied on its
    narrator's say-so stays up to date.
  - Unknown identifiers with an admin edit or no recorded match are `none` with
    `detail: "identifier_unknown"`, never a fuzzy match by title.

A refresh fills in, or with `overwrite` replaces, the details an identifier alone
didn't bring (an enrichment write, an `ids` apply). It also cleans up the series an
earlier match wrote (see the `overwrite` scope below). It never changes an
identifier the book has.

Recording the first match of an identified arrival counts as a change even
when all its fields already agree. In an admin-started refresh, a book already
up to date leaves no item, as a repick records only books with a new ASIN. Each refresh proposal found
by an identifier names it (`proposal.found_by`, `"asin:<ASIN>"` or
`"isbn:<ISBN>"`), as each repick proposal names the ASIN it looked up (from 2.4.0;
a repick recorded earlier has none). Applying it changes nothing on a book that no
longer has that identifier because it was matched again since, by hand.

**A refresh by the recorded match** (from 2.6.0). A book with neither an ASIN
nor an ISBN is looked up by its `community_match`.

- **The fallback.** This is also the fallback when the identifier lookup would
  otherwise give `identifier_unknown`: the ASIN, and then the ISBN when present,
  found no record, and neither nonempty identifier is an admin edit
  (`source: "edited"`). Tag, scan and community identifiers still allow the
  fallback. An admin-edited identifier keeps `none` / `identifier_unknown` and
  writes nothing. A service error or a successful lookup never triggers the
  fallback, even when the identifier resolves to a different work.
- **Up to date by the match** (from 2.7.0). A book the fallback finds with
  nothing to change, whose own identifier the community doesn't know (a
  mistyped ASIN, say), is still recorded: `none` with `identifier_unknown` and
  nothing to apply, as it would be with no match to fall back on.
- **The lookup** uses `meta.MatchQuery.WorkID`: the service's `works/{id}`, with a
  retired slug's `301` followed online and in mirror mode.
- **`found_by`** is `"work:<work id>"` or `"work:<work id>/<recording id>"`. A
  fallback after unknown identifiers appends `";asin:<ASIN>;isbn:<ISBN>"`,
  including empty values. Applying it then requires both identifiers to remain
  unchanged, as well as the recorded work and recording. Neither identifier may
  have become an admin edit since the lookup, even with the same value.
- **The recording.** The recorded recording is kept while the work still lists it,
  else the likeliest by length, as for an identifier. It is classified as an
  identifier's record is: `auto`, or `review` when its length is off.
- **A missing work.** A work the community no longer has (`404`) is `none` with
  `detail: "work_unknown"`, and the book keeps its match.
- **What it fills.** The proposal may fill an ASIN or ISBN the recording gained
  since, dropped once the book has one of its own. A merged work's new slug is a
  change by itself (the change's `match`), healing the recorded match. A book
  matched by its own identifier with no recorded match never gets one from a
  refresh.
- **Applying** it is a no-op once the book was matched again since, to another
  work or recording.
- **Offered identifiers** (from 2.7.0). The proposal also drops the identifier the
  recorded match [offered](#patch-apiv1adminlibrariesidbook) when the admin
  unticked or reverted it, so a book with nothing else to change is not listed.
  Another value the recording gained still fills, and applying it records it as
  offered. A match recorded without them (before 2.7.0, or by an older console)
  fills as before.

Each book's **outcome**:

| Outcome | Meaning |
|---|---|
| `auto` | The best candidate scores at least **90**, normally leads the next by at least **10**, and meets the identifier and length checks below (`matchrun.Classify`). It starts selected for apply. A repick's offers are all `auto`. |
| `review` | The admin must include the candidate to apply it. The score or lead can be too low, or the run can hold the candidate for a specific reason. The [review item](#get-apiv1adminmatch-runsiditems) gives the hold reasons. |
| `none` | No candidate; or, in a match run, a best candidate scoring under **60** (`matchrun.ReviewFloor`) on metaserve's scale, with `detail: "weak_match"` (`DetailWeakMatch`), its `score` kept for the review's wording and its `proposal` empty (from 2.6.0). A candidate without `reasons` (an older metaserve's fallback search, on another scale) stays `review`. The match dialog has no such floor: it lists up to six search hits however low they scored, plus any added recorded match. |
| `error` | The service failed for this book (`detail: "metadata_unavailable"`), from 2.7.0 also when the best candidate's work can't be read for any reason but a `404` (a gone work gives way to the next). [Ten in a row](#what-a-run-asks-of-the-community-service) stop the run. |

For a [proposed recording](#default-recording) with an ASIN or ISBN, the
two known lengths must agree within **10%** of the book's runtime. The limit
is **20%** when `reasons.narrator` is `full` and `matchrun.narratorReads`
confirms the credit on that recording. The length check passes if either
length is unknown.

An identifier hit needs no score lead unless the runner-up is also an
identifier hit, in which case the run holds it for review. On server version
2.7.0 or later, `matchrun.identifierAgrees` also checks the book against the
hit. When `metaserve` scored the title, `reasons.title` must be at least
**0.65** (`IdentifierTitleAgree`). A series position conflict requires a title
score of at least **0.9** (`IdentifierTitleSame`), so a conflict with no title
score goes to review. A wrong hint pointing to a similarly titled book
of the right length can still qualify.

**A store listing with no ASIN or ISBN** (from 2.6.0, LibraForge E6,
`matchrun.anchorFits`). Nothing else names its edition, so it is `auto` only when
the best candidate scores **90** or more and a plain **10** points ahead (no
identifier-hit lead), `metaserve`'s `reasons.author` is `full` and
`reasons.series` is `position`, and both lengths are known with the recording
within **2%** (`AnchorRuntimeOff`) of the book's (no narrator widening). From
2.7.0 an identifier hit there must also agree with the book, as under `auto`. Any
other is `review`. Applying it records the match (`how: "auto"`), which is what
makes the book matched. On the LibraForge benchmark this moved 186 books from
review to confident, none of them wrong.

An admin-started run moves through `matching`, `ready`, `applying` and
`applied`. An automatic run goes directly from `matching` to `applying`
when its lookup succeeds.

- `ready`: waiting for review. From 2.7.0 this is also a run the service's outage
  stopped early, with `error: "metadata_unavailable"`.
- `cancelled`: stopped while matching, by an admin, or for an automatic run by
  switching matching on add or community metadata off.
- `failed`: stopped by itself. `error` is `metadata_off` when community metadata
  was turned off, or `internal`; before 2.7.0 also `metadata_unavailable`.
- `interrupted`: the server stopped mid-match with books left (`done < total`).
  At the next start a run stopped mid-match with every book recorded becomes
  `ready` instead (from 2.7.0), its review whole. A run stopped mid-apply goes
  back to `ready`, its applied books marked. Automatic runs settle by the same
  rules, and the next automatic batch asks again for the books of a run cut
  short before its own apply finished (see above).

From 2.7.0 a stuck run is settled by the same rules. A stuck run is one left
marked `matching` or `applying` with nothing working on it, because its
finishing write failed. The server settles it when a run starts, when an admin
[previews an apply](#post-apiv1adminmatch-runsidpreview) or applies a run, on
[Stop](#post-apiv1adminmatch-runsidcancel), and on an Unlink it blocks.

#### What a run asks of the community service

The service is shared and nearly all of a run's time online is round trips, so from
2.6.0 a run (`internal/matchrun/runner.go`, `internal/meta/pacer.go`) asks for as few
as it can.

- **Usually one round trip per book.** A `match` run sends
  [`works/match?limit=2&expand=work,lean&expand_min=60`](../../meta/api.md#expandwork)
  (`MatchQuery.BestOnly`, which the dialog never sets), and the answer's `work` and
  `series_facts` are all it reads of the best candidate (`bestCandidates`). Of the
  next it reads only the score and whether an identifier found it (`Classify`), so
  that one is never fetched. If the hinted ASIN or ISBN conflicts with the book,
  a `match` run searches again using the book's facts without either identifier.
  If that search finds a different work worth reviewing, the run proposes it
  for review even if it scores as confident. Otherwise it keeps the original
  candidate. An `unknown_asin` run skips this second search.
- **A lean work.** `lean` asks for the work without its characters,
  recaps, `recap_summary` and `position_scale`, which a match never reads, and
  `expand_min` (the `ReviewFloor`, `MatchQuery.NoDetailsBelow`) skips the work of a
  best under the floor. A lean work is read into its candidate only. It never enters
  the `w:` cache, the persistent store or an enrichment, so the book's `/meta` and
  the companion read the work whole once the match is applied. A metaserve that
  ignores `lean` and `expand_min` inlines the whole work for any score, and the run
  reads the same candidate from it.
- **Fallback.** A best result with no `work` (a metaserve before v0.24.0, one out of
  budget, a read that failed, a best under `expand_min`) costs the `works/{id}` and series reads for that result
  alone, and nothing at all when it scores under `ReviewFloor` and no identifier found
  it, as it would be dropped anyway. That is never a failure, and its outcomes are the
  same. A best that is gone (`404`) gives way to the next. From 2.7.0 one that can't
  be read for any other reason is an outage at once, and the book an `error` item,
  so a weaker next candidate never stands in for it. A metaserve with no
  `works/match` takes the search path under
  [Older community service](#get-apiv1adminlibrariesidbookmatch), on its own scale.
  Measured through a proxy adding 80 ms to a local metaserve, over 4,044 books, a
  run took 3.44 requests a book before this, 1.00 with `expand` and 2.37 on the
  fetch path.
- **6 workers, about 60 requests a second.** `workers` only fill the round trips:
  `maxRequestsPerSecond` (60, against metaserve's
  [per-client 100](../../meta/api.md#rate-limit-and-caching)) is what holds a run under
  the limit, whichever path it takes. Each run has a `meta.Pacer` in its context, and
  the remote leg's transport (`pacedTransport`) spaces its requests evenly with no
  saved-up burst, each retry and redirect taking a slot. So only the run is paced: the
  dialog and a listener's lookups beside it are not, and a run takes no `workSem`
  slot from them. A local copy (`metadata.mode: mirror`) answers before that
  transport, so it takes no slot; there the workers are simply how many of the
  server's cores a run uses. A request that fails over to the remote service does
  take one.
- **A `429` or `503` is waited out.** Inside a run both wait for `Retry-After` (1 s
  when it gives none, capped at 10 s) and ask again, up to 3 times, never starting a
  wait the book's 15-second budget would cut short. Each wait is logged at `INFO`
  with the run's total, and the run's end logs the total once more. Outside a run a
  `503` is an outage at once (the dialog's `502`), as someone is waiting on the
  answer. See [configuration](../configuration.md#community-metadata-metadata).
- **A run stops after 10 consecutive errors.** A book still failing after that is an
  `error` item, and `maxFailStreak` (`workers` + 4 = 10) consecutive ones stop the run.
  It stands above the workers because one moment's failure meets them all at once (a
  lost connection takes every stream on it). Any book the service answers for resets
  the count. From 2.7.0 a run stopped this way ends `ready` with
  `error: "metadata_unavailable"`:
  the books it answered are reviewed and applied as usual, and its `error` items and
  the books it never reached stay unmatched, so the next run takes them. Before 2.7.0
  it ended `failed`, which
  can't be applied (`409 match_run_not_ready`).

`refresh` and `repick` runs share the workers, the pacing, the waits and the stop.
They use identifier or recorded-work lookups (`lookup`, `works/{id}`, and for a
refresh the series facts), never `works/match`, so they keep their several round
trips per book.

#### `GET /api/v1/admin/match-runs`

The kept runs, newest first, the preferred marketplace and the automatic matching status.

```json
{
  "runs": [
    {
      "id": 3,
      "library_id": null,
      "mode": "match",
      "region": "uk",
      "status": "ready",
      "started_by": 1,
      "started_by_name": "admin",
      "started_at": "2026-10-07T21:00:00Z",
      "finished_at": "2026-10-07T21:04:12Z",
      "total": 570,
      "done": 570,
      "scope": "",
      "apply_total": 0,
      "apply_done": 0,
      "applied_at": null,
      "counts": { "auto": 412, "pending": 412, "review": 98, "none": 58, "error": 2,
                  "applied": 0, "skipped": 0, "failed": 0 }
    }
  ],
  "region": "uk",
  "auto_match": { "on": true, "state": "idle", "pending": 0 }
}
```

`auto_match.on` reports the match-on-add switch. `state` is `idle`, `waiting`
or `working`. While waiting, `pending` counts eligible new books and queued
refreshes. While working, it is the size of the active automatic batch. With
books pending, `state` is still `idle` while matching backs off or an admin's
Stop is in effect. During the one-hour backoff after an outage or failed batch,
`auto_match.retry_at` gives the retry time as an RFC 3339 timestamp.
`auto_match.retry_reason` gives the error code, for example
`metadata_unavailable` for a service outage or `internal` for a batch error.
The admin-only list omits both fields outside that backoff.
A LibriVox refresh can be pending with `on: false`. `auto_match` is absent when
the server can't read the automatic state; the runs and `region` still answer.

A server-started run has `auto: true` and `started_by: null`. An admin-started
run omits `auto`. The run flag is separate from `counts.auto`, which counts
confident proposals in either kind of run. An identifier refresh on add uses
`mode: "refresh"`. When it records a confident match, the admin book response
includes `how: "auto"` and `matched_at` in `community_match`.

`library_id` `null` = every library (`library_name` names one). `total`/`done`
count the books matched, `apply_total`/`apply_done` the last apply (from 2.7.0
`apply_total` can shrink during a refresh's
[apply](#post-apiv1adminmatch-runsidapply)). `counts`
are the items by outcome, `pending` the `auto` ones not applied yet, and
`applied`/`skipped`/`failed` what applying did. `scope` is the last apply's.
`error` (omitted when empty) is why a run stopped by itself: on a `failed` run, and
from 2.7.0 `metadata_unavailable` on a run an outage stopped early (`ready`, and
kept through `applying` and `applied`; additive, as `error` was only on `failed`
runs before). `waiting_until` (from 2.7.0, RFC 3339, omitted otherwise, never
stored) is on the working `matching` run, in the list and in
[`GET …/match-runs/{id}`](#get-apiv1adminmatch-runsid), while the community
service has asked it to wait: its progress holds meanwhile, and the console says
the run is pausing.

#### `POST /api/v1/admin/match-runs`

`{"library_id"?: 2, "mode"?: "match" | "repick" | "refresh" | "unknown_asin"}` (omitted, or no body at all:
every library, a `match` run). A book of a library deleted while the run works
is left out. Starts the run in the background and answers `202` with it (as
in the list). The admin's console polls
[`GET …/match-runs/{id}`](#get-apiv1adminmatch-runsid) while it works.
Audited as `book.match_run`, `book.asin_repick`, `book.match_refresh` or
`book.match_unknown_asin` (`run`, `books`, `region`).

**`unknown_asin`** (from 2.7.0, Health's unknown-ASIN card) is a match run over
the books in Health's [`unknown_asin`](#get-apiv1adminissues) kind (less those
ignored), found by their title. Each item's `found_by` is the book's own ASIN.
An apply writes only while the book still has that ASIN, the report still
marks it unknown and the book has no recorded match. The book may have an ISBN.
Once a lookup finds it, the ASIN names the book's record, so the item is `skipped`
with `detail` `asin_known` and nothing is written (the review reads it
`matched_since`). The apply records the match, so the book leaves the kind, and
never replaces an ASIN an admin typed in, whatever the scope.

| Status | Meaning |
|---|---|
| `400` | `invalid request`; `mode must be "match", "repick", "refresh" or "unknown_asin"`; `code: "no_region"` - a repick with no `metadata.region` set |
| `404` | `library not found` |
| `409` | `code: "match_run_busy"` - a run is matching or applying; `code: "report_off"` - an `unknown_asin` run while the [unknown-ASIN report](../configuration.md#the-unknown-asin-report-metadatareport_unknown) is off (the kind is only current while it runs) |

#### `GET /api/v1/admin/match-runs/{id}`

One run, as in the list (`404` when it isn't kept).

#### `GET /api/v1/admin/match-runs/{id}/items`

A page of the run's books, the best match first (score descending, a tie in
the order they were recorded): `?outcome=auto|review|none|error` (omitted: all),
`?after=<item id>` (the previous page's `next_after`; the page reads on from that
item's score, so every page follows one order), `?limit=` (1-200, default 50).

```json
{
  "items": [
    {
      "id": 41,
      "run_id": 3,
      "library_id": 1,
      "path": "Andy Weir/The Martian",
      "outcome": "auto",
      "score": 96,
      "runner_up": 61,
      "proposal": {
        "work_id": "the-martian",
        "recording_id": "bray",
        "title": "The Martian",
        "authors": "Andy Weir",
        "narrators": "R. C. Bray",
        "runtime_min": 634,
        "web_url": "https://meta.audiosilo.app/work?id=the-martian",
        "cover_url": "https://m.media-amazon.com/images/I/x.jpg",
        "asin_region": "uk",
        "values": { "title": "The Martian", "author": "Andy Weir", "narrator": "R. C. Bray",
                    "published": "2011", "asin": "B0UK000001" }
      },
      "applied": "",
      "book": { "title": "The Martian (Unabridged)", "author": "Andy Weir", "duration": 38052.4 },
      "changes": {
        "ids": { "fields": ["asin"], "cover": false },
        "fill": { "fields": ["narrator", "published", "asin"], "cover": true },
        "overwrite": { "fields": ["title", "narrator", "published", "asin"], "cover": true }
      }
    }
  ],
  "next_after": 0
}
```

- `proposal.arrival` on an identifier refresh holds the new book's ASIN or ISBN
  at lookup (`asin` and `isbn` are each optional). The apply checks those values
  and the absence of a recorded match before writing the first match.
- `proposal.values` is what the best candidate offers for each overridable
  field, in stored form (a value an override would refuse is left out). Its
  chosen recording is the identifier's, else the closest runtime (a recording
  selling in the preferred marketplace wins a tie), and its ASIN is that
  recording's best for this server, named by `asin_region`. Its series fields
  list the work's series in the community's order, the first as the main one.
  The match dialog's [proposal](#get-apiv1adminbooksmatch-proposal) instead
  offers the book's own series as the main one when the work is in it.
- `book` is the book as it is now, with its `duration` in seconds when known,
  and from 2.7.0 its [`cover_version`](#get-apiv1librariesidbooks).
  For `outcome: "none"`, it includes the current `asin` and `isbn` when present.
  The item has `gone: true` when nothing is indexed at the path any more.
- `identifier_unknown: true` on a refresh item means the identifier lookup
  missed and the run used the recorded community match. It can accompany field changes.
- A review item held for one reason carries it in `detail` alone. From 2.7.0
  one held for several carries them all in `holds`, in this order, with `detail`
  the first. A low score or narrow lead alone is no hold reason. While an item is
  `cover_pending` (see `applied`), `holds` lists every reason, even a lone one;
  once the item has a final apply result, it is gone.
  - `identifier_disagrees` (from 2.7.0) means an ASIN or ISBN from the tags or an
    Audiobookshelf import found a work whose title or series position conflicts
    with the book.
  - `identifier_elsewhere` (from 2.7.0) means that identifier pointed to another work. The
    proposed work came from the
    [second search without the identifier](#what-a-run-asks-of-the-community-service).
  - `dramatization_only` (from 2.6.0) means the work offers only dramatizations
    and [none fits this book](#default-recording). The proposal has no
    recording, so nothing is attached unasked.
  - `length_differs` (from 2.4.0; a match run's or a refresh's) means the
    recording and book differ in length by more than 10%, or 20% when the book's
    narrator reads it. For this hold, `proposal.length_tolerance` records the
    fraction the run allowed (0.1 or 0.2). The review shows the two lengths
    only while the recording's length differs from the current `book.duration`
    by more than that fraction of the book's length. Older proposals use 0.1
    when the field is absent.
- `matched_since: true` (a match run only) when the book is matched now (an ASIN
  or ISBN, or from 2.6.0 a recorded community match) and wasn't when the run
  looked: matched since, by hand or otherwise.
  Its `changes` are empty, and an apply leaves it alone under any scope. From
  2.7.0 the apply checks it again in the edit's own transaction: a book matched
  by hand while the apply runs (another ASIN, or an ASIN or ISBN set on a book
  that was unmatched) keeps that match, nothing of the edit is written, and the
  item is `skipped` `matched_since`.
- `changes` is what applying would write under each scope the run's mode takes:
  fields in display order, set or reverted, and whether the cover is taken. The
  server works it out against the book now by the same rules the apply uses, so
  the review can't disagree with it.
  - Which scopes an item carries: a `match` run's items carry `ids`, `fill` and
    `overwrite`. A `refresh` run's carry `fill` and `overwrite`, because it writes
    no identifier the book has. A `repick` run's carry only `ids` (its ASIN,
    whatever the scope).
  - From 2.7.0 a `refresh` item the run recorded with nothing to change under a
    scope shows no change under it (no fields, no cover), whatever the book would
    take now. An apply under that scope never takes it (see
    [`POST …/apply`](#post-apiv1adminmatch-runsidapply)).
  - From 2.6.0 a change also carries `match: true` (omitted otherwise) when
    applying records the book's community match: a new match, or a refresh
    healing a merged work. The console lists it as "the community match" when no
    ASIN or ISBN is written beside it.
  - When a scope changes the book's series, its change also carries `series`: the
    book's series `from` (now) and `to` (after), each
    `[{ "name", "position", "position_end"? }]` with the main series first
    (`position` 0 = none; `position_end` a range's end). So a series it removes is
    visible:

  ```json
  "overwrite": {
    "fields": ["series", "more_series"],
    "cover": false,
    "series": {
      "from": [ { "name": "Harry Potter (Full-Cast Editions)", "position": 2 },
                { "name": "Harry Potter (Narrated by Stephen Fry)", "position": 2 } ],
      "to": [ { "name": "Harry Potter", "position": 2 } ]
    }
  }
  ```
- `applied` is what applying did:
  - `""`: not yet;
  - `applied`, with `detail: "unlinked"` (from 2.7.0) once an
    [Unlink](#patch-apiv1adminlibrariesidbook) took back the book's match and
    community values. It stays `applied`, so the run's counts still say what
    the apply did;
  - `skipped`, with `detail` `nothing_to_change`, `matched_since`, `book_gone` or
    (an `unknown_asin` run, from 2.7.0) `asin_known`;
  - `failed`, with `edit_failed` or `cover_failed`.

  An `applied` item can carry `cover_failed` when its fields went on but its cover
  couldn't be fetched. A match item that an apply's stop cut short after its fields
  went in stays `""` with `detail: "cover_pending"`, so the next apply takes its
  cover, and `holds` keeps the reasons it was held for (above). If the book was
  unlinked before the retry, the apply writes nothing (`nothing_to_change`).

  From 2.7.0 `cover_superseded` means the cover was not written because the book
  changed since the apply planned it: a cover uploaded or found by a rescan,
  another match accepted, an ASIN or ISBN edited, or an Unlink. The server checks
  this before the fetch. The write checks again, in its own transaction, that the
  book still has no cover, the recorded match and the ASIN and ISBN the apply
  planned. It is final: `applied` when the item's fields went in, else `skipped`.

#### `POST /api/v1/admin/match-runs/{id}/preview`

Counts the items an [apply](#post-apiv1adminmatch-runsidapply) would take.
Send the same JSON body as for Apply, with a required `scope` and optional
`include` and `exclude` arrays of run item IDs.

The server returns `200` with the [run object](#get-apiv1adminmatch-runsid)
and an additional integer field, `apply_count`. It counts pending `auto` items
outside `exclude` and pending `review` items in `include`. Both selections omit
refresh items recorded as having nothing to change under that scope. Apply
uses the same selection and returns the number it takes in `apply_total`.

Every [stuck](#bulk-community-matching) run is settled first, as before an
apply. A stuck `applying` run goes back to `ready` with its applied items kept,
and the count covers the rest. The preview never starts an apply.

| Status | Meaning |
|---|---|
| `400` | Invalid run ID or request body, a scope the run's mode does not accept, or more than 20,000 included IDs (`too_large`). The body limit is 1 MiB. |
| `401`, `403` | Authentication is required. Only an admin can preview a run. |
| `404` | The run is missing or community metadata is off (`metadata_off`). |
| `409` | `match_run_busy` (from 2.8.0) means a run is matching or applying, as an apply would be refused then; ask again once it is done. `match_run_not_ready` means the run is not ready to apply after the server checks for interrupted work. |

#### `POST /api/v1/admin/match-runs/{id}/apply`

`{"scope": "ids" | "fill" | "overwrite", "exclude"?: [item ids], "include"?:
[item ids]}`. Applies the run's `auto` items, less `exclude`, plus the
`include` items (`review` ones the admin chose), each only while not yet
applied, in the background; answers `202` with the run (`applying`). What a
book gets, under each **scope**:

| Scope | Writes |
|---|---|
| `ids` | The ASIN and ISBN, where the book has none (and, from 2.6.0, the recorded match). |
| `fill` | Also every field the book has empty, and the community cover when it has no cover (a checked book with none, and no custom cover). Replaces only one thing the book has: a title that is the community's plus clutter (`matchrun.tidyTitle`, below). |
| `overwrite` | Also every field whose value differs, as accepting the dialog's default ticks does; the cover only when it has none. The book's series are **replaced** by the community's for its recording (the [series rules](#series-rules)): a `series`, `series_index` or `more_series` value the community wrote earlier that it no longer offers (a series it deleted or merged, an edition or a translation) is reverted to what the files say. |

**Title tidy.** Under `fill`, `matchrun.tidyTitle` can replace a file title
with the community title in a match or refresh. The review shows the same
change that apply will write. A title marked `edited`, including one an admin
[reverted from a community title](#patch-apiv1adminlibrariesidbook), stays as it is.

The community title's words must appear together, in order. On server
version 2.7.0 or later, Fill can remove these additions:

- The community subtitle, a series name from the book or the community
  (`match.SeriesForms`), and the labels in `clutterWords`: unabridged, edition,
  series, audiobook, audio.
- A number stated in the community title or a series position on either side
  (`statedNumbers`). A label in `numberLabels` (book, bk, vol, volume, no, nr,
  number, episode and plurals) must be followed by such a number. Digits,
  ordinals, number words and Roman numerals count.
- A one- to three-digit file-order prefix followed by a spaced dash
  (`fileOrder`), even if it differs from the series position, unless the
  community title starts with that number.
- A numbered “Part” immediately repeated after a community title ending in
  that same part.
- A genre note after the title: words from `genreFluff` (litrpg, gamelit,
  progression, cultivation, epic, fantasy, adventure, novel, novella) and the
  joining words in `noteJoiners` (a, an, the, of). The same words elsewhere
  keep the file title.

Any other word or number keeps the file title, including “Abridged” or a
different part. If only the styling differs, Fill uses the community title
only when the file title is all uppercase or all lowercase. See the
[before and after examples](/users/admin/health#tidied-titles).

**Alternate titles.** A work's `alternate_titles` (from the work's record in
audiosilo-meta) ride on the match candidate and the proposal
(`alternate_titles`, omitted when empty). When the book's title is one of them,
word for word as `titleWords` reads it, or one of them followed only by "full
cast edition", "full cast edition dolby atmos" or "unabridged"
(`matchrun.isAlternateTitle`), no scope writes the title: the dialog's
default leaves it unticked, and Fill skips the title tidy. A longer title, such
as a sequel that starts with an alternate title, is not kept. The community
title stays in `values`, so the dialog still offers it.

The rules an apply follows:

- Under every scope, a field an admin **edited** (`source: "edited"`) is never
  replaced, a value the book already has isn't rewritten, and a series position
  is written only beside the series it numbers (the book's own, or the one being
  set).
- Only `overwrite` reverts, and only community values. A series an admin typed
  stays, and a revert never removes an edit made after the run looked (a
  [`PATCH …/book`](#patch-apiv1adminlibrariesidbook) revert sent with
  `source: "community"` removes only a community value).
- A series position is put back from the files only beside the files' own series.
- A community position that is a range (an omnibus, `"1-3"`) is written as one:
  `series_index` `"1-3"`, or a `more_series` entry's `position_end`. One the field
  refuses (a span over 100) is no position.
- A retired work id is a redirect the server follows, so a merged record's series
  are the ones written.
- A repick writes its ASIN whatever the scope. It does so only while the book's
  ASIN is still the community override it found and still the ASIN it looked up
  (`found_by`), so a book matched again by hand since, to another record, keeps
  that match. From 2.7.0 a book with a recorded match records the repick's ASIN as
  offered.
- A refresh takes only `fill` or `overwrite` (`400` for `ids`), because a refresh
  is for the details.

Applying is audited as `book.match_apply` (`run`, `books`, `scope`). Applying
`ready` again after a stopped apply takes the rest.

**A refresh's no-op items** (from 2.7.0). The server leaves out a refresh item
with nothing to change under the scope, so a client need not exclude each one.
An item the run recorded with nothing to change under that scope (its review
shows no fields and no cover under it) is never taken, even if the book changed
since, so nothing is written that the review didn't show. One that had a change
when recorded but has none now (the book took it since, or no longer has what it
was found by) is `skipped` with `nothing_to_change`, so the review says why. The
first kind stays unapplied (`applied` `""`, like an excluded item, so an `auto`
one still counts as `pending`). Either way `apply_done` ends at `apply_total`.
The `202`'s run and the audit's `books` count every item taken.
An item recorded before 2.7.0 is planned again as before. A `match` or `repick`
item with nothing to change is still `skipped` with `nothing_to_change`.

| Status | Meaning |
|---|---|
| `400` | `invalid request` (including a body over 1 MiB); `scope must be …` (also a scope the run's mode doesn't take: `ids` for a refresh); `code: "too_large"` - more than 20,000 ids in `include`. Exclusions are bounded by the body size only. |
| `404` | `no such match run` |
| `409` | `code: "match_run_busy"` - a run is matching or applying; `code: "match_run_not_ready"` - this run isn't `ready` |

#### `POST /api/v1/admin/match-runs/{id}/cancel`

Stops the run while it works: matching stops (`cancelled`, nothing changed);
applying stops after the books in hand (`ready` again, the rest still to
apply). Turning community metadata off stops an apply the same way. From 2.7.0
a stuck run (see the [statuses](#bulk-community-matching)) is settled at once.
`204`; `409 code: "match_run_not_running"` when it isn't marked
working. Audited as `book.match_stop` (with `"orphan": true` for a settled stuck
run).

#### `DELETE /api/v1/admin/community-matches`

Undoes the community matches so the books can be matched from fresh (Server >
Settings > Community metadata > Danger zone). `?library_id=` limits it to one
library; without it, every library. In one transaction it:

- removes every `source: "community"` override, whether a match dialog or a run
  wrote it;
- removes every community cover, one kept from the match dialog or by a run;
- from 2.6.0, removes every recorded community match (`book_matches`);
- rebuilds each book's effective metadata and cover;
- removes the match runs with their reviews: every run, or for one library its
  runs and its books' items in runs over every library, and (from 2.7.0) such a
  run over every library it leaves with no items.

An admin's own edits and uploaded covers, the tags and
identifiers stored in `book_enrichment` all stay, so a book whose tags carry an
ASIN or ISBN is still matched afterwards. It sends nothing out, so it works
with community metadata off (and with no service configured).

```json
{ "books": 128, "covers": 41, "runs": 3 }
```

`books` counts the indexed books that had a community value, cover or recorded
match, `covers` the community covers removed, `runs` the runs removed (an emptied
all-library run included). Audited as
`book.match_clear` with the same counts (target: the library's name, empty for
every library).

| Status | Meaning |
|---|---|
| `400` | `invalid library_id` |
| `404` | `library not found` |
| `409` | `code: "match_run_busy"` - a run is matching or applying (stop it or wait, then try again) |

### `PUT /api/v1/admin/libraries/{id}/cover` · `DELETE /api/v1/admin/libraries/{id}/cover`

Uploads (`PUT`) or removes (`DELETE`) a book's **custom cover**. `?path=`
required. The `PUT` body is the raw image (any `Content-Type` header is
ignored; the type is sniffed from the bytes). The cover is stored in the
database, never in the library folder, so it is part of any database backup
and follows the book on a move. The ordinary
[cover endpoint](#get-apiv1librariesidcover) serves it ahead of the book's own
art.

```sh
curl -X PUT -H "Authorization: Bearer $TOKEN" --data-binary @cover.jpg \
  "https://books.example.com/api/v1/admin/libraries/1/cover?path=Andy%20Weir/The%20Martian"
```

Responses `200`: `{ "status": "cover set", "path": "…" }` /
`{ "status": "cover removed", "path": "…" }`. Removing a cover that isn't there
is not an error. Setting or removing a cover moves the book's
[`cover_version`](#get-apiv1librariesidbooks) at once, so its `cover_color` stops
being sent until the next thumbnail of the new art records one.

| Status | Meaning |
|---|---|
| `400` | `could not read the image`; `invalid library id`; `path is required` |
| `404` | `library not found`; `code: "book_not_found"` (`PUT` only - the path must be an indexed book) |
| `413` | `code: "too_large"` - the image is larger than 5 MiB |
| `415` | `code: "unsupported_image"` - not a JPEG, PNG or WebP image |

### `PUT /api/v1/admin/libraries/{id}/cover/community`

Keeps a community cover (a [match](#get-apiv1adminlibrariesidbookmatch)
candidate's or recording's `cover_url`) as the book's **custom cover**: the
server fetches the image and stores it exactly as an
[upload](#put-apiv1adminlibrariesidcover--delete-apiv1adminlibrariesidcover)
(in the database, never in the library folder; `DELETE …/cover` removes it).
It is recorded as a community cover, so
[clearing the community matches](#delete-apiv1admincommunity-matches) removes
it, where an upload stays.
Requires the `metadata` [capability](#get-apiv1server). `?path=` required.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `url` | string | yes | An absolute HTTP or HTTPS URL of at most 2,048 bytes, with no user info (username or password). |
| `cover_version` | string | no | From 2.8.0. The [proposal's](#get-apiv1adminbooksmatch-proposal) `cover_version`, sent back as it came (opaque). When the book's cover has changed since, the request is refused with `409 book_changed` and nothing is fetched or written. Without it the cover is set whatever the book has now. |

```json
{ "url": "https://covers.openlibrary.org/b/isbn/9780553418026-L.jpg" }
```

The server checks the book before fetching the image. It connects directly to
public addresses and checks the resolved address on every connection. It
follows at most three redirects, refuses user info on each redirect target
and refuses redirects from HTTPS to HTTP. The fetch has 15 seconds in total,
reads at most 64 KiB of response headers and requires a final HTTP `200`.

The image must be a JPEG, PNG or WebP within 16 MiB and 40 megapixels. The
server checks the pixel limit from the image header. It saves images up to
5 MiB as fetched. For a larger image it makes a JPEG within 1600 x 1600 pixels.

On server version 2.7.0 or later, resizing applies EXIF orientation to the
pixels and preserves a compatible ICC colour profile. A CMYK cover with a CMYK
profile keeps that profile and its ink channels; one without a profile is
converted to RGB. If the source is CMYK but the profile specifies RGB, the
server drops the profile. If the JPEG with its profile still exceeds
5 MiB, or the server cannot encode the profile in a JPEG, it saves a plain
JPEG thumbnail without the profile.

Saving the cover records `book.cover_set` with
`source: "community"` and updates the book's [`cover_version`](#get-apiv1librariesidbooks).

Response `200`: `{ "status": "cover set", "path": "…" }`.

| Status | Meaning |
|---|---|
| `400` | `url must be an absolute http(s) URL`, also when the submitted URL or a redirect target carries user info; `invalid request` (malformed body or an unknown key); `invalid library id`; `path is required` |
| `401` / `403` | anonymous / non-admin |
| `404` | `code: "metadata_off"` - community metadata is turned off; `library not found`; `code: "book_not_found"` |
| `413` | `code: "too_large"` - the image is over 16 MiB, or over 40 megapixels |
| `415` | `code: "unsupported_image"` - not a JPEG, PNG or WebP image |
| `409` | `code: "book_changed"` (from 2.8.0) - the book's cover changed since the `cover_version` sent; nothing is written |
| `502` | `code: "cover_unavailable"` - the image couldn't be fetched (an address that isn't public, a timeout, too many redirects or (from 2.7.0) one from `https` down to `http`, an answer other than `200`) |

### `POST /api/v1/admin/covers`

Cover thumbnails for many books in one request. This is how the admin console shows
covers in its grids, without a session token in any image URL. Each cover is
resolved like [`GET /libraries/{id}/cover`](#get-apiv1librariesidcover): a
custom cover, then the sidecar image, then embedded art. It never indexes a
path on demand. From 2.7.0 it answers once every cover is ready or 2 seconds
have passed, whichever comes first, so one cover on a slow drive or share never
holds back the rest (see `pending` below).

| Body field | Type | Required | Notes |
|---|---|---|---|
| `books` | array | yes | `[ { "library_id": 1, "path": "Andy Weir/The Martian" } ]`, 1 to 60 entries |
| `size` | int | no | the longest side of the thumbnail in pixels: `96` (from 2.5.1, for a table row), `160`, `320` (default) or `640` |

```json
{
  "books": [
    { "library_id": 1, "path": "Andy Weir/The Martian" },
    { "library_id": 1, "path": "Andy Weir/Artemis" },
    { "library_id": 1, "path": "Andy Weir/Project Hail Mary" }
  ],
  "size": 320
}
```

Response `200`, one entry per requested book, in request order:

```json
{
  "covers": [
    { "library_id": 1, "path": "Andy Weir/The Martian", "data": "data:image/jpeg;base64,/9j/4AAQSkZJRg…", "version": "3f9a1c07be" },
    { "library_id": 1, "path": "Andy Weir/Artemis", "data": "" },
    { "library_id": 1, "path": "Andy Weir/Project Hail Mary", "data": "", "pending": true }
  ]
}
```

- `data` is a JPEG thumbnail as a `data:` URL, scaled to fit within `size` x
  `size` (never scaled up; transparency is flattened onto white). It is `""`
  when the book has no art, the art can't be read or decoded, no book is
  indexed at the path (an unknown `library_id` too), or the thumbnail is
  `pending`.
- `pending` - from 2.7.0, `true` when the thumbnail was still being made when
  the answer went (omitted otherwise). The server goes on making it into its
  thumbnail cache, so asking again for the book a moment later returns it
  ([how the reads work](../media.md#thumbnails-for-the-admin-console-post-admincovers)).
- `version` - from 2.5.1, with every thumbnail (omitted when `data` is `""`):
  the [`cover_version`](#get-apiv1adminbooks) the book's admin row has **once
  this request's colour is recorded**. It can differ from the version on the row
  the client read: the cover may have been replaced since, or this is the book's
  first thumbnail, which moves its version to the art's own. A client that keeps
  thumbnails should file each under this `version`, never under the row's, so
  the next row it reads finds it.
- Thumbnails are cached in server memory, keyed by the art's version (a custom
  cover's upload time, a file's size and modification time), so a replaced
  cover is picked up on the next request. A source image larger than 40
  megapixels is refused from its header (it reads as no art).
- Each thumbnail also records the book's
  [`cover_color`](#get-apiv1librariesidbooks) (and, at its first thumbnail, the art
  identity behind `cover_version`) when the book lacks them for this art, exactly
  as [`GET /libraries/{id}/cover?size=`](#get-apiv1librariesidcover) does.

| Status | Meaning |
|---|---|
| `400` | `books is required` (an empty list); `size must be one of [96 160 320 640]`; `invalid request` (malformed body or an unknown key); `code: "too_large"` for more than 60 books |
| `401` / `403` | anonymous / non-admin |
| `500` | `could not load covers` - a database failure (an unreadable image is never an error, it is `""`) |

### `POST /api/v1/admin/meta/covers`

Thumbnails of community cover images. This is how the console's match dialog shows
each candidate's `cover_url` (from
[`GET …/book/match`](#get-apiv1adminlibrariesidbookmatch)), which its CSP
can't load from the image's own host. Requires the `metadata`
[capability](#get-apiv1server). Each image has the same fetch limits as a
[saved community cover](#put-apiv1adminlibrariesidcovercommunity). An entry
whose URL or redirect target carries user info is `""`.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `urls` | string array | yes | 1 to 12 cover URLs |
| `size` | int | no | the longest side of the thumbnail in pixels: `96` (from 2.5.1), `160`, `320` (default) or `640` |

```json
{
  "urls": [
    "https://meta.audiosilo.app/covers/the-martian.jpg",
    "https://covers.openlibrary.org/b/isbn/9780553418026-L.jpg"
  ],
  "size": 160
}
```

Response `200`, one entry per requested URL, in request order:

```json
{ "covers": ["data:image/jpeg;base64,/9j/4AAQSkZJRg…", ""] }
```

- Each entry is a [community JPEG preview](#get-apiv1librariesidmetacover)
  as a `data:` URL, or `""` when the image
  couldn't be fetched or decoded (a URL that isn't http(s), one too large, or
  not an image, too).
- Thumbnails are cached in the same server memory cache, keyed by URL and
  size, and shared with the player's
  [`/meta/cover`](#get-apiv1librariesidmetacover). An image that couldn't be
  decoded is cached as `""`; a fetch that failed is not, so the next request
  tries again (this batch ignores the minute `/meta/cover` waits after a failed
  fetch). Requests for the same thumbnail at once share one fetch.
- The whole batch has 20 seconds: an image that hasn't arrived by then is
  answered `""` rather than holding the rest back. Fetches are bounded across
  all requests.

| Status | Meaning |
|---|---|
| `400` | `urls is required` (an empty list); `size must be one of [96 160 320 640]`; `invalid request` (malformed body or an unknown key); `code: "too_large"` for more than 12 URLs |
| `401` / `403` | anonymous / non-admin |
| `404` | `code: "metadata_off"` - community metadata is turned off |

## Admin: health & jobs

All *Admin*. The queries behind the console's Health > Issues and Health > Jobs
screens. The server computes issues from the index on request. The only thing
stored is an admin's "ignore this", path-keyed. Scans run through
one [job queue](../scanner.md#the-job-queue) and each is recorded in
[`scan_runs`](../scanner.md#scan-history-scan_runs).

### `GET /api/v1/admin/issues`

Every issue category's numbers, the libraries whose folder is offline, and when
a scan last finished.

```json
{
  "categories": [
    { "kind": "scan_error", "count": 2, "ignored": 0,
      "samples": [ { "library_id": 1, "path": "Damaged/The Damaged Book.m4b", "title": "The Damaged Book" } ] },
    { "kind": "duplicate", "count": 1, "ignored": 0, "samples": [ … ] },
    { "kind": "no_cover", "count": 14, "ignored": 3, "samples": [ … ] }
  ],
  "offline": [
    { "library_id": 2, "name": "NAS", "root": "/mnt/nas/books", "books": 812, "listeners": 4 }
  ],
  "checked_at": "2026-10-04T09:12:44Z"
}
```

- `categories` - one entry per kind, always in this order: `scan_error`,
  `suspect`, `split_discs`, `duplicate`, `no_cover`, `unmatched`,
  `unknown_asin`, `series_spellings`, `no_chapters`, `detailed_chapters`, `transcode`. Some of
  them need a word:
  - `series_spellings` is a book whose main series another book of its library
    spells another way: the same series in a different case, accent, punctuation
    or spacing (see [`/series`](#get-apiv1librariesidseries)). Every book of such
    a series is counted, and
    [`/admin/issues/series-spellings`](#get-apiv1adminissuesseries-spellings)
    lists them per series.
  - `detailed_chapters` is a book whose last
    [community chapter check](../community-chapters.md) found finer community
    chapters that fit (`refine`), whose chapter source no admin has chosen and
    whose chapters no admin has edited (an edit settles it, applied or dormant).
    The console's fix is a bulk edit with `chapter_source: "community"`.
  - `split_discs` is a book split across disc folders (a CD rip read as one book
    per disc), counted once and listed by its first disc in `metadata.DiscOrder`
    (CD2 before CD10). Ignoring that disc hides the whole set. The
    console joins the discs by setting a `book`
    [folder override](#put-apiv1adminlibrariesidfolder-override) on their
    parent folder. Split discs are excluded from `duplicate`.
  - `unmatched` is **left out while community metadata is off**, since there is
    nothing to match against.
  - `unknown_asin` is a book whose own ASIN the community database doesn't know,
    as the [unknown-ASIN report](../configuration.md#the-unknown-asin-report-metadatareport_unknown)
    last found it. A book can have an ISBN as well. A recorded community match
    or a community-supplied ASIN takes the book out of this category. The book
    still counts as matched. The category is left out until the report has its
    first result, and while the report doesn't run (`metadata.report_unknown`
    off, community metadata off, or a demo server).
    A client that doesn't know the kind can skip it.

  What puts a book in each kind is in [Issues](../scanner.md#issues).
- `count` - books that need attention, not counting the ones an admin ignored
  (for `duplicate`, the number of **groups**); `ignored` - how many an admin
  ignored (groups for `duplicate`).
- `samples` - up to three books to show (the newest, or each group's first
  copy), `[]` when none. From 2.7.0 each carries its book's
  [`cover_version`](#get-apiv1librariesidbooks) for the console's cover URLs.
- `offline` - libraries whose root can't be read right now (the same probe as
  `available` on [`GET /admin/libraries`](#get-apiv1adminlibraries)), with
  their indexed `books` and how many people have `listeners` progress in them:
  what the scanner kept, since nothing is pruned while a root is offline.
  From 2.7.0 podcast libraries are listed too, `books` then counting their
  episodes. `[]` when none.
- `checked_at` - when the newest finished scan of any library ended (`""` when
  none has; interrupted runs don't count).

### `GET /api/v1/admin/issues/duplicates`

Returns **comparisons**: duplicate groups within each library and, with
`across=1`, two-book pairs from different libraries. The Health summary counts
only the groups within a library.

| Query param | Type | Notes |
|---|---|---|
| `library_id` | int | Return groups and pairs involving this library. A non-positive or non-integer ID returns `400 invalid library_id`. |
| `ignored` | `true` | Return only ignored comparisons. The default returns only open comparisons. |
| `across` | `1` or `true` | Include cross-library pairs. Each copy's row names its `library_id` and `library_name`. |
| `limit` | int | from 2.5.1: comparisons per page, at most 500 (a larger value is 500; one that is not a positive integer counts as absent). A page can end early (below), so page on `next_cursor`, not on the count |
| `cursor` | string | from 2.5.1: the previous page's `next_cursor`, passed back verbatim; a malformed one is `400 invalid cursor` |

Within a library, matches can connect through a third book. A cross-library
pair needs its two books to match each other directly, and appears once even
if it matches in several ways. [Duplicates](../scanner.md#duplicates) lists
the signals and the limit on a signal many books share.

```json
{
  "groups": [
    {
      "key": "3a12d203c553ce7e7b6580782057b1f63a0103442992ff3609c77991b41df021",
      "reason": "same_files",
      "ignored": false,
      "books": [
        { "library_id": 1, "path": "Lewis Carroll/Alice's Adventures in Wonderland", "title": "Alice's Adventures in Wonderland",
          "…": "the rest of a GET /admin/books row", "listeners": 2 },
        { "library_id": 1, "path": "Inbox/Alice (copy)", "…": "…", "listeners": 0 }
      ]
    }
  ],
  "total": 132,
  "next_cursor": "TGV3aXMgQ2Fycm9sbC9BbGljZSdzIEFkdmVudHVyZXMgaW4gV29uZGVybGFuZAAzYTEyZDIwM2M1NTNjZTdlN2I2NTgwNzgyMDU3YjFmNjNhMDEwMzQ0Mjk5MmZmMzYwOWM3Nzk5MWI0MWRmMDIxADE"
}
```

- `key` identifies this exact comparison. It is the 64-character hex SHA-256
  digest of the sorted library and path references. Changing the order of the
  displayed copies preserves the key. Adding or removing a member changes it.
- `reason` - why the books were grouped, from the joins that formed the group.
  "Lengths match" means within a minute or 2%. For `same_book` an unknown length
  (no ffprobe) matches only another unknown one; for a shared ASIN or ISBN an
  unknown length is no evidence either way, so it never makes the lengths differ.

  | `reason` | Meaning |
  |---|---|
  | `id_length_differs` | The books were grouped by a shared ASIN or ISBN but their lengths don't match (the group's shortest and longest known lengths are compared): one may be matched to the wrong recording, or a copy is incomplete. Not plain copies: the console marks none as the one to keep. |
  | `same_files` | Every book in the group has the same audio (same fingerprint and size). From 2.5.1 a group that identical audio joins only in part takes the reason of what joins the rest (before, two identical copies were enough). |
  | `same_id` | Two of the books share an ASIN or ISBN and their lengths match. |
  | `same_book` | The books share author, title and narrator and their lengths match. |

  A group joined in several ways takes the first reason of this table that
  any of its joins gives: `id_length_differs` outranks even `same_files`, as
  such a group holds a different recording beside its identical copies.
  An older server says `same_book` for both identifier reasons; a client should
  read a `reason` it doesn't know like `same_book`.
- `books` - each copy as a [`GET /admin/books`](#get-apiv1adminbooks) row plus
  `listeners` (people with progress on it), the copy worth keeping **first**
  (better format, then a single file, then the higher bitrate, then more
  listeners). From 2.7.0, between copies of one format tier and file shape
  whose bitrates round to the same kbps, more chapters decides first, before
  the exact bitrate and the listeners. Under
  `id_length_differs` the order says nothing about which to keep.
- `ignored` says whether the comparison is dismissed. A dismissal applies to
  one pair or one group's exact membership. Other comparisons can include the
  same book. A group that gains or loses a copy needs its own decision.
- Pages sort by the first copy's library ID, its path, then the comparison
  `key`. The cursor includes all three, so comparisons sharing the same first
  copy can fall on successive pages. If the kept copy changes between requests, a
  comparison can appear on two pages. Clients should deduplicate by `key`.
- `total` counts every comparison the request selects, cross-library pairs
  included, and is the same on every page. The server counts after the
  `ignored` filter, so every ignored comparison can be reached. `next_cursor`
  is omitted on the last page.
- With `limit`, a page also stops before a group that would take it past
  **300 copies**, unless the page is still empty. Each copy is a full admin row,
  so without this a few very large groups (identical audio across a big library)
  would make one answer megabytes. A single group of more than 300 copies is a
  page of its own. So a page can hold fewer than `limit` groups and still have a
  `next_cursor`.
- Without `limit` (an older console, or a script that doesn't page) the answer
  is the first 500 groups whole, with no bound on their copies, as before, plus
  `total` and, past 500, a `next_cursor`.

### `GET /api/v1/admin/issues/series-spellings`

The series a library's books spell more than one way, one entry per series and
library, from the same rule as the `series_spellings` count.

| Query param | Type | Notes |
|---|---|---|
| `library_id` | int | one library; a non-positive or non-integer id is `400 invalid library_id` |
| `ignored` | `true` | return the series with a book an admin ignored for `series_spellings` (instead of those with a book not ignored) |

```json
{
  "groups": [
    {
      "library_id": 5,
      "suggested": "He Who Fights with Monsters",
      "spellings": [
        { "name": "He Who Fights With Monsters", "books": 8 },
        { "name": "He Who Fights with Monsters", "books": 5 }
      ],
      "books": 13
    }
  ]
}
```

- `suggested` - the spelling to offer, by the rule
  [`/series`](#get-apiv1librariesidseries) names a series by (the spelling its
  matched books use most, else the one most of its books use, ties alphabetical),
  counted over this library's books whose main series it is. So it can differ from
  the name `/series` or [`/admin/series`](#get-apiv1adminseries) gives when other
  libraries or other-series lists spell it too. The console offers it first.
- `spellings` - every spelling the library's books give it as their main series,
  with its books, most books first (ties alphabetical). Ignored books' spellings
  are listed too, so a rename leaves none behind.
- `books` - all of the books in that library whose main series it is (a book that
  lists it only among its other series is not counted, and a rename doesn't touch
  it).
- A series can be in both views while some of its books are ignored and some not.
  At most 200 entries, ordered by `suggested` (case-insensitive), then library.

The console sends the group's `library_id`, the chosen target and the other
spellings to the [merge endpoint](#post-apiv1adminbooksmerge) with `field`
set to `series`. Ignoring a series applies a `series_spellings` ignore to
every one of its books.

### `POST /api/v1/admin/issues/ignore` · `DELETE /api/v1/admin/issues/ignore`

`POST` hides a selection under one issue kind. `DELETE` shows it again. Both
operations are idempotent and return `204 No Content` on success.

Each request takes up to 1,000 selections with paths of at most 4,096 bytes. An oversized body
(over 4,225,536 bytes) or list returns 400 `too_large`. A single overlong path returns 400
`path is too long`.

```json
{ "kind": "no_cover", "books": [ { "library_id": 1, "path": "Sun Tzu/The Art of War" } ] }
```

- `kind` names one of the [Health issue kinds](#get-apiv1adminissues).
- `books` contains library IDs and library-relative paths. For a per-book
  issue, send each book to hide or restore. The book can be absent from the
  index. The server skips references to missing libraries. For `split_discs`,
  send the displayed disc. The decision covers the folder containing the discs,
  including when a different disc comes first.
- For `duplicate`, send the distinct references from **one comparison** in a
  single request. Send every member of a group within one library, or both
  members of a pair from different libraries. Send the same selection to
  restore it.
- `group_key` selects a whole in-library group of any size in one request:
  send one member in `books` and the group's returned `key` in `group_key`. A
  group of more than 1,000 copies needs this form. The key still resolves a
  saved decision after a rescan changes the group. If the key matches neither
  a stored decision nor a current group in that library, `POST` returns
  `400 duplicate group has changed` and `DELETE` returns `204` without
  changing anything. A cross-library pair's key never matches, so send a
  pair's two members in `books` instead.

The following body selects the entire Alice comparison shown above by key.

```json
{
  "kind": "duplicate",
  "books": [{ "library_id": 1, "path": "Inbox/Alice (copy)" }],
  "group_key": "3a12d203c553ce7e7b6580782057b1f63a0103442992ff3609c77991b41df021"
}
```

| Status | Meaning |
|---|---|
| `400` | `invalid request`, `books is required`, `every book needs a library_id and a path`, `unknown issue`, or `too_large` for an oversized selection or body |
| `400` | `select a duplicate group in one library or a pair in different libraries` for an invalid duplicate selection, including a reference outside the group identified by the key |
| `400` | `group_key needs one member of a duplicate group` if a nonempty `group_key` has the wrong length, the kind is different, or the selection has multiple members |

### `POST /api/v1/admin/libraries/{id}/book/rescan`

Reads one book's files again **now** (tags, ffprobe, cover, read problems) and
returns its book page, the same body as
[`GET /admin/libraries/{id}/book`](#get-apiv1adminlibrariesidbook). `?path=`
required. It runs outside the job queue (one book is quick), so it never waits
behind a library scan. The re-read runs detached from the request, for up to 10
minutes (and never past server shutdown), so on a slow share it is still saved
even if the response times out; the book's next look shows it. From 2.7.0, when
the re-read is still going 5 seconds before the request timeout (25 seconds in),
the server answers `202` `{"still_reading": true}` and the re-read goes on. A
failure after that answer goes to the server log as a warning (the server's
stop, or no book at the path any more, is not logged). Another
read of the book already under way (a second click, a scan's) is waited on for
as long as it moves on, then the re-read reads the book itself, so a change
made since that read began is picked up. The console uses
it for "Read the files again" on a book's page and "Read again" on Health's
unreadable files, and says "Still reading" on a `202`.

| Status | Meaning |
|---|---|
| `200` | the book page, re-read; check `book.scan_error` to see whether the problem is gone |
| `202` | from 2.7.0: `{"still_reading": true}`, the re-read is still going and is saved when it ends; read the book page again later |
| `400` | `invalid library id`; `path is required` |
| `404` | `library not found`; `code: "not_indexable"` - there is no book at that path any more (gone from disk, not a book, or skipped by the library's ignore rules) |
| `503` | from 2.7.0: `code: "stopping"` (`Retry-After: 10`) when the server's shutdown ended the re-read, instead of a `500`; `code: "share_not_answering"` (`Retry-After: 30`) when another read of the book, held on a share that stopped answering, stops moving on, when one of the re-read's looks at the share waited 10 seconds, or when the re-read kept the book as stored because a file did not answer |

### `GET /api/v1/admin/jobs`

The scan running now (with live progress), the scans waiting behind it, and
every scheduled library's next scan.

```json
{
  "running": {
    "id": 7, "kind": "scan", "library_id": 1, "library_name": "Audiobooks",
    "trigger": "manual", "started_by": 1,
    "queued_at": "2026-10-04T09:12:40Z", "started_at": "2026-10-04T09:12:41Z",
    "run_id": 31,
    "progress": { "running": true, "total": 812, "done": 394, "indexed": 6,
                  "added": 2, "updated": 4, "moved": 1, "removed": 0 }
  },
  "queued": [
    { "id": 8, "kind": "scan", "library_id": 2, "library_name": "Kids",
      "trigger": "schedule", "started_by": null, "queued_at": "2026-10-04T09:13:00Z" }
  ],
  "schedules": [
    { "library_id": 2, "library_name": "Kids", "schedule": "every:6h", "next_at": "2026-10-04T15:13:00Z" }
  ]
}
```

- `running` - the running job, or `null` when the queue is idle. `progress` is
  the library's scan progress (the object of
  [`GET …/scan`](#get-apiv1adminlibrariesidscan)); `run_id` is its
  [scan run](#get-apiv1adminscan-runsid) once the run is recorded.
- `queued` - waiting jobs in the order they will run (`[]` when none). Jobs
  live in memory: their ids restart from 1 with the server, and a waiting job
  doesn't survive a restart.
- A job's `kind` is always `"scan"`; `trigger` is `manual` (an admin asked),
  `schedule`, `startup` or `change` (a library or folder setting changed);
  `started_by` is the admin's user id, `null` for a schedule or startup.
- `schedules` - every library with a schedule, with its `schedule` string and
  `next_at` (RFC 3339, UTC); `[]` when none.

The console polls this every second while a job runs or waits, every 15
seconds otherwise.

### `DELETE /api/v1/admin/jobs/{id}`

Drops a queued job, or stops the running one. A stopped scan ends during its
folder walk or at its next book, **before** the prune step, so nothing is
removed from the index; its run is recorded as `cancelled`. A prune already
under way is never interrupted (it is one transaction) and finishes first.
Dropping a queued scheduled scan skips that slot of the schedule. `204 No Content`. `400 invalid job id`; `404 no such
job (it may have finished)`.

### `GET /api/v1/admin/scan-runs`

Recorded scans, newest first, without their logs.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `library_id` | int | - | one library; `400 invalid library_id` for a non-positive or non-integer id |
| `before` | int | - | a run id: only older runs (the next page) |
| `limit` | int | `50` | ≤ 0 or > 200 falls back to 50 |

```json
{
  "runs": [
    { "id": 31, "library_id": 1, "library_name": "Audiobooks", "trigger": "manual",
      "started_by": 1, "started_by_name": "admin",
      "started_at": "2026-10-04T09:12:41Z", "finished_at": "2026-10-04T09:13:03Z",
      "status": "ok", "books": 812, "added": 2, "updated": 4, "moved": 1, "removed": 1, "errors": 1 }
  ],
  "next_before": 31
}
```

- `status` - `running`, `ok`, `partial` (part of the folder couldn't be read,
  so nothing was removed), `unavailable` (the root was unreachable; nothing
  removed; also a root that didn't answer within 2 seconds), `failed` (nothing
  removed), `cancelled` (stopped by an admin; nothing removed) or `interrupted` (the server stopped mid-scan).
- `books` - books discovered on disk; `added` / `updated` / `moved` /
  `removed` - what the scan changed (a moved or renamed book counts once, as
  `moved`; a book joined from its disc folders, or split back into them, is a
  reshape counted in neither `added` nor `removed`); `errors` - books whose files had a read
  problem, plus index writes that failed.
- `started_by_name` is omitted for a schedule or startup scan, or once the
  account is deleted (`started_by` is then `null`). `finished_at` is `null`
  while the scan runs.
- `next_before` is present when the page is full: pass it as `before` for the
  next page.
- Only the newest **100** runs of each library are kept.

### `GET /api/v1/admin/scan-runs/{id}`

One recorded scan, the same object with its `log`:

```json
{
  "id": 31, "library_id": 1, "library_name": "Audiobooks", "trigger": "manual", "…": "…",
  "log": [
    { "at": "2026-10-04T09:12:41Z", "level": "info", "kind": "started", "path": "/srv/audiobooks" },
    { "at": "2026-10-04T09:12:41Z", "level": "info", "kind": "discovered", "count": 812 },
    { "at": "2026-10-04T09:12:42Z", "level": "info", "kind": "moved",
      "path": "Old Folder/Book", "to": "New Folder/Book" },
    { "at": "2026-10-04T09:12:55Z", "level": "warn", "kind": "problem",
      "path": "Damaged/The Damaged Book.m4b", "code": "probe_failed",
      "detail": "[mov,mp4,m4a,3gp,3g2,mj2 @ 0x7f8c] moov atom not found; Invalid data found when processing input" },
    { "at": "2026-10-04T09:13:03Z", "level": "info", "kind": "removed", "path": "Gone/Book" },
    { "at": "2026-10-04T09:13:03Z", "level": "info", "kind": "finished", "count": 812 }
  ]
}
```

Each event has `at`, `level` (`info`, `warn` or `error`) and `kind`, plus the
facts the kind needs: `path`, `to` (a move's destination), `code` (a read
problem's code, as `scan_error`), `detail` (a tool's or the OS's own message)
and `count`. The kinds:

- `started`, `discovered`, `unreadable`, `moved`;
- `joined`: a disc book at `path` joined into the book at `to`. `code` is
  `length_unknown` when its listening state stayed with the disc because an
  earlier disc's length is unknown;
- `split`: the joined book at `path` read as its discs again;
- `problem`, `error`, `removed`, `partial`;
- `truncated`: a log keeps at most 300 events, at most half of them problems, and
  this line counts the ones dropped;
- then one closing event saying how the scan ended: `finished`, `unavailable`,
  `failed`, `cancelled` or `interrupted`.

A removed book leaves nothing in the index but its `removed` line here (see
[Prune](../scanner.md#prune-what-a-removed-book-leaves-behind)).
`404 no such scan`; `400 invalid run id`.

## Admin: activity

All *Admin* (a non-admin gets `403`). Listening sessions, signed-in devices and
an admin's edits of someone's progress: the API behind the admin console's
Activity screens, People > Devices and the progress menus on a person's page
and a book's page.

The server derives sessions from the progress saves players already make. On a
server with `listening_sync` it derives them from the listening a player
[syncs](#post-apiv1melisteningsync), at the time it happened, offline listening
included. The rules (session gap and continuation, listened time, what isn't
counted) are in
[Listening sessions](../data-model.md#listening-sessions-how-they-are-derived).
A session with no listening recorded yet (a single save, such as a "mark
finished") is left out of both session routes and of the stats, so a session
appears from its second save. A **device** is
a signed-in token: a session (a paired phone, a browser) or a personal API key,
never a pairing token. Its app comes from the
[`X-AudioSilo-Client`](index.md#client-identification-x-audiosilo-client)
header.

The session object, shared by both session routes:

```json
{
  "id": 412,
  "user_id": 4,
  "username": "sam",
  "library_id": 1,
  "path": "Brandon Sanderson/Mistborn/The Final Empire",
  "title": "The Final Empire",
  "author": "Brandon Sanderson",
  "device_id": 57,
  "device_name": "Pixel 9",
  "client": { "app": "AudioSilo", "version": "1.4.2", "platform": "android" },
  "cover_version": "3f9a1c07be",
  "started_at": "2026-10-04T19:02:11.000Z",
  "last_at": "2026-10-04T19:41:56.000Z",
  "start_position": 10620.4,
  "position": 12043.6,
  "duration": 88347.4,
  "speed": 1.25,
  "listened": 1138.9,
  "codec": "aac",
  "transcoded": false,
  "finished": false,
  "backfilled": false,
  "imported": false,
  "state": "playing",
  "chapter": "Chapter 12",
  "chapter_index": 12,
  "ip": "192.168.1.24"
}
```

- `title` / `author` come from the index; `""` when the book isn't indexed
  (any more), in which case `path` names it.
- `device_id` is the token's id, the `id` that
  [`GET /admin/devices`](#get-apiv1admindevices) lists. `device_name` and
  `client` are copied onto the session when it is recorded, so they survive the
  device's sign-out. `client` is `null` for an app that never named itself
  (players released before the header).
- `api_key` - from 2.7.0, `true` when the device is a personal API key (read
  from its token while the token is kept; omitted otherwise). `device_name` is
  then the key's label. A script on a key usually sends no app header, so the
  console names its app "Personal API key" rather than "Unknown app".
- `cover_version` - from 2.7.0, the book's
  [`cover_version`](#get-apiv1librariesidbooks), the same value its book row
  sends, for the console's cover URLs; omitted when the path is no indexed book
  (any more).
- Times are UTC with milliseconds. `started_at` is the first save of the
  session, `last_at` the newest.
- `start_position` / `position` are the book positions (seconds) at the first
  and newest save; `duration` and `speed` are the newest save's.
- `listened` is **wall-clock seconds** of playback in the session, not book time.
- `codec` is the book's indexed codec when the session started (`""` unknown);
  `transcoded` is true when a transcode of a file of this book ran for the same
  device during the session (a `HEAD`, which runs no transcode, doesn't count).
- `backfilled` is true for a session made at the upgrade to migration 0021 from
  the players' own listening spans, from before the server recorded sessions:
  `device_id` is `0`, `device_name` `""`, `client` `null` and `codec` `""`. It
  is also true for a session [imported](#admin-listening-imports) from another
  server. Neither kind counts in `clients` or `playback`.
- `imported` - written by a listening import: `backfilled` too, `device_id` `0`,
  `client.app` `"Audiobookshelf"` (with the ABS client's version and `ios`,
  `android`, `web` or `""` as the platform), `device_name` the device ABS
  recorded, `codec` `""` and `speed` `1`. The console labels sessions from this
  flag.
- `finished` - a save in the session marked the book finished.
- `state` - `playing` (a save within the last 150 seconds), `paused` (within 10
  minutes) or `ended`. The window covers a player that saves every 60 s in the
  background or on a download
  ([data model](../data-model.md#listening-sessions-how-they-are-derived)). A session can come back from `ended`: a late save whose
  position advanced by about the time that passed (a phone that kept playing
  without saving) continues it, up to 12 hours after its last save.
- `chapter`, `chapter_index` and `ip` are present on **live** sessions only.
  `chapter_index` is the 0-based place of the chapter at `position` and
  `chapter` its title, tidied the way the player tidies a filename-shaped one
  (the audio extension dropped, underscores as spaces, a trailing bitrate tag
  removed). `chapter` is omitted when the title names nothing (empty, a bare
  number such as `024`, a track or disc number such as `Track 01`; a title in
  another script always names something), so a client says "Chapter
  `chapter_index` + 1" instead. A numbered title such as `Chapter 10` or
  `Part 7` is kept as written: in a book that opens with a prologue the
  thirteenth chapter can be titled `Chapter 12`, as in the example. A book with
  a single chapter (the whole book) has neither field. `ip` is the device's
  newest address.

### `GET /api/v1/admin/sessions/live`

Who is listening now: the open sessions (a save within the last 10 minutes),
newest first, **one per device**. A device that moved on to another book shows
only the book it is on now. Each carries `ip`, and `chapter_index` and `chapter`
as described [above](#admin-activity) for a book with more than one
chapter.

```json
{ "sessions": [ { "id": 412, "username": "sam", "state": "playing", "…": "…" } ] }
```

`sessions` is `[]` when nobody is listening.

### `GET /api/v1/admin/sessions`

Sessions newest first by when they **started** (ties by id; open ones
included), a page at a time. Not by id: an
[imported](#admin-listening-imports) session is old but has a newer id than
every session recorded here.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `user_id` | int | - | one listener |
| `library_id` | int | - | one library |
| `path` | string | - | one book; needs `library_id`; over 4096 bytes is `400 path is too long` |
| `before` | int | - | the id of the previous page's last session: the sessions after it in this order (the next page) |
| `before_at` | string | - | that session's `started_at` (RFC3339), with `before`: the page continues from there even if the session is gone since |
| `limit` | int | `50` | ≤ 0 or > 200 falls back to 50 |

```json
{ "sessions": [ { "id": 412, "…": "…" } ], "next_before": 363 }
```

`next_before` is the id to pass as `before` for the next page, `null` on the
last page. Send the last session's `started_at` as `before_at` too (the console
does): the page then continues exactly where the last one ended, even if that
session is gone since (retention, an undone import). Without `before_at`, a gone
`before` session continues from the nearest session recorded here, which can
repeat a few imported ones. `400` `invalid user_id` / `invalid library_id` /
`invalid before` (not a positive integer) / `invalid before_at` (not a time, or
without `before`); `400` `path needs library_id`.

### `GET /api/v1/admin/devices`

Signed-in devices: live (not revoked, not expired) session tokens and API keys
of one person (`?user_id=`) or of everyone, most recently seen first.

```json
{
  "devices": [
    {
      "id": 57,
      "user_id": 4,
      "username": "sam",
      "kind": "session",
      "name": "Pixel 9",
      "client": { "app": "AudioSilo", "version": "2.8.0", "platform": "android" },
      "accepts": ["podcasts", "narration-ebooks"],
      "created_at": "2026-07-02T11:20:31Z",
      "last_seen": "2026-10-04T19:41:56Z",
      "last_ip": "192.168.1.24",
      "current": false
    }
  ]
}
```

- `kind` - `session` or `api`. `name` is the device name the player sent at
  sign-in (an API key's label).
- `client` - the app the token last reported, `null` until a request names one
  (players released before the header stay `null`).
- `accepts` - the content kinds that app last listed in
  [`X-AudioSilo-Accepts`](index.md#content-an-app-can-show-x-audiosilo-accepts)
  (from 2.8.0). `[]` for none, and when another app or version sent the stored
  list. `GET /me/devices` doesn't carry it.
- `last_seen` - the newest authenticated request, `null` before any.
  `last_ip` - that request's address (`""` before any). Both are overwritten
  each time; no history of addresses is kept.
- `current` - the token making this request.

`devices` is `[]` when there are none. `400 invalid user_id` for a non-positive
or non-integer id.

### `DELETE /api/v1/admin/devices/{id}`

Signs one device out by revoking its token, whoever owns it. The person's
other devices stay signed in. `204 No Content`.

| Status | Meaning |
|---|---|
| `400` | `invalid device id` |
| `404` | `device not found` - no live session or API key with that id (already signed out, a pairing token, or unknown) |
| `409` | `code: "current_device"` - the token making this request; sign out of the console instead |

### `GET /api/v1/admin/users/{id}/progress`

One person's progress on every book, most recently saved first. Not filtered
by shares (admin view).

```json
{
  "progress": [
    {
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "position": 12043.6,
      "duration": 88347.4,
      "finished": false,
      "playback_speed": 1.25,
      "version": 7,
      "device_id": "pixel-9-sam",
      "updated_at": "2026-10-04T19:41:56Z",
      "title": "The Final Empire",
      "author": "Brandon Sanderson",
      "started_at": "2026-09-12T20:03:10Z",
      "finished_at": null,
      "cover_version": "3f9a1c07be"
    }
  ]
}
```

The [progress fields](#get-apiv1meprogress) plus `title` / `author` (`""` when
not indexed) and the dates. From 2.7.0 each row carries its book's
`cover_version`, as on `GET /me/progress` (omitted when the path is no indexed
book). `started_at` is the time of the first save (`null`
for rows saved before the server recorded it). `finished_at` is the time of the
save that last marked it finished, or of the admin edit that did. It is `null`
while unfinished, and finished rows from before were given their last save time. `400 invalid user id`; `404 user not found`.

### `PATCH /api/v1/admin/libraries/{id}/progress`

An admin's edit of someone's progress on a book (`?path=` and `?user_id=`
required). Any subset of:

| Body field | Type | Notes |
|---|---|---|
| `finished` | bool | `true` moves the position to the end and stamps the finish now (unless `finished_at` is given); `false` clears the finish date and keeps the position (unless `position` is given) |
| `position` | float | seconds; between `0` and the book's duration |
| `started_at` | string \| null | RFC 3339 or `YYYY-MM-DD` (the start of that day, server time); `null` clears it |
| `finished_at` | string \| null | RFC 3339 or `YYYY-MM-DD` (the **end** of that day, server time, or now if that is sooner); `null` clears it; needs the book to be (or become) finished |

A day-only finish date counts from the end of its day so that a book started
and finished on the same day fits: a start at 15:00 and a finish "today" is a
finish after the start, not at the midnight before it.

A field left out stays as it is. An edit that sets nothing (`{}`) writes nothing.
It answers the current row, or `404 book_not_found` when there is none. An exact
(RFC 3339) date may be at most 5 minutes ahead of the server's clock, and a
day-only date has a day of slack.

When the person has no progress on the book yet but it is indexed, the row is
created (its start stamped now), but only if **the person** can see the book. That
is their own access (whole libraries and shares; an admin target sees everything),
not the access of the admin making the call. Otherwise the edit is refused with
`409` `no_access` and nothing is written. Progress the person already has stays
editable after their access is taken away, so an admin can still tidy it.

The write is stamped with the server's time (to the sub-second) and a higher
`version`. So it beats what a device saved before it under last-write-wins, while a
device still playing the book overrides it on its next save. Like the listener's own edit, it clears the
row's [`other_place`](#get-apiv1meprogress) and records when it changed `finished`.
An edit of a row an Audible account wrote (`device_id` `audible:<account>`)
clears its device id, so the edit reaches Audible and Audible's next place
can't undo it unseen.

Response `200`: `{ "progress": { … } }`, the object of
[`GET /admin/users/{id}/progress`](#get-apiv1adminusersidprogress), plus the
`device_name` of the device that saved the place, when known. An older server
omits `device_name`.

| Status | Meaning |
|---|---|
| `400` | `invalid user_id`; `path is required`; `invalid request` (malformed body, an unknown key or an unparseable date); `those dates or that position don't fit this book` - a finish date on an unfinished book, a finish before the start, an exact date more than 5 minutes ahead of server time (a day-only date more than a day ahead), or a position outside the book |
| `404` | `user not found`; `library not found`; `code: "book_not_found"` - no progress at that path and no indexed book there |
| `409` | `code: "no_access"` - no progress at that path, and the person can't see the book; give them access first |

`409` rather than `403`, because the admin is allowed to make the call (a `403`
from an `/admin` route tells the console its own session lost the admin role).
A path with neither progress nor an indexed book is `404 book_not_found` whatever
the person's access.

## Admin: listening imports

The console's **Server > Settings > Import**: another server's listening
history copied into a person's own, so someone moving to AudioSilo keeps their
stats. It also keeps Audiobookshelf's ASIN and ISBN for the books here as
[match hints](../data-model.md#match-hints-from-an-import) (`book_hints`). v1
reads **Audiobookshelf** (ABS) only and is **admin only**: no capability flag, no player route (the console ships inside the server). The
work is `internal/importer` (the ABS client, matching, planning, the background
fetch); the rows are `catalog/imports.go`; the handlers
(`api/handlers_import.go`) are transport only. What an applied import writes
is in the [data model](../data-model.md#listening-imports).

The flow: **connect** (check the address and token, list the ABS users) →
**start** (one import per mapped user, fetched in the background) → **review**
(poll until `review`; optionally change the cutoff, re-planned from the stored
fetch) → **apply** (one transaction) → optionally **undo**.

The ABS **token** is sent in the connect and start bodies only. It is held in
memory by the running fetch and is never stored, logged or returned; a fetch
the server stopped mid-way can't resume (it fails as `interrupted`). The ABS
client is read-only (`GET`s), checks `GET /status` says `audiobookshelf` (and
`isInit`) **before** sending the token anywhere, accepts only `http`/`https`
addresses without credentials, a query or a fragment, follows redirects only to
the same host (never `https` → `http`, at most 4 of them), trusts only the
certificates the system trusts, caps every response size
and times out each request (3 minutes) and the whole fetch (30 minutes). Its
errors are fixed English sentences with a code; an ABS response body never
reaches a response or a log. There is no private-address block: ABS usually
lives on the LAN or a container network, and only admins reach these routes.

Import **statuses**: `fetching` → `review` (or `failed`) → `applying` →
`applied` → `undone` (by an undo, or by a later import replacing it). At
startup (`catalog.InterruptImports`) an import left `fetching` becomes `failed`
with `error_code` `interrupted`, and one left `applying` goes back to `review`
(the apply is one transaction, so nothing of it was written).

An **import** reads:

```json
{
  "id": 7,
  "user_id": 4,
  "username": "sam",
  "source": "abs",
  "source_url": "http://audiobookshelf",
  "source_user": "sam",
  "status": "review",
  "cutoff": "2026-03-14T18:22:05Z",
  "cutoff_utc_offset": 0,
  "created_at": "2026-10-08T09:12:44Z",
  "applied_at": null,
  "error": "",
  "error_code": "",
  "summary": {
    "items": 212,
    "matched": { "path": 180, "asin": 9, "isbn": 0, "title": 14 },
    "unmatched": 9,
    "sessions": 4310,
    "skipped_after_cutoff": 57,
    "listened": 2215440.5,
    "estimated": 86400,
    "progress": 198,
    "finished": 161,
    "bookmarks": 73,
    "first_listen": "2021-02-03T20:11:09Z",
    "last_listen": "2026-03-13T22:40:51Z",
    "identifiers": { "books": 640, "asin": 612, "isbn": 41, "by_title": 22, "already_matched": 95 }
  }
}
```

| Field | Meaning |
|---|---|
| `source_url` | the ABS address as normalised (`importer.ParseBaseURL`: trimmed, no trailing slash, a pasted web-app link under `/audiobookshelf/...` cut back to `/audiobookshelf`); never a credential |
| `source_user` | the ABS username, filled in when the fetch finishes (`""` before) |
| `cutoff` | sessions **starting at or after** it are skipped; RFC 3339 UTC to the second (rounded down); `null` = none. Always the resolved value, never `"auto"` |
| `cutoff_utc_offset` | the server's offset from UTC at the cutoff, in minutes (that date's, daylight saving included); `null` without a cutoff. A client shows and edits the cutoff in server time with it (a chosen day is the server's midnight), whatever its own zone |
| `created_at`, `applied_at` | RFC 3339 UTC; `applied_at` `null` until applied |
| `error`, `error_code` | On failure, `error` is a safe English sentence. `error_code` is `abs_unreachable` (also a timeout), `abs_certificate`, `abs_certificate_redirect`, `abs_unauthorized`, `not_abs`, `fetch_failed` or `interrupted`. Both fields are empty otherwise. |
| `summary` | `null` while fetching or when the fetch failed; planned at review (recounted by a cutoff change) and rewritten at apply with what was written |

The fetched history is kept (gzipped, in `import_payloads`) only while the
import can still be reviewed: it is deleted once the import is applied, undone
or deleted.

`summary` counts:

- `items`: the ABS books the user has any history for (a session, progress or a
  bookmark);
- `matched`: the matched ones by tier, and `unmatched` the rest;
- `sessions`: the sessions imported (matched books, before the cutoff, with
  listening). Those already past the session retention are written as daily
  totals and still counted here;
- `skipped_after_cutoff`: the sessions the cutoff drops;
- `listened`: their seconds;
- `estimated`: the seconds added as estimates (none for a book ABS has as finished
  without one listening session);
- `progress`: the progress rows created or moved on;
- `finished`: the books given a finish (or a missing finish date) from ABS;
- `bookmarks`: the bookmarks added;
- `first_listen` / `last_listen`: the earliest and latest imported session start
  (`null` without sessions);
- `identifiers`: the books here the import gives Audiobookshelf's ASIN or ISBN as
  a match hint (see [Identifiers](#identifiers-match-hints) below). `books` counts
  them, `asin` and `isbn` the books given each, `by_title` those paired by title
  and author rather than by path, and `already_matched` the paired books left out
  because they are matched here already. Absent from a summary planned before the
  server carried identifiers, and all zero once such an import is planned again,
  as its stored fetch holds none. A client treats a missing `identifiers` as none.

`GET /admin/imports/{id}` adds the books that will be skipped, most listened
first, at most 500:

```json
{
  "id": 7,
  "…": "…",
  "unmatched_items": [
    { "title": "The Way of Kings", "author": "Brandon Sanderson",
      "listened": 163020.4, "sessions": 61, "reason": "split_discs" }
  ]
}
```

| `reason` | Meaning |
|---|---|
| `no_match` | nothing here matched |
| `contested` | two ABS items still in ABS (each with its own progress) resolved to the same book here, so both are skipped (one of them would be wrong), and so is any deleted item on that book |
| `no_access` | the only match is a book the target user can't access |
| `split_discs` | the ABS item is a folder this server splits into one book per disc folder (`books.split_parent`); the history can't be divided, so join the discs first |

**Matching** (`importer.matcher`), best evidence first, only among the books
the target user can access (a match only among the others is `no_access`):

1. **Path**: whole components compared from the end, Unicode-normalised (NFC),
   so the same relative path, or one a suffix of the other (the libraries
   rooted at different depths; the ABS side compares its absolute path, so the
   folders above its library folder count). A folder on one side matches the
   single file alone in that folder on the other. The closest unique candidate
   wins; a tie falls through.
2. **ASIN**, then **ISBN** (normalised; the first accessible book in library
   order).
3. **Title, author and series.** The importer applies the
   [default title and series rules](../overview.md#matching-titles-and-series)
   among matching authors. One normalised author name must contain the other.

Path and title matches also need the lengths to agree (within 5% of the
longer, plus 2 minutes; an unknown length agrees with anything). An item ABS
deleted is known only from its newest session's metadata, so it skips the path
tier; it has no progress or bookmarks (any ABS still lists are dropped), so
deleted items that resolve to one book all match it, with at most one item
still in ABS, and their sessions merge. The apply matches again, so a book
added since the review is found.

#### Identifiers (match hints)

The fetch also keeps every ABS book with a valid ASIN or ISBN in the libraries the
token sees (`Payload.Identified`, JSON `identified`, whoever's history it is in).
Review and apply pair them with books here (`importer.identifiersFor`):

- among **every** book here, whatever the target user can access, as the hints are
  the server's, not the person's;
- by the **path** tier, then the **title and author** tier, never by ASIN or ISBN
  (those are what is being carried). A title pairing is guarded later by the match
  run's agreement check (`matchrun.identifierAgrees`);
- leaving out a book two identified ABS books pair with (contested), an ABS folder
  this server splits into disc books, and a book already matched here
  (`catalog.matchedExpr`: its own ASIN or ISBN, or a recorded match), which is
  counted as `already_matched`.

The imports of one fetch carry the same identifiers, whichever person each is
for. An apply writes them to `book_hints` (source `abs`, `import_id` the import),
replacing each book's hint whole, so the import applied last owns a book's hint
([ownership](../data-model.md#match-hints-from-an-import)). They never become `books.asin` or `isbn` and never reach the
player wire. A hinted book stays unmatched until a match run's apply or the match
dialog writes a match, which is why the console offers **Match automatically** once
an import is applied. How a match sends them is
[`QueryFor`'s rule](../data-model.md#match-hints-from-an-import).

**Cutoff** values, in a start or a `PATCH`: `"auto"` (each user's first
listening recorded here, `catalog.ListeningStart`: their earliest non-imported
session or non-estimated rolled-up day; `null` when they have none), `null`
(no cutoff), an RFC 3339 time, or a `YYYY-MM-DD` day (its start in server
time). Anything else is `400` `invalid_import` (`cutoff must be "auto", null
or a date`). The cutoff gates sessions and estimates only; progress and
bookmarks are merged whatever it is.

All routes are *Admin*. The import routes' error envelopes carry the codes
below (`invalid request`, `invalid user_id` and `invalid import id` are plain
`400`s without a code).

### `POST /api/v1/admin/imports/abs/users`

`{"url": "http://audiobookshelf", "token": "…"}`. Checks the address is ABS and
the token works, and lists its users: every user with an admin or root token or
API key (`GET /api/users`), or only the token's own with a user's token (ABS
answers that list `403`, so `GET /api/me`). Each carries the AudioSilo user
with the same username (any case), if any.

```json
{
  "version": "2.37.1",
  "users": [
    { "abs_id": "c1a5e0f2-…", "username": "sam", "type": "user", "suggested_user_id": 4 },
    { "abs_id": "root", "username": "root", "type": "root", "suggested_user_id": null }
  ]
}
```

| Status | Meaning |
|---|---|
| `200` | the server's version and its users |
| `400` | `invalid request`; `code: "invalid_url"` - not an absolute `http`/`https` URL, or it carries credentials, a query or a fragment; `code: "invalid_import"` - the token is empty, over 8 KiB or holds a line break or NUL (ABS is not contacted) |
| `502` | `abs_unreachable` (no answer, a timeout or a `5xx`), `abs_certificate` (certificate refusal on an HTTPS address), `abs_certificate_redirect` (an HTTP address redirected to HTTPS and certificate verification failed), `not_abs` (the service did not identify itself as an initialised Audiobookshelf), `abs_unauthorized` (token refused) or `fetch_failed` (unreadable answer). |

Not audited (it changes nothing).

### `POST /api/v1/admin/imports/abs`

```json
{
  "url": "http://audiobookshelf",
  "token": "…",
  "users": [ { "abs_user_id": "c1a5e0f2-…", "user_id": 4 } ],
  "cutoff": "auto"
}
```

Records one import per mapping (`fetching`), all or none, and fetches them in
the background on the server's lifetime context: `/status`, every **book**
library's items the token can see (`GET /api/libraries`,
`/api/libraries/{id}/items?limit=0`), then per user their progress and
bookmarks (`GET /api/users/{id}`, or `/api/me` for a user's own token) and their
sessions (`/listening-sessions`, 200 a page). Podcast libraries, episodes and
sessions with no listening are left out. `cutoff` omitted means `"auto"`.
Answers `202` `{"imports": [...]}` (as above, `fetching`); poll
[`GET …/imports/{id}`](#get-apiv1adminimportsid) until the status leaves
`fetching`. Audited per import as `import.start` (target: the username;
`import`, `source`).

| Status | Meaning |
|---|---|
| `400` | `invalid request`; `code: "invalid_url"`; `code: "invalid_import"` - the token is missing (`the API token is required`) or over 8 KiB or holding a line break (`the API token is not valid`), no mappings or more than 100, a mapping without `abs_user_id`, the same `user_id` twice, an unknown `user_id`, or a bad `cutoff` |
| `409` | `code: "import_running"` - one of the users already has an import `fetching` or `applying` |

Nothing reaches ABS before the `202`: an unreachable server or a refused token
shows up as a `failed` import.

### `GET /api/v1/admin/imports`

`{"imports": [...]}`, newest first: everyone's, or one person's with
`?user_id=`. `400` `invalid user_id`.

### `GET /api/v1/admin/imports/{id}`

The import with its `unmatched_items`. `404` `code: "import_not_found"`.

### `PATCH /api/v1/admin/imports/{id}`

`{"cutoff": "auto" | null | "<RFC 3339>" | "YYYY-MM-DD"}` (required). Plans the
import again from the history it already fetched (nothing is fetched) and
answers `200` with the import and its `unmatched_items`. Not audited (nothing is
written outside the import).

| Status | Meaning |
|---|---|
| `400` | `invalid request` (no `cutoff`); `code: "invalid_import"` - a bad `cutoff` |
| `404` | `code: "import_not_found"` |
| `409` | `code: "import_not_ready"` - it isn't in `review` |

### `POST /api/v1/admin/imports/{id}/apply`

Applies a `review` import. The import moves to `applying`, then one transaction:

1. undoes the user's previous `applied` import from the same source, which becomes
   `undone`, so a re-import never double counts;
2. matches and plans again against the user's state;
3. writes it: sessions, a `listening_history` span per session, estimates,
   progress, bookmarks and the [match hints](#identifiers-match-hints);
4. marks it `applied`.

An import that writes no listening for the person (identifiers at most) applies when
the person has no applied import from the source. When they have one, step 1 would
take it back and replace it with nothing, so the apply is refused
(`catalog.ErrImportNoListening`), the transaction rolls back and the previous import
stays applied. Listening is a session, a rolled-up day, a bookmark, or a progress row
the import creates or moves on (position, finish or finish date); a row whose only
change is an earlier start date is not. The console turns **Apply** off for that
case (`wouldOnlyUndo`). Undo the applied import first to replace it.

A session already older than the session retention (`activity.session_days` as
set when the apply runs) is written as the `listening_daily` totals the daily
prune would make of it, rather than as a session. So it shows in the stats and
history but not in `GET /admin/sessions`. A progress row an Audible account wrote
(`device_id` `audible:<account>`) that the apply moves on loses that device id and
name (`importer.mergeProgress`, as an edit does), so the import's place reaches
Audible. The request's cancellation doesn't stop it. A failure puts it back in
`review`. Answers `200` with the import (`applied`, `summary` as written). Audited as `import.apply` (`import`,
`sessions`, `listened`).

| Status | Meaning |
|---|---|
| `404` | `code: "import_not_found"` |
| `409` | `code: "import_not_ready"` - it isn't in `review`, or it writes no listening for the person while they have an applied import from the source (the message says to undo that one first) |

### `POST /api/v1/admin/imports/{id}/undo`

Takes an applied import back out. Its sessions, rolled-up days, estimates,
history spans, bookmarks and match hints are deleted by `import_id` (a hint
belongs to the import that wrote it last, see
[ownership](../data-model.md#match-hints-from-an-import)). Matches already applied
stay. A bookmark the person edited or labelled since is kept and becomes theirs.
Each progress row it changed is restored to what it was before, unless it changed since through a player's save
or an edit, in which case it stays. Answers `200` with the import (`undone`).
Audited as `import.undo` (`import`). A row restored from one an Audible account
wrote comes back under **no** device (`progressPrior.restored`), never as
`Audible (<label>)` again, so the feed sends the undo to Audible too.

| Status | Meaning |
|---|---|
| `404` | `code: "import_not_found"` |
| `409` | `code: "import_not_applied"` |

### `DELETE /api/v1/admin/imports/{id}`

Removes an import that isn't applied, with its fetched history if it still has one. A `fetching`
one can be deleted (its fetch then writes nothing). `204`. Not audited.

| Status | Meaning |
|---|---|
| `404` | `code: "import_not_found"` |
| `409` | `code: "import_applied"` - undo it first; `code: "import_not_ready"` - it is being applied |

## Admin: stats

### `GET /api/v1/admin/stats`

*Admin.* Powers the console dashboard: catalog totals, per-library counts, and
a cross-user "currently listening" feed (up to 200 rows, newest first; `title`/
`author` may be empty if the scan hasn't reached a path yet; an empty list, never
`null`, when nobody has listened yet).

```json
{
  "total_books": 1284,
  "total_libraries": 2,
  "total_users": 5,
  "libraries": [
    { "id": 1, "name": "Audiobooks", "kind": "books", "book_count": 1201 },
    { "id": 2, "name": "Kids", "kind": "books", "book_count": 83 }
  ],
  "listening": [
    {
      "user_id": 4,
      "username": "sam",
      "library_id": 1,
      "path": "Brandon Sanderson/Mistborn/The Final Empire",
      "title": "The Final Empire",
      "author": "Brandon Sanderson",
      "position": 12043.6,
      "duration": 88347.4,
      "finished": false,
      "updated_at": "2026-07-01T19:42:07Z",
      "cover_version": "3f9a1c07be"
    }
  ]
}
```

From 2.7.0 a `listening` row carries its book's
[`cover_version`](#get-apiv1librariesidbooks), omitted when the path is no
indexed book. Each `libraries[]` entry carries its `kind` (`books` or `podcasts`, from
2.4.0), so the dashboard's "Books per library" lists books libraries only.

#### `?range=`: listening activity

| Query param | Type | Default | Notes |
|---|---|---|---|
| `range` | string | - | `7d`, `30d`, `90d`, `1y` (365 days) ending now; a calendar year such as `2025` (from 2000 to this year; the current year ends now); or `year`, the current calendar year in **server** time. An empty value means `30d` |
| `parts` | string | - | from 2.7.0, with `range`: `listening` answers the period's listening alone (below). Any other value is `400 parts must be listening` |

With `range` present the response is **only** an **`activity`** object
(`{"activity": {…}}`), the Activity page for the period, without the overview
fields above; without it the response is exactly the one above. An unknown range is
`400` `code: "invalid_range"`. With `&parts=listening` the `activity` object has
only the period and its listening (`range` to `utc_offset`, `totals`,
`estimated`, `previous`, `days`, `hour_weekday`, the `top_*` lists, `playback`,
`peak_concurrent` and `clients`): `funnel`, `drop_offs`, `growth`, `storage`,
`coverage` and `inactive_users` are left out and not computed. The console's
Year in listening asks for it. Days, hours and weekdays are counted in the
**server's** time zone.

```json
{
  "activity": {
    "range": "30d",
    "from": "2026-09-04T19:42:08Z",
    "to": "2026-10-04T19:42:08Z",
    "timezone": "BST",
    "utc_offset": 60,
    "totals":   { "listened": 412380.5, "sessions": 214, "listeners": 4, "books": 23, "finished": 3 },
    "estimated": 0,
    "previous": { "listened": 388012.0, "sessions": 199, "listeners": 4, "books": 19, "finished": 2 },
    "days": [
      { "date": "2026-09-04", "listened": 9021.3,
        "by_user": [ { "user_id": 4, "listened": 7200.0 }, { "user_id": 6, "listened": 1821.3 } ] }
    ],
    "hour_weekday": [ [0, 0, "… 24 values …"], "… 7 rows, Monday first …" ],
    "top_books": [ { "library_id": 1, "path": "Brandon Sanderson/Mistborn/The Final Empire",
                     "title": "The Final Empire", "author": "Brandon Sanderson",
                     "listened": 38211.0, "listeners": 2, "cover_version": "3f9a1c07be" } ],
    "top_authors":   [ { "name": "Brandon Sanderson", "listened": 61022.4, "books": 3 } ],
    "top_narrators": [ { "name": "Michael Kramer", "listened": 61022.4, "books": 3 } ],
    "top_users": [ { "user_id": 4, "username": "sam", "listened": 201330.2,
                     "sessions": 96, "books": 9, "finished": 2 } ],
    "funnel": { "started": 31, "reached_25": 22, "reached_50": 15, "reached_75": 9, "finished": 6 },
    "drop_offs": [ { "library_id": 1, "path": "Old Books/The Long One", "title": "The Long One",
                     "chapter_index": 3, "chapter": "Chapter 4", "listeners": 2, "scan_error": false,
                     "cover_version": "9d04e6b2a1" } ],
    "playback": [ { "transcoded": false, "codec": "aac", "listened": 380112.5, "sessions": 190 },
                  { "transcoded": true, "codec": "opus", "listened": 32268.0, "sessions": 24 } ],
    "peak_concurrent": { "streams": 3, "at": "2026-09-21T20:14:03Z" },
    "clients": [ { "app": "AudioSilo", "version": "1.4.2", "platform": "ios", "devices": 3 },
                 { "app": "", "version": "", "platform": "", "devices": 1 },
                 { "app": "", "version": "", "platform": "", "api_key": true, "devices": 1 } ],
    "growth": [ { "date": "2026-09-04T19:42:08Z", "books": 1270 },
                { "date": "2026-10-04T19:42:08Z", "books": 1284 } ],
    "storage": {
      "bytes": 912345678901,
      "by_library": [ { "library_id": 1, "name": "Audiobooks", "bytes": 880000000000, "books": 1201 } ],
      "by_format":  [ { "key": "m4b", "bytes": 700000000000, "books": 811 } ],
      "by_codec":   [ { "key": "aac", "bytes": 760000000000, "books": 990 } ]
    },
    "coverage": { "books": 1284, "identified": 802, "with_chapters": 1100, "with_cover": 1250 },
    "inactive_users": [ { "user_id": 9, "username": "old-tablet", "last_seen_at": "2026-06-01T10:00:00Z" } ]
  }
}
```

Listening (`totals`, `days`, `hour_weekday`, the `top_*` lists, `playback`,
`peak_concurrent`, `clients`) comes from listening sessions that recorded some
listening, and for days older than the
raw retention from the daily totals they were rolled up into. A session's
listened time is spread evenly over the hours between its first and last save,
and only the part inside the period counts.

- `range` echoes the period (`year` answers with the year it resolved to, such
  as `"2026"`, so a client whose clock is on the other side of New Year from
  the server learns the server's year); `from` / `to` are its bounds (RFC 3339, UTC; `to`
  is rounded up to the next whole second). `timezone` is the server zone's
  abbreviation at `to` and `utc_offset` its offset from UTC in minutes.
- `totals` - `listened` (wall-clock seconds), `sessions` (sessions that started
  in the period), `listeners` (people who listened), `finished` (the distinct
  books with a finish date in the period: a book two people finished counts
  once) and `books` (the books listened to **or** finished in the period, so a
  book marked finished or imported with no listening recorded still counts, and
  `finished` is never more than `books`). `previous` is the same for the period
  of equal length just before `from`, for deltas.
- `estimated` - how many of `totals.listened`'s seconds are estimates: listening
  from before the server recorded sessions that the players' spans didn't cover
  (see [Listening from before sessions](../data-model.md#listening-from-before-sessions)),
  or where an [imported](#admin-listening-imports) history's progress went
  further than its sessions.
  Estimates count in `totals` and the `top_*` lists, never in `days` or
  `hour_weekday`. Backfilled sessions (from spans, or imported) count
  everywhere but `clients` and `playback`.
- `days` - one entry per day of the period, oldest first, zero days included;
  `by_user` lists each listener's seconds that day (`[]` on a quiet day).
- `hour_weekday` - listened seconds as 7 rows (weekday, **0 = Monday**) of 24
  hours. Raw sessions only: a rolled-up day has no hours.
- `top_books`, `top_authors`, `top_narrators`, `top_users` - up to 10 each, by
  listened time. Authors and narrators are the whole field value (unlike the
  Library's people lists, which split co-credits: shipped players match these
  names to books by the whole value); `books` counts distinct books.
  `top_users[].finished` counts that person's books finished in the period and
  `top_users[].books` the books they listened to or finished in it, counted
  like `totals`. From 2.7.0 a `top_books` entry carries its book's
  [`cover_version`](#get-apiv1librariesidbooks), omitted when the path is no
  indexed book (any more).
- `funnel` - people x books with a progress save in the period, by how far each
  got (the current position, so a restarted book counts where it is now; a
  finished book counts as 100%).
- `drop_offs` - up to 5 chapters where at least two people stopped the same
  book: unfinished progress with no save for 30 days. `chapter_index` is
  0-based; `chapter` is its title tidied as on a live session (`""` when it
  names nothing, where the console says "Chapter `chapter_index` + 1");
  `scan_error` says the book has a read problem the Health page lists; from
  2.7.0 `cover_version` is the book's
  [`cover_version`](#get-apiv1librariesidbooks).
  Independent of the period.
- `playback` - listening by how it played: direct or `transcoded`, per `codec`
  (`""` unknown), with `listened` in the period and `sessions` started in it.
- `peak_concurrent` - the most sessions open at once in the period
  (`streams`), and when (`at`, `null` with none).
- `clients` - the devices that listened in the period (raw sessions only),
  counted once per app build, using the app each session recorded at the time
  (a later upgrade doesn't rewrite the past). `app: ""` is a client that never
  named itself (released before the header). From 2.7.0 the personal API keys
  that named no app are their own row with `api_key: true` (omitted on every
  other row), which the console calls "Personal API key"; a key whose script
  sends an app header counts under that app. Only this admin view splits them
  ([`GET /me/stats`](#get-apiv1mestats) does not).
- `growth` - the number of books indexed now that had appeared on disk by each
  sample `date` (RFC 3339): daily for a period up to a month, weekly up to a
  quarter, monthly beyond, ending at `to`. Books removed since aren't counted
  back.
- `storage` - the collection now: total `bytes`, `by_library` (in library
  order), `by_format` and `by_codec` (`key: ""` = unknown).
- `coverage` - books now, and how many are matched (`identified`: an ASIN or
  ISBN, or from 2.6.0 a recorded community match, the `matched` rule; the console
  words it "Matched to the community"),
  more than one chapter (`with_chapters`) and a cover (`with_cover`).
- `inactive_users` - enabled, non-demo accounts with no authenticated request
  for 60 days (an account that never made one counts once it is that old;
  `last_seen_at` is then `null`), longest idle first. Independent of the period.

Every list in `activity` is `[]`, never `null`, when empty.

### `GET /api/v1/admin/listening`

*Admin.* Listening per day over a period, of everyone or of one person: the
same `days` the [Activity page](#range-listening-activity) reports, without
computing the rest of it. The console's Overview reads it for the year
calendar, and a person's page for their listening year (`range=year`, with
`utc_offset` to place their finish dates in the server's year).

| Query param | Type | Default | Notes |
|---|---|---|---|
| `range` | string | `30d` | as [`/admin/stats?range=`](#range-listening-activity): `7d`, `30d`, `90d`, `1y`, a calendar year, or `year` (the server's current year) |
| `user_id` | int | - | one person's listening; everyone's without it |

```json
{
  "range": "2026",
  "from": "2025-12-31T23:00:00Z",
  "to": "2026-10-04T19:42:08Z",
  "timezone": "BST",
  "utc_offset": 60,
  "days": [
    { "date": "2026-01-01", "listened": 3120.4,
      "by_user": [ { "user_id": 4, "listened": 3120.4 } ] }
  ]
}
```

`range`, `from`, `to`, `timezone` and `utc_offset` as in `activity` (`year`
answers with the year itself); `days` is one entry per
day of the period, oldest first, zero days included, in server time. With
`user_id`, `listened` and `by_user` hold only that person's listening.
`400` `code: "invalid_range"`; `400 invalid user_id`; `404 user not found`.

## Admin: settings

The server settings the admin console's **Server > Settings** edits. The
envelope is keyed by section, and each setting's id is `<section>.<name>`; the
settings table in `internal/config/settings.go` says which `config.yaml` key
and `AUDIOSILO_*` variable each one is, and whether it needs a restart (see
[Changing settings at runtime](../configuration.md#changing-settings-at-runtime)).

### `GET /api/v1/admin/settings`

*Admin.* Returns the current settings.

```json
{
  "general": {
    "name": "Hearthside",
    "public_url": "https://books.example.com",
    "lan_url": "http://192.168.1.20:8080",
    "update_check": true,
    "session_days": 400
  },
  "network": {
    "bind": "0.0.0.0:8080",
    "tls_mode": "selfsigned",
    "tls_home_http": true,
    "tls_hosts": [],
    "trusted_proxies": ["10.0.0.2/32"],
    "cors_origins": []
  },
  "players": {
    "web_dir": "/app/web",
    "web_player": "dir",
    "apple_app_ids": [],
    "android_package": "",
    "android_sha256": []
  },
  "metadata": {
    "enabled": true,
    "base_url": "https://meta.audiosilo.app",
    "region": "uk",
    "mode": "remote",
    "upcoming": true,
    "auto_match": true,
    "report_unknown": false,
    "available": true,
    "region_chosen": true,
    "upcoming_window_days": 90,
    "upcoming_status": {
      "last_run_at": "2026-10-30T04:12:00.000Z",
      "last_success_at": "2026-10-30T04:12:00.000Z",
      "next_run_at": "2026-10-31T04:40:12.000Z",
      "series": 14,
      "items": 9
    },
    "report_status": { "state": "never", "last_sent": 0 }
  },
  "demo": {
    "enabled": false,
    "library": "",
    "max_users": null,
    "max_users_default": 200,
    "idle_ttl": "24h"
  },
  "household": {
    "members_enabled": true,
    "max_members": 6,
    "max_members_default": 6,
    "max_members_min": 1,
    "max_members_max": 50
  },
  "backups": {
    "schedule": "daily:03:00",
    "keep": 7,
    "dir": ""
  },
  "modules": {
    "contributions": false
  },
  "signin": {
    "enabled": true,
    "name": "Authentik",
    "issuer": "https://auth.example.org/application/o/audiosilo/",
    "client_id": "audiosilo",
    "scopes": [],
    "username_claim": "",
    "groups_claim": "",
    "ca_file": "",
    "auto_create": false,
    "allowed_group": "",
    "admin_group": "audiosilo-admins",
    "client_secret_set": true,
    "scopes_default": ["openid", "profile", "email", "groups"],
    "username_claim_default": "preferred_username",
    "groups_claim_default": "groups"
  },
  "locked": { "players.web_dir": "AUDIOSILO_WEB_DIR" },
  "restart_settings": [
    "network.bind", "network.tls_mode", "network.tls_home_http", "network.tls_hosts", "players.web_dir",
    "metadata.base_url", "metadata.mode", "demo.enabled", "demo.idle_ttl", "backups.dir"
  ],
  "restart_pending": []
}
```

Every value is the **saved** one (what `config.yaml` now holds, with the
environment's values for keys a variable sets); a restart setting saved since
the server started is listed in `restart_pending` until a restart puts it in
effect. Lists are never `null`.

| Field | Meaning |
|---|---|
| `general.name` | display name; `""` means `"AudioSilo"` (what `GET /server` then reports) |
| `general.public_url` | `""` = pairing and invite links use the request's `Host`, with HTTPS from a [trusted proxy](../configuration.md#server--network) |
| `general.lan_url` | the [home address](../configuration.md#home-address-lan_url); `""` = derived only from a direct request on a home-network host |
| `players.web_dir` | read-only: changed only in `config.yaml` or `AUDIOSILO_WEB_DIR` |
| `players.web_player` | read-only: where `/web` is served from - `"embedded"` (baked into the build), `"dir"` (from `web_dir`) or `""` (not mounted) |
| `metadata.region` | the preferred Audible marketplace (`""` = none; see [Configuration](../configuration.md#community-metadata-metadata)) |
| `metadata.region_chosen` | read-only (2.7.0): `false` only while no marketplace was ever chosen: none in `config.yaml` or the environment, and no admin ever saved `metadata.region` here (the `server_state` key `metadata_region_chosen`, written by any save carrying the field, `""` included). A failed read counts as chosen. While it is `false`, the console's setup flow preselects the marketplace nearest the admin's browser (its languages, then its time zone) and Settings offers it. An older server sends no field, and the console offers nothing |
| `metadata.mode` | `"remote"` (ask `base_url` for each book) or `"mirror"` (keep a local copy and answer from it; see [Mirror mode](../configuration.md#mirror-mode-metadatamode-mirror)). A restart setting: a saved change is listed in `restart_pending`, and `GET /admin/system`'s `metadata.mode` keeps the running mode until the restart |
| `metadata.upcoming` | the [upcoming releases](#upcoming-releases) job's switch (config `upcoming.enabled`, default `true`). Applies at once: switched on (with metadata on) it runs soon when no run has succeeded for a day; switched off it stops a run in flight. The live `upcoming` [capability](#get-apiv1server) is `metadata` **and** this |
| `metadata.upcoming_window_days` | read-only (2.7.0): how many days after its release a book still counts as new, the value the running server read at start (config `upcoming.window_days`, default `90`). Always present. The console's Series cards mark **New** by it. Sending it in a `PATCH` is `400 unknown_setting` |
| `metadata.upcoming_status` | read-only (2.6.0): how the job's runs went, absent without a metadata service. `last_run_at`, `last_success_at` (both absent before the first run; equal when the last run worked), `last_error` (the last failed run's error, cleared by a success), `next_run_at`, `series` (local series matched to a community series) and `items` (what they lack in all). The console's Settings > Metadata words it |
| `metadata.report_unknown` | the opt-in [unknown-ASIN report](../configuration.md#the-unknown-asin-report-metadatareport_unknown)'s switch (2.6.0; config `metadata.report_unknown`, default `false`). From 2.7.0 absent, with `report_status`, without a metadata service and on a demo server, so the console shows no switch there. Applies at once: switched on (with metadata on) it runs now unless a run was made in the last 23 hours, the service is in its quiet week after `not_offered`, or (mirror mode) the local copy isn't ready yet; switched off it stops a run in flight |
| `metadata.report_status` | read-only (2.6.0): the report’s last run and its next scheduled check in `next_run_at` when set. Switching the report on sets it to now when a run is due then (see `metadata.report_unknown` for when it isn't). The status is absent without a metadata service and on a demo server. `state` is `never` (no run yet), `ok` (the run worked; `last_sent` ASINs were accepted, `0` = nothing new to send), `not_offered` (the `base_url` is plain `http` off this machine, so nothing is sent; or the service took no reports, and it is left alone for 7 days) or `failed` (a lookup failed, or the service failed or refused a report; tried the next day, and ASINs in reports it accepted before that still count in `last_sent`); `last_run_at` (absent before the first run) and `last_sent`. The console's Settings > Metadata words it |
| `metadata.available` | read-only: a metadata service exists (`base_url` was a valid absolute `http(s)` URL when the server started), so `enabled` can be turned on. The live `metadata` [capability](#get-apiv1server) is `enabled && available` |
| `metadata.auto_match` | Live boolean for **Match new books when they are added**. Switching it on sets the cursor to the current last book. The [configuration reference](../configuration.md#community-metadata-metadata) gives the install and upgrade defaults. |
| `demo.max_users` | `null` = the default cap (`max_users_default`); `0` = no limit |
| `demo.idle_ttl` | `""` = 24h |
| `household.members_enabled` | people may add [household members](#household-members) from the player (default `true`); off refuses new ones only (`403 feature_off`) |
| `household.max_members` | members per person, 1-50 (default 6); outside the range is `400 invalid_setting` (`field: "household.max_members"`) |
| `household.max_members_default`, `household.max_members_min`, `household.max_members_max` | read-only facts: the cap's default (6) and range (1 to 50), so the console names the range and checks a value before saving |
| `backups.schedule` | `""` (off), `daily:HH:MM` or `weekly:DAY:HH:MM` in the server's time zone; stored in canonical form (see [Backups](#admin-backups)) |
| `backups.keep` | how many scheduled backups are kept, 1-365 (manual and before-restore backups stay until deleted; the newest three before-upgrade backups are kept apart) |
| `backups.dir` | read-only: changed only in `config.yaml` or `AUDIOSILO_BACKUP_DIR`; `""` = `<data>/backups` (`GET /admin/backups`' `status.dir` has the folder in use) |
| `signin.*` | [single sign-on](../configuration.md#single-sign-on-authoidc). The provider fields (`enabled`, `name`, `issuer`, `client_id`, `scopes`, `username_claim`, `groups_claim`, `ca_file`) are read-only restart settings (`400 setting_read_only`). `auto_create`, `allowed_group` and `admin_group` apply at the next sign-in |
| `signin.client_secret_set` | read-only: whether a client secret is configured. The secret itself is never sent |
| `signin.scopes_default`, `signin.username_claim_default`, `signin.groups_claim_default` | read-only facts: what an empty provider field stands for. `scopes_default` holds `groups` only while `admin_group` is set or `allowed_group` is with `auto_create` on |
| `modules.<id>` | each [managed module's](../modules.md) toggle, by module id (`false` by default; config key `modules.<id>.enabled`, variable `AUDIOSILO_MODULES_<ID>_ENABLED`). Applies at once, with no restart. [`GET /admin/modules`](#get-apiv1adminmodules) says more about each |
| `locked` | setting id → why the console can't change it: the `AUDIOSILO_*` variable that set it (before 2.7.0 also `"launcher"`, a launcher override, which only the archived desktop manager set) |
| `restart_settings` | the setting ids read only at start (fixed) |
| `restart_pending` | restart settings whose saved value differs from the one the server started with |

### `PATCH /api/v1/admin/settings`

*Admin.* Changes settings, writes them to `config.yaml` and applies them.
The body has the `GET` envelope's shape with **only the settings to change**:

```json
{ "general": { "name": "Hearthside" }, "network": { "trusted_proxies": ["10.0.0.2"] } }
```

A change is **all or nothing**: each value is normalized and checked (the
rules are in
[Changing settings at runtime](../configuration.md#changing-settings-at-runtime)),
then the config as a whole is validated, and one refused setting leaves
everything as it was. Settings that apply at once do so for the next request;
a restart setting is saved and appears in `restart_pending`. The answer is the
`GET` envelope with the new state, so `trusted_proxies` above comes back as
`["10.0.0.2/32"]`.

A refusal names the setting in `field` (its id), with the reason in `error`
written so a form can show it under the field:

```json
{ "error": "must be host:port, like 0.0.0.0:8080 or :8080", "code": "invalid_setting", "field": "network.bind" }
```

| Status | `code` | Meaning |
|---|---|---|
| `200` | | saved; body is the settings envelope |
| `400` | | not a JSON object of sections |
| `400` | `invalid_setting` | a value of the wrong type, one its normalizer refuses, a config that doesn't validate (e.g. `tls_mode: "autocert"` without `tls_hosts`, demo on without a library), a `demo.library` that names no library (`field: "demo.library"`), a change that would leave `config.yaml` invalid on its own because a value it needs comes only from an `AUDIOSILO_*` variable (the file keeps its own values for those; e.g. `demo.enabled: true` while the library is only in `AUDIOSILO_DEMO_LIBRARY`; the `error` names the variable), a `general.session_days` outside 30-3650, a `household.max_members` outside 1-50, or turning `metadata.enabled` on when no metadata service exists (`available` is false; `field: "metadata.enabled"` - set a valid `metadata.base_url` and restart first). Also JSON `null` for a setting that can't be unset (anything but `demo.max_users`, whose `null` means the default), refused with "enter a value" |
| `400` | `unknown_setting` | a section or name that isn't a setting (including the read-only extras such as `metadata.available`) |
| `400` | `setting_read_only` | `players.web_dir`, `backups.dir` or a `signin` provider field |
| `409` | `setting_locked` | a setting an environment variable or the launcher sets (see `locked`) |
| `500` | | `config.yaml` couldn't be written; nothing changed |

Turning `metadata.enabled` on or off takes effect immediately across the
server: it gates `GET /libraries/{id}/meta` and the `metadata` capability, so
every connected player starts or stops showing the enriched-book section.
Turning `general.update_check` off stops the [update check](#get-apiv1adminupdate)
at once, and a new `backups.schedule` or `backups.keep` is handed to the backup
service at once (the next scheduled backup is counted again). Turning a
`modules.<id>` on or off starts or stops that module's background work at once (the
save doesn't wait for a stopping module), turns its routes on or off (`404
module_off` while off), gates the [Bridge jobs it owns](#post-apiv1adminbridgejobs)
and changes its capability flag. Every save is
recorded in the [audit log](#admin-audit-log) as `settings.update`, each
changed setting with its old and new value.

### `GET /api/v1/admin/modules`

*Admin.* Every [managed module](../modules.md), in the order the console lists them,
with where it stands. The console's Settings > Modules reads this (every 15 seconds,
and after each settings save). An admin's player reads it to say
[why Add shows is unavailable](../../frontend/podcasts.md#the-page).

```json
{
  "modules": [
    {
      "id": "contributions",
      "enabled": true,
      "active": false,
      "requires_bridge": "contribute",
      "bridge_state": "no_feature"
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `id` | the module's id: its capability flag on [`GET /server`](#get-apiv1server), its setting `modules.<id>` and the console's copy |
| `enabled` | the toggle, as the server runs now |
| `active` | the capability flag: `enabled` **and** the Bridge requirement met |
| `requires_bridge` | the Bridge feature the module needs (one of `bridge.features`); omitted for a module that needs no Bridge |
| `bridge_state` | omitted with `requires_bridge`. `offline`: no paired Bridge has sent a heartbeat in the last two minutes; `no_feature`: the online Bridge doesn't offer the feature (for `contribute`: it can't contribute, having no GitHub token GitHub accepts, whether its Accounts sign-in, `AUDIOSILO_BRIDGE_GITHUB_TOKEN` or `gh`); `ready`: it does |

The registry also includes `podcasts`, with `requires_bridge: "podcast"`, and
`audible`, with `requires_bridge: "audible"`; every module ships disabled. Setting it uses
`{"modules":{"podcasts":true}}` on `PATCH /admin/settings`.

`modules` is `[]` on a server with none. Whether a toggle is locked is the settings
envelope's `locked["modules.<id>"]`, not repeated here; a toggle is changed with
[`PATCH /admin/settings`](#patch-apiv1adminsettings) (`{"modules": {"contributions":
true}}`). A member's token gets `403`. An older server answers `404`.

## Admin: system, updates and logs

What the console's Health > System, Server > About and Server > Logs show. All
*Admin*; a member's token gets `403`.

### `GET /api/v1/admin/system`

*Admin.* Everything the server depends on, in one answer:

```json
{
  "name": "Hearthside",
  "server_id": "kx8Qz1c7m2Vw0aB3dEfGh",
  "version": "1.16.0",
  "go_version": "go1.25.1",
  "os": "linux",
  "arch": "amd64",
  "install": "docker",
  "started_at": "2026-10-04T08:12:31Z",
  "data_dir": "/data",
  "database": { "bytes": 18874368, "schema": "0019_audit_notifications.sql" },
  "tools": [
    { "name": "ffmpeg", "path": "/usr/bin/ffmpeg", "version": "6.1.1", "source": "local" },
    { "name": "ffprobe", "path": "/usr/bin/ffprobe", "version": "6.1.1", "source": "local" }
  ],
  "metadata": {
    "enabled": true,
    "available": true,
    "base_url": "https://meta.audiosilo.app",
    "health": { "reachable": true, "latency_ms": 84, "checked_at": "2026-10-04T09:40:02Z" },
    "mode": "remote"
  },
  "tls": {
    "mode": "autocert",
    "hosts": ["books.example.com"],
    "certificates": [
      { "host": "books.example.com", "issued": true, "subject": "books.example.com",
        "issuer": "R11", "not_before": "2026-09-01T00:00:00Z", "not_after": "2026-11-30T00:00:00Z",
        "self_signed": false, "dns_names": ["books.example.com"] }
    ]
  },
  "libraries": [
    { "id": 1, "name": "Books", "root": "/library", "available": true,
      "disk": { "total": 4000787030016, "free": 1210012344320 } }
  ],
  "web_player": "embedded",
  "update": { "enabled": true, "current": "1.16.0", "latest": null, "update_available": false,
              "comparable": true, "checked_at": null, "error": "", "install": "docker" },
  "backups": { "dir": "/data/backups", "running": false, "last": null,
               "latest": { "name": "audiosilo-20261004-020000Z-scheduled.db", "size": 1339392,
                           "created_at": "2026-10-04T02:00:00Z", "kind": "scheduled" },
               "next": "2026-10-05T03:00:00+01:00" }
}
```

| Field | Meaning |
|---|---|
| `name` | the display name (`"AudioSilo"` when unset) |
| `version` | as in `GET /server`: stamped from the release tag (`"dev"` for a local build, `"dev-<short sha>"` for an `:edge` image) |
| `install` | `"docker"` (a container: `/.dockerenv` or `/run/.containerenv` exists), `"binary"` (a release build) or `"source"` (version `dev`); the console words its "how to update" on it |
| `started_at` | when the server started |
| `database` | `bytes`: pages in use × page size (the WAL isn't counted); `schema`: the newest applied migration |
| `tools` | ffmpeg then ffprobe. `path` `""` when off or not found; `version` from `-version` (cached per path; `""` if it didn't say); `source` `"local"` (configured, next to the binary or on `PATH`), `"downloaded"` (in `<data>/tools`), or `""` |
| `metadata` | `enabled` is the live switch; `available` and `base_url` are the service the server started with (a saved new `base_url` waits for a restart) |
| `metadata.health` | the service's `/healthz`: `reachable`, `latency_ms`, `checked_at` and `error` when it didn't answer. Cached for a minute, and asked **only while the lookup is on**; `null` while it's off. In mirror mode the request takes the same path as every lookup, so the local copy answers it once the copy is ready, and `base_url` until then |
| `metadata.mode` | the mode the server **runs** with, `"remote"` or `"mirror"` (a saved change to the setting waits for a restart) |
| `metadata.mirror` | mirror mode only (absent in remote mode, and when the server has no metadata service): the local copy's status, the object below |
| `tls` | the boot `tls.mode` and `tls.hosts`, and the certificates it serves, read from their files (never generated or requested here): the self-signed pair, or one per host from the autocert cache (`issued: false` until Let's Encrypt has issued it). Empty for mode `off`. `error` is set when a certificate file couldn't be read |
| `libraries[]` | Each row has the library ID, name, root and `available`. The same probe as [`GET /admin/libraries`](#get-apiv1adminlibraries) supplies `disk` (total and free bytes, or `null` when unknown) and optional `folder_access` on an offline root. It caches answers for 15 seconds and waits up to 2 seconds for a fresh one. |
| `web_player` | as in the settings envelope |
| `update` | the [update status](#get-apiv1adminupdate) |
| `backups` | the backups' `status` as in [`GET /admin/backups`](#get-apiv1adminbackups) (folder, running, last attempt, latest backup, next scheduled one); `null` only for a server built without the backup service (tests), never one the launcher starts |

Nothing here reaches outside the server except the metadata health check (in
mirror mode, only while no local copy is ready). The slow parts (a tool's first
`-version`, the health check, the root probes) run side by side, each with its
own bound.

#### The local copy's status (`metadata.mirror`)

In [mirror mode](../configuration.md#mirror-mode-metadatamode-mirror) the
server keeps a local copy of the community metadata. Its status, here, in
[`GET /admin/meta/mirror`](#get-apiv1adminmetamirror) and in the answer of
[`POST /admin/meta/mirror/check`](#post-apiv1adminmetamirrorcheck):

```json
{
  "state": "downloading",
  "tag": "data-v2026.10.08-1a2b3c4-5d6e7f8",
  "built_at": "2026-10-08T05:14:03Z",
  "schema_version": 7,
  "size_bytes": 1755340800,
  "checked_at": "2026-10-08T08:00:12Z",
  "downloaded_at": "2026-10-08T08:01:40Z",
  "progress": { "done": 183500800, "total": 443547136 },
  "fallback": false
}
```

| Field | Meaning |
|---|---|
| `state` | `"empty"` (no copy and no failed attempt yet), `"downloading"` (a download is running, over a copy or not), `"opening"` (a copy is being opened, which takes seconds: the one on disk just after a start, with `fallback` true, or a finished download before it replaces the current copy, which answers meanwhile, so `fallback` stays false), `"ready"` (a usable copy answers) or `"error"` (no usable copy, and the last attempt failed). A failed update over a working copy stays `"ready"`, with `error` set |
| `tag` | the data release the copy came from (`data-vYYYY.MM.DD-<core7>-<community7>`); absent without a copy |
| `built_at` | when audiosilo-meta built the artifact |
| `schema_version` | the artifact's schema version |
| `schema_newer` | `true` when that is newer than this server's code understands (`query.MaxSchemaVersion`): the copy still answers, any query that breaks on it goes to `base_url`, and the server wants updating. Absent otherwise |
| `size_bytes` | the copy's size on disk |
| `checked_at` | the last check of the release list (successful or not); absent before the first |
| `next_check_at` | when the next check is due (the **Schedule** in [Mirror mode](../configuration.md#mirror-mode-metadatamode-mirror)); absent while a check is running |
| `downloaded_at` | when the copy was downloaded |
| `progress` | only while downloading: `done` and `total` compressed bytes (`total` `0` when the release declares no size) |
| `error` | the last failed check, as the server words it (e.g. `not enough disk space: need 2.5 GB, have 1.1 GB`); kept while a working copy answers, cleared by the next successful check |
| `fallback` | `true` while lookups go to `base_url` because no usable copy is loaded |

The timestamps and `tag`, `built_at`, `schema_version`, `size_bytes` and
`downloaded_at` are omitted when they have no value. `fallback` is always
present.

### `GET /api/v1/admin/update`

*Admin.* The update check's state (the console's Overview reads it for the
"*version* available" link):

```json
{
  "enabled": true,
  "current": "1.15.0",
  "latest": {
    "version": "v1.16.0",
    "name": "v1.16.0",
    "url": "https://github.com/KodeStar/audiosilo-server/releases/tag/v1.16.0",
    "published_at": "2026-10-01T12:00:00Z"
  },
  "update_available": true,
  "comparable": true,
  "checked_at": "2026-10-04T08:13:31Z",
  "error": "",
  "install": "docker"
}
```

| Field | Meaning |
|---|---|
| `enabled` | the `update_check` setting |
| `current` | the running version (release builds report it without the tag's `v`) |
| `latest` | the newest release the last successful check found, or `null` before one |
| `update_available` | `latest` is newer than `current`; always false when `comparable` is false |
| `comparable` | `current` is a release version (`MAJOR.MINOR.PATCH`, with or without a `v`, optionally `-prerelease`); false for a local build (`dev`) or a development image (`dev-<short sha>`) |
| `checked_at` | the last request, successful or not; `null` before the first |
| `error` | why the last request failed: `"rate_limited"`, `"unreachable"`, `"bad_response"`, or `""` |
| `install` | as in `GET /admin/system` |

The checker asks GitHub a minute after the server starts and then at most once
a day, only while the check is on; see
[Update check](../configuration.md#update-check) for exactly what it sends.

### `POST /api/v1/admin/update/check`

*Admin.* Checks now and answers with the new status (the shape above). Within a
minute of the last request (or while one is in flight) it answers with that
request's result instead of asking GitHub again. A failed request is not an
error here: it is reported in `error`.

| Status | Meaning |
|---|---|
| `200` | the update status |
| `409` `update_check_off` | the update check is turned off |

### `POST /api/v1/admin/upcoming/check`

*Admin.* Requests a full upcoming releases check, even after a recent success.
Multiple pending requests share one check. A request during a full check joins
that run. A request during a light pass over changed books queues a full check.
Read `metadata.upcoming_status` on [`GET /admin/settings`](#get-apiv1adminsettings)
for the new `last_run_at`, counts and any `last_error`.

| Status | Meaning |
|---|---|
| `202` | The scheduler accepted the request. The response has no body. |
| `401` | The request lacks valid authentication. |
| `403` | The caller lacks the admin role. |
| `404` `metadata_off` | Community metadata is off. The server checks this first. |
| `404` `upcoming_off` | Community metadata is on and the upcoming releases check is off. |

Not audited: the check refreshes derived release data and records its result in
`metadata.upcoming_status`.

### `GET /api/v1/admin/meta/mirror`

*Admin.* The local metadata copy's [status](#the-local-copys-status-metadatamirror)
on its own, without the rest of `GET /admin/system` (no tool versions, disk
probes or health check): what Health > System
[polls while the copy is busy](../web-ui.md#what-the-console-has-today).

| Status | Meaning |
|---|---|
| `200` | the copy's status |
| `404` `metadata_off` | community metadata is switched off |
| `409` `not_mirror_mode` | the server isn't keeping a local copy: it runs in remote mode (a saved `metadata.mode: mirror` waits for a restart), or the copy's folder couldn't be prepared |

### `POST /api/v1/admin/meta/mirror/check`

*Admin.* Asks the mirror to look for a newer copy now (the console's **Check
now**). It never waits for the check. It wakes the mirror and answers `202` with
the copy's [status](#the-local-copys-status-metadatamirror), whose
`next_check_at` is now, because the check is due. The check runs in the
background. If there is a newer copy, its download shows in `state` and
`progress`. While a check is already running, the route does nothing more.
The check is the scheduled one: the conditional release-list request, then a
download only when the newest data release isn't the copy held (see
[Mirror mode](../configuration.md#mirror-mode-metadatamode-mirror)). Not
recorded in the audit log, since it changes nothing an admin chose.

| Status | Meaning |
|---|---|
| `202` | the check was asked for; body is the copy's status |
| `404` `metadata_off` | community metadata is switched off (checked first, in either mode) |
| `409` `not_mirror_mode` | the server isn't keeping a local copy (as above) |

### `GET /api/v1/admin/logs`

*Admin.* The newest log lines. The server keeps every record at **info** and
above in memory (`internal/logring`, the newest 2000), from when it started;
nothing is written to disk.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `level` | string | all | `info`, `warn` or `error`: lines at that level or above (`all`, `debug` and `""` mean every line) |
| `q` | string | - | only lines whose message or a `key=value` attribute contains it, ignoring case (cut at 200 characters) |
| `after` | int | - | only lines with `seq` greater than this: the live tail's cursor (`last_seq` of the previous answer) |
| `limit` | int | `500` | at most this many, the **newest** matching ones (1-1000) |

```json
{
  "entries": [
    { "seq": 41, "time": "2026-10-04T09:40:12.511Z", "level": "info",
      "message": "scan complete",
      "attrs": [ { "key": "library", "value": "Books" }, { "key": "books", "value": "8" } ] }
  ],
  "last_seq": 41,
  "truncated": false
}
```

- `entries` are oldest first, and each entry's `attrs` is always an array (empty
  when the line has none).
- `seq` increases by one per line logged, so the console polls with
  `after=<last_seq>` and appends what comes back.
- `last_seq` is the newest line in memory whether or not it matched.
- `truncated` is true when matching lines were left out: older ones past `limit`,
  or lines after `after` that were already dropped from memory. An `after` beyond
  the newest line (a cursor from before the server restarted, since `seq` starts
  over at 1) is answered as a fresh first page, marked `truncated`, so a live tail
  picks up the new process.
- Attributes in a group have dotted keys (`req.path`). An attribute whose dotted
  key names a secret has the value `[redacted]`. A secret is a word such as
  `token`, `password`, `code`, `key`, `secret`, `cookie` or `authorization`, so a
  group named `token` hides all its members. Long messages and values are cut.

| Status | Meaning |
|---|---|
| `200` | the lines |
| `400` | `level` isn't one of the above, or `after` isn't a number |

## Admin: backups

The console's **Server > Settings > Backups**: copies of the database in the
backups folder, made on the `backups.schedule` or on request, and a restore
applied at the next start. All *Admin*. How backups are made, kept and
restored is in
[Backups, audit log and notifications](../backups-and-notifications.md#backups-internalbackup).
A backup is identified by its **file name** (`audiosilo-<UTC time>-<kind>.db`);
a name that isn't a backup's (`backup.validName`) or isn't in the folder is
`404 backup_not_found`.

### `GET /api/v1/admin/backups`

*Admin.* The backups in the folder (newest first), the service's state, and any
restore waiting for, or applied at, a start:

```json
{
  "backups": [
    { "name": "audiosilo-20261004-174512Z-manual.db", "size": 1347584,
      "created_at": "2026-10-04T17:45:12Z", "kind": "manual" },
    { "name": "audiosilo-20261004-020000Z-scheduled.db", "size": 1339392,
      "created_at": "2026-10-04T02:00:00Z", "kind": "scheduled" }
  ],
  "status": {
    "dir": "/data/backups",
    "running": false,
    "last": { "at": "2026-10-04T18:45:12.402+01:00", "ok": true, "trigger": "manual",
              "name": "audiosilo-20261004-174512Z-manual.db" },
    "latest": { "name": "audiosilo-20261004-174512Z-manual.db", "size": 1347584,
                "created_at": "2026-10-04T17:45:12Z", "kind": "manual" },
    "next": "2026-10-05T03:00:00+01:00"
  },
  "restore": { "pending": null, "last": null }
}
```

| Field | Meaning |
|---|---|
| `backups[].kind` | `scheduled`, `manual`, `before-restore` (the copy of the database a restore replaced) or `before-upgrade` (the copy a start with pending migrations made first, from 2.5.0). A file put in the folder under another valid name reads as `manual`, dated by its modification time |
| `backups[].created_at` | from the name (UTC, to the second) |
| `status.running` | a backup is being made now |
| `status.last` | the newest attempt **since the server started** (`null` before one): `trigger` `scheduled` or `manual`, and on failure `ok: false` with `error` `disk_full`, `permission_denied` or `failed` (the cause is in the log) |
| `status.latest` | the newest backup in the folder that isn't a before-restore or before-upgrade copy, whenever it was made (`null` when there is none) |
| `status.next` | the next scheduled backup, in the server's time zone; `null` when the schedule is off |
| `restore.pending` | the restore waiting for the next start: `{name, requested_at, requested_by, schema}` (`schema` is the backup's newest migration), or `null` |
| `restore.last` | how the last restore went, written at start: `{name, applied_at, requested_by, ok, error, safety_copy}`. `error` (when `ok` is false) is `missing`, `unusable`, `newer` or `failed`, and the database was left as it was; `safety_copy` names the before-restore backup (or, if the database couldn't be copied, the file it was renamed to in the data folder). A restore marker that couldn't be read is reported as `error: "failed"` with an empty `name`. `null` when no restore ever ran |

A backups folder the server can't list answers `500` `permission_denied` (from
2.7.0), its message naming the folder, the server's user and the fix (the
[folder permissions](../configuration.md#the-servers-own-checks) sentence); the
console's Backups page shows it.

### `POST /api/v1/admin/backups`

*Admin.* Starts a manual backup in the background and answers `202` with the
`GET` envelope, whose `status.running` is already `true`. Poll `GET` while it
stays true; the outcome is then `status.last`. Audited (`backup.create`).

| Status | Meaning |
|---|---|
| `202` | started; body is the envelope |
| `409` `backup_running` | a backup is already being made |

### `GET /api/v1/admin/backups/{name}`

*Admin.* Downloads a backup: `Content-Type: application/vnd.sqlite3`,
`Content-Disposition: attachment; filename="<name>"`, `Cache-Control: no-store`,
served with `http.ServeContent` (ranges supported). The path is outside the
API's 30-second request timeout, like streaming (a restore or a delete stays
bounded by it). Every download (`GET`; a `HEAD` isn't) is audited
(`backup.download`): the file holds every account's password and token hashes.

| Status | Meaning |
|---|---|
| `200` | the file |
| `404` `backup_not_found` | no such backup |
| `500` `permission_denied` | the server can't read the backup or the folder (from 2.7.0); the message says why and the fix |

### `DELETE /api/v1/admin/backups/{name}`

*Admin.* Deletes a backup from the folder. A restore waiting for this backup is
cancelled first. Audited (`backup.delete`).

| Status | Meaning |
|---|---|
| `204` | deleted |
| `404` `backup_not_found` | no such backup |
| `500` `permission_denied` | the server can't read the backup or the folder (from 2.7.0); the message says why and the fix |

### `POST /api/v1/admin/backups/{name}/restore`

*Admin.* Checks the backup and marks it to be restored **at the next start**
(`<data>/restore.json`), replacing any restore already waiting. Nothing
changes until the server restarts. The answer is the `GET` envelope with
`restore.pending` set. Audited (`backup.restore`, with the backup's `schema`).
The check here is quick (readable, an AudioSilo schema this server knows); the
full integrity check (`PRAGMA quick_check`) runs at the next start, which
reports a damaged backup as a refused restore (`restore.last.error`
`"unusable"`) and leaves the database as it was.

| Status | Meaning |
|---|---|
| `200` | scheduled; body is the envelope |
| `400` `invalid_backup` | the file can't be read as an AudioSilo database (no schema record or accounts table) |
| `400` `backup_too_new` | it was made by a newer server (it has a migration this one doesn't ship) |
| `404` `backup_not_found` | no such backup |
| `500` `permission_denied` | the server can't read the backup or the folder (from 2.7.0); the message says why and the fix |

### `DELETE /api/v1/admin/restore`

*Admin.* Cancels the restore waiting for the next start. `204` whether or not
one was waiting; audited (`backup.restore_cancel`) when one was.

## Admin: notifications and events

The console's **Server > Settings > Notifications** (where the server sends
what happens) and the top bar's bell (the event feed). All *Admin*. Event
kinds, payloads, the webhook signature and the delivery rules are in
[Notifications](../backups-and-notifications.md#notifications-internalnotify).

A destination's `url` and `secret` are **write-only**: they are never returned.
A destination reads:

```json
{
  "id": 1,
  "kind": "webhook",
  "name": "Home Assistant",
  "enabled": true,
  "events": ["book_added", "scan_failed", "library_unavailable", "update_available", "backup_failed"],
  "created_at": "2026-10-04T17:45:20.117Z",
  "updated_at": "2026-10-04T17:45:20.117Z",
  "last_at": "2026-10-04T17:45:20.204Z",
  "last_ok": true,
  "last_error": "",
  "address": "http://192.168.1.5:8123/api/webhook/audi…",
  "has_secret": true
}
```

| Field | Meaning |
|---|---|
| `kind` | `webhook`, `ntfy` or `discord`; can't change after creation |
| `events` | the event kinds sent there, in `notify.Kinds` order |
| `last_at`, `last_ok`, `last_error` | the newest delivery or test: `null` before the first; `last_error` is `timeout`, `unreachable`, `http_<status>` or `failed` (never the address or the answer) |
| `address` | the redacted address (`notify.Redact`): scheme, host and path with the last segment cut to four characters and `…` (just `…` when it has four or fewer), a query as `?…`, user info dropped |
| `has_secret` | a signing secret (webhook) or access token (ntfy) is saved |

### `GET /api/v1/admin/notifications`

*Admin.* `{"targets": [...], "events": [...], "kinds": [...]}`: the
destinations (oldest first), the event kinds the server knows (`book_added`,
`scan_failed`, `library_unavailable`, `new_device`, `invite_redeemed`,
`update_available`, `backup_failed`, `bridge_job_finished`, `bridge_job_failed`,
`book_released`, `podcast_episodes_new`, `podcast_feed_failing`,
`podcast_feed_recovered`) and the destination kinds. A kind a newer server
adds starts unticked on existing destinations
([Destinations](../backups-and-notifications.md#destinations)).

### `POST /api/v1/admin/notifications`

*Admin.* Adds a destination and answers `201` with it:

```json
{ "kind": "ntfy", "name": "My phone", "url": "https://ntfy.sh/hearthside-alerts",
  "secret": "", "enabled": true, "events": ["scan_failed", "backup_failed"] }
```

`enabled` defaults to `true`; `secret` and `events` may be left out. The fields
are checked by `notify.Clean` (see
[Destinations](../backups-and-notifications.md#destinations)). Audited
(`notify.create`, with its kind and events, never its address).

| Status | Meaning |
|---|---|
| `201` | added; body is the destination |
| `400` | not a JSON object |
| `400` `invalid_target` | a field the server refuses; `field` names it (`kind`, `name`, `url`, `secret` or `events`), `error` says why in English words a form can show, and `reason` says why as a code a client words itself (`kind_unknown`, `kind_fixed`, `name_required`, `name_too_long`, `name_control`, `url_required`, `url_too_long`, `url_invalid`, `url_discord`, `url_ntfy`, `secret_too_long`, `secret_control`, `secret_discord`, `secret_again`, `event_unknown`; new ones may be added, so fall back to `error`). A `*_too_long` reason also carries `max`, the limit in characters. |
| `409` `too_many_targets` | the server has 20 destinations already |

### `PATCH /api/v1/admin/notifications/{id}`

*Admin.* Changes the fields sent (`name`, `url`, `secret`, `enabled`,
`events`); an absent field keeps its value, so the address and secret survive
an edit that doesn't send them. `"secret": ""` clears the secret. A saved
secret doesn't follow the address to another server: a new `url` with a
different scheme, host or port and no `secret` in the body is
`400 invalid_target` with `field: "secret"` and `reason: "secret_again"` (send the secret again, or `""`);
a new path on the same server keeps it. Answers `200`
with the destination. Sending a different `kind` is `400 invalid_target` with
`field: "kind"` and `reason: "kind_fixed"`; other refusals as for `POST`; `404` (no `code`) when there is
no such destination. Audited (`notify.update`, recording `address_changed` /
`secret_changed` rather than either value).

### `DELETE /api/v1/admin/notifications/{id}`

*Admin.* Removes a destination: `204`, or `404` when there is none. Audited
(`notify.delete`).

### `POST /api/v1/admin/notifications/{id}/test`

*Admin.* Sends one `test` message now (no retries, not added to the feed),
records the outcome on the destination, and answers:

```json
{ "ok": false, "error": "unreachable", "target": { "id": 2, "last_ok": false, "last_error": "unreachable" } }
```

(`target` is the whole destination as above.) `error` is `""` when it arrived,
and `"failed"` from a server built without the notification service (never
one the launcher starts).
A failed delivery is not an HTTP error here: the answer is `200` either way,
`404` when there is no such destination.

### `GET /api/v1/admin/events`

*Admin.* The event feed (the bell), newest first. Events are kept for 90 days.

| Query param | Type | Default | Notes |
|---|---|---|---|
| `before` | int | - | only events with a smaller `id`: the previous page's `next_before` |
| `limit` | int | `20` | at most 100 (a larger one is cut to 100; zero or less means 20) |
| `kind` | string | - | only events of this kind (one of the [event kinds](../backups-and-notifications.md#events)) |

```json
{
  "events": [
    { "id": 12, "at": "2026-10-04T17:48:03.220Z", "kind": "new_device",
      "data": { "user": "maya", "device": "Maya's iPhone", "app": "AudioSilo 1.4.2" } },
    { "id": 11, "at": "2026-10-04T17:44:58.901Z", "kind": "book_added",
      "data": { "library": "Books", "library_id": 1, "count": 8,
                "titles": ["Alice's Adventures in Wonderland", "Through the Looking-Glass", "The Adventures of Sherlock Holmes", "The Hound of the Baskervilles", "The Call of the Wild"] } }
  ],
  "next_before": 0
}
```

`data` per kind is in [Events](../backups-and-notifications.md#events). A
failed scan's `detail` is here, for the bell, but never sent to a destination;
a `library_unavailable` event's `detail` is the scan's reason, which the bell
and **Server > Events** append to the offline notice.
`next_before` is `0` on the last page. Podcast events never carry the feed's
address, and a private show's carry `private: true` instead of its name
([Podcast events](../backups-and-notifications.md#podcast-events)). A `before` that isn't a non-negative
number, or a `kind` that isn't an event kind, is `400`.

## Admin: audit log

### `GET /api/v1/admin/audit`

*Admin.* What admins changed, newest first (the console's **Server > Audit
log**). Kept for 365 days, at most 100,000 events. Which actions are recorded
is in [Audit log](../backups-and-notifications.md#audit-log).

| Query param | Type | Default | Notes |
|---|---|---|---|
| `actor_id` | int | - | one account's actions |
| `area` | string | - | an action's first part (`user`, `member`, `invite`, `library`, `book`, `share`, `device`, `progress`, `issue`, `settings`, `backup`, `notify`, `import`); `[a-z_]{1,32}` |
| `q` | string | - | the target or the actor's name contains it, ignoring case; at most 200 characters |
| `before` | int | - | the previous page's `next_before` |
| `limit` | int | `50` | at most 200 (a larger one is cut to 200; zero or less means 50) |

```json
{
  "events": [
    { "id": 31, "at": "2026-10-04T17:45:20.117Z", "actor_id": 1, "actor_name": "admin",
      "via": "session", "action": "settings.update", "target": "",
      "details": { "changes": [ { "setting": "backups.schedule", "from": "daily:03:00", "to": "weekly:sun:03:00" } ] } },
    { "id": 30, "at": "2026-10-04T17:41:02.550Z", "actor_id": null, "actor_name": "",
      "via": "system", "action": "backup.restore_applied",
      "target": "audiosilo-20261004-020000Z-scheduled.db",
      "details": { "requested_by": "admin", "safety_copy": "audiosilo-20261004-174100Z-before-restore.db" } }
  ],
  "next_before": 0
}
```

| Field | Meaning |
|---|---|
| `actor_id`, `actor_name` | the admin (for a `member.*` event, the owner who did it in the player), copied when it happened (kept when the account is renamed or deleted); `null` and `""` for the server itself |
| `via` | `session` (the console or another signed-in app), `api` (a personal API key) or `system` |
| `action` | `<area>.<verb>`, like `user.update`; a console words the ones it knows and shows the code for the rest |
| `target` | what it was done to, as a person reads it: a username, a library's name, `<library>: <path>` for a book, a backup's file name, a destination's name; `""` when the action has none |
| `details` | the change's facts (which fields, from what to what, counts). Never a secret, never an IP address |

| Status | Meaning |
|---|---|
| `200` | the page |
| `400` | `actor_id` or `before` isn't a number, `area` doesn't match, or `q` is over 200 characters |

## Admin: support card

The admin console's Overview card that points at GitHub Sponsors
(`catalog/support.go`, `api/handlers_support.go`). Only the console asks: the
player never sees it, and there is no capability flag. Both routes are *Admin*:
`401` without a valid session or API key, `403` for a member's token. What the
console does with them is in
[The admin console](../web-ui.md#the-support-card).

### `GET /api/v1/admin/support`

*Admin.* Whether the card shows now:

```json
{ "show": true }
```

`show` is false after an "I've donated" (for good), while a "Not now" lasts,
and on a server that hasn't been in use long enough: it turns true 30 days
after the earliest non-demo account's `created_at`
(`catalog.SupportAfterDays`), or after 7 (`SupportMinDays`) once 10 books
(`SupportAfterFinished`) have been finished by non-demo accounts since then. A
server with no non-demo account (setup not finished) never shows it. The
answer is worked out on every request; nothing is cached.

### `POST /api/v1/admin/support`

*Admin.* An admin's answer, stored for the whole server (in `server_state`,
key `support_card`; see [Data model](../data-model.md#server-state)). Taken on
trust: nothing is checked, nothing leaves the server, and it unlocks nothing.

```json
{ "action": "snoozed" }
```

| `action` | Effect |
|---|---|
| `"donated"` | hides the card for good |
| `"snoozed"` | hides it for six months from now (`catalog.SupportSnoozeMonths`) |

```json
{ "show": false, "until": "2027-04-09T14:16:29Z" }
```

`show` is always false (the card is hidden either way, so nothing is
recomputed). `until` (RFC 3339) is when a snooze this request stored ends, and
is absent after `"donated"`, or when nothing changed: once a server holds a
donation, a later `"donated"` or `"snoozed"` stores nothing (a snooze never
turns "for good" back into a snooze) and answers `{ "show": false }`. The
console words its toast from `until`, not from the button pressed. A change is
recorded in the [audit log](#admin-audit-log) as `settings.support`, with
`choice` and, for a snooze, `returns_at`; a request that changed nothing is not.

| Status | Meaning |
|---|---|
| `200` | the answer was taken (or there was nothing to change) |
| `400` | `invalid request` (no body, not JSON, or a field other than `action`), or `action must be "donated" or "snoozed"` |
| `401` | no valid session or API key |
| `403` | not an admin |

## Admin: first-run setup

The admin console's "Set up your server" flow (`catalog/setup.go`, `library/preview.go`, `library/mounts.go`,
`api/handlers_admin_setup.go`). The flow writes every setting through the
ordinary admin routes ([settings](#admin-settings), [library
create and edit](#admin-libraries--shares)); these routes keep only its
progress and answer a read-only preview of a books folder. Only the console
asks: the player never sees them, and there is no capability flag. All three
are *Admin*: `401` without a valid session or API key, `403` for a non-admin.
What the console does with them is in
[The admin console](../web-ui.md#the-first-run-setup-flow). A server from
before the flow answers `404`.

### `GET /api/v1/admin/setup`

*Admin.* The flow's progress, and what its steps need to know about this
server and this request:

```json
{
  "state": {
    "finished": false,
    "dismissed": false,
    "steps": { "folder": "done", "naming": "skipped" }
  },
  "request": {
    "host": "nas:8080",
    "scheme": "http",
    "proxied": true,
    "peer": "172.18.0.5",
    "peer_trusted": false
  },
  "config_libraries": ["Audiobooks"],
  "mount_hints": ["/audiobooks", "/podcasts"],
  "printed_password": true
}
```

- `state` is server-wide (the `server_state` key `setup_state`; see
  [Data model](../data-model.md#server-state)). The step ids, in the console's
  order, are `account`, `folder`, `naming`, `metadata`, `reach`, `abs`,
  `backups`, `bridge` and `phone` (2.7.0 added `account` first and moved `phone`
  last), each `"done"` or `"skipped"`; an absent id is a step
  not yet seen. A server with no row (a fresh one) answers `finished: false`,
  `dismissed: false`, `steps: {}`; migration `0053` stored an upgraded server
  as finished and dismissed.
- `request.host` comes from the `Host` header. `request.scheme` is `https` for
  a TLS connection or when a trusted proxy reports HTTPS, and `http` otherwise.
  The console compares that scheme and host with the browser's address.
  When the request carries a forwarding header, `proxied` is true and
  `peer` gives the address that connected to the server. `peer_trusted` says
  whether that address is in `network.trusted_proxies`.
- `config_libraries` are the names of the libraries `config.yaml` or the
  environment declares (re-added at every start). Each admin library row also
  carries `from_config`.
- `mount_hints` are folders mounted into the server that may hold books, read
  from `/proc/self/mountinfo` on Linux: folders that exist, not system paths
  (`/`, `/proc`, `/sys`, `/tmp`, `/dev`, `/run`, `/boot`, `/snap` and anything
  under them or under `/etc`, by whole path segments, so `/devices` is
  offered), not pseudo
  filesystems, not the server's data folder, sorted, at most 20. `[]` on other
  systems, when the table can't be read, and once the flow is finished, unless
  its folder step was skipped and can still be reopened from the Overview card
  (only that step offers them).
- `printed_password` (2.7.0) is true while the caller is the admin the first
  start made and still has the password it printed in the log
  (`auth.PrintedPassword`, the `server_state` key `first_admin`). The console's
  Your account step then asks for a new password, and says the new one ends the
  printed auth code too. It is false once that admin's password was replaced,
  on the `--setup` page or since, by them, another admin or `reset-admin`, and
  when the read fails (the step then asks for nothing).

| Status | Meaning |
|---|---|
| `200` | the envelope |
| `401` / `403` | anonymous / non-admin |

### `PUT /api/v1/admin/setup`

*Admin.* Records the flow's progress. Every field is optional and only the
fields sent change; `steps` merges (an id it names takes the new outcome, the
others keep theirs), in one writer transaction.

```json
{ "finished": true, "steps": { "bridge": "skipped" } }
```

Answers `200` with the whole `state` as `GET` returns it (here with the other
steps left out):

```json
{ "finished": true, "dismissed": false, "steps": { "folder": "done", "bridge": "skipped" } }
```

From 2.7.0 the request that finishes the flow (unfinished to finished) also
marks every step still without an outcome: `folder` `done` when a books library
exists, the rest `skipped`. So the console sends only the step it leaves. An
install an upgrade marked finished is left as it is.

Each request is recorded in the [audit log](#admin-audit-log) as
`settings.setup`, its details the fields it sent. Sending `dismissed: true`
hides the Overview's "Finish setting up" card for every admin.

| Status | Meaning |
|---|---|
| `200` | saved; the state |
| `400` | `invalid request` (no body, not JSON, or a field other than `finished`, `dismissed` and `steps`), or `invalid_setup_step` (a step id the flow doesn't have, or an outcome other than `"done"` / `"skipped"`; nothing is saved) |
| `401` / `403` | anonymous / non-admin |

### `POST /api/v1/admin/setup/preview`

*Admin.* What a books library at a folder would hold, and a sample of its
books named both ways (from the files' tags and from the folder names), so
the flow can suggest the library's `metadata_source` before the library
exists. Read-only: it writes nothing to the index, returns names and counts
only (never a file's contents) and is not audited.

```json
{ "root": "/audiobooks", "ignore_patterns": ["Extras/"] }
```

`ignore_patterns` is optional and checked as a library's skip rules are.

```json
{
  "root": "/audiobooks",
  "counts": { "audio_files": 812, "folder_books": 64, "file_books": 3, "capped": false },
  "same_root": null,
  "samples": [
    {
      "rel_path": "Arthur Conan Doyle/Sherlock Holmes/2 - The Sign of the Four",
      "tags": { "title": "The Sign of Four (Unabridged)", "author": "Doyle, Arthur Conan",
                "narrator": "David Clarke", "series": "Sherlock Holmes", "position": "2" },
      "path": { "title": "The Sign of the Four", "author": "Arthur Conan Doyle",
                "narrator": "", "series": "Sherlock Holmes", "position": "2" },
      "abs": false
    }
  ],
  "blanks": { "tags": 4, "path": 1 },
  "suggested": "path"
}
```

- The server checks that it can open and list the absolute folder path.
  On success, `root` comes back cleaned. On `404 folder_unreadable` the
  response uses the [folder picker's error body](#get-apiv1adminfsdirs).
- **The root** is checked against the other libraries as library create checks
  it, so a folder inside, or containing, a podcast library's folder is refused
  with `409 root_overlaps`. Two books libraries at one folder are allowed, so
  `same_root` names a library already at exactly this folder (a warning for
  the console to show), else `null`.
- **The walk** discovers books as a scan does (folder books and single-file
  books, the same detection, no folder overrides), bounded at 5,000 folders or
  10 seconds. `counts.capped` is true when the walk stopped early, so there are
  more than it counted; it says nothing else.
- **The samples** are up to 8 books spread evenly over the books found in path
  order, read four at a time as a scan reads names (the primary file's tags,
  the folder's Audiobookshelf `metadata.json`; no fingerprint, chapters or
  covers), all under the preview's overall limit of 15 seconds. A sample read
  still running then is ended and left out, so the answer has **fewer
  samples**; that never sets `capped`.
- **A hung mount under the root** (a share mounted in a subfolder) can stop the
  walk or a sample read in a call that can't be interrupted. So the preview
  runs on a goroutine of its own and is waited for 17 seconds (its 15-second
  budget plus `previewGrace`, 2 seconds). Past that it answers `404 folder_unreadable`, and the
  abandoned walk stops at its next look at its context. At most 2 previews run
  at once on one mount (`previewsPerMount`), and a hung one holds its slot
  until it returns.
- `tags` is the names a library whose `metadata_source` is `"tags"` would show
  for the book (the same resolution the index uses, so the preview and the
  library never disagree), falling back to the folders for what the tags leave
  empty. From 2.7.0 `path` is the folders alone, as a path-first library reads
  them before any tag fills what they leave, so a tag's narrator or author never
  shows under the folders. `position` is a series position as text
  (`"2"`, `"1-3"` for a range). `abs` is true when the book's folder has a
  `metadata.json`, which goes over both.
- `blanks` counts, over the samples, the names each source leaves empty **on
  its own** (before any fallback): an empty title, author or series, and a
  missing position beside a series. The tags count a generic title ("Track
  01") as none; the narrator is never counted, since both modes take it from
  the tags.
- `suggested` is the source with fewer blanks, `"tags"` on a tie (also when
  there are no samples).

| Status | Meaning |
|---|---|
| `200` | the preview |
| `400` | `invalid request` (no body, not JSON, an unknown field), `root is required`, `path_not_absolute` (a relative `root`) or `invalid_pattern` (a skip rule the server refuses) |
| `401` / `403` | anonymous / non-admin |
| `404` | `folder_unreadable` - missing, not a folder, unreadable by the server, or (from 2.7.0) not answering within 5 seconds, or a walk that didn't finish within 17 seconds (the OS error is not echoed) |
| `409` | `root_overlaps` - overlaps a podcast library's folder |

## The Bridge

Capability `bridge`. The **Bridge** is an optional companion program that writes to
the libraries and runs the heavy jobs, so the server stays read-only
(`internal/bridge`, `auth/bridge.go`, `api/handlers_bridge.go`; the design is in
[The Bridge](../../bridge/index.md)). **The server never connects to it.** It keeps
the jobs admins ask for and the Bridge's last heartbeat, and the Bridge calls in.

There are two sets of routes:

- **The console's**, under `/admin/bridge`: *Admin*, like every admin route (an
  admin's API key works on them, except on `POST /admin/bridge/pair`, which mints a
  credential).
- **The Bridge's own**, under `/bridge`: *Bridge token*. A **bridge token** (a token
  of kind `bridge`, from [`POST /bridge/pair`](#post-apiv1bridgepair)) is accepted
  on these routes **only**, in the `Authorization: Bearer` header **only** (never
  as `?token=`), and only while the admin who paired it is still an enabled admin.
  Every other route refuses it with `401`, and these routes refuse every other
  credential (a session, an API key, a cast token) with `401`.

On the Bridge's routes **only a missing or refused token is `401`** (`missing bearer
token`, `invalid or expired token`): the Bridge reads it as "my token is refused",
stops calling in and tries again every 5 minutes. A failure to **check** the token
(the database) is `503 could not check the token, try again`, which the Bridge
retries. The heartbeat and the claim also check the token again inside their own
write. So a call authenticated just before a pairing or an unpair revoked its token
(a long poll above all) saves nothing, claims nothing and gets `401`. A bridge
token's calls never touch the token's `last_seen`, because they are not its admin's
activity.

### `GET /api/v1/server`: the `bridge` capability and block

`capabilities.bridge` is `true` only while a Bridge is paired **and** its last
heartbeat is under two minutes old (the Bridge beats every 30 seconds). While it
is, a top-level `bridge` object sits beside `capabilities`, which stays all
booleans. The object is sent **for a signed-in caller only**: a session or an API
key in the `Authorization` header, of any role but a demo account's. The check
records nothing on the token (`auth.Peek`), and a missing or refused token counts
as anonymous, never a `401`. An anonymous, refused, demo or bridge token gets the
flags alone. The console and the player's admin-only generate action, the clients
that read the block, ask with their token.

```json
{
  "capabilities": { "…": true, "bridge": true },
  "bridge": { "version": "0.2.0", "features": ["bridge", "sidecars"] }
}
```

- `version` - the version the Bridge reported.
- `features` - the job families the Bridge runs that this server knows: the part of
  each known kind before its dot.
  - `bridge.verify` gives `bridge`.
  - `sidecars.generate`, `sidecars.describe` and `sidecars.contribute` give
    `sidecars`.
  - `chapters.detect` gives `chapters`, `meta.correct` gives `meta`, and
    `readalong.align` gives `readalong`.
  - The podcast kinds give `podcast`, and `audible.poll` and `audible.import` give
    `audible`.
  - `librivox.fetch` gives `librivox`.
  - From 2.8.0, `readalong_narration` is added while the Bridge runs
    `readalong.align` and its heartbeat says `readalong_narration`: it can make a
    read-along from the narration of a book with no ebook.
  - From 2.8.0, `carryover_community` is added while the Bridge runs
    `sidecars.generate` and its heartbeat's `flags` hold `carryover_community`,
    so a generate run can build on an earlier volume's community recaps when the
    Bridge has no notes of its own of it.
  - `contribute` is added while the Bridge can file contributions (the last
    heartbeat's `setup.can_contribute`, else its
    `estimates.sidecars.can_contribute`). The `contributions`
    [module](../modules.md) needs it.

  The list is sorted, each once, always a list (`[]` for none), never `null`. A
  kind the Bridge advertises that the server doesn't know adds nothing.

The server keeps the last heartbeat it read for up to 5 seconds, so `GET /server`,
which every client calls often, rarely reads the database for it. A pairing or an
unpair made on this server drops it at once; a demoted admin's Bridge shows as
offline here within those 5 seconds.

With no Bridge online the flag is `false` and there is no `bridge` key, for any
caller. An older server has neither, and some older servers send the block to
every caller. A client never assumes the Bridge: it checks the flag **and**
the feature it needs.

### `GET /api/v1/admin/bridge`

*Admin.* The pairing, the last heartbeat and every server library with the Bridge's
mapping of it. The console's Settings > Bridge reads this.

```json
{
  "paired": true,
  "paired_at": "2026-10-15T12:31:07Z",
  "paired_by": { "id": 1, "username": "admin" },
  "pairing": null,
  "online": true,
  "heartbeat_at": "2026-10-15T12:40:37Z",
  "version": "0.1.0",
  "kinds": ["bridge.verify"],
  "features": ["bridge", "contribute"],
  "libraries": [
    {
      "id": 1, "name": "Audiobooks", "root": "/audiobooks",
      "mapping": {
        "library_id": 1, "mount_path": "/audiobooks", "mapped": true, "writable": true,
        "checked_path": "Andy Weir/Project Hail Mary", "error": ""
      }
    },
    {
      "id": 2, "name": "Kids", "root": "/kids",
      "mapping": {
        "library_id": 2, "mount_path": "/kids", "mapped": false, "writable": false,
        "checked_path": "", "error": "the library has no indexed book to compare against yet"
      }
    }
  ],
  "workers": [],
  "ui_url": "http://192.168.1.10:8091",
  "estimates": {
    "sidecars": {
      "asr_seconds_per_audio_hour": 900, "agent_usd_per_audio_hour": 1.6,
      "agent_usd_per_ebook": null, "samples": 3, "agent_backend": "claude",
      "agent_ready": true, "subscription": true, "can_contribute": true,
      "monthly_budget_usd": 100, "month_spent_usd": 12.3
    }
  },
  "setup": {
    "items": [
      { "id": "paired", "done": true, "required": true },
      { "id": "libraries", "done": false, "required": true, "detail": "1 of 2 libraries writable", "library_ids": [2] },
      { "id": "asr", "done": true, "required": true, "detail": "local" },
      { "id": "agent", "done": true, "required": true, "detail": "claude" },
      { "id": "budget", "done": false, "required": true, "detail": "$100 a month" },
      { "id": "github", "done": true, "required": false, "detail": "octocat" }
    ],
    "can_contribute": true,
    "github_login": "octocat",
    "agent_credential": "group"
  }
}
```

- `paired` - a bridge token is live: not revoked, and its admin still an enabled
  admin. `paired_at` and `paired_by` (`{id, username}`, `null` once that account is
  gone) only while it is.
- `pairing` - `{ "expires_at": "…" }` while a pairing code made in the console is
  waiting to be exchanged, else `null`. A code can wait while a Bridge is paired
  (pairing another one).
- `online` - the last heartbeat is under two minutes old (the same rule as the
  capability). `heartbeat_at`, `version`, `kinds`, `features`, `workers` and
  `ui_url` are the last heartbeat's, present only while paired and after the first
  heartbeat (`kinds`, `features`, `workers` are `[]` before; the others absent).
  `features` are worked out as on [`GET /server`](#get-apiv1server-the-bridge-capability-and-block),
  `contribute` included.
- `libraries` - every server library (`[]` with none), each with `mapping`: the
  Bridge's last check of it (the fields of the
  [heartbeat's](#put-apiv1bridgestatus) `libraries`), or `null` when it reported
  none for that library (or none at all yet).
- `workers` - the transcription workers the Bridge reports (`name`, `version`,
  `platform`, `last_seen`); always `[]` today.
- `ui_url` - the Bridge's own page on the local network, which the console links to
  (an absolute `http(s)` URL, checked when the heartbeat arrives).
- `estimates` - the last heartbeat's [costing figures](#put-apiv1bridgestatus),
  omitted when it sent none (or they were dropped as out of bounds). The console's
  agent, Paid by, This month and Estimates from rows read them.
- `setup` - the last heartbeat's [setup checklist](#put-apiv1bridgestatus)
  as the server kept it (`items` in the Bridge's order, each `id`, `done`,
  `required`, `detail` when there is one, `library_ids` for the libraries
  still to fix and `needs_worker` while the step waits for an ASR worker;
  `can_contribute`; `github_login`, the GitHub account signed in on
  the Bridge's Accounts tab, absent while it files with a token from its
  environment or `gh`; admins only: `GET /server` never carries it).
  `github_state`, absent while the sign-in can be used, says why it can't:
  `unrefreshed` (GitHub couldn't refresh it, the Bridge is still signed in and
  keeps trying) or `refused` (sign in again). `agent_credential`, absent with no
  hand-off in play, says how the Bridge hands its agent credential to the agent
  container: `group` (readable by the Bridge's group alone), `world` (readable by
  every user on the staging volume until the agent takes it), `group_required`
  (the Bridge's `agent.require_group` can't be met, so the agent waits) or
  `failed` (the Bridge couldn't hand it over). An older Bridge sends neither, and
  the console words only the values it knows. Omitted when
  the Bridge sent none (an older Bridge, or a server it hasn't been told accepts it
  yet) or the block didn't decode. The console's Setup card reads it (see
  [the checklist](../../bridge/pairing-and-jobs.md#the-setup-checklist)).

### `POST /api/v1/admin/bridge/pair`

*Admin, a session only.* Makes a pairing code for a Bridge to exchange at
[`POST /bridge/pair`](#post-apiv1bridgepair). Response `201`:

```json
{
  "code": "7KQ2-M9XD-4TPA-W3HN",
  "expires_at": "2026-10-15T12:46:07Z",
  "server_url": "https://audiosilo.example.com"
}
```

The code is shown once (the server keeps only its hash) and lasts **15 minutes**.
It is case-insensitive and its hyphens are optional, like an invite code. Making a
code replaces one still waiting; a Bridge already paired keeps working until a new
one exchanges the code. `server_url` is the address to give the Bridge: the
server's [home address](#home-and-away-addresses) when it has one (its address on
the local network, plain `http` for a server with a self-signed certificate, which
a Bridge can't verify). Without a home address it uses `public_url` if set.
Otherwise the server uses the direct base at the request's `Host`, ignoring the
proxy's HTTPS report: for a TLS-off server behind a proxy that passes the public
`Host`, that is `http://books.example.com`. A Bridge beside the server usually
reaches it directly instead (such as `http://audiosilo:8080`), an address it is
given on its own side. The audit event is `bridge.code`.

| Status | Meaning |
|---|---|
| `201` | `{ code, expires_at, server_url }` |
| `401` | no valid session |
| `403` | not an admin, or `not available when authenticating with an API key` |

### `DELETE /api/v1/admin/bridge`

*Admin.* Unpairs the Bridge: revokes every bridge token and forgets the Bridge's
status and any code waiting. The Bridge's next call gets `401`. Its jobs stay: a
queued job waits for the next Bridge, and a job it was running is queued again when
its lease runs out (see [Leases](#leases-attempts-and-cancelling)). `204 No Content`.
Audited as `bridge.unpair`.

### The job object

Every job route, the console's and the Bridge's, answers jobs in one shape:

```json
{
  "id": 12,
  "kind": "bridge.verify",
  "library_id": 1,
  "path": null,
  "params": {},
  "state": "done",
  "progress": { "step": "writable", "message": "Checking the book's folder can be written", "message_code": "checking_writable" },
  "result": {
    "library_id": 1, "mount_path": "/audiobooks", "path": "Andy Weir/Project Hail Mary",
    "files": [
      { "path": "Andy Weir/Project Hail Mary/Project Hail Mary.m4b",
        "size": 912345678, "expected_size": 912345678, "ok": true }
    ],
    "writable": true, "elapsed_ms": 412
  },
  "error": "",
  "requested_by": { "id": 1, "username": "admin" },
  "priority": 0,
  "attempts": 1,
  "lease_until": null,
  "cancel_requested": false,
  "created_at": "2026-10-15T12:41:02Z",
  "updated_at": "2026-10-15T12:41:03Z",
  "claimed_at": "2026-10-15T12:41:02Z",
  "finished_at": "2026-10-15T12:41:03Z"
}
```

- `library_id` and `path` - what the job is about, path-keyed like every durable
  record: a book's indexed path, `null` for a job about a whole library (or about
  no library). A job follows its book when the scanner sees it move, and goes with
  its library.
- `params` - the kind's parameters as the server normalised them:
  - `bridge.verify` stores a `hold_seconds` of 0 as `{}`;
  - `sidecars.generate` stores every field with its default;
  - `sidecars.describe`, `chapters.detect` and `readalong.align` store `{}`;
  - `sidecars.contribute` stores its `dimensions` in order;
  - `meta.correct` stores the checked changes with the server's `source`;
  - `audible.sync` stores only `{account}`, and a claim answers it with the
    account's titles (see [The `audible.sync` job](#the-audiblesync-job)).

  `null` when the stored params are damaged (not JSON). The job then also has
  `params_unreadable: true`, a field present only when it is true. The Bridge
  never gets such a job: its first claim ends it as `failed` and hands out the
  job behind it (see [`GET /bridge/jobs/next`](#get-apiv1bridgejobsnext)).
  When a request queues the same job again with good params, a queued job of a
  kind that promotes takes them and loses the flag.
- `progress` and `result` - JSON objects the Bridge reported, `{}` until it does.
  The server stores them as they are, and answers `null` for one that is damaged.
  [Job progress](../../bridge/pairing-and-jobs.md#job-progress) has the fields
  every progress shares. Their shapes are documented per kind:
  - `sidecars.generate`'s in [Characters and recaps](../../bridge/generating.md#progress);
  - `sidecars.describe`'s in
    [A description on its own](../../bridge/generating.md#a-description-on-its-own-sidecarsdescribe);
  - `chapters.detect`'s in [Chapterless books](../../bridge/chapters.md#goal-chapters-and-the-chaptersdetect-job);
  - `readalong.align`'s in [Read-along](../../bridge/readalong.md#at-done-the-50-refusal-and-the-write);
  - `sidecars.contribute`'s and `meta.correct`'s results in
    [Contributions](../../bridge/contributions.md). Their progress is a
    `{step, message, done, total}` with the steps `sharing` and `done`, or
    `checking`, `filing` and `done`.
- `error` gives the failure, park or cancellation reason when present.
- On the console's job reads (the job list, the single-job read, the cancel
  answer and the jobs Health shows beside its books), `error_code:
  "server_cancelled"` identifies a job the server cancelled or asked to stop for
  one of its own reasons. The reason is
  in `error`. This also identifies older failed rows that kept a server stop
  request and its reason. The Bridge's `PATCH /bridge/jobs/{id}` response omits
  this field.
- `state` - `queued`, `claimed`, `running`, `done`, `failed`, `needs_attention` or
  `cancelled` (see [Job states](#job-states)).
- `requested_by` - the admin who queued it, `null` once that account is deleted.
- `attempts` - how many times it has been claimed; `lease_until` - when the current
  claim's lease runs out (`null` when no claim holds it); `cancel_requested` - an
  admin, or the server for a reason of its own (written as the job's `error`, such
  as "its module was turned off"), asked the Bridge to stop it.
- Times are RFC 3339 UTC, whole seconds.

#### Job states

| State | Meaning |
|---|---|
| `queued` | waiting for the Bridge |
| `claimed` | the Bridge took it (leased) and hasn't reported it running yet |
| `running` | the Bridge reported it running (leased) |
| `needs_attention` | the Bridge parked it: it still holds it, with no lease |
| `done` · `failed` · `cancelled` | ended (`finished_at` set) |

A kind, a library and a path have at most **one open job** (queued, claimed,
running or needs attention) at a time: queuing the same again returns that job.

#### Leases, attempts and cancelling

A claim leases the job for **2 minutes**, and every report from the Bridge renews
the lease (the Bridge reports at least every 30 seconds while it works, every
10 seconds after a report that didn't get through). A lease
that runs out puts the job back in the queue, dropping the dead attempt's
`progress`, `result` and `error`, unless it was the **third** attempt (the job
fails, `error` "the Bridge stopped reporting on every attempt") or an admin had
asked to cancel it (it is cancelled); those two keep what was reported. A claim
waiting for a job is woken when a lease runs out, so a requeued job is picked up at
once. Leases are checked whenever a job
is claimed, reported on, cancelled or read, so a Bridge that died mid-job leaves
the job queued again (or ended) by the time anyone looks.

Cancelling a queued or parked job ends it at once. Cancelling a claimed or running
one sets `cancel_requested`, which the Bridge reads in the answer to its next
report and stops; if it never reports again, the job is cancelled when the lease
runs out.

### `GET /api/v1/admin/bridge/jobs`

*Admin.* Jobs, newest first.

| Param | Meaning |
|---|---|
| `library_id` | only this library's jobs (a positive integer, else `400 invalid library_id`) |
| `path` | only jobs about this book path (over 4096 bytes: `400 path is too long`) |
| `state` | only jobs in this state |
| `kind` | only this job kind; without it `podcast.poll` is omitted (`kind=podcast.poll` explicitly includes routine checks); `podcast.fetch` and `podcast.retain` are listed by default |
| `before` | the previous page's `next_before` (a positive integer, else `400 invalid before`) |
| `limit` | page size, 1 to 200 (anything outside that: 50) |

```json
{ "jobs": [ { "id": 12, "kind": "bridge.verify", "…": "…" } ], "next_before": 12 }
```

`jobs` is `[]` when there are none. `next_before` is present only when there is
another page (the server reads one row past the page to know): pass it as
`before`.

Subscribe job params, errors and results are redacted in listings and detail
reads; a private feed URL appears only in the Bridge's claim answer. See
[Podcast jobs](../../bridge/podcasts.md#job-wire-format).

### `POST /api/v1/admin/bridge/jobs`

*Admin.* Queues a job. `podcast.subscribe`, `podcast.poll`, `podcast.fetch`,
`podcast.retain`, `audible.poll`, `audible.import`, `audible.sync` and
`librivox.fetch` are server-internal and refused here with `400` (no code): use
listener follow/check, the admin storage routes,
[Check now](#post-apiv1adminaudibleaccountsaccountpoll),
[Back up](#post-apiv1adminaudibletitlesaccountasinbackup),
[Add from LibriVox](#post-apiv1adminlibrivoxfetch) or the scheduler instead.
Book-writing kinds on a podcast library return `409 not_book_library`;
podcast kinds are only ever queued for a podcast library (follow and check answer
`409 not_podcast_library` for a books library before queuing).

```json
{ "kind": "bridge.verify", "library_id": 1, "path": "Andy Weir/Project Hail Mary", "params": { "hold_seconds": 0 } }
```

| Field | Meaning |
|---|---|
| `kind` | the job kind: one the server knows **and** the paired Bridge advertised in its last heartbeat (kinds are allow-listed twice) |
| `library_id` | the library, when the kind is about one (every kind needs it) |
| `path` | an indexed book in that library (optional or required, per kind); the job is about the book's own path; over 4096 bytes is `400 path is too long` |
| `params` | the kind's parameters, checked per kind (unknown fields refused), at most 16 KiB as sent (`meta.correct`: 128 KiB) |

The request body is at most 132 KiB (the largest params cap,
`bridge.MaxParamsBytes`, plus 4 KiB); a longer one is `400 invalid request` before
it is read whole.

The kinds:

- **`bridge.verify`** needs `library_id`, takes an optional book `path` (without
  one the Bridge checks the library's sample book, the one its mapping check uses:
  see [`GET /bridge/libraries/{id}/book`](#get-apiv1bridgelibrariesidbook)), and
  `params` `{ "hold_seconds": 0-600 }` (optional; 0 is stored as `{}`), how long
  the Bridge waits before it finishes, so a cancel or a stopped Bridge can be
  tried mid-job. What it does and reports is in
  [Pairing and jobs](../../bridge/pairing-and-jobs.md#the-proof-job-bridgeverify).
- **`sidecars.generate`** generates a book's characters and recaps and writes them
  into its `.audiosilo/` folder. See [Characters and recaps](../../bridge/generating.md).
  - It needs `library_id` **and** a book `path`, and takes `params`
    `{ "source": "auto" | "audio" | "ebook", "contribute": "local" | "issue", "work_id": "…" }`,
    all optional. They are stored as `{"source": "auto", "contribute": "local"}`
    plus a `work_id` when given (at most 200 bytes, no control characters).
  - It **writes** into the library, so it is queued only for a library the last
    heartbeat reports mapped and writable. `contribute: "issue"` is queued only
    while the Bridge can contribute (the heartbeat's `setup.can_contribute`, else
    `estimates.sidecars.can_contribute`).
  - Queuing it while a `sidecars.describe` job is open for the book cancels that
    job, since this run writes the description too. A queued or parked job is
    cancelled at once, a running one by asking the Bridge.
  - It is refused while a `chapters.detect` job is queued or working for the book
    (`detect_open`). Cancelling that job would throw its transcription away, and a
    generate job queued after it reuses that. It cancels a **parked**
    `chapters.detect` job in the same way, since this run finds the chapters
    itself.
  - It is likewise refused while a `sidecars.contribute` job is queued or working
    for the book (`contribute_open`), because it would replace what is being
    filed. It cancels a parked one, or a queued one held while the `contributions`
    module is off (no claim hands it out).
  - Its [result](../../bridge/generating.md#the-result) can carry a `warning`.
- **`sidecars.describe`** writes a book's own-words description from
  the notes the Bridge kept when it generated the book (no new speech
  recognition) into its `.audiosilo/` folder. It needs `library_id` **and** a book
  `path`, and takes `params` `{}` or none (any field is refused; stored as `{}`).
  It writes, so the same mapped-and-writable rule applies, and it is refused
  while a `sidecars.generate` job (`generate_open`) or a `chapters.detect` job
  (`detect_open`: both rewrite the book's `bridge.json`) is open for the book. See
  [A description on its own](../../bridge/generating.md#a-description-on-its-own-sidecarsdescribe).
- **`chapters.detect`** finds the chapters of a book with no chapter
  markers in its narration (speech recognition and detection only, no agent) and
  writes them into its `.audiosilo/` folder as
  [`chapters.json`](../../bridge/attachments.md#chaptersjson), which the server
  then uses as the book's chapters. It needs `library_id` **and** a book `path`,
  and takes `params` `{}` or none (any field is refused; stored as `{}`). It
  writes, so the same mapped-and-writable rule applies. It is refused while a
  `sidecars.generate` job is open for the book (`generate_open`: that run finds
  them itself), while a `sidecars.describe` job is (`describe_open`), and for a
  book whose chapter source an admin chose (`chapters_chosen`: the list would
  never be used), and from 2.7.0 for a book whose edited chapters apply
  (`chapters_edited`; a dormant edit refuses nothing). See [Chapterless books](../../bridge/chapters.md).
- **`readalong.align`** makes a book's read-along map. The Bridge reuses the
  transcript it kept for the book (else transcribes it; no agent), lines the words
  up with the book's ebook, and writes
  [`readalong.json`](../../bridge/attachments.md#readalongjson) into its
  `.audiosilo/` folder. See [Read-along](../../bridge/readalong.md).
  - It needs `library_id` **and** a book `path` in a books library, and takes
    `params` `{}` or none (any field is refused; stored as `{}`).
  - It writes, so the same mapped-and-writable rule applies.
  - It is refused for a book the index holds no real ebook for (`no_ebook`,
    checked before the queue). From 2.8.0 such a book (none, or only a narration
    EPUB) is queued instead when its library's `readalong_from_narration` is on
    and the Bridge's last heartbeat says `readalong_narration`, and the caller
    [sees narration EPUBs](../auth-and-security.md#the-narration-epub-and-old-players): the Bridge then
    writes the EPUB from the transcript beside the map
    ([from the narration](../../bridge/readalong.md#from-the-narration)).
  - From 2.8.0 a `sidecars.generate` or `chapters.detect` job that ends `done`
    queues one for its book by the same rule, for whoever asked for the first
    (none when one is open, or when the generate job read an ebook).
  - It is also refused while a `sidecars.generate`
    (`generate_open`) or `chapters.detect` (`detect_open`) job is open for the
    book, parked ones included.
  - A new `sidecars.generate` job is refused while a read-along job is queued or
    working (`readalong_open`), and cancels a parked one. A new `chapters.detect`
    job is refused while one is open.
  - Re-aligning a book with a ready map is allowed.
  - Its progress is `chapters.detect`'s shape (`stage` including
    `readalong_aligning`). A successful job returns `{library_id, path, file, coverage: {text,
    audio}, sections, spans, audio_gaps, heal_windows, transcribed, ebook_sha256,
    warning?}` ([the result](../../bridge/readalong.md#at-done-the-50-refusal-and-the-write)).
  - Below 50% body coverage the job fails and keeps any existing map. Its only
    result field is `warning` when the report has a chapter warning. Otherwise
    there is no result.
- **`sidecars.contribute`** files the characters and recaps the Bridge
  generated for the book earlier on this server and kept (its own copy, not the
  book's `.audiosilo/` files), to the community metadata
  database as intake issues ("Share with the community"). It needs `library_id`
  **and** a book `path`, and takes `params` `{ "work_id": "…", "dimensions":
  ["characters", "recaps"] }`, both optional (`dimensions` from those two, each
  once, stored in that order; absent or empty means both). With no `work_id`,
  from 2.7.0 the server fills in the book's recorded community match
  (`bridge.ContributeWork`), so the share is filed under the admin's match, not
  the Bridge's own. It **writes nothing** into the library, so it works on any
  library. It is refused while a `sidecars.generate` job is open for the book
  (`generate_open`). Result: `{library_id, path, work_id, contributed, covered}`,
  where `contributed` is `{characters?, recaps?}` (the issue URLs) and `covered`
  lists the dimensions the community already had. See [Contributions](../../bridge/contributions.md#sharing-later-sidecarscontribute).
- **`meta.correct`** files an admin's edits of the book's details to the
  community metadata database as one correction-batch issue ("Suggest
  corrections"). It writes nothing into the library. It needs `library_id` **and**
  a book `path`, and takes `params`
  `{ "work_id": "…", "recording_id": "…", "asin": "…", "isbn": "…", "region": "…",
  "changes": [{ "field": "title", "current": "…", "corrected": "…" }], "evidence":
  "…" }`, with `work_id`, `changes` and `evidence` required. The rules:
  - **Changes:** 1 to 25, each `field` once from `title`, `author`, `narrator`,
    `series`, `series_index`, `more_series`, `published`, `isbn`.
  - **Values:** each trimmed, one line, at most 500 characters, no control
    characters. `corrected` (as the community reads it, below) must be set and
    differ from `current` as sent. From 2.7.0 a corrected `published` must be a
    real date, `YYYY`, `YYYY-MM` or `YYYY-MM-DD` (the edit's own rule); the
    Bridge files it as `release_date`.
  - **`evidence`:** CRLF is read as LF, the text is trimmed, and line breaks and
    tabs are kept. At most 2000 characters, both as written and as the issue
    carries it (a line starting with `#` loses its indent and counts one more).
    Not `_No response_`, which the community reads as a blank field, and not
    reading as nothing.
  - The lengths count the text as written, not decoded.
  - `recording_id` is a community slug.
  - The params stay within this kind's 128 KiB cap (`params too large`).
  - **Characters, as the community reads them.** The server checks the values and
    the evidence with each HTML character reference ending in `;` decoded; one
    naming whitespace reads as a space. None may hold a control character, the
    evidence's line breaks and tabs aside (`… holds a control character`). None
    may hold a bidirectional embedding, override or isolate control, `&#x202E;`
    included (`… holds a bidirectional override character`; U+202A-U+202E,
    U+2066-U+2069). The joiners and marks right-to-left scripts need are allowed.
  - **Each change must be an edit made on this server:** the field's source is
    `edited` on the book and `corrected` is its value now, else `400 not_edited`.
  - The server stores the book's own spelling of each corrected value and stamps
    `source` as `audiosilo-server/<version>`, whatever was sent. A sent `source`
    must still be at most 128 bytes, with no control characters.

  Result: `{issue_url, issue_number, changes, auto: [fields], maintainer:
  [fields]}`. See [Contributions](../../bridge/contributions.md#corrections-metacorrect).

`sidecars.contribute`, `meta.correct` and a `sidecars.generate` job with
`contribute: "issue"` belong to the `contributions` [module](../../bridge/pairing-and-jobs.md#jobs-of-a-managed-module).

- While the module is off they are `404 module_off`, checked first, before the
  book. One already queued is held (the Bridge isn't given it) until the module is
  on again, though a new `sidecars.generate` job for the book cancels a held
  `sidecars.contribute` one.
- While it is on they are `409 cannot_contribute` unless the Bridge can
  contribute.

A job being cancelled (`cancel_requested`) refuses nothing (it ends without
writing). Which open kind refuses, or gives way to, which is one table:
[Kinds are allow-listed twice](../../bridge/pairing-and-jobs.md#kinds-are-allow-listed-twice).

The Bridge may be offline: the job waits for it. Response `201` with the new job,
or `200` with the open job already there for that kind, library and path (no
second job is made). If the matching job is already stopping, the server ends it as cancelled and
queues the new request (201). A new job is audited as `bridge.job`.

| Status | Meaning |
|---|---|
| `201` | the job, queued |
| `200` | the open job of that kind for that library and path |
| `400` | `invalid request` (not JSON, an unknown field, a body past the bound above); or a check of the kind, each message starting `invalid: `: `unknown kind "…"`, `library_id is required`, `this kind takes no library or path`, `this kind takes no path`, `path is required`, `params too large`, or a params error (`hold_seconds must be 0-600`, `source must be auto, audio or ebook`, `contribute must be local or issue`, a `work_id` too long or with a control character, an unknown field, a `dimensions` entry that isn't `characters` or `recaps` or is repeated, a `meta.correct` params error (the kind's checks above): no `work_id` or `evidence` (or evidence reading as nothing), a field that can't be corrected or is listed twice, a corrected value that is empty or reads the same as the current one, a change or the evidence past its bounds (counted as written), a value or the evidence holding a control character (the evidence's line breaks and tabs aside) or a bidirectional override character, written or as a character reference that reads as one, a `recording_id` that isn't a community slug, an identifier too long); `code: "not_edited"` with `field` - a `meta.correct` change of a field that isn't an edit made on this server, or whose corrected value isn't the book's value now |
| `404` | `library not found`; `code: "book_not_found"` - the path is not an indexed book; `code: "module_off"` - a job of the `contributions` module (`sidecars.contribute`, `meta.correct`, `sidecars.generate` with `contribute: "issue"`) while the module is off |
| `409` | one of the codes listed under the table |

The `409` codes, each sent as `code`:

- `kind_unavailable`: no Bridge has reported, or the paired one doesn't run that
  kind. An older Bridge may not run `sidecars.describe`, `chapters.detect`,
  `sidecars.contribute`, `meta.correct` or `readalong.align`.
- `library_not_writable`: a kind that writes, for a library the last heartbeat
  doesn't report mapped and writable.
- `cannot_contribute`: `sidecars.generate` with `contribute: "issue"`,
  `sidecars.contribute` or `meta.correct` while the Bridge can't contribute.
- `generate_open`: `sidecars.describe`, `chapters.detect`, `sidecars.contribute`
  or `readalong.align` while a `sidecars.generate` job is open for the book
  ("a generate job is still open for this book; queue this once it has finished").
- `contribute_open`: `sidecars.generate` while a `sidecars.contribute` job is
  queued or working for the book. A parked one, or a queued one held while the
  `contributions` module is off, is cancelled instead.
- `detect_open`: `sidecars.generate` while a `chapters.detect` job is queued or
  working for the book, or `sidecars.describe` or `readalong.align` while one is
  open
  ("a chapter detection job is still open for this book; queue this once it has finished").
- `describe_open`: `chapters.detect` while a `sidecars.describe` job is open for
  the book.
- `chapters_chosen`: `chapters.detect` for a book whose chapter source an admin
  chose (`files` or `community`), checked before the queue
  ("an admin chose this book's chapter source, so chapters found in the narration would never be used; set it back to automatic first").
- `chapters_edited` (from 2.7.0): `chapters.detect` for a book whose
  [edited chapters](../community-chapters.md#edited-chapters) apply, checked
  from the book's `chapters_source` before the queue: a found list would sit
  under the edit, never used. Health's Detect dialog passes such a book over.
- `readalong_open`: `sidecars.generate` while a `readalong.align` job is queued or
  working for the book (a parked one is cancelled instead), or `chapters.detect`
  while one is open
  ("a read-along job is still open for this book; queue this once it has finished").
- `no_ebook`: `readalong.align` for a book the index holds no real ebook for
  (none, or only a narration EPUB), checked before the queue, unless its
  library's `readalong_from_narration` is on and the Bridge says
  `readalong_narration`, and the caller sees narration EPUBs (a player before
  2.8.0 is refused)
  ("this book has no ebook to align with its narration").

`library_not_writable`, `cannot_contribute` and the open-job codes are checked
after the dedupe, so an open job of the same kind for the book is still returned
(`200`).

### `GET /api/v1/admin/bridge/jobs/{id}`

*Admin.* One job (the [job object](#the-job-object)). `400 invalid job id`; `404 job
not found`.

### `POST /api/v1/admin/bridge/jobs/{id}/cancel`

*Admin.* Cancels a job: at once when it is queued or parked, else by asking the
Bridge (`cancel_requested`; see [Leases](#leases-attempts-and-cancelling)). Answers
`200` with the job as it is now. Audited as `bridge.cancel`.

| Status | Meaning |
|---|---|
| `200` | the job (`cancelled`, or still running with `cancel_requested: true`) |
| `400` | `invalid job id` |
| `404` | `job not found` |
| `409` | `code: "finished"` - the job already ended |

### `GET /api/v1/admin/bridge/estimate`

*Admin* (an API key works). What queueing `sidecars.generate` for a book would
take: the confirmation dialogs (the console's and the player's) read it, and the
console's book card and series batch read its brief form (the card's
**Write a description** reads its `can_describe` and `has.*.description` too).
How each figure is worked out is in
[Characters and recaps](../../bridge/generating.md#the-estimate).

| Param | Meaning |
|---|---|
| `library_id`, `path` | the book (required; an indexed book's path; over 4096 bytes is `400 path is too long`) |
| `kind` | `sidecars.generate` (the default) or `readalong.align` (its own answer, below) |
| `brief` | `1`: no look into the book's folder for an ebook (`source` is `audio`, no `ebook`) and no scan of the series (`earlier` is `[]`, no `series`): the cheap answer for a label or a batch |

```json
{
  "kind": "sidecars.generate",
  "library_id": 1,
  "path": "Brandon Sanderson/The Stormlight Archive/Words of Radiance",
  "source": "audio",
  "asr_hours": 12.06,
  "agent_cost_usd": 77.16,
  "subscription": true,
  "agent_ready": true,
  "can_contribute": false,
  "figures": true,
  "duration_seconds": 173621,
  "writable": true,
  "can_describe": true,
  "can_carryover": true,
  "has": {
    "community": { "characters": false, "recaps": false, "description": false },
    "local": { "characters": false, "recaps": false, "description": false },
    "files": { "characters": false, "recaps": false, "description": false }
  },
  "readalong_follows": false,
  "earlier": [
    { "library_id": 1, "path": "Brandon Sanderson/The Stormlight Archive/The Way of Kings",
      "title": "The Way of Kings", "series_index": "1", "asr_hours": 11.43, "agent_cost_usd": 73.15 }
  ],
  "series": {
    "name": "The Stormlight Archive",
    "more_before": false,
    "more_after": false,
    "books": [
      { "library_id": 1, "path": "Brandon Sanderson/The Stormlight Archive/The Way of Kings",
        "title": "The Way of Kings", "series_index": "1", "asr_hours": 11.43, "agent_cost_usd": 73.15,
        "state": "missing", "description": false },
      { "library_id": 1, "path": "Brandon Sanderson/The Stormlight Archive/Words of Radiance",
        "title": "Words of Radiance", "series_index": "2", "asr_hours": 12.06, "agent_cost_usd": 77.16,
        "current": true, "state": "missing", "description": false },
      { "library_id": 1, "path": "Brandon Sanderson/The Stormlight Archive/Oathbringer",
        "title": "Oathbringer", "series_index": "3", "asr_hours": 13.2, "agent_cost_usd": 84.48,
        "state": "queued", "job_id": 41 }
    ]
  }
}
```

| Field | Meaning |
|---|---|
| `source` | `ebook` when the book has an ebook the Bridge would read (exactly one regular, non-hidden `.epub` directly in a folder book's folder; `<stem>.epub` beside a single-file book), else `audio` |
| `ebook` | that `.epub`, library-relative; omitted for audio |
| `duration_seconds` | the book's length (`0` when unknown) |
| `asr_hours` | expected transcription wall time: `duration_seconds / 3600 * asr_seconds_per_audio_hour / 3600`, rounded to hundredths; `0` for an ebook, without figures, or for audio of unknown length |
| `agent_cost_usd` | expected agent spend, rounded to cents: the length times `agent_usd_per_audio_hour`, or `agent_usd_per_ebook`; `null` when the Bridge has no history for that source yet (or sent no figures): no estimate, never a free run |
| `subscription`, `agent_ready`, `can_contribute` | the Bridge's: its agent credential is a subscription (the cost is notional), the agent container is ready, and it can offer results to the community (`contribute: "issue"`; the heartbeat's `setup.can_contribute`, else its estimates'). `can_contribute` is `false` while the `contributions` module is off |
| `figures` | the last heartbeat carried estimates. Without them every field above but `can_contribute` is a default, so a false `agent_ready` means "not known yet" |
| `writable` | the Bridge last reported the library mapped and writable (else queueing is `409 library_not_writable`) |
| `can_describe` | the Bridge is online and runs `sidecars.describe` (an older Bridge may not). With `brief=1` too |
| `has.community` | what the book's community work carries (metadata on and the book matched; `false` otherwise): `characters`, `recaps` (a recap list: a whole-book summary alone doesn't count, since generated recaps still fill the list beside it) and `description`, which is its `community_description` **or** its core `description` (the player shows either before a generated one, so a generated description would never be read) |
| `has.community_unknown` | `true` when the community couldn't be asked right now, so `has.community` is no answer (never read it as "none"); omitted otherwise |
| `has.local` | what the book's indexed [`.audiosilo/` files](../../bridge/attachments.md) carry: `characters`, `recaps` and `description`. Every file the book has counts, one the community's own part masks on `/meta` included; `recaps` only with a recap list, never a `recaps.json` holding a whole-book summary alone. A part is generated here **and shown** when `has.local` has it and `has.community` doesn't, the rule the player reads from `/meta` as `work.generated` naming the part while the work carries its list (`work.generated.recaps` alone can mean a generated summary; see [who sees the action](../../bridge/generating.md#who-sees-the-action)) |
| `has.files` | from 2.8.0: every generated file the book has, by its attachments signature. Unlike `has.local`, a `recaps.json` holding only a whole-book summary counts as `recaps`, so a dialog can warn that a run rewrites it. With `brief=1` too |
| `can_carryover` | from 2.8.0: the Bridge's `features` hold `carryover_community`, so a run builds on an earlier book whose recaps are only the community's. With `brief=1` too |
| `series` | from 2.8.0: the book's numbered series around it, below. `null` for a book in no numbered series; absent with `brief=1` |
| `earlier` | the `missing` books of `series` that start below this book's place: the nearest 10, in reading order, each with its own `asr_hours` and `agent_cost_usd` (costed from its audio). `[]` for none, and with `brief=1`. Kept for players before 2.8.0, which queue it before the book |
| `readalong_follows` | from 2.8.0: a generate job ending `done` would queue a `readalong.align` from the narration for the book (no real ebook, the library's switch on, a Bridge with `readalong_narration`). `false` when the answer names an `ebook`, also one no scan has recorded yet. With `brief=1` there is no such look, so it goes by the index. Always `false` for a caller that [doesn't see narration EPUBs](../auth-and-security.md#the-narration-epub-and-old-players), such as a player before 2.8.0 |
| `open_job` | the book's open `sidecars.generate` [job](#the-job-object), else the open job of another kind that refuses a generate job now, whose `kind` says so: a queued or working `chapters.detect`, `sidecars.contribute` (not a queued one held while the `contributions` module is off) or `readalong.align` job. Omitted when there is neither |

| Status | Meaning |
|---|---|
| `200` | the estimate |
| `400` | `library_id and path are required`; `no estimate for that kind` |
| `401` / `403` | no admin credential |
| `404` | `library not found`; `code: "book_not_found"` - no indexed book at that path |
| `409` | `code: "kind_unavailable"` - no Bridge has reported, or it doesn't offer the kind |

`series` is the book's first numbered series (its main series when that has a
position, else the first of its others that does, any spelling of it) in the
book's library: the nearest 30 numbered books before the book and the nearest 30
after it, the book itself among them, in reading order (position, a range's
end, then path).

| Field | Meaning |
|---|---|
| `name` | the series as the book spells it |
| `more_before`, `more_after` | the series holds more books beyond that end of the list |
| `books[]` | `library_id`, `path`, `title`, `series_index` (a range as `1-3`), `asr_hours` and `agent_cost_usd` as in `earlier`, and the fields below |
| `books[].current` | `true` for the book asked about; omitted otherwise |
| `books[].state` | `queued` (its `sidecars.generate` job is queued or claimed), `generating` (running), `waiting` (parked); else `done` (a generated recap list or community recaps); else `busy` (an open job of another kind refuses a generate job now, as `open_job`); else `unknown` (the community couldn't be asked); else `missing`. A job being cancelled counts as none. A client never queues a state it doesn't know, and reads it as `unknown` |
| `books[].recaps_from` | for `done`: `generated` or `community` |
| `books[].job_id` | the open generate job's id, for `queued`, `generating` and `waiting` |
| `books[].description` | whether the book has a description, generated or the community's; omitted when that isn't known |

With `kind=readalong.align` the answer is the read-along confirmation's:

```json
{
  "kind": "readalong.align",
  "asr_hours": 2.98,
  "figures": true,
  "writable": true,
  "ebook": { "path": "Jack London/The Call of the Wild/The Call of the Wild.epub", "size": 412345 },
  "readalong": { "state": "ready", "coverage": 0.996, "generated_at": "2026-11-02T10:11:12Z" },
  "from_narration": false,
  "transcripts": { "held": true, "until": "2027-01-13T10:00:00Z" }
}
```

| Field | Meaning |
|---|---|
| `asr_hours` | one transcription of the book's whole audio at the Bridge's `asr_seconds_per_audio_hour`, as for generate (a loop-repair round and the heal's windows can add to it). Much less when the Bridge still has the book's transcript (a re-align takes minutes); never an agent |
| `figures`, `writable` | as above |
| `ebook` | the book's ebook (`{path, size, source?}`), `null` when it has none. With none, or only one with `source: "transcript"`, queueing is `409 no_ebook` unless `from_narration` |
| `from_narration` | from 2.8.0: the job would write the EPUB from the narration. The book has no real ebook (`ebook` is `null` or carries `source: "transcript"`), its library's switch is on and the Bridge says `readalong_narration`. Always `false` for a caller that [doesn't see narration EPUBs](../auth-and-security.md#the-narration-epub-and-old-players), such as a player before 2.8.0 |
| `transcripts` | from 2.8.0: `{held, until}`, whether the Bridge's last [transcripts report](#put-apiv1bridgetranscripts) keeps the book's transcript past now, and until when (`until` `null` when not held). `null` from a Bridge without `readalong_narration`, which never reports, for a caller that [doesn't see narration EPUBs](../auth-and-security.md#the-narration-epub-and-old-players), and when the report can't be read. A hint only: the job's own check at its start decides |
| `readalong` | the book's map now, as [`Book.readalong`](#get-apiv1librariesiditem); `null` for none |
| `open_job` | the book's open `readalong.align` job, else the open `sidecars.generate` or `chapters.detect` job it would wait for; omitted when there is none |

### `POST /api/v1/bridge/pair`

*Public, rate limited.* The Bridge trades a pairing code from
[`POST /admin/bridge/pair`](#post-apiv1adminbridgepair) for its token.

```json
{ "code": "7KQ2-M9XD-4TPA-W3HN" }
```

Response `201`:

```json
{ "token": "b8Hq…", "server_id": "kx8Qz1c7m2Vw0aB3dEfGh", "server_name": "AudioSilo" }
```

In one transaction the server checks the code (its hash, its expiry, and that the
admin who made it is still an enabled admin), uses it up, revokes every earlier
bridge token and clears the last Bridge's status: **one Bridge per server**, and a
new one starts from nothing. The token belongs to that admin and is shown once.
Failures count against the same per-address limit as
[`POST /auth/redeem`](#post-apiv1authredeem) (10 failed attempts in 15 minutes); a
success resets it. Audited as `bridge.paired`, by the server itself since no admin
made the request (with no details: the audit log keeps no addresses).

| Status | Meaning |
|---|---|
| `201` | `{ token, server_id, server_name }` |
| `400` | `code is required` |
| `401` | `invalid or expired pairing code` (wrong, used or expired, or its admin is no longer an enabled admin) |
| `429` | `too many attempts, try again later`, with `Retry-After` (seconds until the lockout ends) |

A server without the Bridge routes answers `404` (or `405`); the Bridge reads that
as "this server is too old for a Bridge".

### `PUT /api/v1/bridge/status`

*Bridge token.* The heartbeat, every 30 seconds: what the Bridge is and what it
found. The server keeps the last one only (one row, never a history).

The body limit is 2 MiB. A body over the limit returns 400 `too_large`. The server retains up to
4,096 library IDs and 4,096 mappings and filters them to the server’s own libraries.

```json
{
  "version": "0.1.0",
  "kinds": ["bridge.verify"],
  "libraries": [
    { "library_id": 1, "mount_path": "/audiobooks", "mapped": true, "writable": true,
      "checked_path": "Andy Weir/Project Hail Mary", "error": "" }
  ],
  "workers": [],
  "ui_url": "http://192.168.1.10:8091",
  "estimates": {
    "sidecars": {
      "asr_seconds_per_audio_hour": 900,
      "agent_usd_per_audio_hour": 1.6,
      "agent_usd_per_ebook": null,
      "samples": 3,
      "agent_backend": "claude",
      "agent_ready": true,
      "subscription": true,
      "can_contribute": false,
      "monthly_budget_usd": 100,
      "month_spent_usd": 12.3
    }
  }
}
```

| Field | Meaning |
|---|---|
| `version` | the Bridge's version (at most 128 bytes) |
| `kinds` | the job kinds it runs, each `family.name` in lower case, listed once (at most 64) |
| `libraries` | its last check of each library it has checked (up to 4,096 kept, each `library_id` once and above 0): `mount_path` where it looked, `mapped` (a known book's files were there with the server's sizes), `writable` (a probe file could be written and removed there), `checked_path` (the book it compared), `error` (why it isn't mapped or writable, `""` when it is); the three texts at most 1 KiB each |
| `workers` | the transcription workers connected to it (at most 64; `name`, `version`, `platform`, `last_seen`, at most 128 bytes each; `[]` today) |
| `ui_url` | its own page on the local network: an absolute `http(s)` URL without credentials, or `""` |
| `setup` | optional, sent only after a reply listed it in `accepts`: the Bridge's setup checklist, `{ items: [{ id, done, required, detail?, library_ids?, needs_worker? }], can_contribute, github_login?, github_state?, agent_credential? }`. `needs_worker: true` says the step waits for an ASR worker. `github_state` and `agent_credential` are below the admin's [`GET /admin/bridge`](#get-apiv1adminbridge). Read leniently like `estimates` (an unknown key ignored, a block that doesn't decode dropped, never refused) and bounded: the first 16 items kept (the rest left out); an item whose `id` doesn't match `^[a-z][a-z0-9_]{0,31}$`, or repeats one, is left out (an unknown id is kept); `detail` cleaned to 256 bytes; in `library_ids` a zero, negative or repeated id left out (at most 4,096 kept); a `github_login` that isn't GitHub's shape dropped; a `github_state` or `agent_credential` that doesn't match the item id pattern dropped (a value the server doesn't know is kept). Its `can_contribute` wins over the estimates'. The ids a Bridge sends, their order and meaning: [The setup checklist](../../bridge/pairing-and-jobs.md#the-setup-checklist) |
| `readalong_narration` | optional boolean, sent only after a reply listed it in `accepts` (from 2.8.0): the Bridge's `readalong.align` can write an EPUB from the narration of a book with no ebook. The server reads it only while the Bridge also runs `readalong.align`, and adds the `readalong_narration` feature |
| `flags` | optional list of strings, sent only after a reply listed `flags` in `accepts` (from 2.8.0): the Bridge's optional abilities that need no block of their own. Read leniently (a list that doesn't decode is no flags, never a `400`; only the strings in it are read) and only the flags this server knows are kept (today `carryover_community`, a [feature](#get-apiv1server) while the Bridge runs `sidecars.generate`) |
| `internet_reachable` | optional boolean, sent only after a reply listed it in `accepts`: the Bridge's own outbound connectivity. `false` only after a failed public dial or DNS lookup and a failed bare TCP check of its metadata host and `archive.org:443`; `true` after any public connection; absent while it has no evidence. A non-boolean is a `400`. How the Bridge decides: [Internet reachability](../../bridge/pairing-and-jobs.md#internet-reachability). What the server does with `false` (scheduled feed work paused, after 10 minutes one `podcast_feed_failing` with `code` `bridge_internet_offline`): [When the Bridge's internet is down](../../bridge/podcasts.md#when-the-bridges-internet-is-down) |
| `estimates` | optional: its figures for costing a job before it is queued, one block per job family. `sidecars`: `asr_seconds_per_audio_hour` (the [transcription rate for the current route](../../bridge/generating.md#the-bridges-figures)), `agent_usd_per_audio_hour` and `agent_usd_per_ebook` (agent spend from finished books, `null` before any), `samples` (the finished books the two spend figures come from), `agent_backend` (`""` when none), `agent_ready` (the agent container answers and has a credential), `subscription` (that credential is a subscription login), `can_contribute` (it can file community intake issues), `monthly_budget_usd` (`0` = no cap) and `month_spent_usd`. Read leniently: an unknown key is ignored, and a block that doesn't decode, or holds a number below 0 or past its bound, is **dropped**, never refused (`agent_backend` is cleaned like the other text) |

The structure is checked and refused when wrong: a malformed kind, a repeated
kind, a library id that is repeated or not above 0, too many kinds or workers, or a `ui_url`
that isn't an absolute `http(s)` URL (the console renders it as a link). The **free
text** (the version, each mapping's paths and error, the workers' fields) is
**cleaned instead of refused**: broken UTF-8 becomes U+FFFD, each control character
a space, and the text is cut to its limit. Much of it comes from the outside world
(a file's name, an OS error), and a refused heartbeat would leave the Bridge
offline. The answer lists the server's libraries, so
the Bridge can map the ones it hasn't checked yet, and `accepts`, the
optional protocol features this server accepts:

```json
{
  "server_time": "2026-10-15T12:40:37Z",
  "libraries": [ { "id": 1, "name": "Audiobooks", "root": "/audiobooks", "kind": "books" } ],
  "accepts": ["setup", "claim_min_priority", "internet_reachable", "readalong_narration", "flags"]
}
```

Every library in the reply includes `kind: "books"|"podcasts"`; the Bridge
treats a missing kind from an older server as books. Podcast support adds
`podcast.subscribe`, `podcast.poll`, `podcast.fetch` and `podcast.retain` to the existing `kinds` list without a
new heartbeat request field.
`claim_min_priority` negotiates a claim query option, not a heartbeat block.

The heartbeat itself is decoded strictly (an unknown field is a `400`), so a
Bridge sends an optional field only after a reply listed it (an older server
answers no `accepts`). On a `400` that isn't `too_large`, it sends the beat
again leaving out each optional field alone, in order, then all of them.
See [Optional blocks](../../bridge/pairing-and-jobs.md#optional-blocks-accepts).

| Status | Meaning |
|---|---|
| `200` | `{ server_time, libraries, accepts }` |
| `400` | `invalid request` (not JSON, an unknown field, a value of the wrong type), `code: "too_large"` (a body or a list past its bound), or a structure the checks refuse (`invalid: kind "…"`, `invalid: library 0`, `invalid: ui_url must be an http(s) URL`, …). A server before 2.7.0 answers `invalid status` for a body that doesn't decode or is too large, and `invalid: too many libraries` (or kinds, or workers) for a list past its bound, with no `code` |
| `401` | no bridge token or a refused one, including one a pairing or an unpair revoked after the request arrived |
| `503` | the token couldn't be checked, or (from 2.5.1) the heartbeat couldn't be saved (`could not save the status`; a `500` before): the Bridge retries |

### `GET /api/v1/bridge/jobs/next`

*Bridge token.* Claims the next job: a long poll.

| Param | Meaning |
|---|---|
| `wait` | seconds to wait for a job when none is queued, 0 to 25 (more is 25; default 0) |
| `kind` | repeatable: only these kinds (the ones the Bridge has a free lane for) |
| `min_priority` | optional single signed base-10 int32 floor; only send after heartbeat `accepts` lists `claim_min_priority`. Invalid/empty/repeated/out-of-range is `400 invalid_request`; omitted means no floor |

A Bridge claiming with `share_off=1` can take a queued generate-and-share job while Contributions
is off. The claim or subsequent report response includes `share_off: true` while the switch is
off. The Bridge keeps the generated files local. A claim without the parameter leaves that job
queued.

The server picks from the kinds the last heartbeat named **and** the server knows,
narrowed to the `kind` values when there are any. It hands out the highest
priority, then oldest, queued job of those kinds, leased for 2 minutes and with
`attempts` one higher, and answers `200` with the [job](#the-job-object).

- With no job it waits up to `wait`, then answers `204`. A job queued meanwhile, or
  one put back by a lapsed lease, wakes it.
- When no kind is left after the narrowing, it answers `204` at once.
- When the server is stopping, it ends the wait with `204`.

A queued job whose stored params the server can't read (a damaged row) is never
handed out. Its first claim ends it as `failed` with the error "The server could
not read this job's options.", logs one warning with its kind, and goes on to the
job behind it in the same claim. A `podcast.subscribe` ends with "The server could
not read which feed this subscription is for." and an `audible.sync` with "The
server could not read which Audible account this sync is for."

The token is checked again with every claim, so a Bridge that a pairing or an unpair
replaced during its long poll gets `401`, never a job. A claim with nothing to
do (no job to hand out, no lease run out, no private follow request whose feed
URL the server lost) writes nothing on the server.

The priority floor is applied in the claim transaction before lease/attempt
mutation, alongside kinds, module and token checks. The reserved Bridge
dispatcher requests `kind=podcast.fetch&min_priority=100&wait=25`; ordinary
claims omit the floor. An undelivered untouched claim is released without
spending an attempt on write/flush failure or Bridge disconnect. A delivered
reply is retained across subsequent shutdown/deadline.

When a lane the long poll omitted gains a free slot, the Bridge keeps the poll
open and sends a second request on the same token with `wait=0`. Its `kind`
values cover only omitted lanes that now have room. For the retry schedule and
lane reservations, see
[claims and leases](../../bridge/pairing-and-jobs.md#claims-and-leases).

| Status | Meaning |
|---|---|
| `200` | the job, now `claimed` |
| `204` | no job |
| `400` | `code: "invalid_request"` for invalid `min_priority` |
| `405` | a `HEAD` request, with `Allow: GET`. The server answers it before anything runs, so it never leases a job |
| `409` | `code: "no_heartbeat"` - send a heartbeat first |
| `401` | no bridge token or a refused one (also when it was revoked during the wait) |
| `503` | the token couldn't be checked, or the request deadline expired |

### `PATCH /api/v1/bridge/jobs/{id}`

*Bridge token.* The Bridge's report on a job it holds: progress, a new state, the
result, an error. Every report renews the lease.

```json
{
  "attempt": 1,
  "state": "running",
  "progress": { "step": "stat", "message": "Comparing the files", "message_code": "comparing_files", "total": 4 }
}
```

| Field | Meaning |
|---|---|
| `attempt` | **required**: the `attempts` its claim returned. A report from an earlier claim (one whose lease ran out and was claimed again) is refused |
| `state` | optional: `running`, `done`, `failed`, `needs_attention` or `cancelled` (from `claimed`, `running` or `needs_attention`) |
| `progress` | optional: a JSON object, at most 16 KiB, stored as sent: `step`, `message`, an optional `message_code` and `message_params` ([Job progress](../../bridge/pairing-and-jobs.md#job-progress), which says where the codes are listed and describes `asr_turn_wait`), `done`, `total` and the kind's own fields. A parked job's progress names its park, `park {code, hint, retry_at?, message?}`, where `message` is the park's sentence without the `<code>: ` the job's `error` may lead with. [Progress](../../bridge/generating.md#progress) says who reads it. An older Bridge sends no park `message` |
| `result` | optional: a JSON object, at most 64 KiB |
| `error` | optional: text, cleaned rather than refused (control characters become spaces, line breaks are kept, cut at 2 KiB) |

A field left out keeps its value. A `claimed` or `running` job's lease is renewed;
`needs_attention` drops the lease (the Bridge still holds the job); `done`,
`failed` and `cancelled` end it. The answer is the job as stored: its
`cancel_requested` asks the Bridge to stop.

| Status | Meaning |
|---|---|
| `200` | the job |
| `400` | `invalid job id`; `invalid update` (not JSON, over 128 KiB, an unknown field); or a check, each message starting `invalid: `: `progress must be a JSON object` (or `result`), `progress too large` (or `result`), or a state it can't report (`state "queued" from "running"`) |
| `409` | `code: "not_held"` - this claim no longer holds the job: it ended, was cancelled, its lease ran out and it was queued or claimed again, or it no longer exists (gone with its library). The Bridge drops it. The body adds `reason: "cancelled"` when the job ended cancelled and no claim later than this one took it (`bridge.ErrCancelledWhileHeld`): an admin's cancel of a parked job, the server's own cancels, a move of its book onto another open job, a lease that ran out after a cancel was asked, or a cancel while it was queued again after this claim's lease lapsed. The Bridge then records the job cancelled, not lost. A report with `attempt` 0, which no claim returned, gets the plain answer. An older Bridge ignores `reason`. This route never answers `finished` (only the console's cancel does) |

### `GET /api/v1/bridge/libraries/{id}/marker`

*Bridge token.* The Bridge uses this route to confirm the mapping marker for
a books library with no sample book, or for any podcast library.
Response `200 {"nonce":"<32 lowercase hex>"}`
requires `<root>/.audiosilo/library.json` to be a regular file no larger than
4 KiB, with version `1`, matching `library_id`, and a valid nonce; the marker
folder cannot be a symlink. The server reads only and never creates it.
Missing/invalid marker is `404 no_marker`, missing library `404 library_not_found`.
See [Library mappings](../../bridge/mappings.md#podcast-libraries-the-marker).

### Bridge podcast retention

*Paired Bridge bearer token only.* Session/API/cast tokens and query tokens
are refused, including an admin's token. These are core reads and return
`Cache-Control: no-store`; they expose no per-user listening data.

`GET /api/v1/bridge/libraries/{id}/podcasts/retention?path=<show>&show_id=<id>`
returns `200 {retention:Policy}`. A missing/invalid `path` or `show_id` is
`400 invalid_request`, missing library `404 library_not_found`, books library
`409 not_podcast_library`, missing show `404 show_not_found`, and a different
current show id `409 identity_changed`.

`POST /api/v1/bridge/libraries/{id}/podcasts/retention/check` is a read-only
check with strict JSON, capped at 4 KiB:

```json
{"show_id":"a1b2c3d4e5f60718","path":"Fixture Show/2026-10-19-1cc306d831.mp3","generation":2,"sha256":"7be5836ba147da1215098df9f7a34f33b157d07fd92dd801928c9caef17e6d2b","bytes":16493}
```

Generation must be positive, SHA-256 64 lowercase hex and bytes a positive
int64. The indexed present generation/hash/size and show id must match.
Missing episode is `404 episode_not_found`, mismatch `409 identity_changed`;
bad input is `400 invalid_request`, books library `409 not_podcast_library`,
missing library `404 library_not_found`. Success includes **all** these keys:

```json
{
  "library_id":3,"show_path":"Fixture Show","show_id":"a1b2c3d4e5f60718",
  "path":"Fixture Show/2026-10-19-1cc306d831.mp3","generation":2,
  "sha256":"7be5836ba147da1215098df9f7a34f33b157d07fd92dd801928c9caef17e6d2b","bytes":16493,
  "checked_at":"2026-10-21T08:00:00Z","policy":{"mode":"keep","keep":3,"days":7},
  "followers":2,"all_finished":true,"all_finished_at":"2026-10-12T08:00:00Z",
  "starred":false,"queued":false,"active_stream":false,"fetch_open":false,
  "outside_keep_window":true,"delete_after":"2026-10-28T08:00:00Z","eligible":false
}
```

`all_finished_at` and `delete_after` are RFC 3339 strings or `null`; other
flags are booleans, followers an integer. The server combines one consistent
DB snapshot with live stream marks; no names, user ids or positions leave it.
The Bridge requires complete valid fields and a matching local hash/size,
rechecks just before deletion and denies on error. Freshness is at most five
seconds measured from request dispatch by its own monotonic clock, independent
of the server's `checked_at`. See [aggregate rules](../../bridge/podcasts.md#retention-policy-and-deletion-authority).

### `GET /api/v1/bridge/libraries/{id}/book`

*Bridge token.* One **indexed** book's files with the size and modification time
the server sees **now**, for the Bridge's mapping check and its jobs. `?path=` names
the book. Without it the answer is the library's **sample book**, the mapping
check's: the first **whole** book (every file present on the server's disk) among
the library's first five by title, so one book deleted before a scan notices
doesn't make the whole library look unmapped; the first of them when none is
whole.

The book’s `work_id` uses its recorded match before a cached identifier lookup. The generate
estimate uses the recorded work for community coverage too. A file with no usable modification
time reports `mod_time` zero.

```json
{
  "library_id": 1,
  "path": "Andy Weir/Project Hail Mary",
  "files": [
    { "path": "Andy Weir/Project Hail Mary/Project Hail Mary.m4b", "size": 912345678, "mod_time": 1781234567, "duration": 58008.4 }
  ],
  "book": {
    "title": "Project Hail Mary", "authors": ["Andy Weir"], "narrators": ["Ray Porter"],
    "series": "", "series_index": "", "asin": "B08G9PRS1K", "isbn": "",
    "duration": 58008.4, "work_id": "project-hail-mary",
    "ebook": { "path": "Andy Weir/Project Hail Mary/Project Hail Mary.epub", "size": 1048576 },
    "readalong_from_narration": false,
    "chapters": [ { "title": "Chapter 1", "start": 0 }, { "title": "Chapter 2", "start": 1834.52 } ]
  }
}
```

`book` is present only when a `path` was asked for (never on the sample-book
answer): what a job about the book reads. The effective values; `authors` and
`narrators` are the credits split as the server splits them (`[]` for none);
`series_index` is the position as the server formats it (`"3"`, `"1-3"`, `""`
for none); `duration` is in seconds; `work_id` is the community work the
metadata cache already knows for the book's ASIN or ISBN, `""` otherwise (the
cache only, never an upstream call; `""` while metadata is off). `ebook` is the
book's ebook as the server indexed it (the reader's file, the one a
`readalong.align` job aligns), omitted when it has none; from 2.8.0 an EPUB a
Bridge wrote from the narration carries `source: "transcript"`.
`readalong_from_narration` (from 2.8.0) is the library's switch now, always
`false` for a podcasts library. A job reads it at its start and before it saves,
so a change after queueing counts. `chapters` (from 2.8.0) are the book's
chapters as [`/item`](#get-apiv1librariesiditem) sends them, each `title` with its
`start` in whole-book seconds, `[]` for none. They become a narration EPUB's
sections. An older Bridge ignores both.

File paths are relative to the library root. A single-file book (one audio file,
indexed without separate parts) is listed as its own one file. `size` and
`mod_time` (Unix seconds) are read from the disk on the request; a file the server
can't stat keeps its indexed size and `mod_time` `0`. `duration` is the
file's indexed length in seconds (a single-file book's is the book's), from which a
read-along map's whole-book times are built; an older Bridge ignores it. Only an indexed book answers:
this never indexes a path on demand.

| Status | Meaning |
|---|---|
| `200` | `{ library_id, path, files, book? }` |
| `400` | `invalid library id`; `path is too long` (over 4096 bytes) |
| `404` | `library not found`; `code: "no_book"` - no indexed book at that path (or none in the library) |

Without a path, a podcast library always returns `404 no_book`, so an older
Bridge cannot map it through a sample episode. Use the marker route above.

### `POST /api/v1/bridge/rescan`

*Bridge token.* Reads one path again now, after the Bridge changed files there.

```json
{ "library_id": 1, "path": "Andy Weir/Project Hail Mary", "mode": "full", "from": "Andy Weir/Hail Mary" }
```

| Field | Meaning |
|---|---|
| `library_id`, `path` | required: the path to read again |
| `mode` | `full` (the default when absent) or `attachments` |
| `from` | with `full` only: the book's path **before** a move the Bridge made |

A `path` or `from` over 4096 bytes is `400 path is too long`.

- **`full`** indexes whatever is at the path, a new book included (re-reading its
  audio), and answers `200 { "path": "…" }` with the book's indexed path. With
  `from`, the server also carries the book's durable state from there exactly as
  a scan's [move detection](../scanner.md#move-detection) would (listening state,
  edits, covers, enrichment, Bridge jobs, the favourites of the folders it left),
  then drops the old row, but only when no book is at `from` on disk any more and
  the two fingerprints match; otherwise `from` is ignored (logged), never an
  error. So a rescan after a rename no longer defeats move detection. When that
  can't be known now (the look at `from`, or at the new book's fingerprint, was
  given up on or failed in a way a retry may get past), the server indexes
  nothing, carries nothing and answers `503 share_not_answering`. A retry once
  the share answers carries the state.
- **`attachments`** re-reads only the book's
  [`.audiosilo/` files](../../bridge/attachments.md), never its audio: the
  Bridge's call after writing characters, recaps, a description, chapters or a
  read-along map. The path is the book's, or a path inside it. A changed
  `chapters.json` re-resolves the book's chapters at once. It answers what is now
  indexed, with `narration_ebook` from 2.8.0 (a readable `readalong.epub`). An
  older server may omit `description`, `chapters`, `readalong` or
  `narration_ebook`:

```json
{ "path": "Andy Weir/Project Hail Mary", "attachments": { "characters": true, "recaps": true, "description": true, "chapters": false, "bridge": true, "readalong": false, "narration_ebook": false } }
```

For a podcast library, `path` names a show folder or an already indexed
episode whose show is refreshed from `feed.json`. Response is
`200 {"path":"<show>","episodes":N}`; missing/invalid feed is
`404 not_indexable`. `mode:"attachments"` and any supplied `from` are `400`.
No arbitrary audio is indexed. Podcast feed details, committed audio presence,
publication barriers and matching chapter attachments are read without probing or
hashing audio. A pending journal leaves its episode unready.

The re-read runs detached from the request for up to 10 minutes, like the
console's [rescan of one book](#post-apiv1adminlibrariesidbookrescan). A path
through a hidden (dot) folder is never indexed. The body is at most 8 KiB.

| Status | Meaning |
|---|---|
| `200` | `{ path }` (`full`), or `{ path, attachments }` (`attachments`) |
| `400` | `library_id and path are required`; `mode must be full or attachments`; `invalid from`; `from is only for a full rescan` |
| `404` | `library not found`; `code: "not_indexable"` - nothing indexable at that path (gone, not a book, in a hidden folder, outside the library, or skipped by its ignore rules), or for `attachments` no indexed book there |
| `503` | from 2.7.0: `code: "stopping"` (`Retry-After: 10`) when the server's shutdown ended the read, instead of a `500`; `code: "share_not_answering"` (`Retry-After: 30`) when another read of the book has not returned in time, when one of the read's looks at the share waited 10 seconds (`attachments` too), when the read kept the book as stored because a file did not answer, or when a move from `from` can't be checked now |

### `PUT /api/v1/bridge/transcripts`

*Bridge token*, from 2.8.0. The books whose transcripts the Bridge still keeps,
and until when, for the read-along estimate's
[`transcripts`](#get-apiv1adminbridgeestimate). The list replaces the last one
whole.

```json
{ "books": [ { "library_id": 1, "path": "Author/Book", "until": "2027-01-13T10:00:00Z" } ] }
```

Each row names a library above 0, a book's path (1 to 4096 bytes, cleaned as
`?path=` is) and an RFC 3339 `until`. `books` is required (`[]` for none) and
holds at most 20,000 rows; the body is at most 16 MiB. A row naming a library
the server doesn't have is left out. The server stores the list in
[`bridge_transcripts`](../data-model.md#bridge_transcripts), and only the
estimate reads it.

The Bridge sends it only after a heartbeat reply accepted `readalong_narration`,
and again after each job end, transcripts sweep and book move. It is a hint:
the job's own check at its start decides whether a transcript is reused.

| Status | Meaning |
|---|---|
| `204` | recorded |
| `400` | `invalid request` (not JSON, an unknown field); `code: "too_large"` (a body over 16 MiB, or over 20,000 rows); `books is required`; a bad path; `each book needs a library_id, a path and an RFC 3339 until`. Nothing is recorded |
| `401` | no bridge token, or a refused one. A session, an admin's or an API key is refused |

## Audible accounts

The code is in `api/handlers_audible.go`, `api/handlers_audible_sync.go`,
`catalog/audible.go`, `catalog/audible_import.go`, `catalog/audible_sync.go` and
`internal/audible`. The design is in [Audible](../../bridge/audible.md). The Bridge
signs in to Audible accounts and holds every credential. The server never talks to
Audible, and keeps only what the Bridge reports:

- each account's mapping (a person, a books library);
- the titles its polls found;
- what to back up: an account's policy and placement template, a title's "Not
  this book" and destination, and the backups it queued (`audible.import` jobs,
  see [Backing up a title](../../bridge/audible.md#backing-up-a-title-audibleimport));
- whether an account's listening places sync with Audible
  ([Audible position sync](#audible-position-sync)).

Two sets of routes, as for [the Bridge](#the-bridge):

- **The Bridge's**, under `/bridge`: *Bridge token*, in the `Authorization` header
  only; every other credential (a session, an API key, a cast or feed token) is
  `401`. They are **not** behind the `audible` module's toggle, so the Bridge's page
  can sign in and map accounts while the module is off.
- **The console's**, under `/admin/audible`: *Admin*, an admin's session or
  personal API key (a member's session or API key `403`; a bridge, cast or calendar
  feed token `401`, and so is any token in `?token=`). All but
  `DELETE /admin/audible/accounts/{account}` answer **`404 module_off`** while the
  `audible` [module](../modules.md) is off; the delete works either way.

An account id is the Bridge's own, `^[a-z0-9]{8,32}$`. On every route that names
one, an id that doesn't match is `404 unknown_account`.

### Audible disc destinations

When a destination names a disc folder such as `Shelf/CD 2`, or a file inside it,
the server checks its parent (`Shelf`) in the target library, since the scan
would join the disc into that book and the done fold would refuse it only after
the whole download. It checks on a title's `dest_path`
([PATCH](#patch-apiv1adminaudibletitlesaccountasin)), an account's `template`
([PATCH](#patch-apiv1adminaudibleaccountsaccount)), the Bridge's library change
([PUT](#put-apiv1bridgeaudibleaccountsaccount)) and a `book`
[folder override](#put-apiv1adminlibrariesidfolder-override). A conflict is
`400` with `code: "invalid_dest_path"`, a message in `error` and a `reason`.

| `reason` | Condition |
|---|---|
| `book_override` | The parent has a `book` override, or setting one would join a disc used by an Audible destination. This reason takes precedence when the parent is also an indexed book. |
| `indexed_book` | The parent is already indexed as a book and has no `book` override. |

The `reason` field is additive. Clients that read only `code` still receive
`invalid_dest_path`. An invalid path such as `../Book` gets that code without
a `reason` on a title edit.

For templates, the server checks a disc folder it can identify before the Bridge
substitutes title data. For example, `Shelf/CD 2/` and `Shelf/CD 2/{Title}.m4b`
both use a disc directly under `Shelf`. When the parent depends on title data,
the server checks the actual book and files in the
[finished backup](../../bridge/audible.md#on-the-server-the-done-fold).

An open backup keeps the library and placement it was queued with, whatever
later edits to the title or account say. So the folder override also counts the
open backups' placements: a backup that is queued, running or parked
(`needs_attention`) holds it until the job ends (`done`, `failed` or `cancelled`).
Cancelling a running backup only asks the Bridge to stop, so the hold lasts until
the Bridge reports.

### The account object

```json
{
  "id": "k3v9x0p2m4q8r1t5",
  "label": "Chris (US)",
  "marketplace": "us",
  "user_id": 3,
  "user": { "id": 3, "display_name": "Chris" },
  "library_id": 1,
  "library": { "id": 1, "name": "Books" },
  "paused": false,
  "policy": "manual",
  "sync": false,
  "poll_hours": 6,
  "created_at": "2026-11-02T10:00:00Z",
  "updated_at": "2026-11-02T10:00:00Z",
  "last_poll_at": "2026-11-02T10:01:12Z",
  "last_queued_at": "2026-11-02T10:00:05Z",
  "template": "",
  "policy_since": "2026-11-02T10:01:12Z",
  "last_sync_at": null,
  "refused_at": null,
  "titles": { "total": 30, "available": 22, "preorder": 4, "unavailable": 4, "gone": 0, "matched": 3 },
  "backup_estimate": { "count": 18, "bytes": 5299200000 }
}
```

| Field | Meaning |
|---|---|
| `marketplace` | the Audible store, one of the server's metadata regions (`us`, `uk`, `de`, ...) |
| `user` | the person it is mapped to (`display_name` falls back to the username) |
| `library_id`, `library` | the books library its titles are matched against; both `null` and `paused: true` once that library was deleted |
| `paused` | its library was deleted: no poll is queued and Check now is `409 account_paused` until the Bridge maps it again |
| `policy` | `all`, `series` or `manual`: what the account backs up by itself after a poll (every new title, new titles in a series the person has, only what an admin picks). The Bridge sets it when it creates the account; after that only [`PATCH /admin/audible/accounts/{account}`](#patch-apiv1adminaudibleaccountsaccount) changes it |
| `sync` | whether the account's listening places sync with Audible: the console's alone ([`PATCH`](#patch-apiv1adminaudibleaccountsaccount) `{sync}`), off for a new account, turned off when the Bridge maps the account to another person |
| `poll_hours` | how often the scheduler queues its poll (6) |
| `last_poll_at` | when the Bridge last finished a poll (its `final` titles call), `null` before the first |
| `last_queued_at` | when a poll was last queued (by the scheduler or Check now), `null` before the first |
| `template` | the account's placement template for its backups, `""` for the Bridge's placement beside the series' other books |
| `policy_since` | when its automatic policy began to act: a policy backs up only titles first seen after it. Set at the account's creation, when an automatic policy is turned on, and moved to the account's first complete poll |
| `titles` | `GET /admin/audible/accounts` only: the titles counted by state, and how many are matched to a book here (`matched` leaves out a match marked "Not this book") |
| `last_sync_at` | when its last `audible.sync` finished having read Audible's places, `null` before the first (and after a mapping to another person) |
| `refused_at` | when a sync or (from 2.7.0) a poll failed `audible_refused` (Audible refused the account's device): no sync is queued while it is set, and the console's accounts card asks for a sign-in on the Bridge instead of showing it checked. Any `PUT /bridge/audible/accounts/{account}` (a sign-in again maps the account) or a complete poll clears it. A refused sync or poll the Bridge claimed in an earlier second than that clearing (it ran before the fresh sign-in, but reported after) doesn't set it again, and nor does one claimed in the same second, which can't be ordered against the sign-in: the next job marks a refusal that stands |
| `backup_estimate` | `GET /admin/audible/accounts` only: what [Back up everything](#post-apiv1adminaudibleaccountsaccountbackup-all) would queue now, `count` titles and about `bytes` (each title's `runtime_s` x 8000, 64 kbps AAXC: approximate) |

### `GET /api/v1/bridge/users`

*Bridge token.* Who an Audible account may be mapped to: enabled adults and admins,
grown-up household members included; never a kid household member, a demo account
or a disabled account. No emails. `Cache-Control: no-store`.

```json
{ "users": [ { "id": 3, "username": "chris", "display_name": "Chris", "admin": true } ] }
```

### `PUT /api/v1/bridge/audible/accounts/{account}`

*Bridge token.* Records the Bridge's mapping of an account it signed in to,
creating it or mapping it again (a paused account resumes; its titles and poll
times stay, and so do its `policy` and `template`: the body's `policy` is a new
account's only, the console sets it after that). The body is strict JSON, at most
4 KiB:

```json
{ "label": "Chris (US)", "marketplace": "us", "user_id": 3, "library_id": 1, "policy": "manual", "sync": false }
```

`label` is cleaned and cut to 100 characters (`""` is fine: the console then names
it after the person and the store). `sync` is read and ignored. A new account is
created with sync off, and a PUT never turns it on. A PUT mapping
the account to **another person** turns its sync off, forgets its `last_sync_at`
and cancels its open `audible.sync` ("sync with Audible was turned off for the
account"). A PUT for the same person cancels no sync, a running one included:
the server can't tell a fresh sign-in from an edit of the label, and the sync's
places are the account's either way. Every PUT clears
[`refused_at`](#the-account-object).

When `library_id` changes, the server checks the saved template and title
destinations in the proposed library before saving the mapping. It checks saved
destinations only for unmatched titles and titles marked **Not this book**.
This also applies when a paused account gets a new library.

| Status | Meaning |
|---|---|
| `200` | `{ "account": Account }` (without `titles`) |
| `400` | `invalid_request` (the JSON); `invalid_policy`; `invalid_marketplace`; `not_books` - the library is a podcast library; `invalid_dest_path` with a [disc `reason`](#audible-disc-destinations) |
| `404` | `unknown_account` - an id the Bridge couldn't have made; `unknown_user` - no such user, or one an account may not be mapped to (above); `unknown_library` |

### `DELETE /api/v1/bridge/audible/accounts/{account}`

*Bridge token.* The Bridge removed the account: it goes, with its titles, and its
open poll, sync and backups are cancelled ("the Audible account was removed"). `204`, whether or not
the server knew it (the Bridge forgets locally first and may call again).

### `GET /api/v1/bridge/audible/accounts/{account}/titles`

*Bridge token, in the `Authorization` header.* Lists the titles marked **Not
this book** for this account in ascending ASIN order. A title can have a mark
even if it has no stored match. Accounts that share a library have separate lists.

| Query parameter | Meaning |
|---|---|
| `after` | Omit on the first request. For the next page, pass the previous page's `next` ASIN. The page starts after that ASIN. |
| `limit` | A positive integer. The default and the maximum are 500; a larger value reads as 500. |

For example, a request with `limit=1` returns this page when more marks follow.

```json
{
  "titles": [{ "asin": "B000000001", "rejected": true }],
  "next": "B000000001"
}
```

The last page has `"next": ""`. An account with no marks returns
`{"titles": [], "next": ""}`.

| Status | Meaning |
|---|---|
| `200` | A page of marked titles with `Cache-Control: no-store`. |
| `400` | `invalid_cursor` if a nonempty `after` is an invalid ASIN. `invalid_request` if a nonempty `limit` is not a positive integer. |
| `401` | The request lacks a valid Bridge token in the header. |
| `404` | `unknown_account` if the account ID is invalid or the server has no such account. |

The checks run in this order: an invalid account ID (`404`), then `limit`
(`400`), then an unknown account (`404`), then `after` (`400`).

### `PUT /api/v1/bridge/audible/accounts/{account}/titles`

*Bridge token.* A page of one poll's titles: up to 500 a call, strict JSON, at most
8 MiB. A poll sends all its pages under one `poll_id` (1 to 64 letters, digits,
`.`, `-`, `_`), the last with `final: true`.

```json
{
  "poll_id": "j12.1.9f3a2c7e",
  "final": false,
  "titles": [
    {
      "asin": "B0EXAMPLE1",
      "title": "The Example",
      "authors": ["A. Writer"],
      "series": [{ "name": "Examples", "position": "3" }],
      "release_date": "2026-11-20",
      "runtime_s": 36000,
      "state": "preorder",
      "reason": "Not released yet (pre-order)",
      "match": { "library_id": 1, "path": "A. Writer/The Example", "how": "fuzzy" },
      "planned": null
    },
    {
      "asin": "B0EXAMPLE2",
      "title": "The Example (Dramatized)",
      "authors": ["A. Writer"],
      "series": [],
      "release_date": "",
      "runtime_s": 30600,
      "state": "available",
      "reason": "contested",
      "match": null,
      "contested_path": "A. Writer/The Example",
      "planned": {
        "library_id": 1,
        "path": "A. Writer/The Example (Dramatized)/The Example (Dramatized).m4b",
        "file": "The Example (Dramatized).m4b",
        "kind": "standalone",
        "siblings": 0,
        "state": "joins",
        "conflict": "",
        "template": ""
      }
    }
  ]
}
```

- `titles` is required: a call without it is `400`, never "the account owns
  nothing" (an empty library sends one final call with `[]`).
- `asin` must be an ASIN (upper-cased); `state` is `available`, `preorder` or
  `unavailable` (`gone` is the server's); `release_date` is `YYYY-MM-DD` or `""`;
  `runtime_s` 0 to 1,000,000. These are refused `400 invalid_request`.
- `reason` says why an `unavailable` or `preorder` title can't be downloaded,
  or is `contested` on an `available` one with no `match`: another title claimed
  the same book.
- `contested_path` (optional, omitted when none) is the book a
  contested title tied for: a clean book path or `.`, as `match.path`. It is
  stored for the account's library (not when the title's plan names another one:
  the account was mapped elsewhere while the poll ran). An accepted match clears
  the contest.
- `planned` is `null` or where a backup of an unmatched title would go, as the
  Bridge planned it during the poll
  ([Planned destinations](../../bridge/audible.md#planned-destinations)):
  - `library_id` > 0;
  - `path` a clean relative file path within the path limit, and `file` a name with
    no `/` (both `""` only when `state` is `error`);
  - `kind` `series_existing`, `series_new` or `standalone` (`""` only for `error`);
  - `state` `new`, `joins`, `exists` or `error`;
  - `siblings` 0 to 100000;
  - `template` (the template the plan used) at most 500 bytes;
  - `series_elsewhere` (optional, omitted when empty, from 2.8.0) at most 5
    clean library-relative folders: where the series already is, under author
    folders the plan didn't join
    ([A series under another author folder](../../bridge/audible.md#a-series-under-another-author-folder));
  - `conflict` `file`, `book`, `audio` or `""`, or for `error` the reason (cleaned
    and bounded).

  Anything else is `400 invalid_request` for the whole call, except a `path` over
  the path limit, which is stored as an `error` plan. A marked title can keep a
  plan alongside its rejected match. A poll that matches the title or marks it
  `gone` drops the plan, and so does a completed backup's match.
- Free text is cleaned and bounded, never refused: `title` (500), `reason` (256),
  each author and series name (200), a position (32); authors past the first 20
  and series past the first 10 are dropped.
- `match` is `null` or names a library, the book's path as
  [`GET /bridge/libraries/{id}/books`](#get-apiv1bridgelibrariesidbooks) gives it (a
  clean relative path, or `.` for a book that is the library's root) and `how`
  (`asin` when the book's ASIN is the title's, else `fuzzy`). A match into a library
  that is missing or not a books library is stored as none. The match is
  path-keyed with no FK: a rebuild keeps it, a book's move carries it, and
  deleting the library clears it.
- Each title replaces what an earlier poll said of it, keeping `first_seen` and the
  console's and an import's columns. A backup's match (`how` `import`) stays while
  its book is indexed and the call names no other match for the title.
- On the **final** call:
  - every title of the account this `poll_id` didn't send becomes `gone`;
  - the account's `last_poll_at` is now, and on its first complete poll so is its
    `policy_since`;
  - its `refused_at` is cleared, since Audible answered the account;
  - then, while the module is on and an online Bridge runs `audible.import`, the
    server queues the backups the account's policy and pending preorder requests
    ask for. It spends at most 10 s on this. A failure is logged and the next poll
    asks again, and the call still answers `200`.

| Status | Meaning |
|---|---|
| `200` | `{ "stored": N }` |
| `400` | `invalid_request` - the JSON, no `titles`, over 500, a bad `poll_id`, or a title refused (above) |
| `404` | `unknown_account` |

### `GET /api/v1/bridge/libraries/{id}/books`

*Bridge token.* A books library's indexed books by path, a page at a time, for the
Bridge's Audible matching. `?limit=` 1 to 500 (default and cap 500; not a positive
number is `400`), `?after=` the previous page's `next`. `Cache-Control: no-store`.

```json
{
  "books": [
    {
      "path": "Andy Weir/Project Hail Mary",
      "title": "Project Hail Mary",
      "authors": ["Andy Weir"],
      "narrators": ["Ray Porter"],
      "series": [],
      "asin": "B08G9PRS1K",
      "isbn": "",
      "duration": 58008.4
    }
  ],
  "next": "QW5keSBXZWlyL1Byb2plY3QgSGFpbCBNYXJ5"
}
```

The effective values: `authors` and `narrators` split as the server splits credits
(`[]` for none), `series` every series the book is in, the main one first, each with
its position as stored (`"3"`, `"1-3"`, `""`); `duration` in seconds. `next` is
`null` on the last page.

When the main series has a name and no position, `bridgeSeries` fills it from
a code leading the last segment of the book's path, its folder or a single-file
book's file name (`metadata.FolderCodePosition`). Only this listing reads
folder codes; the scan's positions and every other route don't (see
[the Bridge's matching rules](../../bridge/audible.md#matching-rules)).

The code is one to five letters, an optional space, then a number of one to
three digits with an optional decimal part, or two such numbers joined by a
hyphen or an en dash with no spaces. It must end where a word does
(`DF15.5x` gives none). The letters must be the series' initials, all or some
in order, case aside.

| Folder or file name | Series | Position |
|---|---|---|
| `DH06 - Land of Magic` | Dragon Heart | `"6"` |
| `DF15.5 Brief Cases` | Dresden Files | `"15.5"` |
| `LAM05-06 - Omnibus` | Legend of the Arch Magus | `"5-6"`. A range stays a range, beside a pack word too. |
| `HALO 07 - Evolutions` | Halo | `""`. The letters are not the series' initials (a franchise's own numbering). |
| `LAM00`, `LAM06-05`, `LAM05-06-07` | Legend of the Arch Magus | `""`. A zero, an inverted range and a third joined number give none. |

On server version 2.7.0 or later:

- `C` is an explicit volume marker in any named series: `C02-03` in Dragon
  Heart is `"2-3"`.
- A year (1900 to 2099) or a number with one letter after the code labels it
  and is no range end: `DH06-2019` and `DH06-07x` are `"6"`.
- A single code on a name with a pack word gives none (`packWord`: omnibus,
  collection, box set, boxset, boxed set, or `Books N-M`, whole words, case
  aside). `LAM05-06a - Omnibus`, `DH01 - Books 1-3` and `C02 - Box Set` are
  `""`.
- The code written again on the range's end gives none (`repeatsCode`):
  `DH01-DH03` and `DH01 - DH03 Omnibus` are `""`.

| Status | Meaning |
|---|---|
| `200` | `{ books, next }` |
| `400` | `invalid_cursor` for a bad cursor, `invalid_request` for a bad `limit`, or `not_books` for a podcast library |
| `404` | `unknown_library` |

### `PUT /api/v1/bridge/libraries/{id}/enrichment`

*Bridge token.* Gives a book the ASIN of the Audible title the Bridge matched to it
without doubt. `?path=` names the book (as the books list gives it); the body is
`{"asin": "B0..."}`. It is stored as the book's enrichment (durable, path-keyed, as
a community match's ASIN is) and on the index row at once. Only a write moves the
content generation: the same ASIN again is a no-op `204`.

| Status | Meaning |
|---|---|
| `204` | stored, or the book had that ASIN already |
| `400` | `path is too long` (no code) - a `path` over the [length cap](index.md#path-addressed-content-path); `invalid_request` - no `path`, no valid `asin` |
| `404` | `book_not_found` - no book of a books library indexed at that path |
| `409` | `asin_set` if the book has a different ASIN, an admin has edited or cleared its ASIN, or any Audible account has marked this ASIN **Not this book** for this library and book path. The Bridge skips the write. |

### `GET /api/v1/admin/audible/accounts`

*Admin*, from 2.7.0 **not** behind the module's toggle, so Settings > Modules
can list the accounts kept while it is off, each with Remove (an older server
answers `404 module_off` then). A bridge token is refused. Every account, by label, each with its `titles` counts (see
[the account object](#the-account-object)): `200 { "accounts": [Account] }`, `[]`
for none.

### `GET /api/v1/admin/audible/titles`

*Admin, module on.* The titles, sorted by title (any case), then account and ASIN,
keyset-paged.

A title with `dest_invalid: true` has a stored destination that no longer validates. It cannot be
queued until the destination is corrected. A failed backup with `code: "exists"` can carry
`conflict` naming a file, book or audio in the destination.

| Param | Meaning |
|---|---|
| `account` | one account's titles |
| `state` | `available`, `preorder`, `unavailable` or `gone` (another value is `400`) |
| `matched` | `1` (or `true`) only titles matched to a book here (not marked "Not this book"), `0` (or `false`) only the rest |
| `q` | in the title, any author as written, or an exact ASIN (at most 200 characters) |
| `after` | the previous page's `next` |
| `limit` | 1 to 200, default 50 |

```json
{
  "titles": [
    {
      "account": "k3v9x0p2m4q8r1t5",
      "asin": "B0EXAMPLE1",
      "title": "The Example",
      "authors": ["A. Writer"],
      "series": [{ "name": "Examples", "position": "3" }],
      "release_date": "2026-11-20",
      "runtime_s": 36000,
      "state": "preorder",
      "reason": "Not released yet (pre-order)",
      "match": null,
      "rejected": false,
      "ignored": false,
      "no_sync": false,
      "dest_path": "",
      "first_seen": "2026-11-02T10:01:10Z",
      "updated_at": "2026-11-02T10:01:10Z",
      "import_job_id": null,
      "import": { "job_id": null, "state": "pending", "code": "" },
      "needs_attention": false,
      "planned": null,
      "contested": null
    }
  ],
  "next": ""
}
```

`next` is `""` on the last page. The backup fields:

| Field | Meaning |
|---|---|
| `match.how` | `asin`, `fuzzy` (a poll's) or `import` (a done backup's) |
| `rejected` | marked "Not this book": never backed up by Back up everything or a policy; a match it has isn't counted as on this server |
| `ignored` | no route sets it yet; Back up everything and the policy skip an ignored title, and it doesn't sync |
| `no_sync` | marked "Don't sync this book": neither direction of the account's sync touches its book. Separate from `rejected`; backups never read it |
| `dest_path` | the console's destination for the title's backup, `""` for the account's placement |
| `import_job_id` | the title's latest backup job, `null` for none |
| `import` | the title's backup: `{job_id, state, code}` with `state` the job's ([job states](#the-job-object)) and `code` a failed or parked job's code (`not_released`, `no_rights`, `audible_refused`, `not_writable`, `exists`, `disk_full`, `offline_url_expired`, `unknown_account`, `drm_free` (Audible offers the title only as a DRM-free MP3, which the Bridge doesn't back up yet), or `""`); `{job_id: null, state: "pending"}` for a Back up on a preorder waiting for its release; `null` for none |
| `fold_refusal_reason` | Optional string. The code below explains why the server could not use a completed backup as this title's match. |
| `fold_refused_at` | Optional string. The UTC time the server recorded the refusal, in RFC 3339 format with up to nine fractional digits. |
| `needs_attention` | a preorder still not available 14 days after its `release_date`: the account is no longer polled hourly for it |
| `planned` | The backup destination from the last poll, in the [titles PUT format](#put-apiv1bridgeaudibleaccountsaccounttitles). The field is `null` for an accepted match, a title with no plan, or an account no longer mapped to the plan's library. |
| `contested` | For a contested title, `{library_id, path, with: [{asin, title}]}` identifies the book and up to 10 other titles on the account that claimed it, sorted by title. The list excludes gone and rejected titles. The field is `null` if there is no contested book in the account's current library. |

Both refusal fields are omitted when the title has no recorded refusal, in the
list and in the [title PATCH](#patch-apiv1adminaudibletitlesaccountasin)'s
answer. The backup job itself can still be `done`.

| `fold_refusal_reason` | Why the server refused the match |
|---|---|
| `invalid_result` | The server could not read the backup result, or it named the wrong library or lacked a usable book path. |
| `not_indexed` | The server found no indexed book at that path in the backup's books library. |
| `not_own_book` | The server could not verify that this backup placed every indexed file in the book. It requires that check when the ASIN differs or when the scan joined the backed-up disc into its parent book, even if the ASIN matches. |
| `rejected_match` | The book at that path was marked **Not this book** for this title. |

The server clears both fields when it queues the title's next backup or
successfully matches a completed import. A poll that adds or changes the
accepted match also clears them, as does undoing **Not this book** on an
existing match. A poll that repeats the same match and a move of the matched
book both preserve the refusal.

Removing the finished job alone preserves the refusal on the title. Deleting a
library clears refusals whose backup jobs belong to that library.

| Status | Meaning |
|---|---|
| `200` | `{ titles, next }` |
| `400` | `invalid_request` for a `state` or `matched` value not listed above, a `limit` that isn't a positive number, a `q` over 200 bytes. A bad cursor returns `invalid_cursor` |
| `404` | `module_off` |

### `POST /api/v1/admin/audible/accounts/{account}/poll`

*Admin, module on.* **Check now**: queues the account's `audible.poll` at a
person's priority. Polls are deduped per account: when one is open already, it is
returned, raised to this priority if the scheduler queued it lower. The answer is
the [job](#the-job-object). A new poll is in the audit log as `bridge.job` (with
`account`).

| Status | Meaning |
|---|---|
| `201` | a new poll |
| `200` | the open one |
| `404` | `unknown_account`; `module_off` |
| `409` | `account_paused` - its library was deleted; `kind_unavailable` - no Bridge has reported, or the paired one doesn't run `audible.poll` |

`audible.poll` is internal: [`POST /admin/bridge/jobs`](#post-apiv1adminbridgejobs)
refuses it with `400`. Its params are `{"account", "template"}` (`template` the
account's placement template, omitted when `""`, at most 500 bytes and never
parsed: the Bridge plans unmatched titles by it), with no library or path; Check
now on a poll still queued gives it the account's current template. It is quiet
(no notifications) and held while the module is off. The
module's scheduler queues each due account's poll every `poll_hours` at priority
`-10` while an online Bridge offers the kind. Only the newest ended poll of each
account is kept ([Job history](../../bridge/pairing-and-jobs.md#job-history)).
At start and every minute while the module is on, Bridge online or not, the
scheduler also cancels the open polls, syncs and backups of accounts that are
gone.

### `POST /api/v1/admin/audible/titles/{account}/{asin}/backup`

*Admin, module on.* **Back up** one title: queues its `audible.import`
at a person's priority (`0`), with params built from the account and the title
(`{account, asin, library_id, dest_path, template}`: the account's library and
template and the title's `dest_path`, as they are now). No body. A preorder isn't
queued: the request is stored and queued (at the same priority, with no requester)
by the first poll that reports the title available.

| Status | Meaning |
|---|---|
| `202` | `{ "pending": false, "job_id": N }`: queued (or the title's open backup, when a request at the same moment queued it first) |
| `200` | `{ "pending": true, "job_id": null }`: a preorder, backed up on release |
| `400` | `invalid_dest_path` with reason `title` - the title's saved destination no longer validates; `invalid_template` with reason `account` - the account's saved template no longer does |
| `404` | `unknown_account`; `unknown_title` (also an `{asin}` that isn't an ASIN); `module_off` |
| `409` | `already_matched` - the title is on this server (matched, not marked "Not this book"); `import_open` - its backup is waiting, running or parked, or a preorder request is pending; `not_available` - the title is `unavailable` or `gone`; `account_paused`; `kind_unavailable` - no Bridge has reported, or the paired one doesn't run `audible.import`; `library_not_writable` - the Bridge can't write to the account's library |

A contested title, and one whose last backup is done but which is no longer on
this server, can be backed up this way (the admin decides). A queued backup is
audited as `bridge.job` (with `job`, `kind`, `account`, `asin`), a pending one as
`bridge.audible.backup` (with `account`, `asin`, `pending`).

### `POST /api/v1/admin/audible/accounts/{account}/backup-all`

*Admin, module on.* **Back up everything**: queues an `audible.import`
for every title of the account that is `available`, not on this server, not
`rejected` or `ignored`, not contested (`reason` `contested`), with no backup
waiting or running, and not already backed up (its latest backup `done` and the
book its result names still indexed). A failed or cancelled backup is queued
again. Priority `-20`, below the podcast scheduler's fetches (`-10`), so a bulk
backup never holds back new episodes; the jobs are the admin's. No body.

| Status | Meaning |
|---|---|
| `200` | `{ "queued": N, "skipped": M }`. Titles with an invalid destination are skipped. |
| `400` | `invalid_template` with reason `account` for an invalid account template. Nothing was queued. |
| `404` | `unknown_account`; `module_off` |
| `409` | `account_paused`; `kind_unavailable`; `library_not_writable` - nothing was queued: the Bridge can't take them |

It stops at the first refusal of the queue; when some were queued before it, the
answer is still `200` with their count (the rest is logged). Audited as
`bridge.audible.backup_all` (with the account, `queued` and `skipped`) when it queued any. The
count and size it would queue are the account's `backup_estimate`.

### `PATCH /api/v1/admin/audible/titles/{account}/{asin}`

*Admin, module on.* **Not this book** and a title's **destination**,
and **Don't sync this book**. Strict JSON, at most 8 KiB; a field left
out is left as it is:

```json
{ "rejected": true, "dest_path": "Wen Liang/Mapmakers/MM03 - The Cartographer's Return", "no_sync": false }
```

- `rejected` `true` marks the title "Not this book" (and drops a pending preorder
  request). The server keeps the rejected match. Sending `false` accepts that
  match if present, hides its plan and clears its contest. If a poll reports no
  match after Undo, the server keeps the accepted match through the account's
  next complete poll (held in memory: a server restart forgets it). A completed backup also
  clears the mark when the server accepts the new book as the title's match.
- `dest_path` is where in the account's library its backup goes, `""` for the
  account's placement: a file path, or a folder (a last segment without an audio
  extension) the title's file goes in. At most 1024 bytes, clean (no `..`, no
  leading or trailing `/`, no `.` segment), no hidden, dot-led segment, no
  backslash or control character, and not a
  [disc folder another book would join](#audible-disc-destinations) in the
  account's library (clearing it checks the account's template instead). It is
  copied into a backup when it is queued; the Bridge checks it again against its
  mapping.
- `no_sync` `true` keeps the title's book out of the account's
  [position sync](#audible-position-sync), both ways; `false` lets it sync again.

A `rejected` or `no_sync` sent queues the account's `audible.sync` at once (when
the account syncs and an online Bridge offers the kind), with the titles that sync
now, so the Bridge drops a left-out title straight away; a failure to queue is
logged and the next scheduled sync carries the change.

| Status | Meaning |
|---|---|
| `200` | the [title](#get-apiv1adminaudibletitles) (not wrapped) |
| `400` | `invalid_request` - the JSON (an unknown field too); `invalid_dest_path` - with what is wrong in `error`, and a [disc `reason`](#audible-disc-destinations) for a disc folder |
| `404` | `unknown_account`; `unknown_title`; `module_off` |

Audited as **`bridge.audible.title`** (with `account`, `asin`, and `rejected`,
`dest_path` and `no_sync` when sent), even when nothing changed.

### `PATCH /api/v1/admin/audible/accounts/{account}`

*Admin, module on.* An account's **settings**: its backups and whether
its places sync. Strict JSON, at most 8 KiB; a field left out is left as
it is:

```json
{ "policy": "series", "template": "{Author}/{Series}/{ {PaddedSeq} - }{Title}", "sync": true }
```

- `policy`: `all`, `series` or `manual`. Changing it to `all` or `series` sets
  `policy_since` to now, so the policy acts only on titles first seen after it;
  `manual` leaves it.
- `template`: the placement template, `""` for the Bridge's placement beside the
  series' other books. At most 500 bytes, in the Bridge's
  [template grammar](../../bridge/audible.md#the-template-grammar) (its variables,
  mods and the segment rules the server checks), and not a
  [disc folder another book would join](#audible-disc-destinations) in the
  account's library.
- `sync`: `true` turns the account's [position sync](#audible-position-sync) on
  and queues its first `audible.sync` at once (when an online Bridge offers the
  kind); `false` turns it off and cancels its open sync ("sync with Audible was
  turned off for the account"; a running one posts nothing more: the listening
  route answers `403 sync_off`).

The account's person and library stay the Bridge's.

| Status | Meaning |
|---|---|
| `200` | `{ "account": Account }` (without `titles` and `backup_estimate`) |
| `400` | `invalid_request` - the JSON (an unknown field too); `invalid_policy`; `invalid_template` - with what is wrong in `error`; `invalid_dest_path` with a [disc `reason`](#audible-disc-destinations) |
| `404` | `unknown_account`; `module_off` |

Audited as `bridge.audible.account` (with `account`, and `policy`, `template` and
`sync` when sent).

### The `audible.import` job

Internal (refused by `POST /admin/bridge/jobs`), owned by the `audible` module
(held while it is off), deduped per account and title, a writing kind (it needs a
writable mapping of the account's books library), and notified when it ends done
or failed (named by the title). Its params, progress steps, result and failure
codes are in [Backing up a title](../../bridge/audible.md#the-job). A done job's
result becomes the title's match (`how` `import`) when it names a book indexed in
the job's library that is the title's own; removing the account cancels its open
backups.

### Audible position sync

The Bridge keeps an account's listening places in step with Audible for the
account's **person**, both ways, furthest wins (see
[Position sync](../../bridge/audible.md#position-sync-audiblesync-and-the-push-loop)).
Audible's places come in through `audible.sync` and the listening route below. The
person's places go back through the progress feed, which the Bridge's push loop
reads every minute.

- **An account syncs** while the module is on, its `sync` is on, it isn't paused,
  `refused_at` is unset and its person may still be synced for (not disabled, a
  kid or a demo account).
- **A title syncs** when it is matched, and not `rejected`, `ignored`, `no_sync`,
  `gone` or a `preorder`. A poll may match a preorder to another edition on disk,
  and Audible holds no place for an unreleased title.
- **A preorder is in neither direction.** It is not in the job's params, it is
  `not_synced` on the listening route, and it is not in the progress feed. Once it
  is released (`preorder` to `available`), its book's place is offered to Audible
  again, as for a title back from `gone`.
- **Only places move.** No listening session, `listening_daily` or history row is
  ever written for Audible's listening, and nothing is recorded against the bridge
  token.

Both routes are *bridge token*, header only, and share these refusals:

| Status | Meaning |
|---|---|
| `403` | `sync_off` - the `audible` module is off, the account's sync is off, or the account is paused (its library deleted); `user_unavailable` - the account's person was disabled, made a kid or a demo account since it was mapped: map the account to someone else |
| `404` | `unknown_account` - no such account, an id the Bridge couldn't have made, or one whose person was deleted (the account goes with them) |

### The `audible.sync` job

Internal (refused by `POST /admin/bridge/jobs`), quiet, owned by the `audible`
module (held while it is off), deduped per account, only the newest ended one of
each account kept. The queued job's server-built strict params are `{account}`
alone. When the Bridge claims it, the server reads the account's synced titles as
they are then and answers the claim with params `{account, titles}`, so the queue
never stores the title list. A job whose titles can't be read ends as `failed`
with "The server could not read this account's titles." What the claim leaves out
and when it gives up are in
[the titles are read at the claim](../../bridge/audible.md#audible-to-the-server-audiblesync).
The scheduler queues
one every 15 minutes for each account that syncs; turning sync on, and a title's
`rejected` or `no_sync` change, queue it at once. Done having read Audible's places
sets the account's `last_sync_at`; failed `audible_refused` sets `refused_at`, and
none is queued until a Bridge PUT or a complete poll clears it (a refused sync
claimed before that clearing marks nothing). Failed `audible_sign_in` (Audible
didn't accept the sign-in just now) is an ordinary failure. Its params,
queueing, steps, result and failure codes are in
[Position sync](../../bridge/audible.md#audible-to-the-server-audiblesync).

### `POST /api/v1/bridge/audible/accounts/{account}/listening`

*Bridge token.* The account's places on Audible, for its person. Strict JSON,
`sent_at` required (RFC 3339, the Bridge's clock), `events` in the
[Sync v2](#post-apiv1melisteningsync) shapes and limits (at most 500 a batch, 1 MiB).
The server dates the places as sent: their times are Audible's own
`last_updated`, not the Bridge's clock, so a Bridge's clock skew never moves a
place across a restart or a Stay. The one exception is a place Audible gave no
`last_updated` for, which the Bridge stamps with its own clock. The server finds
those by their event id (the hash of the place with an empty `last_updated`
under one of the book's synced titles), and only they, with a finish at such a
place in the same batch, take `sent_at`'s shift. A batch:

```json
{
  "sent_at": "2026-11-03T09:15:00Z",
  "events": [
    {
      "id": "aud-0f3c9a1e5b7d2c4e6a8b0d1f3e5c7a9b",
      "kind": "listen",
      "library_id": 1,
      "path": "A. Writer/The Example",
      "from_pos": 5400.0,
      "to_pos": 5400.0,
      "started_at": "2026-11-03T08:58:41Z",
      "ended_at": "2026-11-03T08:58:41Z",
      "start": "jump"
    }
  ]
}
```

The Bridge's event ids are stable per place
([how](../../bridge/audible.md#audible-to-the-server-audiblesync)), so an unchanged
place is a `duplicate` at every sync.

The route builds the batch itself, as device `audible:<account>` named
`Audible (<label>)` (the store, upper-cased, for an account with no label), with
no token and **furthest only**; no request body can ask for either. Each event's
book is resolved under the **person's** access (outside it: `rejected`
`no_access`) and must be the match of one of the account's synced titles (else
`rejected` `not_synced`). It is `rejected` `duration_mismatch` when none of the
book's titles has an Audible `runtime_s` within 5% of the longer plus 2 minutes of
the book's length: the indexed duration, else the `duration` on the person's own
progress row for the book (the progress feed's rule). An unknown length on either
side agrees. Then:

- a `listen` more than 1 s **ahead** of the stored place applies over any device's
  row, whatever its time: the row's `updated_at` never moves back, and its
  playback speed and offer are kept. A player reconciles as for any other device's
  place, so it moves to it or offers it under the row's `device_name`;
- one at or behind the stored place, on a finished row, heard at or before the
  row's last finish change (a place from before a finish or a restart here), or
  heard at or before the Stay that holds the row (the end of that device's newest
  applied `stay` span in the log: the listener chose that place, so an older one
  coming back through Audible doesn't undo it) is `not_applied` with `reason`
  **`behind`**, storing nothing on the row and making no offer;
- a place past the book's end by more than 5% plus 2 minutes is `rejected`
  `duration_mismatch`; one just past it is the end;
- a `finish` is any finish, unless heard at or before that Stay (`behind`, so a
  finish sent with a place at the book's end can't end the hold); an `unfinish` is
  `behind`.

| Status | Meaning |
|---|---|
| `200` | the Sync v2 answer, `{server_time, results, progress}` |
| `400` | a bad envelope, as [`POST /me/listening/sync`](#post-apiv1melisteningsync)'s (`sent_at is required`; `code: "too_many_events"`) |
| `413` | `code: "too_large"` |
| `403` / `404` | [above](#audible-position-sync) |

### `GET /api/v1/bridge/progress`

*Bridge token.* The person's places the Bridge may push to Audible, a page at a
time: `?account=` (required), `?since=` (the previous answer's `next`; none for
the start), `?limit=` (default 200, at most 500). `Cache-Control: no-store`.

```json
{
  "rows": [
    {
      "library_id": 1,
      "path": "A. Writer/The Example",
      "asin": "B0EXAMPLE1",
      "position": 5520.4,
      "duration": 36012.0,
      "finished": false,
      "updated_at": "2026-11-03T09:20:11.042Z",
      "device_id": "lq3x9-ab12cd34",
      "version": 44
    }
  ],
  "next": "eyJxIjo0NCwicyI6IkIwRVhBTVBMRTEifQ",
  "more": false,
  "server_time": "2026-11-03T09:24:02Z"
}
```

The rows are the person's progress rows on the books of the account's synced
titles that the person can still reach, **one per title**: two titles on one book
are two rows. Two kinds of row are left out:

- the rows the account itself wrote (`device_id` `audible:<account>`), so nothing
  echoes;
- per title, a row whose own title's `runtime_s` disagrees with the book's length
  (5% of the longer plus 2 minutes, the listening route's `duration_mismatch`).
  The book's length is the indexed duration, else the row's stored `duration`,
  and two unknown lengths agree. With two titles on one book, only the agreeing
  one is offered.

A Bridge that can restart paging sends `refuse_stale=1`. The cursor identifies the feed. After a
restore, or if the cursor points past the current end, the Bridge clears the refused cursor and
reads from the beginning. Without the flag, legacy Bridges can continue paging after the restore.

The rows are ordered by `progress.change_seq`, then ASIN, after the opaque cursor
`since`. `change_seq` is the order this server wrote progress rows in: a
server-wide counter that only goes up. It is also bumped when a title is newly
matched, synced again or its runtime changes, so that book's place is offered
again. So a row written late with an earlier `updated_at` (an offline backlog, a
late finish, a client's clock behind) is still fed. `updated_at` is the row's own.

`next` is the cursor of the last row read, a left-out one included (`since` again
when there is none). The Bridge keeps it between polls. `more` is `true` for a full
page read, whose rows may be fewer, so ask again at once. `server_time` is the
server's clock when it answered (RFC 3339, UTC). `updated_at` is on the server's
clock too, so the Bridge counts its baseline's recent window back from
`server_time`, not from its own clock. A server before 2.7.0 sends no
`server_time`.

| Status | Meaning |
|---|---|
| `200` | `{ rows, next, more, server_time }` |
| `400` | `invalid_request` for a missing account or bad limit. `invalid_cursor` for an unreadable cursor, or with `refuse_stale=1` for another feed’s cursor or one past the end. |
| `403` / `404` | [above](#audible-position-sync) |

### `DELETE /api/v1/admin/audible/accounts/{account}`

*Admin*, **not** behind the module's toggle. Removes an account the Bridge can no
longer remove (one from a Bridge since unpaired or replaced, or whose removal the
Bridge [gave up on](../../bridge/audible.md#the-sign-in-internalaudibleacct)), exactly as the Bridge's delete does: its titles
go, its open poll and sync are cancelled, and so are its open backups. It signs nothing out of
Amazon: that is the Bridge's. `204`, known or not; audited as `bridge.audible.remove`
when there was one, its target the account's name (its label, else "person
(STORE)", from 2.7.0) and `details.account` its id. A bridge token is `401`.

## Add from LibriVox

The code is in `api/handlers_librivox.go`, `meta/librivox.go`,
`bridge/librivox.go` and `catalog/librivox.go`. The design is in
[Add from LibriVox](../../bridge/librivox.md). An admin searches the community
metadata database's LibriVox works, opens one, and adds a recording to a books
library through the Bridge's `librivox.fetch`. The server never asks
librivox.org.

All three routes are *Admin*: an admin's session or personal API key. A
listener's session or API key is `403`; no token, and a bridge, cast or feed
token, is `401`. They answer **`404 metadata_off`** while community metadata is
off, before anything in the request is checked, and `502` (`metadata service unavailable`, no code) when
the metadata service can't answer. There is no managed module and no `/server`
flag: a client offers them when the Bridge's `features` list `librivox` (see
[`GET /server`](#get-apiv1server-the-bridge-capability-and-block)).

### `GET /api/v1/admin/librivox/search`

The works with a LibriVox recording that match `q`, best first, from metaserve's
`works/search?source=librivox`.

| Param | Meaning |
|---|---|
| `q` | required; the title or author to look for, at most 300 characters |
| `lang` | optional; one language tag (`en`, `pt-br`), sent lowercased |
| `limit` | optional; 1 to 50, default 20 |

```json
{
  "results": [
    {
      "work_id": "johnny-crows-garden",
      "title": "Johnny Crow's Garden",
      "authors": [{ "id": "l-leslie-brooke", "name": "L. Leslie Brooke" }],
      "language": "en",
      "release_date": "1903"
    }
  ]
}
```

`release_date` is always a string, `""` when unknown.

| Status | Meaning |
|---|---|
| `200` | the results (`[]` for none) |
| `400` | `q` missing or too long; `lang` not a language tag; `limit` outside 1 to 50 |
| `404` | `metadata_off` |
| `502` | the metadata service can't answer |

### `GET /api/v1/admin/librivox/work`

One work and its **LibriVox recordings only** (those with a project id), by
`?id=<work_id>`.

```json
{
  "work": { "id": "johnny-crows-garden", "title": "Johnny Crow's Garden", "authors": [{ "id": "…", "name": "…" }], "language": "en" },
  "recordings": [
    {
      "recording_id": "…",
      "librivox_id": 192,
      "narrators": [{ "id": "…", "name": "…" }],
      "runtime_min": 12,
      "chapter_count": 3,
      "cover_url": "https://archive.org/…jpg",
      "url": "https://librivox.org/…",
      "in_library": [{ "library_id": 3, "path": "L. Leslie Brooke/Johnny Crow's Garden" }],
      "job": { "id": 41, "state": "running" }
    }
  ]
}
```

- `in_library` lists the indexed books whose recorded community match names this
  exact recording (`[]` for none). A work-level match never counts. See
  [The book's identity](../../bridge/librivox.md#the-books-identity).
- `job` is the newest open `librivox.fetch` of the project, in any library, or
  `null`. A lease that ran out is settled first, so a fetch that failed on its last
  attempt is not listed.

| Status | Meaning |
|---|---|
| `200` | the work and its recordings |
| `400` | `id` missing or not a work id |
| `404` | `not_found` - no such work; `metadata_off` |
| `502` | the metadata service can't answer |

### `POST /api/v1/admin/librivox/fetch`

Adds a LibriVox project to a books library:

```json
{ "library_id": 3, "librivox_id": 192 }
```

The server resolves the project's work, recording and title with metaserve's
`lookup?librivox_id=`, and queues `librivox.fetch` with them in its params
(`{librivox_id, work_id, recording_id, library_id, title}`; `title` is optional
and additive). A lookup that names no recording is `not_found`: the server never
takes a work's first recording instead.

| Status | Meaning |
|---|---|
| `202` | `{ "job": Job }`: the queued [job](#the-job-object), or the open one for the same library and project |
| `400` | a malformed body, or `library_id` or `librivox_id` missing |
| `404` | `library not found` (no code); `not_found` - no such project in the community metadata; `metadata_off` |
| `409` | `in_library` - the recording is already on this server, in any library, with the first book's `library_id` and `path` in the body; `not_book_library` - a podcast library; `kind_unavailable` - no Bridge is paired, or the paired one doesn't run `librivox.fetch`; `library_not_writable` - the Bridge's last heartbeat doesn't report the library mapped and writable |
| `502` | the metadata service can't answer |

An offline Bridge still gets the job queued, and it waits. A queued job is audited
as `bridge.job` (with `job`, `kind`, `library` and `librivox_id`).

### The `librivox.fetch` job

Internal (refused by `POST /admin/bridge/jobs` with `400`), a writing kind for a
books library, no module, deduped per library and project, and notified when it
ends done (named by the book its result names), failed or parked (named by the
params' `title` when no book was placed). Its params, progress steps, result and
failure codes are in [The job](../../bridge/librivox.md#the-job-librivoxfetch).

The result is `{library_id, path, librivox_id, files, bytes, adopted}`. `adopted`
is additive: `false` when the Bridge placed the folder in this run, `true` when it
found the book already placed, absent from an older Bridge.

A done job's result becomes the book's recorded community match (`how`
`accepted`, `set_by` the admin who asked) when it names a book indexed in the
job's own library. `adopted` decides whether that replaces a match already at
the path ([The book's identity](../../bridge/librivox.md#the-books-identity)).
Its `bridge_job_finished` event carries `librivox_match` (`matched`, `kept` or
`unmatched`; see [Bridge event data](../backups-and-notifications.md#bridge-event-data)).

## Well-known

Native deep-link association files. Both are *Public*, config-driven
(`app_links` in the YAML; see [Configuration](../configuration.md)), and
**404 when the relevant identifiers are unset**. Clients then fall back to the
web player and the custom-scheme "Open in app" button.

### `GET /.well-known/apple-app-site-association`

iOS Universal Links. Served when `app_links.apple_app_ids` is configured; the
claimed paths are the pairing handoff and connect pages:

```json
{
  "applinks": {
    "apps": [],
    "details": [
      {
        "appIDs": ["ABCDE12345.app.audiosilo.player"],
        "components": [ { "/": "/web/connect*" }, { "/": "/connect*" } ]
      }
    ]
  }
}
```

### `GET /.well-known/assetlinks.json`

Android App Links. Served when `app_links.android_package` **and**
`app_links.android_sha256` are configured:

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "app.audiosilo.player",
      "sha256_cert_fingerprints": ["14:6D:E9:83:C5:73:AB:31:0F:..."]
    }
  }
]
```

## First-run setup page

Only active when the launcher enabled it (`--setup` / `internal/launcher`); a normal
headless deployment never exposes this surface. The page self-closes the
moment an admin exists. The one-time setup token rides in the page URL
**fragment** (`/setup#token=…`) so it never reaches server logs; the POST
verifies it in constant time. The page asks only for the account; the admin
console's [first-run setup flow](#admin-first-run-setup) does the rest. See
[Web UI](../web-ui.md#first-run-setup-page-setup).

### `GET /setup`

*Public (gated).* Serves the setup page while it is open. Otherwise
`303 See Other` → `/admin`, whether it was never enabled or an admin already
exists (2.7.0; an older server answers `404` when it was never enabled).

### `POST /setup`

*Public (token-guarded).* Creates the first admin account, nothing else: the
library is added in the console's flow.

| Body field | Type | Required | Notes |
|---|---|---|---|
| `token` | string | yes | the one-time setup token |
| `username` | string | no | defaults to `"admin"` |
| `password` | string | yes | admins must have a password |

The body is decoded strictly: any other field is `400` and creates nothing.
That includes the old `library_name`/`library_root` pair, which only the
archived desktop manager sent. Success is `201 { "user": { … } }`.

| Status | Meaning |
|---|---|
| `400` | an unknown field (the old library fields included), or the password rules |
| `403` | invalid setup token |
| `409` | setup not available (already completed or never enabled) |

---

:::note[Static UI routes]
`internal/api/api.go` also mounts the baked-in static UI via `web.Register`:
`GET /` (connect page), `/connect`, `/admin`, `/assets/…`, `/favicon.ico`,
`/sw.js`, `/manifest.webmanifest`, and the web player at `/web/…` (when
configured). These are plain pages *over* the API. They hold no privilege of
their own and are documented in [Web UI](../web-ui.md), not here.
:::
