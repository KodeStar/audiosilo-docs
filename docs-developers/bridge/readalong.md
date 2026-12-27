---
title: Read-along (readalong.align)
description: "How a book's ebook is lined up with its narration, sentence by sentence, with no agent. The readalong.align job and its refusals, the goal readalong path and the mechanical loop repair, the reuse table, the readalong_aligning stage (the aligner, the heal, the onset snap), the audiosilo-readalong/v1 map, the 50% refusal, how the server indexes, checks and serves the map and tells when it is stale, the read-along from the narration for a book with no ebook, and the transcript retention."
---

A **read-along map** says where each sentence of a book's ebook is spoken in its
audio. With one, a listener can follow the narration in the text. The Bridge makes
it with the **`readalong.align`** job, which:

1. reuses the transcript it kept for the book, or else transcribes the audio;
2. lines the words up with the ebook's text;
3. writes the map into the book's
   [`.audiosilo/` folder](attachments.md#readalongjson) as `readalong.json`.

The server indexes the map, knows when it no longer fits the book, and serves it
at [`GET /libraries/{id}/readalong`](../server/api/reference.md#get-apiv1librariesidreadalong).
For a book with no ebook, the same job can first write an EPUB from the
transcript ([From the narration](#from-the-narration)).

**There is no agent anywhere**: no credential, no spend, no agent container. Maps
are made **per book only**, from the console's book page or the player's Text tab.
There is no bulk action. The player's side (the companion's Text tab and the
reader's Follow narration) is on
[The ebook reader](../frontend/reader.md#read-along-following-the-narration).

**Code.**

| Side | Where |
|---|---|
| Bridge | `internal/readalong` (the aligner, pure apart from reading the EPUB; `narration.go` the map from the words), `internal/epubcfi` (foliate's CFIs in Go), `internal/narration` (the EPUB from the narration), `internal/pipeline/readalong_stage.go` and `narration_stage.go` (the stage), `internal/generate/readalongjob.go` (the job), `internal/app/transcripts.go` (the held transcripts report) |
| Server | `metadata/readalong.go`, `library/readalong.go`, `catalog/readalong.go`, `api/handlers_readalong.go` and the `readalong.align` kind in `internal/bridge/jobs.go`; for the narration EPUB `metadata/narration.go`, `catalog/ebook.go`, `catalog/bridge_transcripts.go` and `api/handlers_bridge_transcripts.go` |

The aligner is a Go port of the read-along spike's Python (the workspace
`READ-ALONG-RESEARCH.md`). An env-gated parity test holds it to the Python.

## The job

`readalong.align` is `generate.ReadalongJob`. It runs in the `pipeline` lane, is
advertised beside the other kinds, and has the feature `readalong`.

- It needs `library_id` and a book `path`, and takes `params` `{}` or none.
- It **writes**, so the server queues it only for a books library that the last
  heartbeat reports mapped and writable.
- The server refuses it `409 no_ebook` for a book whose index holds no real
  ebook, unless the job would make it [from the narration](#from-the-narration).

The server keeps it apart from the other jobs that transcribe the same audio (the
table in
[Kinds are allow-listed twice](pairing-and-jobs.md#kinds-are-allow-listed-twice)):

- A read-along job is refused `409 generate_open` or `409 detect_open` while a
  `sidecars.generate` or `chapters.detect` job is open for the book, parked ones
  included. A read-along cancels neither.
- A new `sidecars.generate` job is refused `409 readalong_open` while a read-along
  job is queued or working. It **cancels a parked one** ("a generate job for the
  book replaced it; make the read-along again after").
- A new `chapters.detect` job is refused `409 readalong_open` while a read-along
  job is open.

The reason is that the Bridge runs **one engine book per audio source path**, so
two runs over the same audio must never overlap. Re-aligning a book that already
has a ready map is allowed.

The ebook is **the server's pick**, never the Bridge's own. It is the book route's
`book.ebook {path, size}`, by the [scanner's rule](../server/scanner.md#a-books-ebook),
the same file the reader opens. Before transcription, `readalong.CheckEPUB`
uses random access to check the ZIP directory, DRM metadata, container and
package. This lets the job reject an unusable EPUB without reading all its media.

| The ebook | The job fails with |
|---|---|
| the server names none | "this book has no ebook" |
| outside the library's folder, or not there through the mapping | "the book's ebook leaves the library's folder", "the book's ebook isn't at ... through the library's mapping" |
| over 256 MiB | "the book's ebook is over 256 MiB" |
| DRM (`META-INF/rights.xml`, or an `encryption.xml` beyond font obfuscation: the reader's `hasDrm` rule) | "the book's ebook is DRM-protected, so its text can't be read" |
| not a readable EPUB | "the book's ebook isn't a readable EPUB" |

A file of the book that the server has no length for fails the job too ("the server
has no length for ..., so the read-along can't be timed; rescan the book, then run
it again"). The map's times are built from the server's lengths
([Whole-book time is the server's](#the-readalong_aligning-stage)).

## The goal readalong path

Bridge store's `books.goal` gains **`readalong`** (`state.GoalReadalong`). A
goal-readalong book runs:

```
inspecting -> splitting -> asr -> sanitizing -> qa_sweep
  -> [retranscribing -> qa_sweep] -> readalong_aligning -> done
```

`state.PathNext` routes it, and a test walks it for every kind and finds **no
agent state**:

- **Inspect never routes it to `markers_normalizing`**, an agent stage. A single
  file whose marker table isn't usable gets the
  [windows manifest](chapters.md#the-windows-manifest) that a markerless file gets
  (`audio.InspectWith` with `WindowUnusable`), since chapter boundaries don't
  matter to an alignment. A marker file it can't window fails ("The book's audio
  file doesn't say how long it is, so it can't be lined up with the ebook").
- **`asr` goes to `sanitizing`** even when windowed, never to
  `chapter_detecting`.
- **The mechanical loop repair** replaces the agent's (below).

A goal-readalong book holds no series lock (`state.SeriesLockExempt`), since it
makes nothing a later volume carries on from. It has no series, and contributes
nothing.

The console words the stage "Lining up the ebook with the narration", as the job's
progress message does. The player's Text tab, which follows the job it queued,
words it "Lining the text up with the narration".

### The mechanical loop repair

The whole run repairs transcript loops in `qa_adjudicating`, an agent stage. For
goal readalong, a `qa_sweep` that isn't clean writes `qa.MechanicalPlan(report)` as
the plan instead:

- every chapter in the retranscribe queue, or with a loop finding (a repeated run,
  a multi-loop, a tail-rate hit), is re-transcribed whole;
- every other flagged chapter is accepted;
- there is never a tail or mid clip, since spliced text has no word timings.

`retranscribing` decodes the flagged chapters again with `NoContext`.
`repair.ReadalongStats` measures the original and the re-run together
(`qa.CountReadalongRepair`). A word is filler when any of these checks flags it,
and it counts once however many do.

- Words covered by a six-token sequence repeated at least five times. In the
  re-run, a sequence the original repeated five times is filler at any count, so
  a re-run that keeps four copies of the original's loop can't pass them off as
  narration.
- Words in the extra copies of a segment repeated three or more times in a row.
- A fast tail: when the chapter's final 12 timed words run faster than 4.5 words
  per second (a chapter with fewer than 17 timed words has no tail), the text
  words those timed words match at the end of their segments. In the re-run,
  each timed word that doesn't match the text marks one more of its segment's
  last words, so its tail always covers its last words.

A word is a whitespace-separated field of the transcript's text with at least
one letter or digit. For example, "don't" counts as one word even when the loop
detector splits it into two tokens, and a symbol such as "♪" or "..." is not a
word, so a re-run can't pad with symbols in place of narration it dropped.

Before comparing whole-chapter transcripts, both jobs check the new raw output
with `transcript.Complete`. If it ends early, the Bridge keeps the original and
records `incomplete` in `repair_outcomes.json`. The job warning names the chapter.
Generate accepts a still-flagged chapter with that outcome at its next QA review.

For a complete re-run, Generate uses `repair.AdoptFresh`. A read-along uses
`repair.AdoptFreshReadalong`, which keeps the original when any of these checks
fails and adopts the re-run otherwise.

1. The re-run is at most 300 words per minute, filler included. If the original
   reached 70 words per minute, the re-run must too. For the 70 limit, both are
   counted without their duplicate copies, their fast tail and their crammed
   loops (below). Two sparse readings, such as music with a few spoken words, can
   pass. When the chapter's length is unknown (neither the manifest nor the
   chapter's FLAC gives one), the rates use the last end time in either transcript.
   With no times at all, only the counts decide.
2. The re-run has at most as many filler words as the original. One exception:
   the re-run may add filler when its only filler is the extra copies of one line
   of fewer than six tokens, repeated in a single run, too few copies to make a
   six-token loop, and all of these hold:
   - the chapter's length is known;
   - the original is below 70 words per minute, filler included;
   - the re-run reaches 70 words per minute without its filler;
   - the re-run reads the original's text again (below).
3. The re-run has at least as many words outside its filler as the original has
   outside its own. So it can be shorter by no more words than the original's
   filler, at most 12 of them from the original's fast tail. The check compares
   counts, not the words themselves.

A crammed loop is a six-token sequence repeated at least eight times inside one
segment that is too short to read all its words at 4.5 words per second, its
duplicate copies and fast tail aside. Only as many of the loop's words as don't fit
in the segment are left out, and none when the segment has no length. The
original's are left out only when the re-run reads the original's text again.

A re-run reads the original's text again when it has at least half of the
original's distinct three-token sequences, filler left out on both sides. An
original with no three tokens in a row outside its filler has nothing to compare,
so its crammed loops stay counted and check 2's exception doesn't apply.

A fast tail is filler, not a reason to refuse: without the audio, real speech
with squeezed final timestamps and a hallucinated burst look alike. A re-run
whose own tail is squeezed can still be adopted over a looped original when it read
the narration the loop replaced, though its tail words count against it in all
three checks.

On either goal, a chapter transcript that is missing, or that was read and isn't a
transcript, is rebuilt from the chapter's raw ASR output, the same way the first pass
made it. A note in the book's log names the chapter. The
re-transcribing stage, the clip repair, the QA sweep and read-along aligning all
do this.

- **A read that fails** (an I/O error, a permission, too many open files) never leads to a
  rebuild, since the file may be whole. The Bridge tries it three times, a second apart
  (`retryRead`), and then the stage fails.
- **A file that holds no transcript** stays beside the new one as
  `chNNN.json.unreadable` (a hard link, or a copy on a share without hard links),
  and the transcript is replaced atomically, so it is never missing. If the raw
  output is missing, unreadable or incomplete too, the stage fails naming both
  problems and leaves the chapter as it was, rather than letting a worse re-run
  replace its raw.
- **A missing transcript** with no raw output, or an incomplete one (one that isn't
  valid JSON counts as incomplete), is left missing. A re-run of that chapter is
  judged against an empty original. The QA sweep and read-along aligning leave the
  chapter out, and the clip repair fails. A raw output the disk can't read, or a
  complete one that can't be parsed, fails the stage.
- **No chapter transcripts left at all**: the QA sweep rebuilds them only when
  every chapter has a complete raw output. Otherwise it fails, naming every chapter
  whose raw output is missing or incomplete.

Sanitizing visits each chapter that has a raw output file (`sanitizedChapter`).
A complete raw output makes the chapter's transcript again. When it is
incomplete, sanitizing keeps the transcript the chapter has. If there is none, or
it can't be read, sanitizing rebuilds what the raw output holds and marks it
`from_incomplete_raw`. When that raw output is cut short past parsing, a chapter
with no transcript goes on without one, and one with an unreadable transcript
fails the stage.

An older Bridge could adopt an incomplete re-transcription without the mark. The QA sweep
and alignment recognise one (`markLegacyPartial`) when normalising the chapter's incomplete
raw output reproduces the saved transcript exactly, word timings included, and the saved
repair raw output matches the chapter's byte for byte. If cleanup removed the repair copy,
they need a recorded adoption and a chapter raw file no newer than the transcript instead.
They mark the transcript and name the chapter in the warning.

On either goal, a chapter with no length in the manifest is measured by its FLAC
(`flacLength`), else by the last end time in its transcripts. The QA sweep's words per
hour, the choice between a chapter's original and its re-run, and the clip repair all
use that length, except that a mid-chapter clip keeps its own window.

A resumed stage reuses a complete re-run it already decoded. An adoption that a stop
cut short is finished, not judged again
([Adopting a re-run](generating.md#adopting-a-re-run)).

**One repair round.** `CountStageSuccesses` counts successful `retranscribing`
runs for the book that have not been superseded. After one success the sweep
advances to `readalong_aligning`, names any chapters still flagged and leaves
those gaps to the [heal](#the-readalong_aligning-stage). A read-along that goes
on at `sanitizing`, `splitting` or `inspecting` supersedes the previous repair
([the reuse table](#the-reuse-table)), so its new sweep can run one round. The same
[restart rule](generating.md#resuming-after-a-restart) counts a round completed
just before a crash.

## The reuse table

An earlier engine book at the **audio** source path (`audio.ResolveSource`) is
reused where it can be, under the engine's hold, as `chapters.detect` does.

**An ebook run is never touched.** The book's own engine book may be an ebook run:
characters and recaps generated from the ebook. A read-along or `chapters.detect`
job never continues, converts or clears it. Its kind, ebook path, chapter manifest
and notes stay, and `sidecars.describe` keeps reading them.

The job works in an **audio run of its own beside it**, keyed `audio:<path>`, with
its own work folder. `store.AudioRunKey` allows two engine books at one path; the
key is never a real path. The reuse table below applies to that audio run, and a
second read-along or chapters job reuses it. `sidecars.describe` never reads the
audio run.

**"Kept"** in the table means both of these:

- the retention didn't sweep its transcripts;
- its audio is still the book's (`pipeline.AudioCurrent`). A single file must be
  the same size and not modified since `probe.json` was written. A folder must hold
  the same files by name and order, none modified since. A file it can't look at
  right now says try again, never "the audio changed".

| The earlier engine book | Goes on |
|---|---|
| a whole run (goal `""`), kept, at or past `readalong_aligning`'s place in the order (its transcripts repaired already) | at `readalong_aligning`, its goal kept |
| a read-along, kept, done or stopped at `readalong_aligning` | [re-aligns the kept transcripts](#the-readalong_aligning-stage), restoring eligible partial chapters from their raw output |
| kept, transcribed but not repaired (a `chapters.detect` run done, or any run stopped between `sanitizing` and `retranscribing`) | at `sanitizing`, goal `readalong` |
| stopped at `asr`, with what it transcribed kept (`pipeline.TranscriptionContinuable`, now for files and markers manifests too) | from `splitting`, goal `readalong` |
| a finished whole run whose transcripts went or whose audio changed | from `inspecting`, goal `readalong`: its notes, `knowledge-final.md` and ledger kept (a whole run is never cleared) |
| an ebook run | never continued: the audio run beside it is looked up instead (above) |
| none, or anything else | cleared, and a new engine book (goal `readalong`, no series) |
| one another open job follows | refused: "A generate job is working on this book; make the read-along once it has finished.", "job N is already making this book's read-along", else "job N is working on this book; let it finish or cancel it first". The job first waits up to 30 s for one the server has just cancelled ([Cancelling](pairing-and-jobs.md#cancelling)) |
| one a stage is running on | refused: "the engine is still busy with this book's earlier run; try again in a minute" |

`store.ContinueReadalong` keeps the audio book's kind, sets its goal, clears its
status and maps the new job in one transaction. Both this transaction and
`store.ContinueChapters` clear all earlier stage progress before dispatch, so
the next job shows only counts from its own stages.

Before continuing, the Bridge removes the restart stage's sentinel (except for
`splitting`) and the later read-along stages' sentinels, and supersedes those
stages' recorded successes, which gives a book going on before `retranscribing`
its [repair round](#the-mechanical-loop-repair) again. It also supersedes the
successes of any stage whose sentinel a purge took. A book starting again at `inspecting` also drops its old
manifest's transcription record.

Other jobs meet the same engine books:

- **A `sidecars.generate` job continues a read-along run** at `qa_sweep` with
  goal `""`. The run must be done, or have failed or been cancelled at
  `readalong_aligning` with every chapter's raw output complete. Before the sweep, the job
  checks chapters marked `from_incomplete_raw`. If complete raw output is available, it
  rebuilds the chapter and drops any repairs or corrections based on the partial text.
  Otherwise the partial text keeps its mark and the sweep names the chapter in the warning.
  Generate skips read-alongs transcribed in windows, since that run's chapters were never
  found.
  - When the read-along was an audio run beside an ebook run, a generate job
    reading the audio clears the ebook run first, since generate always replaces
    the book's earlier run. Then it re-keys the audio run to the book's path.
  - A generate job reading the **ebook** leaves the audio run alone.
- **A `chapters.detect` job starts from an earlier read-along's window
  transcripts** at `chapter_detecting` while they are
  [reusable](generating.md#transcript-retention), and otherwise clears the
  read-along run, rather than refusing it as a whole run. The exception is a
  read-along that went on from a whole run, since it holds that run's notes
  ([the chapters job](chapters.md#the-job)).

## The `readalong_aligning` stage

`readalong_aligning` is a mechanical stage, ordered after `retranscribing`, with
`Next` `[done]`. It runs in the **ASR lane**, because its heal re-transcribes. So
the lane cap, the worker router, the ETA and parks such as `asr_worker_waiting` all
apply. The stage goes ahead of first transcriptions and gets a turn between a long book's
chapters ([Taking turns](workers.md#taking-turns)). The alignment estimate starts at 180 s
per book. The scheduler multiplies the time for one alignment by the fraction of heal
progress still to go.

The job writes its request first, `readalong/request.json`. It holds the ebook's
Bridge path, the server's files in the server's order (book-relative, with their
durations) and the Bridge's version. The job writes it again when a resumed run
first looks, or when the server moved the job with its book.

1. **Read the timed words** from `transcripts-json/`. When a chapter is marked
   `from_incomplete_raw` and its complete raw output is available again, alignment
   rebuilds the transcript only if the chapter has no repaired or corrected text.
   If either exists, the Bridge preserves it and aligns the words already in the
   chapter transcript.
2. **Cut again** every chapter FLAC a purge took. The heal and the onset snap need
   the 16 kHz audio, and the done-time purge removes `chapters/`.
3. **Read and hash the whole EPUB.** The aligner walks every content document
   from those same bytes, skipping
   script and style, with the block set of the reader's walk and a source newline
   read as a space. It splits the text into sentences and normalises them: NFKD,
   apostrophes out, digits spelled out, years in pairs.
4. **Align** (`readalong.Align`).
   - It places unique 5-gram anchors per section, by RANSAC and a longest
     increasing subsequence, up to 8 clusters per section.
   - It fills the gaps between anchors by Needleman-Wunsch, with fuzzy 1:1 matches
     and 2:1 merge and 1:2 split moves.
   - Then it times each sentence by its words.
5. **Heal** (`readalong.HealWindows`). These become heal windows:
   - every unaligned run between two aligned sentences, as the window
     `[previous end - 0.5 s, next start + 0.5 s]` (2 to 600 s);
   - a section's **trailing** unaligned run, such as a loop that took its chapter's
     end. Its window starts at the previous end - 0.5 s and runs until its text
     could have been read from that end (10 characters a second + 10 s), at most
     600 s long. The window
     stops at the end of the chapter where the last aligned sentence ended,
     even when the padding starts in the previous chapter. An earlier limit
     applies if the next section's first aligned sentence starts sooner
     (with 0.5 s of padding).
   - a section's **leading** unaligned run of 100 characters or more. Its window ends at
     the first aligned sentence's start + 0.5 s and reaches back as far as its text could
     take, by the same rate and limits. It never starts before its chapter's start or the
     last aligned sentence before the section. A shorter run, such as a chapter heading
     nobody reads aloud, isn't heard again;
   - every `tail_verdicts.json` window, since a clip-repaired chapter's
     `transcripts-json` still holds its loop;
   - each local run of repeated words that `qa.LoopSpans` finds in a chapter's
     transcript, including a kept transcript. Two loops separated by narration
     get separate windows. Each gets 0.5 s of padding within the chapter and
     must span at least 2 s after padding.

   The Bridge cuts windows at file boundaries and merges touching or overlapping
   windows within each file. It divides a merged window over 600 s evenly into
   clips of at most 600 s, so a long loop can be healed in full. It decodes each
   window's clip 1 s wider on both sides (`readalong.HealClipPad`,
   `Timeline.HealClip`), so the words at the window's edges are heard whole. The
   widening never goes past the audio the file's chapters hold, so a clip never
   crosses a file. It transcribes each clip with `NoContext`, using a worker when
   one is connected, splices in the words and aligns the book again. A decoded clip
   is kept under a key of its own span (`c<file>_<start>_<end>`, in milliseconds),
   so a resumed stage reuses it and never reads a clip of another span.

   The splice (`splice.go`) swaps whole words, never the pieces whisper.cpp writes.
   At each edge it stitches the clip's words in at a word both decodes heard within
   0.5 s of each other. The first transcript's copy of that word must start within
   1 s of the edge.
   Of several such words it takes the one whose next two words outside the window
   agree furthest, then the nearest in time, so a word the narrator says twice
   ("no, no") pairs with its own. The
   first transcript's words run up to that word and the clip's take over from it
   (at the window's end, the other way round). Where the two decodes share no word
   at an edge, each word goes by its middle: the first transcript's outside the
   window, the clip's inside. On a test set of 264 windows (517 edges, four
   speech recognition models) the wider clips lost 116 words where the clips
   cut at the window lost 203, and said 25 twice where they said 68. A pad of
   1.5 s or 2 s scored worse.

   A window counts as heard (`HealPatch`) when the clip has a whole word whose
   middle is inside it, the same rule as the splice's fallback, so a word heard
   only in pieces across the edge doesn't leave the window empty.
6. **Snap** each sentence's start to its speech onset. The stage reads 10 ms frame
   energies from an `ffmpeg` f32le pipe per chapter FLAC, keeping only the
   energies. The threshold is p10 + 0.3 x (p95 - p10).
   - An onset after a pause, or at a voiced run's start, moves the start to the
     onset - 0.1 s.
   - A mid-flow sentence keeps its raw start.
   - Either way the start is never past the sentence's end - 0.2 s, and never
     earlier than its raw start - 0.5 s.
7. **Write** `readalong/map.json`, `words.json` and `align_report.json`. The report
   holds the map coverage, the first pass's text coverage, and `body_coverage` for
   the publish decision. It also records the heal windows and seconds, snap statistics,
   the ebook's sha256, what was cut again, and any chapter warnings.

**Whole-book time is the server's.** Transcript times are chapter-relative, and the
manifest only places a chapter in its file. A files manifest places it at 0;
markers, windows or detected chapters at their start in the one file. A sentence's
time is the sum of:

- the **server's** durations of the files before it (the book route's
  `files[].duration`, in the server's order);
- its chapter's start in its file;
- the word time.

The manifest's own cross-file starts (the Bridge's ffprobe) are never used, so the
map agrees with the timeline the players seek on.

**CFIs match foliate's.** `internal/epubcfi` ports foliate's `epubcfi.js` (the pin
is in the frontend's `FOLIATE_PIN.txt`) over a minimal DOM:

- `encoding/xml` (non-strict, HTML entities) for `application/xhtml+xml`;
- `x/net/html` for `text/html`;
- comments and processing instructions dropped, CDATA as text, whitespace text
  kept;
- offsets in **UTF-16 code units**, as a DOM's are.

Golden CFIs written by foliate itself on jsdom (`scripts/cfi-golden/`, Node, not
in CI) are checked in both directions. A test checks the copied `epubcfi.js`
against the pin.

## At done: the 50% refusal and the write

The job reads the map from the work folder and:

1. **Refuses a poor match.** The Bridge uses the final pass's `body_coverage` from
   `align_report.json`: [`coverage.text`](#the-map-audiosilo-readalongv1) over the
   read body alone, never widened for lost chapters. For an older report without
   that field, it uses the map's `coverage.text`. Below **50%**, it leaves any existing map in place
   and reports "the ebook and the narration don't match: N% lined up", with the
   body percentage rounded down. The failed job's result holds only the reasons the
   edition isn't to blame:
   - `warning`, when the report has one, also shown below the error on the Bridge's
     **Jobs** card;
   - `from_narration: true` for a read-along [from the narration](#from-the-narration).

   A refusal with neither has no result. The console picks its
   [sentence](../server/web-ui.md#the-read-along-card) by them.
2. Refuses a map over 16 MiB, which the server wouldn't read.
3. **Hashes the current EPUB again.** If the digest differs from the one recorded
   during alignment, the job fails "the ebook changed while aligning; run it
   again" before it replaces any existing map.
4. Saves `readalong.json` (a single-file book's `<stem>.readalong.json`) into the
   book's `.audiosilo/` where the book is **now**, by the
   [attachment write rules](attachments.md#how-the-bridge-writes-them).
   `book_not_writable` parks until it can. `bridge.json` is **not** touched. The
   map carries its own generator, so it never clashes with a describe or detect
   job.
5. Asks for the attachments rescan.

The job reports the same [progress fields](generating.md#progress) as generate,
including the `readalong_aligning` stage. It omits `cost_usd`. Parks
use the existing codes only: `asr_worker_waiting`, `asr_unavailable`,
`asr_decode_timeout`, `book_not_writable` and `library_not_writable`. A
successful job returns a result like this.

```json
{
  "library_id": 1, "path": "Jack London/The Call of the Wild",
  "file": "readalong.json",
  "coverage": { "text": 0.996, "audio": 0.987 },
  "sections": 9, "spans": 1830, "audio_gaps": 2, "heal_windows": 14,
  "transcribed": true,
  "ebook_sha256": "<64 lowercase hex>",
  "warning": "The full transcript was unavailable for chapter 2."
}
```

`transcribed` is `true` when speech recognition ran for this job, `false` when an
earlier run's transcript was reused (the console says "the transcript was reused").

`warning`, when present, comes from `align_report.json`. It names chapters
with missing or partial transcripts and those whose [re-transcription](#the-mechanical-loop-repair)
ended early. When alignment reuses a Generate run, its warning can also name a chapter
whose [clip repair](generating.md#the-result) ended early.

## The map: `audiosilo-readalong/v1`

```json
{
  "format": "audiosilo-readalong/v1",
  "ebook": { "file": "Loyalists.epub", "sha256": "<64 lowercase hex>" },
  "audio": { "duration": 84702.74,
             "files": [ { "path": "Loyalists.m4b", "duration": 84702.737 } ] },
  "granularity": "sentence",
  "generator": { "name": "audiosilo-bridge", "version": "0.5.0",
                 "aligner": "whisper-words/1", "asr": "whisper-large-v3-turbo" },
  "generated_at": "2026-11-02T10:11:12Z",
  "coverage": { "text": 0.996, "audio": 0.987 },
  "sections": [
    { "href": "Text/ch01.xhtml",
      "spans": [ { "cfi": "epubcfi(/6/4[ch01]!/4/2,/1:0,/1:118)", "start": 31.2, "end": 37.85 } ],
      "gaps":  [ { "cfi": "epubcfi(/6/4[ch01]!/4/40,/1:0,/1:212)", "chars": 212 } ] }
  ],
  "audio_gaps": [ { "start": 0, "end": 21.4 } ]
}
```

- The keys come in this order. Times are **whole-book seconds** rounded to 0.01 (a
  file's `duration` to 0.001), clamped to the book.
- `ebook.file` is the EPUB's name and `ebook.sha256` its digest. The digest is how
  the server tells a map made from another ebook.
- `audio.files` are the book's audio files **relative to the book**, in the
  server's order, with the server's lengths. For a folder book they are inside its
  folder, and for a single-file book it is its name. A moved book keeps a fresh
  map.
- `generator.asr` names the model from the [first-pass segment records](workers.md#what-decoded-each-segment),
  or `mixed` when their models differ. The Bridge uses the configured model if
  the records supply none. The `aligner` is `whisper-words/1`.
- `coverage.text` is the share of the **read body**'s sentence characters lined
  up. The read body runs from the first aligned sentence to the last, so front and
  back matter the narrator skips don't count. A chapter with missing or partial
  text widens it: one before the first aligned sentence's chapter adds the
  unaligned text before it, and one in or after the last's chapter the text after
  it (one the timeline can't place, both). So the map and the success result can
  show under 50% for a published map.
- `coverage.audio` is the share of the audio inside a span.
- `sections` come in spine order, with `href` relative to the OPF's folder.
  - `spans` come in text order, one per sentence, with `start` the seek target.
  - `gaps`, optional, are the text the aligner couldn't place, with its length in
    characters.
- `audio_gaps` are the stretches over 5 s with no span (credits, music).

A test map lives in the Bridge's `internal/readalong/testdata/alice.readalong.json`.

## On the server

**Indexing.** The server reads `readalong.json` as a
[Bridge attachment](attachments.md#readalongjson), with its own bound of 16 MiB. It
stores only the map's **head** in `book_attachments.readalong` (migration `0058`):
format, ebook, audio, generator, `generated_at` and coverage, never the sections.

- The server checks the head ([the bounds](attachments.md#how-the-server-checks-them)).
  A map that fails counts as none; the server logs it and records its signature.
- A map is not generated content, so `Book.generated` doesn't change.

**The ebook's digest.** Hashing every EPUB would read whole libraries over a
network share. So only a book **with a map** has its ebook hashed, by one of these
(see [the scanner](../server/scanner.md#a-books-ebook)):

- the scan's post-pass;
- the Bridge's attachments rescan;
- a request that finds the stored digest is for another file.

**Staleness** (`catalog.ReadalongState`, pure, table-tested) compares the head with
the book now:

| Check | State |
|---|---|
| the ebook's sha256 isn't the map's | `stale`, reason `ebook_changed` |
| the book's audio files aren't the map's: another count, another set of book-relative paths, or lengths too far off (below) | `stale`, reason `audio_changed` |
| otherwise | `ready`, with `coverage` (the text's) and `generated_at` |

- A book with **no ebook now** gets no `readalong` block at all, and a player then drops
  the map its download keeps. From 2.8.0 an ebook that can't be read right now, or a share
  that doesn't answer, is not that case, and the block stays
  ([`/item`](../server/api/reference.md#get-apiv1librariesiditem)). The exception is a scan
  that runs while an ebook is copied over. It records no ebook, so the block can be gone
  until the next scan.
- The book's `readalong` field rides only on `GET /libraries/{id}/item` and the
  console's book detail, never on a list row.
- The server checks its digest against the file on disk with one stat, so an
  edited ebook shows stale before any scan.
- A stale map is invisible to listeners, and shown to admins with **Make again**.

**How far lengths may differ.** From 2.8.0 the lengths fit the map when both of
these hold:

- Each file's length is within 0.25 s of its length in the map.
- The differences of all the files add up to at most 2 s, or to at most 0.125 s
  times the number of files when that is more.

An unchanged MP3 can get a slightly different length. MP3 encoders add a little
silence (padding) at the start and end of a file, and a Xing or Info header says
how much. FFmpeg 8 and later leave it out of the length, and FFmpeg 7 counts it.
At 44.1 kHz that is about 0.044 s a file, and at 22.05 kHz and below 0.05 to
0.12 s. So a map made from the longer lengths no longer matches exactly once the
server has read the files again by the newer rules
([MP3 lengths](../server/scanner.md#mp3-lengths)).

- **Before 2.8.0** each length had to be within 0.05 s. A book whose audio had
  not changed could then read `stale`
  ([server#775](https://github.com/KodeStar/audiosilo-server/issues/775)). This
  could happen after the update to 2.7.0, which reads every MP3 book again once.
  With 2.8.0 such a map is `ready` again, with no need to make it again.
- **A file cut by one second** is still `audio_changed`.
- **The total has a limit** because the map's times are whole-book seconds. Each
  file's difference moves every sentence after it. The 0.125 s a file is the most
  that padding explains, so an unchanged book of many files stays `ready`.

**Serving.**
[`GET /libraries/{id}/readalong`](../server/api/reference.md#get-apiv1librariesidreadalong)
reads the file again for every full answer and checks it against the book now,
never trusting the indexed head for the bytes it sends. From 2.7.0 a revalidation
reads none of the map when it can: when `If-None-Match` names the map's ETag as
the file is now (a look at the file, never through a link) and the index read
that very file, the indexed head is checked against the book now and the answer
is `304`. Anything else gets the full answer. When the revalidation's look at
the map, or its look at or hashing of the ebook, gives up on a share or fails
with an error a retry may clear, the answer is `503 share_not_answering` at
once, rather than waiting a second time in the full answer. It answers `404 no_readalong` for
none, and `409 readalong_stale` with the reason. It takes header auth only, never
`?token=`.

**Notifications** (see
[Notifications](../server/backups-and-notifications.md#events)):

- a done job is announced "Read-along made: *title* (N% lined up)", with the
  coverage rounded down. Before server 2.5.1 it said "ready";
- a failed one is announced "Read-along failed: *title*".

## From the narration

A book with no ebook can still have a read-along. The Bridge writes an EPUB from
the book's transcript and makes the map against it. No alignment runs: the words
are the text, so each sentence keeps the times it was heard at, and coverage is
the transcript's.

### When it runs

Three things must hold about the book, and one about the caller. The server
checks them in one place (`narrationReadalong`) for the queue, the estimates and
the chaining:

- the book has no real ebook: none, or only the EPUB made from the narration
  (`ebook.source` `"transcript"`);
- its books library has `readalong_from_narration` on (off by default; the
  console's **Read-along from the narration** switch);
- the Bridge's last heartbeat says `readalong_narration` and it runs
  `readalong.align`. The Bridge sends the field only once a reply's `accepts`
  lists it ([Optional blocks](pairing-and-jobs.md#optional-blocks-accepts));
- the caller
  [sees narration EPUBs](../server/auth-and-security.md#the-narration-epub-and-old-players).
  Any other caller gets `from_narration: false` and a `409 no_ebook`. The chaining
  runs as the Bridge, which always sees them.

Otherwise `readalong.align` on such a book is `409 no_ebook`, as before. A
narration EPUB's re-make is refused the same way while the switch is off, since
the Bridge would refuse it.

**Chaining.** When a `sidecars.generate` or `chapters.detect` job ends `done` on
such a book, the server queues a `readalong.align` (`chainNarrationReadalong`,
from `OnEnded` after the commit, params `{}`, for whoever asked for the first).
It is its own job, with its own estimate, cancel, failure and notification. The
queue's dedupe makes it nothing when one is open. A generate job that read an
ebook (its result's `source` is `ebook`: an `.epub` the index hasn't recorded
yet) chains nothing. The generate estimate's `readalong_follows` says whether
one would follow by the three conditions above, and is `false` when the estimate finds
such an `.epub`. Its brief form doesn't look. The Bridge reuses the run's transcript by the
[reuse table](#the-reuse-table).

**The job's mode.** The book route's `book` carries `readalong_from_narration` and
`chapters` (`{title, start}`, whole-book seconds). `ReadalongJob` runs in
narration mode when the book has no ebook, or only a narration one, and the
switch is on. It skips `CheckEPUB`, and its request carries the chapters and the
file name to write, `<prefix>readalong.epub`. Otherwise it runs as before: a
book with no ebook fails "this book has no ebook", and one whose only ebook is a
narration EPUB fails "Read-along from the narration was turned off for this
book's library; nothing was written."

### The stage

`pipeline/narration_stage.go` runs after the transcript load, which is unchanged
(the repaired `transcripts-json/` only):

1. **Heal the loops only.** The tail verdicts' and the loop runs' windows
   (`readalong.LoopWindows`, the heal's merge and 600 s split) are transcribed
   again without context, from clips 1 s wider each side as in the heal. A window
   counts as healed only when its new words hold no loop (`qa.LoopSpans`) that
   bears on it (`loopedIn`): one over the window, or one after its end when the
   clip heard no word in the window's last second. A loop heard only in the
   clip's start padding, or after the end of a window the clip heard to its end,
   leaves the window healed. No alignment pass runs.
2. **Choose each chapter's text.** A chapter whose every touched window healed
   takes its words. A chapter with a window that didn't heal takes its
   `transcripts-repaired/` plain text instead (else its `transcripts-text/`,
   else its words joined by the narration's own rule, `narration.JoinedText`; a
   `narration.Passage`), split into
   paragraphs on blank lines, else every 8 sentences. Its sentences have no
   times, so they are map gaps with no highlight, rather than words that repeat.
3. **Build the EPUB** (`narration.Build`) into `readalong/narration.epub`, with
   the server's chapters, else the manifest's at their offsets.
4. **Make the map from the words.** The stage reads the EPUB back (`ReadEPUB`,
   `LoadText`). `readalong.FromNarration` finds each sentence, in order, in its
   section's walked text and makes a span with its word times; a passage's
   sentence is a gap. A sentence not found is an error, never a guess. Then the
   onset snap and the map writer run as for an ebook (`finishAlign`), so the
   CFIs come from the same `epubcfi` port. The map's `ebook.file` is the
   request's file name.

The 50% coverage floor still applies.

Each CFI in the map covers its own sentence and names the sentence's id, as in
`/4[as-3]`. Address a sentence by its CFI, and don't store a bare id: another transcript may
number the sentences differently. The player's reader can save a place with an id in it, for
a page that starts at a whole sentence, and foliate looks the id up before the steps. So a
new transcript of a chapter moves such a place by the sentences added or lost before it. The
numbers restart in each chapter, so places in the others stay.

### The EPUB

`internal/narration` is a pure leaf (the standard library and `x/text`): no
clock and no I/O. It takes the title, authors, narrators, language (the
transcript's, else `und`), chapters, whole-book words and passages, and returns
the EPUB's bytes and its sentences in document order.

- **Words.** The ASR's pieces are joined into words first (`joinTokens`), so a
  whisper.cpp transcript (sub-word tokens) reads as prose: a piece with a leading
  space starts a word, a piece without one joins the word before it ("A" +
  "udible", "didn" + "'t"), and a piece of closing punctuation joins the word
  before it even with a space ("Audible ." becomes "Audible."). A pause of 2.0 s
  or more starts a new word whatever the spacing. The runs either side of a
  passage are joined apart. The same rule fixes mlx's "eighty -seven" and
  "LibriVox .org". Kept transcripts store each piece with its leading space, so
  a Make again on one comes out the same as a fresh transcription.
- **Sections.** One XHTML file per chapter, each word placed by its start time.
  A chapter with nothing in it is left out. With at most one chapter there is one
  section, titled the book. An untitled chapter is "Part N". The `<h1>` is the
  chapter's title.
- **Sentences** end at a word ending in `.`, `!`, `?` or `…` (closing quotes and
  brackets after it allowed), at a pause of 2.0 s or more, or after 60 words. The marks
  of Chinese and Japanese text don't end one yet, so such a text is cut at pauses only.
- **Paragraphs** break before a sentence that follows a pause of 1.0 s or more,
  once the paragraph holds 2 sentences or 30 words. A paragraph reaching 250
  words breaks at its longest pause.
- **Text.** Each word is cleaned (whitespace runs one space, characters XML can't
  hold left out, NFC), joined with one space and escaped.
- **Sentence ids.** Every sentence, a passage's too, is a `<span id="as-N">`, with one
  space between two, so that a later export with Media Overlays has an element per
  sentence. N starts at 1 in each chapter's file, so an id is not unique in the book.
  Headings have none.

**Byte-deterministic.** The same transcript always gives the same bytes, so the
file's sha256 and KOReader's partial MD5 stay put across a rebuild:

- zip entries in a fixed order (`mimetype` first, `META-INF/container.xml`,
  `OEBPS/content.opf`, `OEBPS/nav.xhtml`, `OEBPS/style.css`, then
  `OEBPS/text/c0001.xhtml` and on), all stored, not compressed, and written raw
  with their CRCs and sizes worked out first, a 1980-01-01 time and fixed versions
  and modes;
- an EPUB 3 package with `dcterms:modified` fixed at `2000-01-01T00:00:00Z`, the
  identifier `urn:audiosilo:narration:` plus the first 32 hex digits of the
  sha256 of the section bodies, the generator "AudioSilo Bridge, from the
  narration" with no version, the authors as `dc:creator` and the narrators as
  `dc:contributor`, and a `nav.xhtml` table of contents.

A golden sha256 test pins it.

### The save and a real ebook

At done the job looks at the book again before every try of the save, a park's
wait included:

- A real ebook now fails it: "This book has an ebook now; make the read-along
  again."
- The switch off fails it, with nothing written.
- A `readalong/narration.epub` that the retention purged during a park fails it:
  "run it again".

Otherwise it saves `readalong.epub` first, skipped when the file there already
has the same sha256 (its modification time and digest stay), then
`readalong.json`, then asks for the attachments rescan.

The server takes the EPUB as the book's ebook only while the book has no `.epub`
of its own ([The narration EPUB](../server/scanner.md#the-narration-epub)). A real
ebook added later wins at the next scan, and the narration map reads `stale`
(`ebook_changed`). The next `readalong.align` then aligns the real ebook. Once
that map is saved over `readalong.json`, the Bridge removes `readalong.epub`
(regular files only, through an `os.Root`; best effort, logged). It is the one
file a job removes outright rather than to the trash.

**Never contributed.** The contribute path files only characters and recaps
(`ParseContributeParams` refuses any other dimension), and a share reads only the
engine book's own sidecars. A test holds that neither narration file is sent.

### The held transcripts report

The server can't know which transcripts the Bridge still keeps, so the Bridge
reports them on
[`PUT /bridge/transcripts`](../server/api/reference.md#put-apiv1bridgetranscripts),
a full replace. The read-along estimate turns it into `transcripts {held, until}`,
which the console shows as "Uses the kept transcript (until ...)" or "Transcribes
again".

- `generate.Handler.HeldTranscripts` lists each finished audio run's book with
  `until` = its `ended_at` plus `transcripts.retention_days`, from
  `store.HeldTranscripts` (the current server's runs only), and keeps only the
  books of the libraries the link names.
- Migration `0023` adds `generate_books.server_id`, the server whose job the
  mapping records. A Bridge paired again never names the old server's paths to
  the new one, even when library ids match. Rows from before it read `''` and are
  never listed, since the server that ran them isn't known. They are still swept
  and reused. A resumed claim that takes a mapping up records its own server on
  it.
- The list is kept under the server's bounds (20,000 rows and a 16 MiB body),
  latest first past either; a path over 4096 bytes is left out.
- `app/transcripts.go` sends it once the server accepted `readalong_narration`,
  then after every job end, sweep, adopted move, deleted earlier run and changed
  library list: one in flight, after a 2 s settle. A send that failed goes again
  at the next beat that goes through, except a `400` or a proxy's `413`, which
  waits for the next change.

It is a hint. The job's own check at its start decides whether the transcript is
reused.

## Transcript retention

The transcripts are kept for `transcripts.retention_days` (default 30) from the
job's end, as for [generate](generating.md#transcript-retention). A read-along
job's end records `ended_at` on its engine book, so **each use restarts the
clock**. A book re-aligned within the month keeps its transcript.

The audio scratch purge (`scratch.Purge`) removes `readalong/heal/`, including
its clips and raw transcripts, along with the split audio. It tries every
scratch directory for the book inside its work folder and returns the combined
errors. Even after a partial purge the scheduler drops the affected stage
sentinels so it can rebuild missing files.

When transcript retention expires, the Bridge also deletes `readalong/words.json`
and `readalong/narration.epub`, which quotes the transcript. Both purges keep
`readalong/map.json` (CFIs and times), so a parked job can still publish its map.
They also keep `align_report.json` and `request.json`. A later read-along follows
the [reuse table](#the-reuse-table).

The EPUB and map in the book's `.audiosilo/` are the durable copy: a purge never
touches them. Making them again after a purge transcribes the book again, which
the estimate's `transcripts` says before the job is queued.

**Retention `0` and a chained read-along.** With `retention_days: 0`, a generate or
chapters job purges its transcripts at its end. When the server will chain a
read-along from the narration for the book (the heartbeat says
`readalong_narration`, and the book's facts say so), or a read-along of the book is
already claimed here, the job skips that purge (`skipForChain`, held in memory), so the
read-along reads the transcript. The purge then runs:

- when a read-along job of that book ends, however it ends (`chainEnded`, from
  `ReadalongJob`'s `Run` and `Abandon`), unless another one of the book is still
  claimed here. The transcripts then go when that one ends;
- or `chainPurgeAfter` (24 hours) after the skip, when no read-along of the book
  ended and none is claimed here. While its server's `readalong.align` of the
  book is running or parked (`store.RunningBookJob`), the purge waits for its end
  and looks again every 24 hours.

Each skip has its own 24 hours. The daily sweep leaves a skipped book alone. A restart
forgets the skips, so the sweep then asks the Bridge's database (`awaitsReadalong`). It
leaves a book with a claimed read-along, and one whose generate or chapters job was
done less than 24 hours ago. So after a restart the transcripts can last about 48 hours.

## How long it takes

Speech recognition dominates. The
[estimate](../server/api/reference.md#get-apiv1adminbridgeestimate) quotes the whole
audio once at the Bridge's
[`asr_seconds_per_audio_hour`](generating.md#the-bridges-figures) (`asr_hours`). Up to one
round of loop re-transcription and the heal's windows come on top, and the align
and snap add minutes. A re-align with a kept transcript skips the transcription,
so it takes minutes rather than hours.
