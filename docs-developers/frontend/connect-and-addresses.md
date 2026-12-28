---
title: Connect and home/away addresses
description: "The connect and onboarding flow (src/app/connect/, src/components/connect/): the address probe, sign-in, finishConnect and repairPlan, \"Your library is ready.\", remembered servers and the reconnect banner; and the home and away addresses: the stored pair, the pick rule, the native address runner and its security rule."
---

This page covers two closely coupled pieces:

- **Connect and onboarding**: every way a device gets a session.
- **Home and away addresses**: how a native app picks which of a server's addresses
  to talk to (capability `addresses`).

The user-facing side is [Connecting and signing in](/users/listening/connecting). The
wire is in the [API reference](../server/api/reference.md#get-apiv1addresses) and the
[cross-repo contract](../architecture/cross-repo-contract.md#7-pairing--connect-deep-links).

## Connect and onboarding

The routes are `src/app/connect/{_layout,index,sign-in,ready,scan}.tsx`. The screens and
their rules live in `src/components/connect/`, with the pure rules in `connect-model.ts`.
The route table is in the [overview](routes.md#route-map). The flow has three steps,
counted by `StepDots` (`CONNECT_STEPS`): Start, Sign in and Ready.

### Step 1: Start

`/connect` renders `ConnectStart`. In the app, **Scan a QR code** comes first: the
screen's one primary button, full width and `lg`. The lead
(`onboarding.start.lead`) says where the QR is: the console's People > your name >
Pair a device, or an invite page. The address field follows under "Or enter the
server address" (`connect.server.orAddress`), with a `secondary` Continue. The web
player has no scanner, so its address field comes first, with **I have a pairing
link**. The frontend's `STYLEGUIDE.md` has the layout.

The address field asks the server who it is (`GET /server` through a bare
`ApiClient`) and shows a `ProbeNotice` with one of these:

- "Found &lt;name&gt;" with its version, **Sign in**, and **Try the demo** when
  `demo.enabled`.
- "Couldn't reach &lt;address&gt;", with a home-network hint when `looksLikeHomeAddress`
  holds. That check uses the same host rule as the server (see
  [`lan_url`](../server/configuration.md#home-address-lan_url)).
- The server's error.

#### Proxy headers on the connect screen

Off the served player, a **Proxy headers** toggle opens a `ProxyHeadersEditor`
for the address as the listener typed it (`typedUrl`, never the field after the
flow rewrites it to a plain-http fallback). The set is held in memory as the
session's `pendingProxyHeaders`, and only for an https origin. The flow's bare
clients are `connectClient(base)` (`src/api/connect-client.ts`) and
`probeServerId`, through `connectProxyHeaders(url)`: the pending set for that
origin, otherwise the set saved for that HTTPS origin. Signing out preserves it. The connect
screen shows a kept set for the address and lets the listener remove it.
The scanner hands a code back
to a new `ConnectStart`, which takes up the pending set, so a QR code pairs with
the headers when its address is the field's. The flow's layout drops the pending
set when the flow is left, and a sign-in saves it for the address (see
[Proxy headers](state-and-data.md#proxy-headers)).

#### Pairing links, QR codes and invite links

Native offers **Scan a QR code** (`/connect/scan`, `expo-camera`), on the start step
and as "No password? Scan a QR code instead" on the sign-in step. Every way into the
scanner goes through `openScanner` (`invite-handoff.ts`). Web offers **I have a
pairing link**, which takes a pasted link and parses it with `parsePairingScan`.

A scan from a reconnect's sign-in step keeps the reconnect. `openScanner(reconnectId)`
hands it over in memory, never as a route param, since a link can open that route
too. The scanner keeps it only for a code of that connection's paired or away
address (`scanReconnect`); any other address is a new connection. An invite code's
sign-in step gets it in memory (`holdReconnect`). A pairing code's `/connect` takes it
by the code's token (`holdScanReconnect`, `takeScanReconnect`), checks the address
again as it pairs, and `useLinkPairing` re-pairs that connection. The flow's layout
drops what nothing took when the flow is left (`dropConnectHandoffs`).

Both also take the console's **invite link**,
`https://<base>/connect#code=XXXX-XXXX-XXXX-XXXX`. `parseInviteScan` in
`src/lib/pairing.ts` reads it, and the server builds it in `inviteURL`. A `/web/connect`
link carries a pairing token. An invite link sets the pending server and opens the
sign-in step with its code filled in (`initialCode`). Opening the link again while
the step opens reuses that handoff. The code stays in memory and the step submits it
once discovery settles, provided the listener has left the field alone.

On the served player, a pasted pairing or invite link for **another server** sends
nothing. The player's CSP would block the call, and the failure would read as "Could not
reach the server". Instead the screen says the link is for another server and offers
**Open the link** (`Linking.openURL`).

A route `token` comes from a pairing link or QR. It carries `server` on native, and
`home` and `away` when the server sent them. Before exchanging the token, the
player reads `GET /server` at the chosen address to learn whether it marks its
`401`s. Concurrent attempts for the same link and reconnect share one exchange.

#### Remembered servers

Remembered servers that the person listening isn't signed in to show as one-tap
"Reconnect to &lt;name&gt;" rows. `knownToOffer` picks them over `useProfileConnections`,
from `src/lib/known-servers.ts`. For Add someone (`?profile=new`) it offers every
remembered server.

On native, a remembered server with a home address is asked who it is there first
(`reconnectAddress` calls `pickAddress`, [the pick rule](#the-pick-rule-srclibserver-addressts)).
A reconnect goes straight to sign-in unless the server runs a demo.

#### The served player

The production web player probes its own origin (`productionWebOrigin()`).
When `GET /server` returns a server ID, the player shows that server's sign-in
card with no address field or remembered servers. AudioSilo serves the player
with the CSP `connect-src 'self'`.

- "Add a server" is hidden while every connection is at the page's origin
  (`onlyOwnServer`).
- The sign-in step's "Another server" reads "Back" and goes back.

On a first visit, a `403`, `404` or successful response without a server ID
could also come from a static host. The player makes a same-origin `HEAD`
request for its own document (`playerAllowsOtherServers`). A readable document
without the server's CSP leaves the field free for another server.
If the CSP is present or the check fails, the player shows its own address
and the probe error. A reverse proxy that misroutes the API and strips the
CSP could look like a static host on first visit.
The Metro dev server (`npm run web`) keeps the address field.

### Step 2: Sign in

`/connect/sign-in` renders `SignInStep`. It signs in against the address in
`pendingServerUrl`, read once when the screen opens, in one of two ways. A grown
`SegmentedControl` picks the way, so both stay in view at 320 px (see
[Styling](styling.md#large-text-targets-and-screen-readers)):

- **Invite code.** `redeemCode` gets a pairing token. The following `exchange`
  claims an invite use. A refused code stays in the field with the reason.
- **Username and password.** `login` sends the trimmed username. An older
  server that rejects the sign-in key with `400` gets one login without it.

`exchange` and `login` both send `device_id`. The player generates a
random 16-byte sign-in key for each server address and stores its hex value in
`audiosilo.signInKeys` (`getSignInKey`). This lets the server recognize a
repeat password sign-in and lets the player recover an unanswered invite
exchange. Progress sync uses a separate device ID.

The step waits for discovery at the chosen address before enabling **Sign in**
or submitting a link's code. When the server advertises `unauthorized_mark`,
a marked `401` identifies the server's refusal even if a proxy replaced the
body. An unmarked `401` then identifies the proxy. If discovery fails, the
client uses its older-server classification. The step's bare client keeps a
wrong password from flagging a saved connection for reconnect. The form
prompts for missing fields before sending a request.

After an invite exchange that fails without a final refusal (no answer, a `408`,
a `429`, a `5xx` or a proxy's answer, as `isRefusedForGood` reads it), or any
failed retry, `keepUnansweredInvite` retains the pairing token in memory by
server address and normalized code. Back, reopening the step
and trying another code all preserve it. If the exchange included the key and
the player cannot save the resulting session, it keeps the pairing token too.
Submitting that code again sends the same token and key. The server can replace
the unused session bearer once within 60 seconds. Leaving the connect flow or reloading clears
the saved attempts. From 2.8.0 the retry survives that: the same code redeems again, and the
new token's exchange with the same key recovers the unused session within the minute (see the
[exchange reference](../server/api/reference.md#post-apiv1authexchange)).

On an older server's `400 "pairing_token is required"`, or a proxy's replacement
`400` page, the client resends once without `device_id`. If that reply is lost
or the session cannot be saved, the player remembers the failure and stops
there. A second exchange without a key could claim another use. See the
[exchange reference](../server/api/reference.md#post-apiv1authexchange).

#### How a refusal reads

`signInErrorText` in `sign-in-error.ts` puts a refusal in the app's words. It reads the
status and the request that failed (`SignInStage`):

| Answer | Says |
|---|---|
| Server `401` or `400` with no recognized reason at `redeem` | The code didn't work. |
| Unclassified server `401` or `400` on the first exchange | The invite is used up or expired. |
| Server `401` or `400` with no recognized reason at `login` | Wrong name or password. |
| `invite_used` or `invite_expired` on redeem or first exchange | All the invite's uses are taken, or the invite expired. |
| `invite_used_by_this_device` | This device already used the invite. Sign in with a password or ask for a new invite. |
| A retry gets a server `401` with no code or `invite_used`, or a keyless exchange to an older server got no answer | This device *may* already have used the invite. The player offers the same two alternatives. |
| The proxy refuses sign-in | Check the proxy headers for this address. |
| `member_disabled` | Its own sentence. |
| `429` | The wait in seconds under a minute, otherwise in minutes, from `Retry-After` when the server sent one (`connect.signIn.errors.wait`), else "Too many tries". |
| Anything else, such as no answer or a `5xx` | "Sign in failed". |

`sharedRefusalText` is the part a pairing link shares.

The step shows the "At home and away" card only when the device already knows both
addresses, which means a reconnect of a connection that has them. For a new server, the
addresses are known only once the code is redeemed, and that is the sign-in itself.

#### Single sign-on

The served player signing in to its own server (`onlyOwnServer(productionWebOrigin(),
[server])`) asks that server's `GET /server` once. While its `oidc` capability is
`true`, the step adds "Sign in with &lt;name&gt;" under the sign-in button
(`oidcButtonName`: `auth.oidc.name`, else "Sign in with single sign-on"). The app,
the Metro dev server and a player on another origin never offer it, because the
server hands the sign-in over in a cookie on its own origin.

The button is a full page load of `client.oidcStartUrl(tag)`
(`/api/v1/auth/oidc/start?return=web&intent=<tag>`, the tag described below). The server lands the browser on
`/web/connect?oidc=1&flow=<key>` (`oidcReturnOrigin` tells the route and the
screen apart from a pairing link, which wins). The key names this tab's sign-in
on the server and grants nothing. `ConnectStart` takes `oidc` and `flow` off the
address first, so a reload doesn't finish again, and keeps the key only in
memory for **Try again**. Then `finishOidcSignIn` calls
`client.oidcFinish(deviceName, intent, flow)` and `finishConnect`. The service
worker never writes a page whose address carries `flow` or `token` into Cache
Storage (`UNKEPT_PAGE_PARAMS` in `public/sw.js`), since each is one-time. A refusal shows above the served card (`oidcFinishText`):

| Answer | Says |
|---|---|
| `429` or `member_disabled` | as every sign-in words them (`sharedRefusalText`) |
| `oidc_no_sign_in` | there is no sign-in to finish in this browser |
| `oidc_sign_in_expired` | the sign-in expired or was already used |
| `oidc_intent_mismatch` | the sign-in wasn't the one started on this device (`notThisTrip`) |
| `400` to a finish that named a tag | the server needs updating before single sign-on can add someone from kids mode (`needsUpdate`) |
| no answer | the server couldn't be reached |
| a session the device couldn't keep | the sign-in is spent, so sign in again |
| anything else | signing in didn't finish |

Some failures leave the sign-in on the server, which keeps its done cookie for
a minute (`OIDC_DONE_MS`, the server's `oidcDoneTTL`). For those the card offers
**Try again**, which sends the same finish from memory, with the same `flow`
(`oidcRetryWait`):

- no answer at all, a `408` or a `5xx`, at once;
- a `429`, once its `Retry-After` has passed, when that ends inside the minute.

A refusal (a `400`, `401` or `403`) cleared the cookie, so it gets no retry. Once
the minute is over (`oidcDoneLeft`), a failure the server would have kept the
sign-in through reads as an expired sign-in. Every failure without a retry ends
with "Sign in again", except `needsUpdate`, which says to update the server or
sign in another way, since signing in again would end the same way. A session that answers once the connect screen
has gone is signed out again, never kept.

**What the flow is for survives the trip** (`src/components/connect/oidc-intent.ts`).
The trip is two full page loads, so nothing in memory survives it. As the sign-in
step leaves for the provider, `holdOidcIntent` writes the flow's intent to the tab's
`sessionStorage`, stamped: a grown-up's pass through kids mode
(`kidsConnectAllowed`), "Add someone", a signed-out visit's book, and a reconnect's
connection with the address its sign-in step signed in through. The connect layout
reads it as it opens, and only on the return (`peekOidcIntent`, when
`oidcReturnOnLoad` reads `/connect?oidc=1` and no other route of the flow). The
stamp lasts 10 minutes (`MAX_AGE_MS`, the server's ten-minute trip limit), and the
layout drops the intent as the flow is left. `resumeConnectIntent` puts "Add
someone" and the book back once the profiles are read.

The intent also holds the trip's **tag** (audiosilo#202). `holdOidcIntent` makes
32 random bytes in hex per trip and returns them for the start URL's `intent`. The
server carries the tag through the provider and echoes it, once, on the finish of
the sign-in that trip completed (`AuthSession.intent`; the server's rules:
[the trip's tag](../server/auth-and-security.md#the-trips-tag)). When the tab can't keep the
intent, no tag is sent and any earlier trip's intent is removed. Three things end a
held trip early:

- every page load that isn't the return, on any route (`endOidcTripOnLoad` in
  `oidc-return.ts`, run by the root layout's module before anything renders),
  because the server's start URL sent again from the history would complete the
  trip while its tag is held;
- the server's own connect page, which removes `audiosilo.oidcIntent` when a trip
  ends there with no sign-in;
- a page restored from the browser's back/forward cache: the connect layout ends
  the pass in memory on a persisted `pageshow` and holds that as state
  (`passEnded`), so kids mode takes the flow back, and the layout drops the held
  intent as the flow is left.

The layout (`oidcReturnOnLoad`) and the screen (`ConnectStart`) tell a return by
one rule (`oidcReturnOrigin`) over params shaped alike, so `?oidc=1&token=&token=x`
can't hold kids mode back for a finish that never runs.

- **The grown-up's pass** is never put back by the address alone, because a
  `/connect?oidc=1` typed after a trip abandoned at the provider would open the
  flow for a child. Nor is it put back by any session: with the provider still
  signed in, the server's start URL typed in the tab finishes a sign-in too. The
  layout holds kids mode back for the return's own screen, which shows a spinner
  and finishes the sign-in. While a pass waits, `client.oidcFinish` sends the tag
  it expects (`oidcPassTag`, the request's `intent`), so the server refuses any
  other sign-in with `403 oidc_intent_mismatch` and makes no session.
  `finishOidcSignIn` then settles the pass (`settleOidcPass`):
  - a session that echoes the trip's own tag gives the pass back before
    `finishConnect`;
  - any refusal leaves kids mode to take the flow back, with the reason as a
    toast (the table above: `notThisTrip` for `oidc_intent_mismatch`);
  - a `400` means a server from before the tag, which refuses the unknown field
    and makes no session (`needsUpdate`);
  - a session with no echo all the same is signed out again, with the
    `needsUpdate` toast (`notThisTrip` when the trip left with no tag).

  A sign-in with no pass waiting sends no tag and never reads one, so it works as
  before on old and new servers.
- **The reconnect** goes to `finishConnect` only for the origin the return is at
  (`takeOidcResumed`) and only with the server's session. A `?reconnect=` in the
  return's address does nothing.

### Step 3: Ready

`/connect/ready?connection=` renders `ReadyScreen`. It shows:

- "Your library is ready."
- The library sentence (`readyLine`). It is built from the library names and
  `bookTotal`: each library's authors list's
  [`total_books`](../server/api/reference.md#get-apiv1librariesidauthors--get-apiv1librariesidnarrators)
  summed (under `browse_people`); from an older server, its `books` counts plus
  `unknown`, which counts a co-authored book once per author. Null without
  `browse_people`, and until every list has loaded.
- The listener's latest place on that server (`latestPlace`), once its chapters are read, so
  its percent doesn't change on screen. If the chapters haven't arrived after 2 s, the place
  shows without them (`useHoldFigures`, shared with Home's Now card).
- The "At home and away" card when the server has both addresses.

Start listening leaves onboarding. When a place came with the listener, it plays that
book from that place through `usePlayBook`, in the full player on a phone and the docked
bar wider. Browse the library dismisses to `/library`.

### `finishConnect`: every way in ends here

**Every way in ends in `finishConnect`** (`finish-connect.ts`): a pairing link or QR, an
invite code, a password, single sign-on, the demo. It stores the connection through `setSession` with:

- the server's own name when the flow knows it, from the probe or the redeem payload's
  `server_name`. A connection made by a link is not named after its host.
- the addresses the link (`linkAddresses`) and the answer taught, merged there once
  (`mergeAddresses`).

Where the flow goes next:

- The device's **first** connection shows `/connect/ready`. Only a first step that still
  works stays under it: `/connect` with no token (`firstStepSpent` in
  `finish-connect.ts`). Otherwise the ready screen is the flow's only step,
  so Back leaves for the app and never lands on a spent sign-in step or a used link. The
  ending also records the pairing tokens of its steps as SHA-256 digests, in memory and the
  tab's `sessionStorage` (`endLinkTokens` and `linkTokenEnded` in `invite-handoff.ts`), and
  `/connect` opens no link for a recorded token: a signed-in listener goes Home with
  nothing exchanged, after a reload too.
- An added server goes straight back with `leaveOnboarding()`.
- A link that names a book ends on its page instead
  (see [A link that names a book](#a-link-that-names-a-book)).
- Whenever the person listening is in kids mode afterwards (a kid's account signing in,
  described below), the flow goes straight to `/kids`, with no "Your library is ready.".

#### When a link's exchange fails

A link's failed exchange is described in the app's words, never the server's. **One
classifier** (`pairFailure` in `use-pairing.ts`) reads the error once for both the words
and what the failure means for the link (`PairOutcome`), so the two can't disagree.

When `pairFailure` returns **refused**, the player stops retrying the link.

- `sharedRefusalText` names the server's reason, including
  `invite_used_by_this_device` for a device whose session from that invite is still live
  and can't be retried.
  If a keyless exchange to an older server got no answer, the player
  says this device may already have used the invite.
- A server `401` without a recognized reason, or a `410`, is "This pairing link has expired or was already used..."
  (`pairingRefused`).
- Any other, a `409` without a code among them, is "This pairing link can't be used..."
  (`pairingUnusable`).
- A failure after the exchange answered is refused too. The token is spent, but this
  device couldn't keep the session: "This link was used, but signing in didn't finish.
  Ask for a new link." (`pairingSpent`).

**Temporary** means the same link can work later:

- A proxy's `401` or `403` points to the proxy headers for this address.
- A `429` names the remaining seconds under a minute, otherwise minutes. When the wait ends the
  text invites another try. Without `Retry-After` it says "Too many tries".
- A `5xx` or another non-`4xx` status is "The server couldn't finish pairing..."
  (`pairingServerError`).
- A `408` or no answer is "Could not reach the server to finish pairing.", or the
  self-signed certificate sentence where that may be why (`selfSignedMayBeWhy`).

After a refusal the player removes the route's `token`. The server's own player
shows its card again for a link to its own origin. Elsewhere (the app, a static
host, a link to another server) the field keeps the link's address. A temporary failure offers
**Try the link again**. Once the first exchange has been sent, this button
uses the original address, token and sign-in key.

### A link that names a book

A connect link can name a book to end on: `book=<library_id>&path=<rel_path>`. Beside
`token` and `sid`, it carries `uid=<user id>`, the user its token was minted for. The
admin console's **Listen in player** builds one
(`/web/connect?token=…&sid=…&uid=…&book=…&path=…`, same origin), and nothing else does
yet.

`parseConnectBook` (`src/lib/paths.ts`) reads it. `book` must be a positive integer and
`path` non-empty; otherwise the link names no book and the flow ends as it always does.
The book travels on the `PairingScan` as `book` and `userId`. Both the route's params and
a pasted link (`parsePairingScan`) fill it the same way, so a pasted link behaves as the
opened one. The flow rebuilds the destination with `bookHref` and never follows a URL
from the link, so there is no open redirect.

Then one of two things happens:

- **Already signed in as that user there.** `signedInAs` in `connect-model.ts` looks for
  a connection on the `sid` server whose `user.id` is `uid`, whose token is not refused
  and with no `needsReconnect`. When it finds one, there is no exchange:
  - `useLinkPairing.pair` checks this first. When the session read failed at launch, it
    reads the connections again, as `finishConnect` does.
  - It then asks `GET /me` with the stored token at the connection's own address, never
    the link's, and ends on the book.
  - The unused token expires by itself, and no second session (or "new device" notice)
    is made at each press.
  - A 401 there means the token was revoked, and the flow falls through to the exchange.
    A server that doesn't answer still opens the book.
  - "Add someone" never skips, so the exchange switches to that person.
- **Otherwise** the token is exchanged as for any link. `finishConnect`'s `book` ends the
  flow on the book's page (`router.dismissTo(bookHref(…))`) instead of `/connect/ready`
  or Home, first connection or not.

Both end through `endConnect` (`finish-connect.ts`), the flow's one ending, so kids mode
still wins (`/kids`) either way.

Native is unchanged, because no link it receives carries `book`.

### Kids mode and the sign-ins that skip `finishConnect`

**Kids mode never runs the flow.** `src/app/connect/_layout.tsx` is the one gate (see
[Kids mode](kids-mode.md#the-route-and-its-guard)). A kid's account placed for the first
time on this device starts in kids mode (`kidsOnForKidAccount`, see
[Kids mode](kids-mode.md)).

Two sign-ins skip `finishConnect`:

- the public demo landing (`src/app/demo.tsx`), which calls `setSession` itself so its
  QR stays on screen.
- a household member signed in beside the owner (`addMemberHere`, or `renewMemberHere`
  when signed in again; see
  [Signing a member in here](household.md#signing-a-member-in-here)).

### What a sign-in stores (`repairPlan`)

`repairPlan` chooses the saved address from the server and account that answered.

- **The same server and account.** When `server_id` and the signed-in user match,
  the player keeps the connection id, its downloads, listening places and settings.
  - A sign-in at an HTTPS address upgrades a saved HTTP `serverUrl`, even when
    the connection already knows the HTTPS address as `away`.
  - The connection keeps its saved HTTP URL if the HTTPS address is its `home`
    in either the stored addresses or the sign-in answer. It also keeps that URL
    if a pairing link succeeds only at its HTTP fallback.
  - Signing in over HTTP keeps a saved HTTPS URL. Within the same scheme,
    a sign-in at a known address keeps the saved URL and a new address can replace it.
- **A new person, a remembered server after sign-out, or a confirmed server reset.**
  A sign-in through a known address can reuse the previous paired URL. When that
  URL was HTTP and the account signs in over HTTPS, the connection saves the
  HTTPS address that answered, even if it is the home address. A pairing link
  with an HTTPS base can reuse the previous HTTP URL only when its fallback
  signed in at that URL itself (`lentUrlAfterSignIn`). Another person gets a separate connection.
- **After a reset**, when the banner's connection, reached through its paired or
  away address, answers with a new `server_id` for the same person, the player
  carries the known addresses over and checks home against the new `server_id`
  before using it. When the sign-in upgrades the
  paired URL, `finishConnect` looks for dead identities at both the URL it saves
  and the former paired URL (`staleAt`). It retires only the re-pairing person's
  old connection. The new one takes its place in their profile. See
  [how the session store handles stale identities](state-and-data.md#signing-in-setsession).

`setSession` checks the saved URL again while writing the connection list. For
the signer's existing account, `savedUrlAfterSignIn` preserves an HTTPS upgrade
that another sign-in already saved. After merging the known
and returned addresses, `addressesAfterUpgrade` can fill an empty `home` with
the old HTTP URL. It does this only if `looksLikeHomeAddress` recognizes the old
address as local and the new HTTPS address as nonlocal. The usual
[home address check](#the-pick-rule-srclibserver-addressts) runs before the app uses it.
If the saved URL or previous pick is HTTP and the account signed in over HTTPS,
`finishConnect` sets the HTTPS pick before storing the session. If storage fails,
it restores the previous pick only if the router has not already chosen another.

### The bounce, the reconnect banner and the screens

`/connect` bounces when there is nothing to add: an authenticated user without `?add=1`,
a `?token=` or a sign-in mid-flow. It decides this when it opens and when it is back on
top, never while another screen of the flow is over it.

The **reconnect banner** (`src/components/layout/reconnect-banner.tsx`) sets
`pendingServerUrl` to the address the connection uses now (`effectiveUrl`) and opens the
sign-in step. It hands the step the connection it re-pairs in memory, bound to that
address (`holdReconnect`). The step takes it once as it opens (`takeReconnect`). It is
never a route param, because a link can open `/connect/sign-in` and must not name the
connection a sign-in replaces, so a `?reconnect=` there does nothing.

The connect screens are full screens. `ConnectFrame` shrinks its column by the keyboard
overlap, and `ConnectInput` scrolls the focused field into view (`revealOffset`). Use
both for any new field there, because Android is edge to edge and the window doesn't
resize. The phone's cover panel (`CoverFan`, `cover-cascade.tsx`) is generated art, so
never put fake titles on it.

## Home and away addresses

A server may have two addresses:

- a **home** address: its address on the household network, often plain `http`, and
  only reachable at home.
- an **away** address (`public_url`), reachable from anywhere.

The server side, how each is chosen, is in
[Configuration](../server/configuration.md#home-address-lan_url).

### What the device keeps

`Connection.addresses?: ServerAddresses` (`{ home?, away? }`) is persisted with the
connection metadata. It comes from:

- the pairing link's `home=` and `away=` params (`parsePairingScan`),
- the redeem payload,
- the exchange, login or demo answer.

Each is cleaned once where it arrives, by `cleanAddresses` in `parsePairingScan` and in
the `ApiClient` methods that return them. A clean address is an `http(s)` URL with its
scheme, normalised, and `home` is dropped when it equals `away`.

- `setSession` merges what it is given with what the connection already knew (or, for a
  sign-in after signing out, what the remembered server knew). It keeps that when the
  answer has none.
- `mergeAddresses(prior, fresh)` treats an answer's `away` as authoritative. It **keeps**
  a known `home` when an answer lacks one, because the server derives the home address
  from the request, so an answer read through the away address cannot know it.
- `learnAddresses(id, fresh)` stores a `GET /addresses` answer the same way, merged with
  what the connection had, so a `home` survives an answer read away from home. The
  remembered server (`known-servers.ts`, `rememberAddresses`) learns the merge too, so a
  reconnect after signing out can still start at home.
- Automatic switching picks an address in memory. A [sign-in](#what-a-sign-in-stores-repairplan)
  can update the saved `serverUrl`.

### The pick rule (`src/lib/server-address.ts`)

The rule is pure and tested:

- No `home`: use `serverUrl`.
- With a `home`, ask `GET <home>/api/v1/server` **without a token**. Use `home`
  only when it answers with this connection's `server_id`.
- If home fails the check, use `away`, else `serverUrl`. An HTTP `away` replaces an
  HTTPS `serverUrl` only after the same tokenless check there (`fallbackAddress`).
  Each check is `probeServerId` (`src/api/server-id-probe.ts`) with a 2.5 s
  timeout (`PROBE_TIMEOUT_MS`).

**At the server's start gate.** While its database opens or migrates, the server answers
`/server` with 503 `server_starting` and no `server_id`. `probeServerId` resolves that as
`PROBE_STARTING`, and `pickAddress(c, probe, current)` treats it this way:

- A starting answer never picks an address fresh. With no `server_id` to compare, it
  counts as no answer, so a starting home is passed over as when it fails the check.
- It keeps the address in use (`current`, home or an HTTP away address over an HTTPS
  `serverUrl`) only when a probe already proved that address on this network. The runner
  keeps that proof in `proven` and passes `current` only for it. Leaving would strand the
  connection on an away address that may not loop back in until the next home check.
- The proof is never the fallback, even when that is a home URL the connection was paired
  at, and the runner starts with none, so a paired home URL at launch is unproven. It is
  forgotten on any network event (a move in `leaveHome`, any other change in
  `forgetProofs`), on return to the foreground, when the connection is removed and when the
  runner stops. One Wi-Fi to another can hand the device the same IP address and raise no
  move, and a box at the same private IP there could answer at a start gate.

Keeping the address does not mark the connection up. Reachability counts the starting 503
as no answer (`isNoAnswerError`), so the connection still shows offline, and the first 200
marks it online and refetches its queries through `onReconnect`
([Reachability](state-and-data.md#reachability-srcapireachabilityts)).
`pairingFallback` passes no `current`, so pairing still needs a real `server_id` from home.

Any other answer that names no server is no answer as well: the rate limit's 429 on
`/server`, or a proxy's 502 for a server that is down. The phone moves to its away
address then, even from a proven home. A home at its start gate at launch is never
proven, so the phone leaves it for away as well until the next home check
(`HOME_RECHECK_MS`) finds it ready.

The connection client also checks each successful `/server` read before using
its flags (`acceptsServerAnswer`, `src/api/connection-clients.ts`). It takes the
answer only from the connection's current `effectiveUrl`, only when it names
the connection's `server_id` and only with a `capabilities` object. Anything else
fails the read
(`UnexpectedServerAnswerError`, which leaves reachability as it was):

- a late answer from an address the connection has left, or one with no `server_id`;
- another `server_id` at the paired address or the away address, which also marks
  the connection `server-reset`;
- another `server_id` at an address known only as home, which asks for no sign-in:
  another network can have another AudioSilo at the same private address.

The listening outbox's rollback checks its `/server` answer the same way
([Offline](offline.md#listening-sync-the-outbox)). A kept answer restored at launch
has no address, so it is checked by its `server_id` alone and never marks a reset
([The kept `/server` answer](state-and-data.md#the-kept-server-answer-srcapiserver-snapshotsts)).

:::danger[Never send a token to an unverified address]
A home address is a private IP or a local name, and another network can have a
different machine at the same address. A connection's token goes to its home address,
or to an HTTP away address in place of an HTTPS `serverUrl`, only after a tokenless
probe there answered with that connection's `server_id`. Such a pick is dropped the
moment the device changes network, before anything else is sent. Any new code path that talks to a home address must keep this order.
:::

### Pairing at a self-signed server's home HTTP

A server on its own (self-signed) certificate also answers plain HTTP to the home
network ([Home HTTP](../server/configuration.md#home-http-tlshome_http)). Its pairing
links carry `home=http://<host:port>` beside an `https://` base, plus the server's id as
`sid=`, which `parsePairingScan` reads into `PairingScan.serverId`.

Before sending the pairing token, `useLinkPairing` asks the HTTPS base for
`GET /server`. If discovery fails to connect, `pairingFallback` considers the
home address. An HTTP error from the base rules the home address out. Home qualifies
when all of these hold:

- The app is native, because an https page can't call http.
- The failure is not a timeout, because a host that never answered would only time out
  again.
- The base is https and the home is plain http on the **same host and port**. An absent
  port is 443 for https and 80 for http.
- The link carries a `sid`.
- A tokenless `GET <home>/api/v1/server` answers with exactly that id.

The app then uses the verified home's sign-in key for the exchange and any
retry. The exchange's own `server_id` must match too. For a first pairing, the app
saves the HTTPS base as `serverUrl` and the verified HTTP address as `home`; a
later sign-in follows [What a sign-in stores](#what-a-sign-in-stores-repairplan).
`finishConnect` sets the home pick (`answeredAt`) before the connection is
stored, so its first requests go home. The address runner then keeps that pick by the
usual probe.

Android allows cleartext for this (`expo-build-properties`
`android.usesCleartextTraffic`). iOS's default ATS allows local networking (IP
addresses, `.local` and single-label names), but not a `.lan` or `.home.arpa` name.

When pairing or the address field can't reach an https server at all, the message
names a self-signed certificate as a likely cause. `selfSignedMayBeWhy` decides this:
native, https, not a timeout, and no http retry was made.

A watch gets its pairing token from the phone in a `pair` message rather than a
link, and follows the same rules in Swift (`Core/AddressPicker.swift`) or Kotlin (`wear-core`'s
`AddressPicker.kt`). Once signed in, it is stricter. Every address, not only home, must answer as the
server before the token goes there. See [Apple Watch](apple-watch.md#the-message-contract) and
[Wear OS](wear-os.md#sign-in).

### Where the pick lives (`src/api/address-route.ts`)

The pick is **in memory only**. `useAddressRoute` holds `{ [connectionId]: url }`, and
an absent entry means `serverUrl`.

`effectiveUrl(c)` is the address a connection's requests go to now (`pickedUrl`). That is
the pick while it is still one of the connection's own addresses (`isOwnAddress`), else
`serverUrl`. `ApiProvider` and `resolveClient` (`src/api/connection-clients.ts`) are the
**only** places that build a connection's client, and both build from `effectiveUrl`, so
media URLs follow too. Never build a client from `serverUrl` directly.

`useActiveAddress(cid)` gives `{ url, kind: 'home' | 'away' | 'paired' }` for UI, with
`ADDRESS_KIND_LABEL` and `ADDRESS_IN_USE_LABEL` for the words.

**The web player never switches.** The server serves it same-origin, so `pickedUrl`
always returns `serverUrl` there and the runner doesn't start.

### The runner (`src/api/address-runner.ts`)

`startAddressRouting()` starts once from the root layout, on native only, and re-picks
each connection's address at these times:

- At launch.
- When the app returns to the foreground. It reads the network first, since the device
  may have moved while suspended.
- When the network changes (`expo-network`).
- When a connection's URL or addresses change.
- At once when the reachability tracker marks a connection offline. The tracker's probe
  loop then runs through the client built on the new address.
- Every `HOME_RECHECK_MS` (90 s) while the app is in the foreground, for a connection
  away from its home address. Walking in the door raises no event the runner hears:
  Wi-Fi joins without a type change, and the app stays open. The runner makes one probe
  per connection at a time, and none in the background.

`leaveHome()` runs when the device leaves its network. That is `movedNetwork` (another
network type or no connection) or `ipChanged` (another IP address of its own, such as one
Wi-Fi network to another). It drops a home pick or an HTTP away pick that needed
an identity check. The connection uses its away address if that needs no check,
otherwise `serverUrl`, while the runner checks addresses on the new network.

A per-connection generation counter discards a probe that a newer re-pick, or a change
to the connection, overtook.

The runner also refreshes what the device keeps. `refreshAddresses(cid)` reads
`GET /addresses` from a server with the flag (`addressesQuery`, `skipToken` without it)
at launch, for a new connection and on reconnect, and stores the merge
(`learnAddresses`).

**The playing book.** A streamed book's track URLs are baked in when it loads
(`book-queue.ts`). When its connection's address changes, `followPlayingBook` restarts it
in place, at its position and speed, through the existing `startBookInPlace`, with no
change to the playback internals. It restarts only a streamed book that is placed and is
playing or trying to (`playing`, `loading`), once per load and address. A paused book
moves at the listener's next press on play, and a downloaded book plays from the device
either way. It doesn't restart the book while a start of the listener's is on its way
(`startUnderWay`). If [a later press](playback.md#last-press-wins) ended the restart and the
book is still loaded, the runner tries again at a later report.

### In the UI

`AddressesCard` (`src/components/layout/addresses-card.tsx`) is the one "At home and
away" card:

- Connect's sign-in step and ready screen show it when the server has both addresses.
- The Account page shows whichever addresses it knows, from `connection.addresses`
  merged with `useServerAddresses` (on the web, the only refresh). On native it also
  shows which one is in use (`inUse`, from `useActiveAddress`).
