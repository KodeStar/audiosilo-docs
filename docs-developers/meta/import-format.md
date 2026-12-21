---
title: Import file format
description: "The producer-facing spec for integrating an external tool with the meta import: the self-identifying audiosilo-books envelope, its per-book factual fields, the facts-only rules, how the importer deduplicates and identifies records, and how to submit and test a generated file."
---

This page is for authors of an **external tool** (a library manager, a tagger, a
catalogue exporter) who want the file their tool produces to import cleanly into
`audiosilo-meta`. It is the format contract; the ingestion paths, validation
layers, and authoring rules are in [Contributing data to Meta](./contributing-data.md).

If your tool works from **local audio files** rather than existing metadata, emit
the folder-scan envelope instead (see [Scanning local files](#local-files-emit-the-folder-scan-envelope)).

LibriVox is not imported through this envelope: `metaimport librivox` reads
LibriVox's own feed from a local snapshot, deduplicates on the project id
(`librivox_id`) rather than an ASIN, finds the work by its own
[matching rules](./contributing-data.md#which-work-a-librivox-project-joins),
keys people on their LibriVox ids and writes fields this envelope has no
column for (`archive_id`, `links`, `copyright_year`, a chapter's `audio_url`,
the people's LibriVox ids and life years). See [the LibriVox mirror](./contributing-data.md#librivox-the-public-domain-mirror).

Store listings are not imported through this envelope either: `metaimport store`
is a maintainer tool for Audiobook Guild and GraphicAudio listings they name, not
a format for external tools to target, and it writes the recording's `links`,
which this envelope has no column for. See
[store listings](./contributing-data.md#store-listings-audiobook-guild-and-graphicaudio).

## Target the `audiosilo-books` envelope

Emit a single self-identifying JSON object. The `format` field is the contract:
the intake bot **sniffs it and trusts it over the submitter's dropdown**, so a
correctly-labelled file can never be misdetected as a bare OpenAudible array
(which would silently drop authors, narrators, and series).

```json
{
  "format": "audiosilo-books",
  "version": 1,
  "books": [
    { "…one flat record per book…": "" }
  ]
}
```

- `format` must be exactly `"audiosilo-books"`.
- `version` must be exactly `1` (a different version is rejected loudly rather
  than misparsed).
- `books` is an array of flat, factual per-book records (below).

Two mirrored consumers read the same shape: the Go automated intake
(`internal/importer/audiosilobooks.go`) and the site's in-browser parser
(`site/src/lib/import-parse.ts`). So a file that imports through the bot also
previews in the browser.

## Per-book fields

Each entry in `books` is a flat object with these keys (all snake_case). A book
is imported only if it carries a `title`, at least one author, at least one
narrator, and a recognized `language`. A book missing any of those **four
required fields is skipped** with a warning. The one exception is a
**preorder**, which may have no narrator (see
[Preorders without a narrator](#preorders-without-a-narrator)). Every other field
is optional; **omit a field you cannot verify rather than guessing a value**.

| Key | Type | Notes |
|---|---|---|
| `title` | string | **Required.** The work title. If it is already `"Title: Subtitle"`, the subtitle is split back off to form the short work title. |
| `subtitle` | string | The subtitle, when carried separately from the title. |
| `authors` | string array | **Required** (at least one). Canonical form is an array; a comma-joined string is also accepted. Names should already be clean (no trailing role qualifiers). |
| `narrators` | string array | **Required** (at least one), except on a preorder. Same shape as `authors`. |
| `series` | string | The series name. |
| `series_position` | string | A number (`"1"`, `"2.5"`) or an omnibus range (`"1-3.5"`). If it fails the position pattern the book still imports, but is **not placed in the series**. |
| `asin` | string | The Audible ASIN. This is the **identity and dedup key**. The envelope carries no marketplace region, so a present ASIN defaults to region `us`. |
| `isbn` | string | The recording's ISBN-10 or ISBN-13 (hyphens and spaces are stripped). Send the audiobook's own ISBN, not the print edition's. How the importer applies it is in [How an `isbn` is applied](#how-an-isbn-is-applied). |
| `language` | string | **Required.** An ISO 639-1 code (`en`) or the English language word (`English`). An absent or unmappable language **skips the book**. |
| `release_date` | string | `YYYY-MM-DD`, or `YYYY-MM` / `YYYY` when that is all the source states. |
| `publisher` | string | The recording's publisher. |
| `runtime_min` | integer | Total runtime in minutes (positive). |
| `abridged` | boolean | Tri-state. **Omit it when unknown**, and include it only when the source actually states it. |
| `cover_url` | string | Cover image URL. **`https://` only**; any other value is dropped. |
| `chapters` | integer | A chapter *count*, not a per-chapter array. The importer ignores it (chapter timing lives on recordings, sourced elsewhere), so it is optional and informational. |

**Not consumed.** Any field not listed above (genre, ratings, publisher blurb,
personal listening state, local file paths) is dropped, because this is a
facts-only database.

### How an `isbn` is applied

The importer records an `isbn`:

- on a new recording;
- on an ASIN merge, where it rides along (see
  [What the importer does with it](#what-the-importer-does-with-it));
- on the recording the row's ASIN names, when that recording lacks it.

A row **without** an ASIN adds the ISBN to a recording the catalogue holds only
when all of these are true:

- that recording is already attested by a user-tier source;
- it is the one same-narrator candidate on the work;
- both sides state a runtime, within 10% of each other;
- the row's year is no more than a year before the recording's.

Nothing else in such a row is applied. A row without an ASIN never adds an ISBN to
a recording that only a bulk mirror has described. The importer reports it as
`isbn-not-attached: mirror-only`, and a row with the ASIN carries the ISBN.

The ISBN is dropped when:

- it is malformed;
- another recording already holds it;
- a work holds it as a print ISBN (`xref.isbn`, compared across the ISBN-10 and
  ISBN-13 spellings).

### The rules that govern the values

Both apply to every field, and both are enforced downstream:

- **Facts only, never fabricated.** Emit only values your source actually
  provides. If a fact is not known, omit the optional field. Do not invent an
  ASIN, a date, or an abridged flag.
- **No marketing or personal data.** Publisher copy, genres, ratings, star
  counts, and per-user state are not imported even if present, so there is no
  value in emitting them.

## A minimal valid file

```json
{
  "format": "audiosilo-books",
  "version": 1,
  "books": [
    {
      "title": "Fugitive Telemetry",
      "authors": ["Martha Wells"],
      "narrators": ["Kevin R. Free"],
      "series": "The Murderbot Diaries",
      "series_position": "6",
      "asin": "B08XYZ1234",
      "language": "en",
      "runtime_min": 273,
      "release_date": "2021-04-27",
      "publisher": "Recorded Books"
    }
  ]
}
```

## What the importer does with it

When the file is ingested, each book runs through the shared importer pipeline,
so the same identity and dedup rules apply as any other import (full detail under
[bulk importers](./contributing-data.md#bulk-importers-metaimport)):

- **ASIN dedup.** A book whose ASIN already exists in the catalogue is skipped.
  An import that produces no new records **and** dedupes nothing is flagged
  `needs-human`, not `duplicate`. That is usually a sign the file did not match
  its declared format.
- **Work identity** is (title slug + author set), with per-volume disambiguation
  so distinct series volumes never merge into one work.
- **ASIN merge.** A same-work, same-narrator entry whose only new fact is another
  ASIN merges that ASIN, and any `isbn` no other recording holds, into the
  existing recording (guarded by runtime and abridged deltas) rather than
  minting a duplicate recording.
- **An ASIN must name this book.** A row whose `asin` sits on a work it shares no
  author surname and no title word with is refused and reported. That ASIN belongs
  to another book, so check how your tool matched it. Send a row with no `asin` rather than
  one your tool found by a fuzzy title search.
- **Series joining.** A series is found by its name, and a name is not an
  identity. So a row joins a same-named catalogued series only when the series
  fits it:
  - its **authors** must fit. A series one author dominates is closed to an
    unrelated author's book of the same name;
  - its **language** must fit. A series' derived language is the strict majority
    of its members' languages. When it is known and differs from the row's, the
    series is closed to the row, even when the author is the same. An Italian
    edition does not join the Spanish series of the same name.

  A closed series is stepped past. The row joins or founds the next series of that
  name (`lost-fleet-2`). Under `--existing-series-only`, the claim is dropped and
  reported instead. A series whose members tie between two languages, and a row
  whose language is unknown, are never judged by language.
- **Series qualifiers.** A claim also reaches a catalogued series by what the
  two names state, not only by their exact spelling. The importer reads two kinds
  of trailing text off the name, which leaves a base name and a language:
  - an edition decoration (`[German Edition]`, `(Deutsche Ausgabe)`);
  - a reading-order qualifier (`(Chronological Order)`, `(Published Order)`,
    `(in chronologischer Reihenfolge)`).

  A claim reaches a held series with the same base in the same language. The
  language is the decoration's when there is one. Otherwise it is the held
  series' derived language, or the row's own language for the claim. So
  `Throne of Glass (Deutsche Ausgabe)` finds the held
  `Throne of Glass [German Edition]`. A German row naming the plain
  `Harry Potter` joins the German edition series instead of founding
  `harry-potter-2` beside it.

  A reading-order variant (a series with `ordering_of`), or any series held in
  chronological or recommended order, is reached only by a claim that states that
  ordering. An unqualified claim reaches only a series in publication order or
  one stating none.

  These series are tried after the same-named ones, and are judged by the same
  author and language rules. So under `--existing-series-only` a reached series is
  a join, not a drop. The importer never writes `translation_of`, `ordering` or
  `ordering_of`, and a series it founds keeps the source's name exactly as given.

  Rows in one batch that spell the same series in different ways are judged
  together, against one record of that series' authors. So a batch of another
  author's books cannot take over a series by spreading across spellings. A claim
  that adds a membership to a series stored under a genuinely different name (not
  merely another case or bracket spelling) is listed in the run's notes. The
  intake bot and `libex-select` resolve series through this same rule.
- **Names that slug to nothing.** A person's identity is the slug of their name.
  So a name written entirely in a script the slug rule folds away (Cyrillic
  `Йордан Йовков`, Korean `김영하`) has none of its own. Such an author,
  contributor or narrator is never credited to a shared catch-all record.
  Instead, the book is imported with that credit left off. The import lists the
  credit under "credits not recorded" with the reason `unsluggable`, and the
  intake bot puts the same lines in its notes.

  A book left with no individual author is skipped as `missing-author`, and one
  left with no narrator as `missing-narrator`, each with a warning naming the
  names. This holds for a preorder too: only one that names no narrator at all
  is catalogued without one. The intake verdict says how many books were skipped
  this way, and that they need a maintainer. So an export of nothing but such
  books is `needs-human` for that reason, not because the file is the wrong
  format.
- **Edition markers.** A trailing `(Unabridged)` or `(Abridged)` in the title is
  stripped before identity. If `abridged` was not set, it seeds the recording's
  tri-state abridged flag.
- **Retired slugs.** A person, series, or work whose identity resolves to a slug
  a repair merge has already retired is matched against the surviving record
  rather than minted fresh at the old address (see
  [the data model](./data-model.md#slug-is-identity-the-file-is-only-storage)).

### Preorders without a narrator

A book with an `asin` and a `release_date` after the day of the run (in UTC) is
a preorder. (A [store listing](./contributing-data.md#store-listings-audiobook-guild-and-graphicaudio)
carries its store page instead of an ASIN, and the page counts the same way.)
The date is compared at its own precision, so `2027` is after `2026-12-21` and
`2026-12` is not. A preorder that names no narrator is still catalogued.

The libex import, `libex-select` and the store-listing import read a placeholder
narrator such as "To Be Announced" (`credit-cast-placeholder`) on a preorder as
no narrator. A `--copies-of` copy with one is still refused. This envelope has no
placeholder rule, so leave `narrators` out of a preorder whose listing names
none rather than writing a placeholder, which would be recorded as a person.

- The recording has no `narrators` field at all, never an empty list.
- Its id is `unknown-narrator-<year>`, from the release year. It keeps that id
  when its narrators arrive, because the AudioSilo server remembers a recording
  by its id.
- Its narrators are filled later, only while it has none, by a row proven to be
  the same production: one with the same ASIN, or another store's copy the
  [sync bot matched by SKU group](./sync-bot.md#every-stores-copy-of-a-book). A
  recorded narrator list is never replaced.
- A recording with no narrators never matches another one on narrators alone,
  so two such preorders of one book stay two recordings unless an identifier
  joins them.

A released book with no narrator is still skipped as `missing-narrator`, and
so is a preorder with no `asin` (or store page), since nothing could match it
again on a later run. The run's notes count the preorders catalogued without a
narrator and the recordings whose narrators were filled.

A recording without narrators whose release date has come (on the day
`metacheck` runs, in UTC), or which states no release date at all, is listed by
`metacheck` as the advisory `released-without-narrators`, so a maintainer can
fill it. An advisory never fails a check.

## Submitting a generated file

Attach the file to the **Import a library** issue form (`data:import`) by
dragging it into the **Export file** field. Files up to 25 MiB are accepted. The
intake workflow sniffs the envelope and runs it through the importer. On a clean
result, it opens a bot pull request with the canonical records for review. See
[Intake automation](./contributing-data.md#intake-automation-issue-form-to-bot-pull-request)
for the verdicts and the pull-request flow.

Your tool can also create that issue over the GitHub API. Note that the API drops
labels on issues opened by non-collaborators, so an API-created intake issue
arrives label-less and waits for a maintainer to apply the routing label before
the workflow admits it (the `labeled` trigger handles this). A Bridge filing
with its own token (from its environment or `gh`) submits this way.

## Testing before you submit

- **In the browser, offline.** Drop the file on
  [`/import`](https://meta.audiosilo.app/import). It runs the same parser and
  **diffs against the live catalogue**, so you see exactly what is new. Nothing
  leaves the device.
- **Locally, end to end.** The envelope is ingested through the intake tooling
  rather than a dedicated `metaimport` subcommand;
  `internal/importer.IsAudiosiloBooksEnvelope` is the cheap format check and
  `RunAudiosiloBooks` performs a real import (pass a dry-run to plan without
  writing).

## Local files: emit the folder-scan envelope

If your tool inspects audio files directly (tags, `ffprobe`) rather than
re-exporting existing metadata, target the folder-scan envelope instead. It is
the same idea with per-field provenance, which is what a scanner can honestly
supply:

```json
{ "format": "audiosilo-folder-scan", "version": 1, "books": [ "…" ] }
```

This is the shape `metascan` produces (see
[Scanning local files](./contributing-data.md#scanning-local-files-metascan)).
The `pkg/scan` package is the reference producer. Each book records where every
field came from (`tag`, `path` or `filename`), and unknown fields are omitted
rather than guessed. It is the same facts-only rule, expressed through
provenance.
