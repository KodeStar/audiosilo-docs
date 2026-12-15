#!/usr/bin/env bash
#
# Regenerates the documentation screenshots end-to-end:
#   1. builds the AudioSilo server from the sibling repo,
#   2. seeds a small public-domain library (LibriVox; cached in .cache/library),
#      the generated files of one book (2b) and three made-up podcast shows
#      (2c, .cache/podcasts: feed.json, cover and short silent episodes, two
#      of them left off the server; capture-web.mjs adds it as a podcast
#      library for its podcast shots and removes it again), one book's
#      EPUB (2d, fetched once from Project Gutenberg), another's EPUB with
#      the read-along map a Bridge made for it (2e), a second recording of
#      Alice (2f, .cache/recordings; capture-web.mjs copies it into the
#      library for its pass and removes it again) and The Gift of the Magi
#      for the narration EPUB's shots (2g, .cache/narration, likewise),
#   3. starts a demo-mode server (port 8790) serving the frontend's web export,
#      plus a second --setup instance (port 8791) for the first-run setup shots
#      (the --setup page and the console's "Set up your server" flow),
#   4. builds the AudioSilo Meta data artifact + site and starts a local
#      metaserve (port 8795) for the meta.audiosilo.app site captures,
#   5. runs the Playwright captures (web player + admin console + public pages
#      + the first-run setup flow + the meta site), and starts a real Bridge
#      (from the BRIDGE checkout, when there is one) for its own page's shots,
#   6. backfills placeholders for anything not captured.
#
# Prereqs: Go 1.26+, Node 24, ffmpeg/ffprobe, sqlite3, openssl, `npm install` +
# `npx playwright install chromium` in this directory. The web export at
# FRONTEND/dist (below) is built with audiosilo-server/scripts/build-web.sh when
# it is missing; an existing one is used as it is.
# The meta section also needs yarn (for the sibling audiosilo-meta site build)
# and the sibling audiosilo-meta-community clone, whose CC BY-SA layer
# (characters, recaps, descriptions) is composed into the data artifact exactly
# as the real release does; once its caches are warm, only remote cover images
# touch the network.
#
# Env knobs: MAX_FILES (chapter files per seeded book, default 3),
#            SKIP_SEED=1 (reuse the cached library as-is),
#            SKIP_META=1 (skip the meta site stack + its captures),
#            LISTEN_MINUTES (how long the provisioned listeners play before
#              the Activity shots, default 8 - see README.md),
#            META=<dir> (the audiosilo-meta checkout, default the sibling
#              clone - point it at a worktree to capture an unmerged branch),
#            MIRROR_META=<dir> (the audiosilo-meta checkout whose artifact
#              seeds admin/system-mirror.png's local copy, default META; use
#              one whose schema the server reads - see README.md),
#            META_COMMUNITY=<dir> (the audiosilo-meta-community checkout,
#              default the sibling clone; its data/ is composed in),
#            SKIP_ADMIN=1 (skip the admin console build + admin/public
#              captures, for a web-player-only run),
#            SERVER_BIN=<file> (a server binary built elsewhere, used as it
#              is: nothing is built into the SERVER checkout; the admin
#              console it embeds is whatever that build had, so pair it with
#              SKIP_ADMIN=1 unless it was built with one),
#            SERVER=<dir> / FRONTEND=<dir> (the audiosilo-server and
#              audiosilo-frontend checkouts, default the sibling clones - point
#              them at worktrees to capture unmerged branches; FRONTEND/dist
#              is built when missing, else used as it is, so rebuild it after a
#              frontend change; relative paths are taken from where run.sh
#              starts),
#            WEB_DIR=<dir> (use a web export built separately from FRONTEND),
#            BRIDGE=<dir> (the audiosilo-bridge checkout, default the sibling
#              clone; without it the Bridge page shots keep
#              their previous images), SKIP_BRIDGE=1 (skip them anyway),
#            BRIDGE_VERSION (the version the Bridge page shows, default the
#              checkout's git describe; set the release's, e.g. 0.3.0),
#            SHOTS_PORT / SHOTS_SETUP_PORT / SHOTS_META_PORT /
#              SHOTS_MIRROR_PORT / SHOTS_BRIDGE_PORT / SHOTS_AUDIBLE_PORT /
#              SHOTS_OIDC_PORT / SHOTS_OIDC_IDP_PORT (default
#              8790 / 8791 / 8795 / 8792 / 8793 / 8794 / 8796 / 8797 - move them
#              when a run in another checkout holds those ports; two runs in one
#              checkout share .cache/ and clash).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
WORKSPACE="$(cd "$HERE/../.." && pwd)"
# Checkouts given as relative paths are taken from where run.sh starts: make them
# absolute before any step runs from another directory (`cd "$SERVER"`, `cd "$META"`).
abspath() { case "$1" in /*) printf '%s\n' "$1" ;; *) printf '%s\n' "$PWD/$1" ;; esac; }
SERVER="$(abspath "${SERVER:-$WORKSPACE/audiosilo-server}")"
SERVER_BIN="$(abspath "${SERVER_BIN:-$SERVER/bin/audiosilo}")"
FRONTEND="$(abspath "${FRONTEND:-$WORKSPACE/audiosilo-frontend}")"
WEB_DIR="$(abspath "${WEB_DIR:-$FRONTEND/dist}")"
META="$(abspath "${META:-$WORKSPACE/audiosilo-meta}")"
MIRROR_META="$(abspath "${MIRROR_META:-$META}")"
META_COMMUNITY="$(abspath "${META_COMMUNITY:-$WORKSPACE/audiosilo-meta-community}")"
BRIDGE="$(abspath "${BRIDGE:-$WORKSPACE/audiosilo-bridge}")"
CACHE="$HERE/.cache"
LIBRARY="$CACHE/library"
DATA="$CACHE/data"
SETUP_DATA="$CACHE/setup-data"
PORT="${SHOTS_PORT:-8790}"
SETUP_PORT="${SHOTS_SETUP_PORT:-8791}"
META_PORT="${SHOTS_META_PORT:-8795}"
MIRROR_PORT="${SHOTS_MIRROR_PORT:-8792}"
BRIDGE_PORT="${SHOTS_BRIDGE_PORT:-8793}"
AUDIBLE_PORT="${SHOTS_AUDIBLE_PORT:-8794}"
OIDC_PORT="${SHOTS_OIDC_PORT:-8796}"
OIDC_IDP_PORT="${SHOTS_OIDC_IDP_PORT:-8797}"
OIDC_DATA="$CACHE/oidc-data"
MIRROR_DATA="$CACHE/mirror-data"

mkdir -p "$CACHE"

# The meta artifact composes the community layer (section 4), so check for it
# before anything slow runs rather than after the server stack is up.
if [ "${SKIP_META:-0}" != "1" ] && [ ! -d "$META_COMMUNITY/data/works-community" ]; then
  echo "no community data at $META_COMMUNITY/data/works-community"
  echo "  the meta shots need the sibling audiosilo-meta-community clone:"
  echo "  run scripts/bootstrap.sh at the workspace root (or clone"
  echo "  KodeStar/audiosilo-meta-community there), or point META_COMMUNITY"
  echo "  at a checkout - or set SKIP_META=1 to skip the meta shots."
  exit 1
fi

# ── 1. Server binary ────────────────────────────────────────────────────────
# The admin console (admin-ui) is embedded at build time and never committed,
# so build it first or /admin serves a "console not built" page.
if [ "$SERVER_BIN" != "$SERVER/bin/audiosilo" ]; then
  [ -x "$SERVER_BIN" ] || { echo "SERVER_BIN $SERVER_BIN is not an executable"; exit 1; }
  echo "==> using the prebuilt server $SERVER_BIN"
else
  echo "==> building the admin console + audiosilo-server"
  if [ "${SKIP_ADMIN:-0}" != "1" ]; then
    "$SERVER/scripts/build-admin.sh" --build-only
  fi
  (cd "$SERVER" && go build -o bin/audiosilo ./cmd/audiosilo)
fi

# ── Web export ──────────────────────────────────────────────────────────────
if [ ! -f "$WEB_DIR/index.html" ]; then
  if [ "$WEB_DIR" != "$FRONTEND/dist" ]; then
    echo "WEB_DIR $WEB_DIR does not contain a built web export (index.html)"
    exit 1
  fi
  echo "==> no web export found; building via scripts/build-web.sh"
  (cd "$SERVER" && FRONTEND_DIR="$FRONTEND" DEST="$WEB_DIR" scripts/build-web.sh)
fi

# Whether SHOTS_ONLY (see lib.mjs) keeps <file>: unset keeps everything, else
# one of its comma-separated prefixes must start the path.
shot_wanted() { # <file>
  [ -z "${SHOTS_ONLY:-}" ] && return 0
  local p
  for p in ${SHOTS_ONLY//,/ }; do
    case "$1" in "$p"*) return 0 ;; esac
  done
  return 1
}

# Whether SHOTS_ONLY keeps any manifest shot whose <field> is <value>: `capture
# setup`, `capture bridge`, `readalong true`, `audible true`, `narration true`.
manifest_wanted() { # <field> <value>
  (cd "$HERE" && FIELD="$1" VALUE="$2" node --input-type=module -e '
    import {SHOTS} from "./manifest.mjs";
    import {wanted} from "./lib.mjs";
    const {FIELD, VALUE} = process.env;
    process.exit(wanted(...SHOTS.filter((s) => String(s[FIELD]) === VALUE).map((s) => s.file)) ? 0 : 1);
  ')
}

# ── 2. Seed library (idempotent; ~8 short-capped books) ────────────────────
if [ "${SKIP_SEED:-0}" != "1" ]; then
  echo "==> seeding library into $LIBRARY (MAX_FILES=${MAX_FILES:-3})"
  MAX_FILES="${MAX_FILES:-3}" bash "$SERVER/scripts/seed-librivox.sh" "$LIBRARY" \
    alice_in_wonderland_librivox looking-glass_librivox \
    adventures_sherlock_holmes_rg_librivox hound_baskervilles_librivox \
    callofthewild_tc_1010_librivox scarlet_plague_0907_librivox \
    christmas_carol_1111_librivox art_of_war_librivox
fi

# ── 2b. Generated content (Bridge Phases 1a, 1c and 1e) ────────────────────
# One seeded book gets the files a Bridge leaves when it generates characters
# and recaps (sidecars.generate, which writes a description too):
# .audiosilo/characters.json and recaps.json (audiosilo-meta's model.Characters
# and model.Recaps, own words, fixtures/), description.json (an own-words,
# spoiler-free model.Description) and the bridge.json such a run writes (dated
# two days ago), for admin/book-description.png, admin/book-story*.png and
# web-player/book-about-generated.png. The Call of the Wild: no other shot shows
# its About, its Community card or its tabs, and its files describe nothing
# themselves, so the player's About falls through to the generated one. Written
# on every run (the cached library may predate it); the server only reads it.
GEN_BOOK="$LIBRARY/Jack London/The Call of the Wild"
if [ -d "$GEN_BOOK" ]; then
  mkdir -p "$GEN_BOOK/.audiosilo"
  for part in description characters recaps; do
    cp "$HERE/fixtures/call-of-the-wild.$part.json" "$GEN_BOOK/.audiosilo/$part.json"
  done
  node -e '
    const at = new Date(Date.now() - 2 * 86400e3).toISOString().replace(/\.\d+Z$/, "Z");
    const prov = {
      generator: "audiosilo-bridge", version: "0.2.0", kind: "sidecars.generate", job_id: 7,
      generated_at: at, source: "audio", work_id: "the-call-of-the-wild", inputs: [],
      description: {job_id: 7, generated_at: at, from: "opening_notes", chapters: 2, checked_against: "transcripts"},
    };
    require("node:fs").writeFileSync(process.argv[1], JSON.stringify(prov, null, 2) + "\n");
  ' "$GEN_BOOK/.audiosilo/bridge.json"
else
  echo "  ! no $GEN_BOOK: the generated content shots will fail"
fi

# ── 2c. Podcast shows (Bridge Phase 2d-1) ─────────────────────────────────
# The web player's podcast shots (web-player/library-shows.png, podcast-show.png,
# home-new-episodes.png, episode-fetching.png, phone-podcast-show.png) need a
# podcast library, which is only ever written by a Bridge. No Bridge runs here:
# seed-podcasts.mjs writes what one leaves in a podcast library root from
# fixtures/podcasts.json (own words, made-up shows): per show a feed.json (v1),
# a cover.jpg and a short silent mp3 per episode with its fetch pin read from
# that file, dated back from now (so the newest episodes are always within
# Home's 14 days). Two episodes (the serial's newest and the daily show's) have
# no file and no pin, so they are not on the server and playing one asks for a
# fetch. Rebuilt on every run (ffmpeg/ffprobe); the server only reads it.
# capture-web.mjs adds it as a podcast library through the admin API (and
# deletes it again before any other shot could show it).
PODCASTS="$CACHE/podcasts"
echo "==> seeding podcast shows into $PODCASTS"
(cd "$HERE" && node seed-podcasts.mjs "$PODCASTS") \
  || echo "  ! the podcast seed failed: the podcast shots will fail"

# ── 2d. An ebook (Bridge Phase 3b) ─────────────────────────────────────────
# A Christmas Carol gets its EPUB beside its audio, as a listener's folder holds
# one, for web-player/book-read.png and web-player/reader*.png: Project
# Gutenberg's public-domain edition (ebook #46), fetched once into .cache and
# copied in on every run (the cached library may predate it). The server's scan
# records it as the book's ebook; it only reads it.
# fetch_epub <gutenberg id> <cache file> <book dir> <epub name> <shots>: fetches
# Project Gutenberg's EPUB once into the cache file, then copies it into the book
# folder as <epub name> when it differs. Bounded (a stalled network never holds up
# the run) and checked to be a zip (an HTML page answered with a 200 is never
# cached as the EPUB). Fails when there is no EPUB to copy.
fetch_epub() {
  local id="$1" cached="$2" book="$3" name="$4" shots="$5"
  if [ ! -s "$cached" ]; then
    echo "==> fetching ${name%.epub}'s EPUB (Project Gutenberg)"
    if curl -fsSL --retry 3 --connect-timeout 20 --max-time 300 -o "$cached.part" \
        "https://www.gutenberg.org/ebooks/$id.epub3.images" \
      && [ "$(head -c 2 "$cached.part")" = "PK" ]; then
      mv "$cached.part" "$cached"
    else
      rm -f "$cached.part"
      echo "  ! the EPUB fetch failed (offline, or not an EPUB): no EPUB for the $shots shots"
      return 1
    fi
  fi
  cmp -s "$cached" "$book/$name" || cp "$cached" "$book/$name"
}

EBOOK_BOOK="$LIBRARY/Charles Dickens/A Christmas Carol"
if [ -d "$EBOOK_BOOK" ]; then
  fetch_epub 46 "$CACHE/a-christmas-carol.epub" "$EBOOK_BOOK" "A Christmas Carol.epub" reader || true
else
  echo "  ! no $EBOOK_BOOK: the reader shots will fail"
fi

# ── 2e. A read-along (Bridge Phase 3c) ────────────────────────────────────
# The Call of the Wild gets its EPUB (Project Gutenberg's ebook #215, fetched once
# into .cache) and the read-along map a real Bridge made for it, cut to the seeded
# audio files by seed-readalong.mjs (its header says how), for the manifest's
# `readalong: true` shots. Without the map, a run that wants any of them stops here
# (docs#200; seed-readalong.mjs says why).
RA_BOOK="$LIBRARY/Jack London/The Call of the Wild"
RA_EPUB="$CACHE/the-call-of-the-wild.epub"
RA_OK=0
if [ -d "$RA_BOOK" ]; then
  if fetch_epub 215 "$RA_EPUB" "$RA_BOOK" "The Call of the Wild.epub" read-along; then
    if (cd "$HERE" && node seed-readalong.mjs "$RA_BOOK" "$RA_EPUB"); then
      RA_OK=1
    else
      # A map left by an earlier run no longer fits this EPUB: drop it, so no other
      # shot shows a stale read-along.
      rm -f "$RA_BOOK/.audiosilo/readalong.json"
      echo "  ! the read-along map could not be written"
    fi
  fi
else
  echo "  ! no $RA_BOOK"
fi
if [ "$RA_OK" != 1 ]; then
  if manifest_wanted readalong true; then
    echo "stopping: the read-along shots need the map (leave them out with SHOTS_ONLY)"
    exit 1
  fi
  echo "  (no read-along shot is wanted: carrying on)"
fi

# ── 2f. A second recording of a work (server#241) ─────────────────────────
# Peter Yearsley's LibriVox recording of Alice's Adventures in Wonderland, a second
# recording of the seeded one, for the manifest's `recordings: true` shots. It is
# seeded into .cache/recordings, never the library: capture-web.mjs copies it into
# the library for its pass and removes it again. A copy a stopped run left there is
# removed first, so no other shot ever shows it.
RECORDINGS="$CACHE/recordings"
rm -rf "$LIBRARY/Lewis Carroll/Alice's Adventures in Wonderland"
if [ "${SKIP_SEED:-0}" != "1" ] && manifest_wanted recordings true; then
  echo "==> seeding a second recording of Alice into $RECORDINGS"
  MAX_FILES="${MAX_FILES:-3}" bash "$SERVER/scripts/seed-librivox.sh" "$RECORDINGS" \
    alice_wonderland_0711_librivox \
    || echo "  ! the second recording failed to seed: the recordings shots will fail"
fi

# ── 2g. A book for read-along from the narration (Bridge Phase 3d) ────────
# LibriVox's The Gift of the Magi, the recording a real Bridge wrote
# fixtures/gift-of-the-magi.readalong.epub from, for the manifest's `narration: true`
# shots. Like 2f it is seeded into .cache/narration, never the library: the capture
# scripts copy it in for their pass and remove it again (lib.mjs, withNarrationBook).
# A copy a stopped run left in the library is removed first.
NARRATION="$CACHE/narration"
rm -rf "$LIBRARY/O. Henry/The Gift of the Magi"
rmdir "$LIBRARY/O. Henry" 2>/dev/null || true
if [ "${SKIP_SEED:-0}" != "1" ] && manifest_wanted narration true; then
  echo "==> seeding The Gift of the Magi into $NARRATION"
  if bash "$SERVER/scripts/seed-librivox.sh" "$NARRATION" giftofmagi; then
    # Its MP3's artist tag reads "henry_o": an Audiobookshelf metadata.json names the
    # author as a listener's library would.
    printf '{"title": "The Gift of the Magi", "authors": ["O. Henry"]}\n' \
      > "$NARRATION/O. Henry/The Gift of the Magi/metadata.json"
  else
    echo "  ! The Gift of the Magi failed to seed: the narration shots will fail"
  fi
fi

# ── 3. Servers ──────────────────────────────────────────────────────────────
cleanup() {
  [ -n "${MAIN_PID:-}" ] && kill "$MAIN_PID" 2>/dev/null || true
  [ -n "${SETUP_PID:-}" ] && kill "$SETUP_PID" 2>/dev/null || true
  [ -n "${META_PID:-}" ] && kill "$META_PID" 2>/dev/null || true
  [ -n "${BRIDGE_PID:-}" ] && kill "$BRIDGE_PID" 2>/dev/null || true
  [ -n "${AUDIBLE_PID:-}" ] && kill "$AUDIBLE_PID" 2>/dev/null || true
  [ -n "${OIDC_PID:-}" ] && kill "$OIDC_PID" 2>/dev/null || true
  # Stopped before its folder goes, so nothing writes there meanwhile.
  [ -n "${MIRROR_PID:-}" ] && { kill "$MIRROR_PID" 2>/dev/null; wait "$MIRROR_PID" 2>/dev/null; } || true
  rm -rf "$MIRROR_DATA"
}
trap cleanup EXIT

# The first-run admin password a server printed to <log> ("" when it didn't).
admin_password() { # <log>
  grep 'Admin password' "$1" | awk -F': ' '{print $2}' | tr -d ' ' || true
}

wait_healthy() { # <url> <logfile> <name>
  for i in $(seq 1 60); do
    curl -fsS "$1" >/dev/null 2>&1 && return 0
    [ "$i" = 60 ] && { echo "$3 never became healthy; see $2"; exit 1; }
    sleep 1
  done
}

echo "==> starting demo server on :$PORT (fresh data dir)"
rm -rf "$DATA" && mkdir -p "$DATA"
cat > "$DATA/config.yaml" <<EOF
bind: "127.0.0.1:$PORT"
tls:
  mode: "off"
libraries:
  - name: "Books"
    root: "$LIBRARY"
demo:
  enabled: true
  library: "Books"
  idle_ttl: "24h"
EOF
AUDIOSILO_WEB_DIR="$WEB_DIR" "$SERVER_BIN" --data "$DATA" \
  > "$CACHE/server.log" 2>&1 &
MAIN_PID=$!

# The --setup instance serves capture-setup.mjs: the --setup page, then the
# console's first-run flow (with the web player, so its phone step offers it).
# It starts only when a setup shot is wanted.
WANT_SETUP=0
if [ "${SKIP_ADMIN:-0}" != "1" ] && manifest_wanted capture setup; then
  WANT_SETUP=1
fi
if [ "$WANT_SETUP" = 1 ]; then
  echo "==> starting --setup server on :$SETUP_PORT"
  rm -rf "$SETUP_DATA" && mkdir -p "$SETUP_DATA"
  AUDIOSILO_BIND="127.0.0.1:$SETUP_PORT" AUDIOSILO_TLS_MODE=off \
    AUDIOSILO_WEB_DIR="$WEB_DIR" \
    "$SERVER_BIN" --setup --data "$SETUP_DATA" \
    > "$CACHE/setup.log" 2>&1 &
  SETUP_PID=$!
fi

echo "==> waiting for the demo server"
wait_healthy "http://127.0.0.1:$PORT/healthz" "$CACHE/server.log" "server"
sleep 8   # let the startup scan index the seeded books

ADMIN_PASSWORD="$(admin_password "$CACHE/server.log")"
if [ -z "$ADMIN_PASSWORD" ]; then
  echo "could not parse admin password from $CACHE/server.log"; exit 1
fi
SETUP_URL=""
if [ "$WANT_SETUP" = 1 ]; then
  # Healthy before its log is read: the setup URL is printed as it starts, and
  # capture-setup.mjs opens it at once.
  echo "==> waiting for the --setup server"
  wait_healthy "http://127.0.0.1:$SETUP_PORT/healthz" "$CACHE/setup.log" "--setup server"
  SETUP_URL="$(grep -o "http://[^ ]*/setup#token=[^ ]*" "$CACHE/setup.log" | head -1 || true)"
fi

# ── 4. AudioSilo Meta site (data artifact + site build + metaserve) ─────────
if [ "${SKIP_META:-0}" != "1" ]; then
  # The artifact is the COMPOSED one, as every data release is since the
  # community split: the CC0 core from audiosilo-meta plus the CC BY-SA layer
  # from audiosilo-meta-community. A core-only build has no characters, recaps
  # or descriptions, so the home counters and contribute totals read 0 and the
  # work page has no Characters tab. (Its presence is checked up front.)
  echo "==> building the meta data artifact (core + community)"
  (cd "$META" && go run ./cmd/metabuild -data data \
    --community "$META_COMMUNITY/data" -o "$CACHE/meta.sqlite")

  # A third server in metadata mirror mode, for the admin/system-mirror.png
  # shot. Its local copy is seeded with the artifact just built (a hard link
  # where it can be) and a state.json saying it was downloaded and checked just
  # now, so the mirror opens it and its next check is a week away: nothing is
  # downloaded. No library, no update check, and its HTTPS goes to a proxy on a
  # closed port, so even a copy it refused (in the background, after it is
  # healthy) can't be replaced by a real download. Started now so the copy opens
  # (seconds: query.Open reads all of it) while metaserve starts.
  MIRROR_ARTIFACT="$CACHE/meta.sqlite"
  if [ "${SKIP_ADMIN:-0}" != "1" ] && shot_wanted admin/system-mirror.png && [ "$MIRROR_META" != "$META" ]; then
    # An older checkout's tooling may refuse today's community data: that costs
    # this one shot (it keeps its previous image), never the run.
    echo "==> building the mirror's artifact from $MIRROR_META"
    MIRROR_ARTIFACT="$CACHE/mirror-meta.sqlite"
    if ! (cd "$MIRROR_META" && go run ./cmd/metabuild -data data \
      --community "$META_COMMUNITY/data" -o "$MIRROR_ARTIFACT"); then
      echo "  ! couldn't build the mirror's artifact from $MIRROR_META; skipping admin/system-mirror.png"
      MIRROR_ARTIFACT=""
    fi
  fi
  if [ "${SKIP_ADMIN:-0}" != "1" ] && shot_wanted admin/system-mirror.png && [ -n "$MIRROR_ARTIFACT" ]; then
    echo "==> starting a mirror-mode server on :$MIRROR_PORT (seeded local copy)"
    rm -rf "$MIRROR_DATA" && mkdir -p "$MIRROR_DATA/meta-mirror"
    MIRROR_TAG="data-v$(date -u +%Y.%m.%d)-$(git -C "$MIRROR_META" rev-parse --short=7 HEAD 2>/dev/null || echo local)-$(git -C "$META_COMMUNITY" rev-parse --short=7 HEAD 2>/dev/null || echo local)"
    ln "$MIRROR_ARTIFACT" "$MIRROR_DATA/meta-mirror/meta-$MIRROR_TAG.sqlite" 2>/dev/null \
      || cp "$MIRROR_ARTIFACT" "$MIRROR_DATA/meta-mirror/meta-$MIRROR_TAG.sqlite"
    node -e '
      const [file, tag] = process.argv.slice(1);
      const now = new Date().toISOString(); // after the artifact was built, as a real copy is
      require("node:fs").writeFileSync(file, JSON.stringify({tag, downloaded_at: now, checked_at: now}));
    ' "$MIRROR_DATA/meta-mirror/state.json" "$MIRROR_TAG"
    AUDIOSILO_BIND="127.0.0.1:$MIRROR_PORT" AUDIOSILO_TLS_MODE=off \
      AUDIOSILO_UPDATE_CHECK=false AUDIOSILO_METADATA_MODE=mirror \
      HTTPS_PROXY=http://127.0.0.1:9 HTTP_PROXY=http://127.0.0.1:9 \
      "$SERVER_BIN" --data "$MIRROR_DATA" > "$CACHE/mirror.log" 2>&1 &
    MIRROR_PID=$!
  fi

  if [ ! -f "$META/site/dist/index.html" ]; then
    echo "==> no meta site build found; building (yarn, Node 24)"
    (cd "$META/site" && yarn install --frozen-lockfile && yarn build)
  fi

  echo "==> starting metaserve on :$META_PORT"
  (cd "$META" && go build -o bin/metaserve ./cmd/metaserve)
  "$META/bin/metaserve" --db "$CACHE/meta.sqlite" \
    --site "$META/site/dist" --addr "127.0.0.1:$META_PORT" \
    > "$CACHE/metaserve.log" 2>&1 &
  META_PID=$!

  echo "==> waiting for metaserve"
  wait_healthy "http://127.0.0.1:$META_PORT/healthz" "$CACHE/metaserve.log" "metaserve"

  if [ -n "${MIRROR_PID:-}" ]; then
    echo "==> waiting for the mirror-mode server"
    wait_healthy "http://127.0.0.1:$MIRROR_PORT/healthz" "$CACHE/mirror.log" "mirror-mode server"
    # A seeded copy it refused already by now (the copy opens in the
    # background, so a later refusal is capture-admin.mjs's to catch): stop the
    # server and skip the shot.
    if grep -q "the local copy can't be used" "$CACHE/mirror.log"; then
      echo "  ! the mirror-mode server refused the seeded copy (see $CACHE/mirror.log); skipping admin/system-mirror.png"
      kill "$MIRROR_PID" 2>/dev/null || true
      MIRROR_PID=""
    else
      MIRROR_PASSWORD="$(admin_password "$CACHE/mirror.log")"
    fi
  fi
fi

# ── 5. Captures ─────────────────────────────────────────────────────────────
cd "$HERE"
echo "==> capturing web player"
AS_BASE="http://127.0.0.1:$PORT/web/" ADMIN_PASSWORD="$ADMIN_PASSWORD" PODCASTS_DIR="$PODCASTS" \
  RECORDINGS_DIR="$RECORDINGS" LIBRARY_DIR="$LIBRARY" node capture-web.mjs

if [ "${SKIP_ADMIN:-0}" != "1" ]; then
  echo "==> capturing admin console + public pages"
  AS_ORIGIN="http://127.0.0.1:$PORT" ADMIN_PASSWORD="$ADMIN_PASSWORD" SERVER_BIN="$SERVER_BIN" \
    MIRROR_ORIGIN="${MIRROR_PASSWORD:+http://127.0.0.1:$MIRROR_PORT}" \
    MIRROR_PASSWORD="${MIRROR_PASSWORD:-}" WEB_DIR="$WEB_DIR" node capture-admin.mjs

  echo "==> capturing the first-run setup flow"
  if [ "$WANT_SETUP" != 1 ]; then
    echo "  no setup shots wanted, skipped."
  elif [ -n "$SETUP_URL" ]; then
    SETUP_URL="$SETUP_URL" WEB_DIR="$WEB_DIR" node capture-setup.mjs
  else
    echo "  ! no setup URL in $CACHE/setup.log: the setup shots keep their previous images"
  fi
fi

# Single sign-on: a server of its own (fresh data dir, no library) with OIDC on in
# its config.yaml, its issuer a discovery document capture-oidc.mjs serves on
# 127.0.0.1 (see its header). Started only when an OIDC shot is wanted.
if [ "${SKIP_ADMIN:-0}" != "1" ] && manifest_wanted capture oidc; then
  echo "==> capturing single sign-on on :$OIDC_PORT"
  OIDC_ISSUER="http://127.0.0.1:$OIDC_IDP_PORT/application/o/audiosilo/"
  rm -rf "$OIDC_DATA" && mkdir -p "$OIDC_DATA"
  cat > "$OIDC_DATA/config.yaml" <<OIDC_CONFIG
bind: "127.0.0.1:$OIDC_PORT"
public_url: "http://127.0.0.1:$OIDC_PORT"
update_check: false
tls:
  mode: "off"
auth:
  oidc:
    enabled: true
    name: "Authentik"
    issuer: "$OIDC_ISSUER"
    client_id: "audiosilo"
    client_secret: "capture-only-secret"
OIDC_CONFIG
  AUDIOSILO_WEB_DIR="$WEB_DIR" "$SERVER_BIN" --data "$OIDC_DATA" > "$CACHE/oidc.log" 2>&1 &
  OIDC_PID=$!
  wait_healthy "http://127.0.0.1:$OIDC_PORT/healthz" "$CACHE/oidc.log" "single sign-on server"
  OIDC_PASSWORD="$(admin_password "$CACHE/oidc.log")"
  if [ -z "$OIDC_PASSWORD" ]; then
    echo "  ! no admin password in $CACHE/oidc.log: the single sign-on shots keep their previous images"
  else
    AS_ORIGIN="http://127.0.0.1:$OIDC_PORT" ADMIN_PASSWORD="$OIDC_PASSWORD" \
      OIDC_DB="$OIDC_DATA/audiosilo.db" OIDC_ISSUER="$OIDC_ISSUER" node capture-oidc.mjs
  fi
  kill "$OIDC_PID" 2>/dev/null || true
  OIDC_PID=""
fi

# Select the requested files before overriding SHOTS_ONLY for this process.
# Each Bridge starts with an empty data directory on the same port.
capture_bridge_pass() { # instance name and optional Audible fake URL
  local bridge_name="$1" bridge_fake_url="$2" bridge_files bridge_ffmpeg bridge_password
  local bridge_data="$CACHE/$1-data" bridge_home="$CACHE/$1-home" bridge_log="$CACHE/$1.log"
  bridge_files="$(BRIDGE_PASS="$bridge_name" node --input-type=module -e '
    import {SHOTS} from "./manifest.mjs";
    import {wanted} from "./lib.mjs";
    const endpoint = process.env.BRIDGE_PASS === "bridge-endpoint";
    const files = SHOTS.filter(s => s.capture === "bridge" && Boolean(s.endpoint) === endpoint && wanted(s.file));
    console.log(files.map(s => s.file).join(","));
  ')"
  [ -n "$bridge_files" ] || return 0
  rm -rf "$bridge_data" "$bridge_home" && mkdir -p "$bridge_data" "$bridge_home"
  if [ "$bridge_name" = bridge-endpoint ]; then
    # Settings reports the running backend. Start with the endpoint selected
    # and its own empty staging directory, as when its service is stopped.
    mkdir -p "$bridge_data/endpoint-staging"
    cat > "$bridge_data/config.yaml" <<YAML
agent:
  backend: openai-compatible
  endpoint_staging_dir: "$bridge_data/endpoint-staging"
  openai_compatible:
    base_url: "http://models.home.arpa:8080/v1"
    model: "qwen3:32b"
YAML
  fi
  # As in a fresh container: none of this machine's tools on PATH (no gh sign-in,
  # no local speech recognition) and a HOME of its own. The Audible shots back a
  # title up, which decrypts with ffmpeg (every image has one): this machine's.
  bridge_ffmpeg=""
  [ -n "$bridge_fake_url" ] && bridge_ffmpeg="$(command -v ffmpeg || true)"
  env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin HOME="$bridge_home" \
    AUDIOSILO_BRIDGE_AUDIBLE_FAKE_URL="$bridge_fake_url" \
    AUDIOSILO_BRIDGE_TOOLS_FFMPEG_PATH="$bridge_ffmpeg" \
    "$CACHE/audiosilo-bridge" serve --data "$bridge_data" --listen "127.0.0.1:$BRIDGE_PORT" \
    > "$bridge_log" 2>&1 &
  BRIDGE_PID=$!
  wait_healthy "http://127.0.0.1:$BRIDGE_PORT/api/health" "$bridge_log" "Bridge"
  bridge_password="$(grep "The password for the Bridge's page is:" "$bridge_log" | awk -F': ' '{print $2}' | tr -d ' ' || true)"
  if [ -z "$bridge_password" ]; then
    echo "  ! no one-time password in $bridge_log: the Bridge shots keep their previous images"
  else
    SHOTS_ONLY="$bridge_files" BRIDGE_BASE="http://127.0.0.1:$BRIDGE_PORT/" BRIDGE_PASSWORD="$bridge_password" \
      AS_ORIGIN="http://127.0.0.1:$PORT" ADMIN_PASSWORD="$ADMIN_PASSWORD" \
      AUDIBLE_FAKE_URL="$bridge_fake_url" node capture-bridge.mjs
  fi
  kill "$BRIDGE_PID" 2>/dev/null || true
  wait "$BRIDGE_PID" 2>/dev/null || true
  BRIDGE_PID=""
}

# The Bridge's own page: a real Bridge, built with its page embedded, on a fresh
# data dir, paired with the demo server by capture-bridge.mjs (see its header).
if [ "${SKIP_BRIDGE:-0}" != "1" ] && manifest_wanted capture bridge; then
  echo "==> capturing the Bridge's page"
  if [ ! -x "$BRIDGE/scripts/build-web.sh" ]; then
    echo "  ! no audiosilo-bridge checkout at $BRIDGE: the Bridge shots keep their previous images"
  else
    # Its page synced into the checkout (built, never committed), the binary into
    # .cache, stamped with BRIDGE_VERSION (default: git describe, no leading v).
    BRIDGE_VERSION="${BRIDGE_VERSION:-$(git -C "$BRIDGE" describe --tags --always 2>/dev/null | sed 's/^v//')}"
    # The Audible shots (Bridge Phase 4a) need the Audible fake, which exists only in
    # a build with the audiblefake tag (never a release build): that build, and the
    # fake, only when one is wanted and the checkout has it.
    BRIDGE_TAGS=embedui
    AUDIBLE_FAKE_URL=""
    if [ -d "$BRIDGE/cmd/audiblefake" ] && manifest_wanted audible true; then
      BRIDGE_TAGS=embedui,audiblefake
      (cd "$BRIDGE" && go build -tags audiblefake -o "$CACHE/audiblefake" ./cmd/audiblefake) \
        > "$CACHE/audiblefake-build.log" 2>&1 \
        || { echo "  ! the Audible fake build failed (see $CACHE/audiblefake-build.log)"; exit 1; }
      "$CACHE/audiblefake" --listen "127.0.0.1:$AUDIBLE_PORT" > "$CACHE/audiblefake.log" 2>&1 &
      AUDIBLE_PID=$!
      AUDIBLE_FAKE_URL="http://127.0.0.1:$AUDIBLE_PORT"
      wait_healthy "$AUDIBLE_FAKE_URL/_fake/calls" "$CACHE/audiblefake.log" "Audible fake"
    fi
    (cd "$BRIDGE" && scripts/build-web.sh --sync-only \
        && go build -tags "$BRIDGE_TAGS" -ldflags "-X main.version=${BRIDGE_VERSION:-dev}" \
          -o "$CACHE/audiosilo-bridge" ./cmd/audiosilo-bridge) > "$CACHE/bridge-build.log" 2>&1 \
      || { echo "  ! the Bridge build failed (see $CACHE/bridge-build.log)"; exit 1; }
    capture_bridge_pass bridge "$AUDIBLE_FAKE_URL"
    capture_bridge_pass bridge-endpoint ""
    if [ -n "${AUDIBLE_PID:-}" ]; then kill "$AUDIBLE_PID" 2>/dev/null || true; AUDIBLE_PID=""; fi
  fi
fi

if [ "${SKIP_META:-0}" != "1" ]; then
  echo "==> capturing the meta site"
  META_BASE="http://127.0.0.1:$META_PORT" node capture-meta.mjs
fi

# ── 6. Backfill placeholders for anything missing ──────────────────────────
echo "==> backfilling placeholders"
node placeholders.mjs

echo "Done. Screenshots are in static/img/screenshots/."
