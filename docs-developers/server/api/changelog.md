---
title: API changelog
description: "Additions, deprecations and capability flags on the Stable routes of the AudioSilo server API, by release."
---

This page lists, for each server release, what changed on the
[Stable routes](stability.md#route-tiers): new routes, new fields, new error
codes, new capability flags, deprecations and removals. Console-internal
(`/admin/*`) and Bridge-internal (`/bridge/*`) changes are not listed. The
[API reference](reference.md) has the full shape of each route, and
[API stability](stability.md) says what the server promises.

A release with no Stable change has no section. Each release's notes on GitHub
link here when it has one.

## v2.8.0

Additions:

- **An ebook made from the narration.** A book with no `.epub` can now carry the
  EPUB a Bridge wrote from its transcript, as its `ebook` with
  `"source": "transcript"`. `source` is omitted for a real ebook. The book's
  `readalong`, [`/ebook`](reference.md#get-apiv1librariesidebook),
  [`/readalong`](reference.md#get-apiv1librariesidreadalong) and
  [`/reading-progress`](reference.md#get-apiv1librariesidreading-progress) treat
  it as any ebook. A real `.epub` found later replaces it. No capability flag:
  read `source` where it is present. See
  [Ebooks and the reading place](reference.md#ebooks-and-the-reading-place).
- **KOReader sync.** Capability `kosync`. KOReader's "Progress sync" can use the
  server as its custom sync server at `/kosync`: `GET /kosync/users/auth`,
  `POST /kosync/users/create` (always `402`), `PUT /kosync/syncs/progress` and
  `GET /kosync/syncs/progress/{document}`, in KOReader's own shapes. A place
  KOReader pushes becomes the person's reading place in the book, and a pull
  answers that place, by the same conflict rule as the reader. The listening
  progress never moves. See [KOReader sync](reference.md#koreader-sync-kosync).
- **E-reader tokens.** The credential KOReader signs in with, made from a session
  only: `GET` and `POST /me/reader-tokens` and `DELETE /me/reader-tokens/{id}`.
  A token works on the `/kosync` and `/opds` routes and nowhere else. A person
  holds up to 10, past which the mint is `409 reader_limit`; a demo account is
  `403 demo_account`. See [E-reader tokens](reference.md#e-reader-tokens).
- **A household member's e-reader tokens.** With capability `kosync`, a
  household owner lists a member's live e-reader tokens and ends one:
  [`GET /me/household/members/{id}/reader-tokens`](reference.md#get-apiv1mehouseholdmembersidreader-tokens)
  (`{"readers": [...]}`, never a secret) and
  `DELETE /me/household/members/{id}/reader-tokens/{token_id}` (`204`, or `404
  e-reader token not found`). They answer as the other member routes do, and the
  end is audited `member.reader_revoke`.
- **The OPDS catalog.** Capability `opds`. An OPDS 1.2 catalog of the books with
  an ebook at `/opds`, for KOReader and other e-reader apps: navigation and
  acquisition feeds (`GET /opds`, `GET /opds/new`, `GET /opds/all`, the authors
  and series), search (`GET /opds/search.xml`, `GET /opds/search`), and
  `GET /opds/ebook` and `GET /opds/cover`. An app signs in with an e-reader token
  as HTTP Basic, the secret as the password, and sees what the token's owner can
  reach. The `GET` and `POST /me/reader-tokens` answers gain `opds_path`
  (`"/opds"`), relative like `kosync_path`. See [OPDS catalog](opds.md).
- **Where a reading place came from.** A reading place a KOReader device pushed
  carries `"source": "koreader"` on
  [`/reading-progress`](reference.md#get-apiv1librariesidreading-progress) and
  in `other_place`. It is omitted for any other place.
- **Say what your app can show.** List `podcasts` and `narration-ebooks` in the
  `X-AudioSilo-Accepts` header to see podcast libraries and ebooks made from a
  narration. `GET /server` names the kinds in a top-level `accepts`. Before, the
  server showed them only to AudioSilo's own apps. No capability flag. See
  [Say what your app can show](writing-a-client.md#say-what-your-app-can-show).
- **A series number an admin removed.** `series_unnumbered: true` on a book whose number
  in its main series an admin cleared. The server then reads no number from the book's
  title, and a client that reads titles must not either. Omitted otherwise. No capability
  flag. See [A title's number](reference.md#a-titles-number).
- **How many episodes a check found.** `status.new_episodes` on a podcast show:
  how many episodes the last successful check added, `null` before one. See [Podcast read routes](reference.md#podcast-read-routes).
- **Portraits of authors and narrators.** Capability `person_portraits`, the
  same as `metadata` (`false`, not absent, while it is off). It gates two
  experimental routes, whose shape can still change in any release.
  [`GET /people/portraits`](reference.md#get-apiv1peopleportraits) lists the
  names in the caller's books that have a portrait, one entry per name and role.
  [`GET /meta/portrait`](reference.md#get-apiv1metaportrait) serves one as a JPEG
  thumbnail, with media auth (`?token=` works).
- **Descriptions of authors and narrators.** Capability `person_descriptions`, the
  same as `metadata` (`false`, not absent, while it is off). It gates one
  experimental route,
  [`GET /people/profile?name=&role=author|narrator`](reference.md#get-apiv1peopleprofile):
  a short English description of one person credited in the caller's books, with
  their portrait versions.

Changes to existing routes:

- `PUT /libraries/{id}/reading-progress` refuses a `device_id` that starts
  `koreader:` (`400 device_id is reserved`). Those ids are KOReader sync's.

- `chapters_source` on a podcast episode can now also be `podcast_chapters` or
  `show_notes` (additive). They say the Bridge found the chapters in the feed's
  `<podcast:chapters>` JSON or in timestamps in the show notes. Treat a value you
  don't know as absent. See [`/chapters`](reference.md#get-apiv1librariesidchapters).

- **The next book counts numbers in titles.** In the local series step of
  [`GET /libraries/{id}/next`](reference.md#get-apiv1librariesidnext), a book in one
  series with no number takes the one its title states. When the community series lists
  the book's work, that work's position counts instead. A copy of the book just
  finished is no longer its next book.
- [`GET /libraries/{id}/series`](reference.md#get-apiv1librariesidseries) with
  `memberships=1` counts those title numbers in `positions`.
- **`local` on `/meta`** ([Owned entries](reference.md#owned-entries-local)).
  - A series the book is in matches a rail whose name differs only by a leading article or
    a trailing "Series".
  - A book of another library is placed by its series only when it shares an author with
    the requested book or the entry's work.
  - A book whose number an admin cleared is placed by its whole title only.

- **While an ebook is copied over, or on a share that doesn't answer**, `/item` keeps
  `ebook` and `readalong`. Before, such an answer had no `ebook` or no `readalong`, and a
  player could drop its downloaded map. See
  [While an ebook is copied over](reference.md#while-an-ebook-is-copied-over).
  - [`/ebook`](reference.md#get-apiv1librariesidebook) answers `503 share_not_answering`
    during the copy, or sends the EPUB made from the narration when `/item` names it.
    Before, it could send a file cut short.
  - [`/readalong`](reference.md#get-apiv1librariesidreadalong) answers `409
    readalong_stale` with `ebook_changed` during the copy, or serves the map of the EPUB
    `/item` names.

- **A read-along stays `ready` when only FFmpeg's reading of the audio changed.** `/item`
  and [`/readalong`](reference.md#get-apiv1librariesidreadalong) allow each file's length to
  differ by up to 0.25 s from the map's, with a limit on the total. Before, more than
  0.05 s was `audio_changed`, so a map could go stale when the server read unchanged MP3s
  again with a newer FFmpeg. The first scan after the update to 2.7.0 reads every MP3 book
  again. Such a map is `ready` again and needs no remake. See
  [Read-along on the server](../../bridge/readalong.md#on-the-server).

- **Places from devices with wrong clocks.**
  - A save to [`/reading-progress`](reference.md#the-conflict-rule-sync-v2) that has seen
    another device's row applies whatever the two `updated_at` say. Before, it also had to
    be the later one.
  - On [`POST /me/listening/sync`](reference.md#how-a-batch-is-applied) the same holds for
    a span and for [a Stay](reference.md#a-stay), when its time shows that it can have seen
    the row.
  - [`PUT /libraries/{id}/progress`](reference.md#put-apiv1librariesidprogress) always
    stores a `version` above the one before. Before, it stored a non-zero `version` as sent.

- **`POST /me/listening/sync` accepts a larger length difference for a book of many files.**
  The device's `duration` may differ from the server's by 10 s, or by 0.125 s per file if
  that is more. Past 10 s, a listen's file places must also match the whole-book seconds
  it sends. Before, more than 10 s was always `duration_mismatch`. See the Fingerprint
  rule in [How a batch is applied](reference.md#how-a-batch-is-applied).

- **Older players never see an ebook made from the narration.** The console, the
  player from 2.8.0 and an app that lists `narration-ebooks` in
  `X-AudioSilo-Accepts` see it. Any other client gets such a book with no `ebook`
  and no `readalong`, and `404` from `/ebook`, `/readalong` and
  `/reading-progress`, as for a book with no ebook. See
  [The narration EPUB and old players](../auth-and-security.md#the-narration-epub-and-old-players).

- **Recovering an invite sign-in after a reload.** The retry of a lost
  `POST /auth/exchange` answer is now kept per invite and sign-in key, not per
  pairing token. A client that redeems the code again and exchanges the new
  pairing token with the same `device_id`, within 60 seconds, gets the original
  session back with a new bearer and spends no use, as long as it never used
  that session. See the [exchange reference](reference.md#post-apiv1authexchange).
- `POST /auth/redeem` accepts a used-up invite while one of its exchanges can
  still be retried. A kid's used-up invite is never accepted. `uses_remaining`
  is then `0`, and the token it returns only completes a retry. A device with
  no retry open gets `401 invite_used`, or `401 invite_used_by_this_device`
  while its own session from the invite is live. See the
  [redeem reference](reference.md#post-apiv1authredeem).
- `401 invite_used_by_this_device` now means that this device's session from
  the invite is still live and no retry applies, whichever pairing token of the
  invite it sends. Once that session has ended (signed out, revoked or expired),
  the same device can claim another use. Renewing an invite (Rotate) forgets
  every device that used it.
- `POST /auth/redeem` answers `500` when the database fails to check the code.
  That answer is not counted against the redeem lockout.

## v2.7.0

Additions:

- **The number of books behind the people lists.** `total_books` on
  [`GET /libraries/{id}/authors` and `/narrators`](reference.md#get-apiv1librariesidauthors--get-apiv1librariesidnarrators):
  the books the caller can see, each counted once. No capability flag; older
  servers omit it.
- **Household listening.** A row can now carry the optional boolean
  `outside_grant`. When true, display the row without requesting artwork or
  linking to the book. An absent field means false. See
  [`GET /household/listening`](reference.md#get-apiv1householdlistening).
- **A folder's own entry, for an admin.** An admin can pass `detail=1` to
  [`GET /libraries/{id}/fs`](reference.md#get-apiv1librariesidfs) for a folder
  below a book library's root. The first page then carries `folder`, the
  folder's own entry, and each page gives a folder book's files their indexed
  `duration`. Other callers' listings are unchanged. No capability flag.
- **Retrying a bookmark.** With capability `bookmark_client_id`, a client can supply a UUID on a
  bookmark create. A fresh save returns 201, a replay for the same book returns the stored row
  with 200, and reuse for another book returns 409 `client_id_conflict`. A malformed UUID returns
  400 `invalid_request`.
- **Recognizing the server’s 401.** With capability `unauthorized_mark`, every 401 from the server
  carries the CORS-exposed header `X-AudioSilo-Unauthorized`. Its value is the body’s code or
  `unauthorized`. A session token that the server cannot check, because the database is unavailable or it
  cannot record the session's first use, gets 503.
- **Recovering an invite sign-in.** `POST /auth/exchange` accepts an optional
  `device_id`. Within 60 seconds, one retry with the same invite-derived pairing
  token and sign-in key replaces an unused bearer on the original session without
  spending another invite use. A bearer already used stays valid. There is no new
  capability flag. See the [exchange reference](reference.md#post-apiv1authexchange).
- **Single sign-on.** `GET /auth/oidc/start`, `GET /auth/oidc/callback` and
  `POST /auth/oidc/finish` ([Single sign-on](reference.md#single-sign-on)),
  for a page on the server's own origin. Capability `oidc`. While it is `true`,
  `auth.methods` on `GET /server` adds `"oidc"` and `auth.oidc.name` names the
  provider. The start takes an optional `intent` tag, and the finish takes an
  optional `intent` in its body and echoes the trip's tag as `intent`
  (see [`GET /auth/oidc/start`](reference.md#get-apiv1authoidcstart)). Each
  sign-in has its own flow, so two tabs can sign in at once: the callback lands
  on `/web/connect?oidc=1&flow=<key>`, and the finish takes that key as an
  optional `flow` in its body to finish only that flow's sign-in. For
  `return=admin` the start also takes an optional `next`, the console page to
  land on.
- **A work's other recordings together.** `work_id` on a book,
  `other_recordings` on `/item` ([Other recordings](reference.md#other-recordings))
  and `local_others` on `/meta`. Capability `other_recordings`.
- **LibriVox links.** A `/meta` recording can carry `librivox` with the project ID and links. A
  console-matched book can receive this metadata without an identifier.
- **Edited chapters.** A book using the chapter list saved in the editor reports
  `chapters_source: "edited"`. A cast token minted with `editor: true` lasts four hours and has a
  separate limit of five per person.
- **Which generated parts a book has.** `generated_parts` on a book, beside
  `generated` ([`GET /libraries/{id}/books`](reference.md#get-apiv1librariesidbooks)).
- **A private show that lost its address.** `status.secret_missing` on a
  podcast show ([Podcast read routes](reference.md#podcast-read-routes)).
  Neither this nor `generated_parts` has a capability flag. A client reads each
  field when it is there.
- **Naming and dismissing follow requests.** `POST /podcasts/follow` takes an
  optional `title` beside `feed_url`, and an OPML import labels each public
  request it queues with the outline's title (else its text). A request row
  carries it as [`title`](reference.md#podcast-follow-requests), `null` when
  there is none.
  [`DELETE /podcasts/requests/{id}`](reference.md#dismissing-a-follow-request)
  hides the caller's own failed or cancelled request from their list, also with
  the Podcasts module off. The capability is `podcast_request_dismiss`. It also
  marks a server whose follow takes `title`, since an older one refuses the
  field with `400`.
- **Cover versions on rows that name a book.** `cover_version` on progress,
  favourite, folder and household rows (server#215): the book's own
  [`cover_version`](reference.md#get-apiv1librariesidbooks), omitted when the
  path is no indexed book. It is on the rows of
  [`GET /me/progress`](reference.md#get-apiv1meprogress) only, not on a single
  book's progress, a save's answer or a sync answer, and a `PUT` that sends it
  back is accepted with the value ignored. Also on
  [`GET /me/favourites`](reference.md#get-apiv1mefavourites), a book's entry in
  [`GET /libraries/{id}/fs`](reference.md#get-apiv1librariesidfs) and a
  [`GET /household/listening`](reference.md#get-apiv1householdlistening) row.
  No capability flag.
- **A Stay in listening sync.** A listen's `start` on `POST /me/listening/sync`
  can be `stay` ([A Stay](reference.md#a-stay)). Capability `listening_stay`.
  Without it, send `jump`: an older server refuses a `stay` event as `invalid`.
  A `finish` made at or before another device's Stay that holds the row is
  answered `not_applied` with the `reason` `behind`, which only the Bridge's
  Audible route sent before. Treat an unknown `reason` as `not_applied`.
- **The listen span that last placed a progress row.** An optional
  [`last_span`](reference.md#get-apiv1meprogress) `{ended_at, to_pos}` on the
  progress rows of `GET /me/progress`, `GET /libraries/{id}/progress`, the
  `POST /me/listening/sync` answer and a stale `PUT`'s answer: the span's end on
  its device's own clock and its place before the server remapped it onto the
  book's file order. Only a sync `listen` whose place the server writes sets it.
  There is no capability flag. A client reads it when it is there.
- **How a transcode is going.** A `HEAD` of a stream with `transcode=1` carries
  `X-AudioSilo-Transcode-Sent`, the bytes the same ask's running `GET` has
  written so far ([Transcode slots](reference.md#get-apiv1librariesidstream)).
  CORS exposes it. No capability flag: a client reads the header when it is
  there.
- **Error codes.** `POST /auth/exchange` answers `401` with `code`
  `invite_used` or `invite_expired` for a token the invite minted.
  A recognized device whose exchange can no longer be retried gets
  `401 invite_used_by_this_device`, with the same code in `X-AudioSilo-Unauthorized`.
  `POST /auth/password` answers `401 current_password_incorrect` for a wrong
  `current_password`, which a client tells apart from a session that ended.
  `POST /auth/oidc/finish` answers `401` with `oidc_no_sign_in` or
  `oidc_sign_in_expired`, and `403 oidc_intent_mismatch` for a body `intent`
  that isn't the sign-in's tag. `POST /auth/exchange` and the single sign-on
  finish answer `500` when the session can't be written, with the token left
  unspent for a retry.

Changes to existing routes:

- With `public_url` empty, `POST /auth/redeem`, `POST /auth/pair` and the
  pairing in `POST /demo/session` use an HTTPS `base_url` when a trusted proxy
  reports HTTPS. The QR code's `web_url`, the app link's `server` parameter,
  `links.web` and `links.admin` use that base. See the
  [pairing response](reference.md#post-apiv1authredeem).
- With `include=previous`, `GET /libraries/{id}/meta` waits at most five
  seconds for the earlier works and returns those ready by then, where it used
  to wait for all of them. `previous` can hold fewer works, or be absent. See
  [Previous books and spoiler gating](reference.md#previous-books-and-spoiler-gating).
- [Response compression](index.md#response-compression) is now opted in per
  route. Every JSON read that was compressed before still is; a request with an
  `Upgrade` header is now answered uncompressed. `/api/v1/healthz` and refusals
  written before a route's handler runs (a `401`, a rate limit's `429`, a kid,
  demo or module refusal, an unknown route) no longer carry
  `Vary: Accept-Encoding`, and neither do the JSON errors of podcast discovery
  artwork and the OPML export. A
  [read-along map](reference.md#get-apiv1librariesidreadalong) requested with
  `Range` is now the whole uncompressed map under its identity ETag, even when
  the client accepts gzip.
- When a community or Upcoming cover's URL or a redirect target carries user
  info (username or password), the player receives `404 no cover`. Podcast
  discovery artwork returns `502 artwork_unavailable` for a redirect with user
  info. See [Podcast discovery](reference.md#podcast-discovery).
- `POST /auth/password` returns 200 with `signed_out`, the number of the caller’s other sessions
  ended. Clients supporting older servers must also accept their empty 204.
- While the server starts, every request, both health routes and `GET /server` included, returns
  503 `server_starting`, `starting_for_seconds` and `Retry-After: 5`. Health probes bypass rate
  limiting.
- A podcast fetch status or retry returns 409 `show_unreadable` when the server cannot read the
  show folder. Streaming that episode returns 404 `episode_not_found` without scheduling a
  download. A temporary share fault on a file open or folder listing returns 503
  `share_not_answering` with `Retry-After: 30`.
- A show lookup accepts the other Unicode spelling of a uniquely visible indexed show. A hand rename preserves follows and episode places.
- [OPML import](reference.md#post-apiv1podcastsopmlimport): an unknown library, like one the
  caller holds no whole grant on, returns 403 `no_library_access` (it was 404
  `library_not_found`). The import has its own 5 minute bound instead of the 30 s request
  timeout, and runs to its end when its client stops waiting. Two imports run at once per
  server: a third returns 503 `opml_busy` with `Retry-After: 1` and refunds its request
  allowance. An invalid document that followed nothing also refunds the allowance.
- A paired Bridge's requests no longer spend its address's rate limit bucket (each Bridge token
  has its own), so players behind the same address as a Bridge are not slowed by its work.
- The player’s series rails, Upcoming and the local recordings in `/meta` follow a recorded
  community work match even when the book has no ASIN or ISBN. If the work no longer lists the
  recording selected for the match, the match does not substitute another edition’s details.
- A path query over 4,096 bytes returns 400 before credentials are checked. Oversized request
  lists are refused during decoding. Queue replacements allow 500 entries, collection replacements
  1,000 and listening batches 500 events. Oversized replacements return 400 `too many items`, and
  an oversized listening batch returns 400 `too_many_events`.
- `GET /me/progress` and `GET /me/favourites` answer `[]` for a caller with
  none, never `null`.
- A path in the other Unicode spelling (NFC or NFD) of an indexed path reaches
  that book, and every answer carries the index's spelling. A path the disk
  doesn't hold as given, such as another case on a case-insensitive disk, is
  answered as a missing path (`404`) on every route, after the same work as a
  missing path. A whole-list `PUT` of user state that names a track path or
  another spelling keeps that entry under its book.
- [`GET /libraries/{id}/fs`](reference.md#get-apiv1librariesidfs) answers `404`
  for a folder outside the caller's share rules, where it answered `200` with no
  entries, and for a path that leaves the library through a link. A folder made
  on disk after its parent was listed can answer `404` for up to 3 seconds.
- `PUT /libraries/{id}/progress` stores and echoes `updated_at` as fixed-width
  UTC milliseconds, whatever RFC 3339 form was sent.
- In listening sync, a device's span that lands up to 2 s before the end of its
  own last span is not answered `older`.
- Transcode slots are held per ask: a repeat ask for the same stream takes over
  its earlier request's slot, and a token holds at most 2 of the 4, its third
  ask taking its earliest stream for the same file, then its oldest stream. Only an identical
  download can take over a download. With two downloads held, a different ask gets 503. A
  transcoded download is named `<stem>.mp3`. A `HEAD` with `transcode=1` starts no ffmpeg and
  answers `503` with `Retry-After: 5` when a `GET` would. A `t` that is no
  positive number starts at `0`. A download or a transcode for a chapter editor token ends
  after 10 minutes in which its client read nothing.
- A missing podcast episode's stream answers `503`, `Retry-After: 2`, with
  `code: "identity_changed"` and no `fetch` summary while the episode's previous
  identity's fetch is still stopping, where it answered `409`
  ([Podcast fetch status](reference.md#podcast-fetch-status-and-retry)).
- `POST /podcasts/follow` and an OPML row answer `invalid_feed_url` for a feed
  host over 253 characters. A queued follow request fails `request_expired`
  once no online Bridge has offered to follow feeds for two minutes. A parked
  fetch no longer counts toward a listener's five open fetches.
- A grown-up household member’s device has an empty `last_ip` when the owner lists it. Ending the
  owner’s sessions also ends the corresponding member credentials.
- Household listening activity reports `playing` for 150 seconds after the latest save.
- Cached MP3 remuxes and watch renditions send a strong ETag and omit `Last-Modified`. At the
  cast-token limits (20 per sending device, 100 per person), the least recently used token goes
  first.
- Every credential a session mints (a pairing token, an API key, a feed or cast
  token, a recovery code, a member's pairing) is minted against that session in
  one transaction: a session signed out, disabled or with its password changed
  a moment before gets `401` and nothing is made. A cast token's expiry slides
  to 24 hours after its last use, at most 72 hours after its mint, and a
  disabled account's cast token stops at once. A token ends at its
  `expires_at` second.

Deprecations: none.
