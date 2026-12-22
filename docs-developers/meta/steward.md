---
title: The steward
description: "The maintainer's reviewer inside audiosilo-meta-sync. It merges ready data pull requests on audiosilo-meta through the series-completion bot's own gate (a fork's through a mirror branch), fixes flagged or red ones with a sandboxed agent, handles Dependabot updates, and researches the data issues intake could not finish."
---

## What it is

The steward is a second service inside the
[series-completion bot's](./sync-bot.md) container, switched on with
`SYNC_STEWARD=on`. The sync bot only ever merges its own pull requests. The
steward reviews **everyone else's** data pull requests and data issues on
[audiosilo-meta](./overview.md) on the maintainer's behalf. It merges what is
ready, fixes what is not, and answers the issues the intake bot could not
finish. A fork's data pull request reaches the gate through a mirror (see
[Pull requests from forks](#pull-requests-from-forks)), and in the repositories
its configuration names the steward also merges Dependabot updates (see
[Dependabot pull requests](#dependabot-pull-requests)). Nothing in its scope
waits for a person, and nothing it touches is closed and forgotten.

The policy side is the "The steward" section of the repo's `GOVERNANCE.md`.
This page is the mechanism.

It runs beside the sync, never inside it. It has its own goroutine, its own clone
of audiosilo-meta (`/data/steward/repo`), its own state file
(`/data/steward/state.json`) and its own log (`/data/logs/steward/<date>.log`).
It never reads or writes the sync's state or clone, and never touches a pull
request labelled `bot-sync`. Merging beside the sync is exactly what a human
maintainer merging by hand always did. The intake sweep and the sync's
rebase-before-open already handle a `main` that moves under them.

### The sync has priority

A whole-catalogue tool run (an import, `metafmt`, `metacheck`) needs about 2GB,
and two at once is how a small host runs out of memory. So the sync, the steward
and the steward's agent share one heavy-tool lock, which allows at most one such
run at a time.

- The sync never stalls on the lock. It waits at most five minutes in total per
  cycle, then runs without the lock.
- Light work (counting a pull request's entries, merges, check re-runs) never
  waits.
- An agent task starts only when the lock is free and the host has enough memory
  available (`SYNC_STEWARD_MIN_AVAILABLE_MB`).
- At most `SYNC_STEWARD_DAILY_AGENT_RUNS` agent runs start per day.
- While a usage limit holds every configured subscription token, agent work
  pauses until the earliest reset (see
  [the fallback token](#the-agent-and-its-boundary)).

None of these waits spends an attempt.

## Pull requests

The steward classifies every open pull request on audiosilo-meta on each tick
(`SYNC_STEWARD_INTERVAL`, default 10 minutes):

| Class | What the steward does |
|---|---|
| The sync bot's own (`bot-sync`, `sync/` branch) | Nothing. |
| Draft | Nothing, and it never pushes to or deletes the branch. |
| Code from a branch of the repository: any file outside `data/`, or a symlink or submodule in the tree | Never merged, never pushed to. The steward posts one agent-written review per head, and a maintainer decides. |
| Fork into `main` | Mirrored to a `steward/fork-N` pull request when `SYNC_STEWARD_FORKS=on` and the head is eligible, otherwise listed on the report (see [Pull requests from forks](#pull-requests-from-forks)). A fork that changes code gets no agent review: with the switch on, one comment says why it is not mirrored. |
| A base other than `main` | Listed on the report. |
| Oversize: a data change larger than the merge review bound | Split into parts within the bound, each merged through the gate (see [Splitting an oversize pull request](#splitting-an-oversize-pull-request)). |
| Data | Merged through [the gate](#the-gate), or fixed. |

### The gate

A data pull request merges only on **exactly** the sync bot's gate. The same code
(`watcher.Assess`) evaluates it over a fresh read of the GitHub API every tick.
The gate requires:

- every required check (`check`, `compose`, `site`, `verify`) concluded well on
  the exact head;
- `ai-verified` applied by the `verify` run of that head;
- the branch not behind `main`;
- the head stable for two minutes.

The merge call is pinned to the judged SHA. Immediately before the merge, the
steward reads the changed-file list again for that head, so a non-data file
pushed at the last moment is still refused. When a pull request merges, the
steward closes its linked data issue with a comment. The one exception is a
partial correction batch: the intake workflow applies part of an issue as
"Applies part of #N" and labels it `data:needs-human`, so a merged pull request
saying it applies only part of such an issue leaves it open for a maintainer. For a pull request carried in
parts, the steward reads the original's body for that line. A `data:needs-human`
issue that any other merged pull request answers is closed as usual.

A merge is a push to `main`, and on that push the intake sweep rebases every open
`bot-intake` branch. So in a tick that merged, a fix or rebase on such a pull
request waits for the next tick rather than working on a head about to move.

After that hold, nothing merges until one of these happens:

- the held task has started;
- its pull request merges or closes;
- 30 minutes pass.

Otherwise a steady stream of merges would hold a fix back behind every one of
them. The merge leaves the held branch behind `main`, so its fix can only run
once the sweep and a fresh verify have caught up.

Nothing merges while such a fix or rebase is running either, since its sweep
would move the branch under it. A ready pull request waits for that one task
instead.

### Fixing

Nothing is left red or flagged, and nothing is closed unmerged:

1. A failed required check is re-run once per head.
2. A failed `ai-verify` run (no verdict) is re-run with the sync's
   backoff.
3. A branch the intake sweep could not rebase is rebased mechanically, with the
   same pack merge driver the sweep uses. If the driver refuses, an agent
   re-applies the change onto `main`. The steward knows the sweep gave up from
   its notice, read by the sync's rule (see
   [which comments count](sync-bot.md#which-comments-count)). The steward's
   own once-only comments (its review, held and superseded-closed notes and
   the `@dependabot` ask) count by the same trusted-author rule, so a pasted
   copy of one can't make the steward skip it.
4. A flag, or a check still red after its re-run, goes to a **FIX** task. The
   agent amends the data with the flag or the failed job's log as evidence, plus
   the source issue's text when the pull request came from intake.

   Sometimes the pull request changed a value `main` already recorded, and the
   change makes it worse: less precise, implausible, or at odds with the record.
   The agent then checks the libex listing and the publisher's or retailer's
   page, and sets the value they support. That is often the recorded one.

   On audiosilo-meta, a FIX over an `ai-verify` flag may instead
   [confirm the flag](#confirming-a-flag) when every flagged item is right as
   it stands, or [retitle the work](#retitling-an-intake-work) when the flag is
   about a retailer-decorated title on an intake pull request.

   On audiosilo-meta-community, a flag with a **Needs an author** section gets
   no FIX task at all: the steward parks the pull request for a person (see
   [A flag only an author can answer](#a-flag-only-an-author-can-answer)).

### Confirming a flag

Sometimes `ai-verify` flags items that are correct: a series removed with no
tombstone because the retailer dropped it, or people it thinks are orphaned
who are in fact credited. The steward then answers the flag with evidence and
asks `ai-verify` for a second read:

1. **The service fetches the retailer's records.** Before the FIX task starts,
   the service looks up the Audible listings, through libex, of the books the
   pull request adds or changes and of the series it adds, changes or removes,
   plus the series those books' listings name. The lookups are bounded (at
   most 15 works, 3 recordings a work, 5 series, 40 requests and 3 minutes).
   The agent gets them as files beside the clone, and a confirmation may cite
   only those, never a page the agent read itself.
2. **The agent may confirm.** If every flagged item is correct, it changes
   nothing and answers each one, citing only the records the service fetched
   or entries in the change. Any other answer is a failed attempt, like a fix
   that changes nothing, and a change to the data wins over a confirmation. A
   run its budget cut off posts no confirmation either.
3. **The steward posts the evidence.** One comment on the pull request carries
   two separate parts: the agent's answers first, then a table the service
   renders from the records it fetched. The comment is bound to the exact
   content that was flagged.
4. **`ai-verify` reads the change again.** The steward re-runs the `verify` run
   of the pull request's current head. That run reads the comment as a second
   input and judges the change afresh. Only the records are evidence; the
   answers are the resolver's claims, even where one quotes a listing. Its
   verdict comment says it read the evidence.
5. **A pass merges through the gate as usual.** A second flag that read the
   evidence parks the pull request for a person at once, since two independent
   reads disagree. With no verdict 30 minutes after asking, the steward asks
   once more and waits another 30 minutes, then goes back to an ordinary fix.

Every confirmation that ends without a pass is withdrawn: a second flag (in
its park comment), no second read, a newer flag on other content, a split, a
wait on duplicate entries, or a re-run the steward may not ask for. Once a
content's confirmation is withdrawn, no later run on that content reads its
evidence. `ai-verify` also treats its own flag after reading the evidence as a
withdrawal, so a run before the steward posts one reads none either.

The bounds on it:

- **The steward never applies `ai-verified` itself.** A flag clears only on
  `ai-verify`'s own verdict.
- **One confirmation per content.** The same flagged content is never confirmed
  twice, a hand-back included. A push or a fix that changes the data is new
  content, and its flag is judged on its own; a rebase that leaves the changed
  entries as they were is not.
- **At most 15 flagged items.** A flag stating more is fixed, never confirmed.
- **Advisories still count.** The records settle nothing about a `metacheck`
  advisory: each one `ai-verify` lists is still a finding, so a flag that
  rests on one is fixed in the data or left for a maintainer.
- **audiosilo-meta only.** A community layer flag is about prose no retailer
  listing settles, so it is still fixed by deletion (see
  [The community layer](#the-community-layer)).
- **`ai-verify` reads only the steward's comment,** unedited and answering the
  content being judged (see [Operating it](#operating-it)).
- **When libex cannot reach Audible**
  ([live lookups](./sync-bot.md#when-libexs-live-lookups-do-not-answer)), the
  fix waits up to 2 hours for the records, then runs without the option to
  confirm. When every request fails for another reason (the mirror down, a
  rate limit), it runs without the option at once.

### Retitling an intake work

A fix may not rewrite a work's title, because the work's slug was composed from
it. So when `ai-verify` flags an intake work whose title carries a retailer's
decoration ("The Psychology of Conspiracy Theories (The Psychology of
Everything)", a series name in parentheses), the steward changes the title
where the slug comes from: the issue's form.

It is offered only on audiosilo-meta, on a FIX over an `ai-verify` flag whose
comment the steward could read. The pull request must come from
`intake/issue-<N>`, be labelled `bot-intake`, and add exactly one work while
modifying or removing none (recordings, people and series may come with
it). Issue #N must be open, labelled `data:add-work`, and have one Title field equal to
the work's title as the pull request records it. An issue is retitled once at
most.

1. **The agent names the clean title.** It writes the work and the new title to
   a file. The service accepts only a cut: the new title is the start of the
   old one, and what was removed begins at a separator (` | `, ` - `, `: `,
   `, ` or a closing parenthetical). Any other retitle is ignored, and so is one
   written beside a change to the files: the attempt is then judged on its
   change as usual, and one that changed nothing is a failed fix.
2. **The steward edits the issue.** It reads the pull request and the issue
   again (it stops there when the pull request was closed or lost `bot-intake`
   meanwhile, since the edit would open it again), posts one comment on the issue saying what changes and why, then
   edits only the form's Title (and the issue's title when it is
   `[work] <old title>`). It pushes nothing.
3. **[The intake workflow](./contributing-data.md#intake-automation-issue-form-to-bot-pull-request)
   recomposes the branch** from the edited issue, with the clean title and
   slug, and `ai-verify` judges the new head as usual. Until the recompose
   lands, or an hour passes, a fix waits. So does one on a head the intake
   sweep rebased meanwhile, as long as it still adds the old work. The
   recompose starts again from `main`, dropping any earlier change on the
   branch, so the agent retitles alone and anything else is fixed on the new
   head. When the edited issue's verdict is not `ok` (the clean title is a
   `duplicate`, say), the workflow labels and comments on the issue and leaves
   the pull request where it was; after the hour its flag is fixed as any other.

### Splitting an oversize pull request

A data pull request larger than `SYNC_STEWARD_MERGE_MAX_ENTRIES` is not merged
whole and not left for a person. The steward carries it to `main` in **parts**.

**What a part holds.** Each part holds at most that many entries. Every entry
travels with the entries it references:

- a work with the people it credits that the pull request adds;
- a series with the works it places;
- a recording's ASIN wherever it moved.

Only real references join entries (the schema's author, narrator, work and
translation fields), never a shared genre or region.

**How a part is built.** The steward builds a part mechanically, never with an
agent. It writes the original's own values for those entries onto the
original's merge base, replays them onto `main` with the pack merge driver, then
runs `metafmt` and `metacheck`. A part that `main` will not take mechanically
opens from the original's merge base instead. It is then rebased or re-applied
like any pull request `main` moved out from under.

**How a part merges.** A part opens as `[steward] <title> (part K of #N)` and
goes through the gate like any other data pull request. If it is flagged, the
steward fixes it there. The fix's brief carries the original's own `ai-verify`
flags beside the part's, so findings already known about its entries are fixed
in the first round.

- At most two parts are open at a time, so each merge does not re-run
  `ai-verify` on a crowd of open parts.
- The original loses `bot-intake`, so the intake sweep stops rebasing it.
- A part closed without merging gives its entries back, and a new part carries
  them again.
- An entry the contributor changes on the original after its part was built is
  carried again too, so a correction is never lost.
- Once every part has landed and each merged part's content is verified on
  `main`, the steward closes the original with a link, and closes the issue it
  came from too.

**When the original merges or closes first.** If a person merges the original
whole, or closes it without merging, before its parts have landed, the parts have
nothing left to carry.

- On its next tick the steward closes every open part with a comment linking the
  original, and deletes the part's branch. It does this before anything else is
  judged, so no rebase, fix or agent run is spent on the part.
- This holds after a lost state too, because the steward reads a part's original
  from its `steward/pr-N-part-K` branch.
- Reopening a closed original carries its change again, in new parts.
- A part the steward had fixed is closed too, because the merge decided the
  original's values. But its comment says the fix is not on `main` and its branch
  is kept, so you can reopen it if the fix is still wanted. A part you reopen is
  never closed again.

**When a pull request cannot be split.** A pull request whose entries all
reference each other cannot be made smaller, so it goes through the gate whole.
So does one whose first part could not be written three times.

### Pull requests on other branches

The steward pushes only to `intake/issue-*` branches and its own `steward/*`
branches. It fixes a data pull request on anyone else's branch on a superseding
`steward/pr-N` pull request instead. The original stays open until the
superseding one has merged and its content is verified to be on `main`. Only
then does the steward close the original with a link.

- **A person closes the original without merging first.** The superseding pull
  request is **held**. The steward never fixes, rebases or merges it, and keeps
  its branch. It comments once per head that a maintainer merges it by hand if
  the original was closed in favour of it, or closes it. Its report line says
  held. Reopening the original returns it to normal handling.
- **A person merges the original first.** The superseding pull request is left
  open and handled as usual, since it may carry a fix `main` lacks.

### Pull requests from forks

A fork's own checks run without the repository's secrets and `ai-verify` does
not run on it at all, so its pull request cannot pass the gate. With
`SYNC_STEWARD_FORKS=on` the steward carries it there through a **mirror**. With
it off (the default), a fork is listed on the report and waits for a maintainer.
A mirror already open carries on as an ordinary steward pull request with the
head it holds: a later push to the fork is neither judged nor carried over, so
the mirror may merge the earlier head, and the fork then stays open.

**Which heads are eligible.** Before any push, the service (never the agent)
checks the fork's exact head against its merge base with `main`. The head is
eligible only when:

- it changes something;
- every path it changes, and every path any of its commits writes, is a regular
  file (mode 100644, or a removal) plainly named `data/**/*.json`. A dotfile, a
  script, `data/go.mod` or an executable bit makes it ineligible. A rebase
  replays each commit, so a file one commit adds and a later one removes makes
  it ineligible too;
- the tree outside `data/` is the merge base's entry for entry, so `.github/`,
  the code and the scripts CI runs are `main`'s, never the contributor's;
- `data/` holds no symbolic link or submodule;
- every commit between the two was read (a history the fetch cut short is
  refused);
- the change fits the read bounds: 3000 changed files, 16 MiB of data diff and
  1 MiB of commit text;
- a secret scan over every commit's patch, author, committer and message finds
  none of the service's secrets.

**The mirror.** An eligible head is pushed unchanged to `steward/fork-N`, and
the steward opens a pull request with the fork's title followed by
"(mirrored from #N)". Its body credits the contributor and links the fork's
pull request, and copies nothing else from the fork's body. A closing keyword
in the title is neutralized ("Fixes #12" reads "ref #12"). The fork gets one
comment pointing at the mirror.

From then on the mirror is an ordinary steward pull request: rebased, fixed,
split and merged through [the gate](#the-gate) like any other, under the
[community layer](#the-community-layer)'s delete-only rule in that repository.
When the steward merges it whole, it merges **squashed** (never as a merge
commit), with the steward's own commit message, which credits the contributor in
plain prose ("Contributed by @login in #N.") and, for a person rather than a bot
account, ends in GitHub's co-author trailer at their noreply address, so GitHub
attributes the merged commit to them. The fork's commit messages do not
reach `main` that way, so neither they nor the mirror's merge close an issue. A
mirror carried in parts merges part by part, with no credit line; once every
part has merged, the steward closes the mirror and then the fork, as the next
list says.

What happens next:

- **The contributor pushes again.** The new head is checked again. An eligible
  one is rebuilt onto the mirror's branch and judged afresh by the gate; a
  steward fix on the earlier head is dropped, and the mirror says so.
- **The new head is not eligible.** No push, one comment per head saying why,
  and the fork stays open for a maintainer. An open mirror of an earlier head
  is withdrawn: closed with its branch deleted.
- **The contributor closes the fork unmerged.** The mirror is withdrawn the
  same way. Reopening the fork mirrors it again.
- **A maintainer closes the mirror.** The steward does not open it again for
  that head, and does not close the fork: the fork gets one comment and waits
  for a maintainer. A new push is judged afresh. A split in which a maintainer
  closed a part unmerged ends the same way.
- **The mirror merges, whole or in parts.** Once what the mirror carried is
  verified on `main` (the merged mirror, or each merged part), the steward
  closes the fork's pull request as superseded, with a comment linking the
  mirror and its merge commit or its parts. It checks the mirror rather than
  the fork, so an entry a fix dropped on the way (two records folded into one,
  say) does not hold the fork open. A fork GitHub already shows as merged is
  left as it is, and a fork pushed to since is mirrored again.

### Attempts and backoff

Attempts back off (immediately, then 1 hour, 4 hours, 12 hours, then daily) and
never end in a closure.

- A fix whose next verdict states a **new** finding is progress. The backoff
  stays at its first hour. A verdict posted after the last attempt that states a
  new finding is fixed at once, rather than waiting that hour out.
- Only the same finding again climbs the backoff.
- A backoff holds only fix attempts, never a merge. A pull request whose head
  turns green merges whatever its backoff.
- An item that has failed three times is listed as **stuck** on the report with
  its last evidence. That is the signal to find out why and fix the cause.
- A [confirmation](#confirming-a-flag) counts as a successful fix attempt. A
  second flag after `ai-verify` read its evidence, or a PAT that may not re-run
  `ai-verify`, lists the item as stuck at once, whatever its count.

## The community layer

With `SYNC_STEWARD_COMMUNITY_REPO` set, the steward also looks after
audiosilo-meta-community, the CC BY-SA layer (characters, recaps,
descriptions). It does so on the same terms and through that repository's own
gate: the `keys`, `structure` and `verify` checks, and `ai-verified` on the exact
head. Its items appear in the community section of `GET /status`, never in the
`SYNC_STEWARD_REPORT_ISSUE` body, which is the data repository's alone.

What differs:

- **A community fix is delete-only.** The agent has not read the book, so it may
  cut words, sentences or whole members the pull request added or changed. It
  never writes, rephrases or moves prose.
- **It triages no community issues.** A contributor's pull request answers them,
  never prose the steward writes.
- **A flag only an author can answer gets no fix at all** (see
  [A flag only an author can answer](#a-flag-only-an-author-can-answer)).
- **A `keys` failure that is `main`'s gets no fix at all** (see
  [When `keys` fails because of `main`](#when-keys-fails-because-of-main)).

### A flag only an author can answer

Some of `ai-verify`'s concerns are about text the pull request does not have:
an `ending` or `in_short` that never says how the book comes out, or a final
chaptered recap that stops before the outcome while nothing else in the entry
states it. Deleting cannot add that text. Earlier delete-only rounds on such a
flag cut a stated ending, the `in_short` and whole recaps, and still did not
pass. So `ai-verify` lists these concerns in their own section of its verdict
comment, `#### Needs an author`, one `>` quote each (see
[the advisory layer](./contributing-data.md#two-validation-layers-on-a-pull-request)).

Before any agent runs, the steward reads that section from the newest
`ai-verify` verdict while the head carries `ai-flagged`. If it lists anything,
whatever else the flag says, the steward:

- labels the pull request `sync:needs-human`;
- posts one comment quoting what a person must add, and saying that taking the
  label off hands it back;
- runs no agent, so no attempt and no daily budget is spent.

A person adds the text on the branch, and `ai-verify` judges the new head. The
person also handles the flag's other findings, since the pull request cannot
pass until the text is added. Handed back while the newest verdict still has
the section, the pull request is parked again at once. A verdict without the
section, every one from before it existed, gets the usual delete-only fix.

As a second guard, the delete-only agent is told never to answer a finding
about missing text by deleting the `ending`, the `in_short`, the final recap or
a whole member. It leaves that text and says a person must add it.

### When `keys` fails because of `main`

The `keys` check resolves **every** entry key in the tree against core's newest
data release, not only the keys the pull request touches. When a core release
[retires](./data-model.md#slug-is-identity-the-file-is-only-storage) a work slug
the layer is keyed by, `keys` fails on every open community pull request at
once, whatever it changes.

So once a failed `keys` check has had its one re-run, the steward reads the
job's log before planning any fix. The pull request is **blocked by main** when
the log is complete and every entry it names is one the pull request did not add,
remove or change. Then:

- No fix agent runs, no attempt is spent and no backoff grows. Fix attempts
  already spent on that `keys` failure are given back.
- The pull request gets a comment naming each key and what becomes of it. The
  steward posts at most one per head, and not again while nothing changed. Each
  key gets one of:
  - the re-key pull request that renames it;
  - "needs a person", for a collision;
  - "waits for the next data release", for an **unknown** key (a work newer than
    the release).

  While a retired key waits for the re-key's first build the steward says
  nothing, so that the comment can name the re-key pull request.
- Its line in `/status` reads `blocked by main`.

Anything less certain takes the ordinary fix path: a log the steward cannot
parse, or a failing entry the pull request did change. A new head is judged
afresh.

### The re-key pull request

The steward then re-keys `main` itself, mechanically, never with an agent:

1. It builds the branch `steward/rekey-retired` from `main`'s tip.
2. It renames each retired key the log names to the survivor the log gives. It
   changes the entry's key and every member's `work` field, nothing else.
3. It runs `metafmt --write` and `metacheck --profile community`.
4. It checks that the change adds exactly the survivors, removes exactly the
   retired keys and modifies nothing.
5. It composes the pull request body, which lists each old key, its survivor,
   the data release and any collision, and runs it through the same secret check
   as every text bound for GitHub. All of this happens before anything is
   pushed.
6. It pushes the branch and opens `[steward] re-key retired work slugs`,
   labelled `data`, `bot-intake` and `bot-steward`.

A body the secret check refuses is the build's own failure, like a failed
`metacheck`: nothing is pushed, an open re-key pull request keeps its head and
body, and the build waits out its backoff. Once a rebuild's push has landed on
the open re-key pull request, that build is done, whatever fails after it: a
body edit GitHub refuses is only logged, and the same build is never pushed
again. The one exception: when a first build's pull request fails to open, the
next build pushes the branch again.

From there the pull request merges through the community gate like any other
data pull request, except that no fix agent ever touches it.

Once the re-key merges, the intake sweep rebases the blocked pull requests and
`keys` passes on their new heads. They merge on their first green head, whatever
their backoff, without a person. A pull request whose log also named an unknown
key or a collision stays blocked until that is settled.

- **A collision** is a survivor that already has a community entry on `main`, or
  that another rename in the same build already renames into. The steward leaves
  it for a person, since merging two entries is prose, and lists it in `/status`
  and in the blocked pull requests' comment. The other renames still go in.
- **Unknown keys** are never touched.
- **A chain** (a survivor that is itself retired) is followed to its end. When
  a newer data release retires a survivor the open re-key itself adds, its own
  `keys` log names that hop: the steward records it and rebuilds the re-key from
  `main` straight to the live slug, so the blocked pull requests are not left
  waiting for a person. A hop back to a slug already passed (a loop) leaves that
  pair as it was.
- One pull request carries at most half the smaller of
  `SYNC_STEWARD_MAX_ENTRIES` and `SYNC_STEWARD_MERGE_MAX_ENTRIES` renames,
  because a rename is two entries. The rest go in the next pull request once
  that one has merged.
- When that smaller bound is under 2, the steward opens no re-key pull request.
  `/status` says why and names the variable, and the blocked pull requests'
  comment says a person re-keys `main`.
- **No fix of any kind touches a re-key pull request**, since the delete-only
  fix would delete prose already on `main`. The pull request waits for a person
  on any of these, with one comment per head and cause and a line in `/status`:
  an ai-verify flag, a required check still red after its one re-run, a failed
  commit status, a conflict the steward cannot turn into a rebuild, or a rebuild
  from `main` that has failed its last three tries in a row (about an hour) for a
  reason that is not the build's own, say a fork's pull request on the branch name
  (an outage /healthz reports, or the heavy-tool lock, does not count). The steward
  keeps retrying that rebuild every 30 minutes and says so in its one comment. A `keys`
  failure that is `main`'s waits on `main` as described in
  [When `keys` fails because of `main`](#when-keys-fails-because-of-main). A
  `keys` failure on the re-key itself waits, with no comment, for a rebuild that
  is already due (a new chain hop, or a retry after a failure outside the
  build); while a failed build sits in its backoff, it waits for a person as
  above. A rebuild from `main` (next item) still proceeds.
- **It is idempotent.** The steward leaves alone an open re-key pull request
  that already carries the renames due, and rebuilds the branch from `main` for
  a different set. The pull request closes itself when `main` no longer holds
  any of its keys (a person's hand re-key landed first), or when only collisions
  are left, as long as it is still a plain data pull request.

## Dependabot pull requests

With `SYNC_STEWARD_DEPENDABOT_REPOS` naming repositories, the steward also
handles their Dependabot pull requests, through a gate of its own:

- **Eligible** means it was opened by `dependabot[bot]` from a branch of the
  repository itself into its default branch and is not a draft, every commit
  is Dependabot's, committed and signed by GitHub, and every file is a
  dependency manifest, lockfile, Dockerfile, compose file, workflow or
  `action.yml`. In the data and community repositories an
  ineligible one is reviewed as code like any other; elsewhere it is listed
  with the reason.
- A **patch or minor** update merges once every check suite and check run on
  its exact head passed, no commit status failed or is pending, GitHub calls it
  `clean`, the head has sat still for two minutes, and it is up to date with
  its base. One with no CI on its head (no check suite holding a check run, or
  every run skipped) is never merged. At most one merges per repository per
  tick.
- A **major** update, or one whose metadata states no update type (a Docker
  tag, say), is reviewed by the sandboxed agent first, read-only, and merges
  only on a safe verdict.
- **Red CI** is re-run once, then `@dependabot recreate`, then listed as stuck.

**Behind or conflicting.**

- A **conflict** gets `@dependabot rebase` once per head. One that outlives it
  (the head unmoved 30 minutes later, or still conflicting after the rebase)
  gets `@dependabot recreate`.
- A branch **only behind** gets `@dependabot rebase`. Dependabot drops a request
  now and then, so a head unmoved an hour after the ask gets a second
  `@dependabot rebase`, and one unmoved an hour after that gets
  `@dependabot recreate`.
- **One recreate per pull request.** Where a step above would ask for a second,
  the pull request is listed as stuck instead, and so is a head Dependabot
  leaves where it was after the recreate.

One exception, in the data and community repositories only (the maintainer's
decision of 2026-11-24): a head that is ready except for being behind merges as
it is, when it changes nothing under `data/` and `main` has changed only `data/`
since the merge base. The two changes cannot overlap, so the tree outside
`data/` that lands is exactly the one its CI passed on, and `data/` is
`main`'s. The steward reads `main`'s net change since the merge base, and skips
the exception when GitHub's comparison lists nothing or may be cut short (more
than 250 commits, or 300 files or more). Any other case, such as `main`
changing `.github/` or `go.mod`, a head that changes `data/`, or GitHub calling
it `behind` because branch protection requires an up-to-date branch, goes
through the rebase steps above.

The steward never updates a Dependabot branch itself. That update would run as
the steward's token, and the branch's next CI would get the repository's full
secrets instead of Dependabot's restricted set.

## Issues

An issue is in scope only if it carries `data` or a `data:*` label. The steward
lists anything else (engineering issues) on the report and never comments on it.

- A data issue with an open pull request that references it waits for that pull
  request.
- One the intake workflow has not answered yet waits half an hour.
- The rest (`data:needs-human`, invalid, duplicate, or no pull request) go to a
  **TRIAGE** task. The agent reads the issue and every comment, researches it
  (web search and libex are allowed), and decides one of four things.

| Decision | What happens |
|---|---|
| `change` | The steward verifies the change (see [The agent and its boundary](#the-agent-and-its-boundary)), pushes it to `steward/issue-N` and opens it as `[steward] <title>` with `data`, `bot-intake` and `bot-steward` and `Closes #N`. From then on it is a data pull request like any other. |
| `already-present` | The steward checks the claim against the tree mechanically (the slugs or ASINs it names must exist), then closes the issue as completed with the evidence. |
| `declined` | A comment with the reason, the `steward:declined` label, closed as not planned. |
| `need-info` | One specific question and the `steward:needs-info` label. The issue is triaged again only when someone other than the steward replies. |

The steward also edits a data issue to
[retitle an intake work](#retitling-an-intake-work): the form's Title and the
issue's title, with a comment saying why.

A steward-authored change may add, modify or remove at most
`SYNC_STEWARD_MAX_ENTRIES` (default 25) catalogue entries. An issue asking for
more is a batch import, not an issue fix.

## The agent and its boundary

Every agent task (FIX, TRIAGE, the mechanical-rebase fallback, REVIEW) runs the
Claude CLI with `SYNC_STEWARD_MODEL` (default `claude-opus-5-5`). Issue and pull
request text is **untrusted**, so the agent is contained rather than trusted:

- It runs as a separate unprivileged user (uid 10002). A small
  capability-holding helper switches to that user, and the helper's target uid
  is a compile-time constant. The service binary itself holds no capabilities.
- Its environment is an allow-list. The agent never holds the service's GitHub
  token. It cannot read the service's process environment, state file, logs or
  the sync's clone, and cannot write the steward clone's root or `.git`. Only the
  clone's `data/` and a scratch directory are shared with it.
- It is started with project and local Claude settings disabled, so a branch
  cannot plant hooks or instructions. A code review runs from a scratch
  directory holding only the diff.
- The service kills every process of that user before it runs `git` with its
  token again. The steward clone's git is hardened: no fsmonitor, no hooks, no
  system or global config.
- It cannot push. The service verifies what the agent left, and only then
  commits and pushes. It checks:
  - data-only changes against the merge base;
  - no symlinks or dotfiles;
  - the entry cap;
  - `metafmt --write` then `metacheck` under the repository's profile (`core` or
    `community`);
  - a non-empty change;
  - a secret scan of the diff.

The one thing the boundary cannot stop is the agent sending out **its own**
subscription token. The agent must hold that token to work, and a prompt-injected
run could exfiltrate it over the web. That is why the steward can run on its own
revocable token (`SYNC_STEWARD_OAUTH_TOKEN`).

The steward can also have a fallback token, from a second Claude subscription
(`SYNC_STEWARD_OAUTH_TOKEN_FALLBACK`, else the resolver's
`CLAUDE_CODE_OAUTH_TOKEN_FALLBACK`). Each agent run uses the primary unless a
usage limit holds it, and the agent gets only that one token, as
`CLAUDE_CODE_OAUTH_TOKEN`. A usage or rate limit, read from the CLI's own error
and never from the agent's text, marks the token limited until the stated reset
(an hour when the error names none), and the next task runs on the other token.
A refused run spends no attempt, but it counts toward
`SYNC_STEWARD_DAILY_AGENT_RUNS`. The limits survive a restart. A refused sign-in
does not switch tokens: `/healthz` reports it as an outage. The steward shares its record of limited
tokens with [the resolver](./sync-bot.md#the-resolver).

If the boundary cannot be set up, the steward runs **no** agent task at all and
`/healthz` reports degraded. It still merges pull requests that are ready. The
boundary fails when the helper's capabilities are missing, or when the container
runs with `no-new-privileges`.

## Operating it

With the steward on, `GET /status` gains a `steward` section. It holds whether
the boundary is available, every tracked item with its class, state, last action,
attempts and next attempt, and the stuck list. Its `subscriptions` list shows
each token slot (`slot`: `primary`, `fallback`) with `configured`, `active`
and, while a usage limit holds it, `limited_until`. If
`SYNC_STEWARD_REPORT_ISSUE` names an issue, the steward rewrites that issue's body with the same report whenever it changes, the slots
as one line ("primary limited until ...; fallback in use"). Neither the status
nor the issue ever shows a token.

`POST /run` then needs `Authorization: Bearer <token>`, with the token in
`/data/admin-token`, because the agent shares the container's loopback.

| Variable | Default | What it does |
|---|---|---|
| `SYNC_STEWARD` | `off` | `on` runs the steward. Requires `SYNC_AGENT=claude`, a subscription token, and a PAT that also has Issues: read and write. |
| `SYNC_STEWARD_OAUTH_TOKEN` | - | The steward agent's own subscription token. Falls back to `CLAUDE_CODE_OAUTH_TOKEN`. |
| `SYNC_STEWARD_OAUTH_TOKEN_FALLBACK` | - | Optional: the steward's token from a second subscription, used while a usage limit holds its primary. Falls back to `CLAUDE_CODE_OAUTH_TOKEN_FALLBACK`. |
| `SYNC_STEWARD_INTERVAL` | `10m` | The steward's tick. After a round that merged, the next four come three minutes apart, so the pull requests the sweep rebased merge as soon as they are ready again. |
| `SYNC_STEWARD_MODEL` | `claude-opus-5-5` | The model for every steward agent task. |
| `SYNC_STEWARD_MAX_TURNS` | `200` | Tool-loop budget for one agent task. |
| `SYNC_STEWARD_TIMEOUT` | `60m` | Wall-clock budget for one agent task. |
| `SYNC_STEWARD_MAX_ENTRIES` | `25` | The most entries one steward-authored change may touch. |
| `SYNC_STEWARD_MERGE_MAX_ENTRIES` | `100` | The largest data pull request the steward merges whole. A larger one is split into parts of at most this many entries. |
| `SYNC_STEWARD_COMMUNITY_REPO` | - | Optional `owner/name` of the community layer (`KodeStar/audiosilo-meta-community`) the steward also looks after, through that repository's own gate. The PAT needs the same permissions on it. |
| `SYNC_STEWARD_FORKS` | `off` | `on` mirrors eligible fork pull requests (see [Pull requests from forks](#pull-requests-from-forks)), in the community repository too. |
| `SYNC_STEWARD_DEPENDABOT_REPOS` | - | Optional comma-separated `owner/name` list of repositories whose Dependabot pull requests the steward handles (see [Dependabot pull requests](#dependabot-pull-requests)). The PAT needs Contents, Pull requests, Actions, Workflows and Issues read and write, and Commit statuses read, on each. |
| `SYNC_STEWARD_REPORT_ISSUE` | - | Optional `owner/repo#n` whose body carries the report. |
| `SYNC_STEWARD_MIN_AVAILABLE_MB` | `3072` | An agent task starts only when at least this much memory is available: the host's, or the container limit's headroom. |
| `SYNC_STEWARD_DAILY_AGENT_RUNS` | `24` | The most agent runs the steward starts per UTC day (`0` = no cap). |

With `SYNC_STEWARD` off none of these are read, and nothing of the steward
exists: no goroutine, no clone, no state file, no `/status` section.

One setting lives on audiosilo-meta rather than in the container: the
repository variable `STEWARD_LOGIN`, the account whose PAT the service holds.
`ai-verify` reads a [confirmation](#confirming-a-flag) only from the newest
such comment by that account (matched case-insensitively), only when it was
never edited, and only while the account is the repository's owner, a member
or a collaborator. A withdrawal by that account counts even when edited, since
it can only keep evidence out:

```sh
gh variable set STEWARD_LOGIN --repo KodeStar/audiosilo-meta --body KodeStar
```

Unset, `ai-verify` never reads the evidence: the re-run judges the change
without it, a flag from it is no second read, and after the two 30-minute
waits the pull request goes back to the ordinary fix. The PAT's Actions: read
and write permission is what lets the steward ask `ai-verify` to read the
change again; without it the first confirmation parks the pull request with a
hint naming that permission.

:::note[The kill switch]
Set `SYNC_STEWARD=off` (or revoke the token, or stop the container). The sync
bot keeps running exactly as before.
:::
