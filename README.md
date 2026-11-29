# chanle

`chanle` is a Vietnamese diagnosis guessing game for medical students. It includes 300 distinct fictional conditions, each with six clinical clues (1,800 clues), and runs as a static site on GitHub Pages at `https://souhhcong.github.io/chanle/`. The clinical clues come from the source-verified medical dataset. Treatment mode (**Kế hoạch điều trị**) is paused: its controls are removed, and the treatment plans kept for 39 cases stay in `revision-data.json` for a later return.

Each case is a clinical vignette that starts with one clue and allows six guesses. An incorrect guess reveals another clue; opening a clue manually also spends one guess and is recorded separately in the history. Five manual reveals leave one final guess. **Bỏ cuộc** ends the round as unsolved and opens the full answer and explanation. Daily progress preserves reveals and give-ups across reloads. Shared results show manual reveals as yellow squares.

The **Chuyên khoa** picker groups conditions into 15 overlapping specialties. Choosing a specialty starts focused practice, with matching autocomplete suggestions at every difficulty. A condition can belong to several relevant groups, such as respiratory medicine and paediatrics.

Daily challenges use all specialties, with a different deterministic weighted question for each difficulty. Progress is saved separately for each difficulty. Today's started cases survive bank or rating changes. Existing v2/v3 progress and aggregate statistics migrate into v4 without recounting a completed disease. Each new daily difficulty counts once per date; replaying the same legacy pinned disease does not count twice. Difficulty and practice specialty preferences are remembered; a saved treatment-mode preference falls back to clinical clues.

Clinical diagnosis names are shown separately from ICD-10 category labels. Vietnamese names, common classroom synonyms, English aliases, and the case's ICD code are accepted when listed for that case (an ICD code shared by several cases, such as C64 for ung thư tế bào thận and u nguyên bào thận, is accepted for none of them and is not offered as a guess); matching ignores accents, capitalization, and punctuation.

All difficulties use the same presentation and rules as the original easy mode: autocomplete suggestions, a neutral case heading (the clinical title stays hidden so it cannot hint at the diagnosis), six progressive clues, six guesses, and identical accepted answers. Treatment titles remain neutral until completion. Difficulty changes which questions are drawn:

- `Dễ`: favors familiar undergraduate knowledge and common conditions.
- `Khó`: favors rarer conditions and more specialised recognition.

`case-difficulty.json` assigns every case an integer `hardness` from 1 (very familiar core knowledge) to 5 (rare or specialised knowledge). Ratings come from the `difficulty_ratings.json` report in the medical dataset (average clues a model needed across year levels, where 1.0 means solved on the first clue), banded as ≤1.3 → 1, ≤2.0 → 2, ≤2.9 → 3, ≤3.9 → 4 and above → 5; they are not measured learner performance or disease severity. Local relevance and classic teaching patterns matter: an uncommon but high-yield emergency can be easier than an obscure inherited disorder. Calibration sources and individual rationales stay internal.

Sampling weights for hardness 1–5 are `16, 8, 3, 1, 0.25` on Easy and `0.25, 1, 3, 8, 16` on Hard. All cases remain eligible. Practice uses weighted random draws within the selected specialty, excluding the current case and a recent-history window of up to 12 cases (one quarter of a group's size, rounded down, with at least one for groups of two or more). Histories are separate by game type and specialty and retained across difficulty changes. A one-case group can repeat. This replaces the old full-bank shuffle so sustained practice retains the chosen difficulty bias.

Daily selection uses deterministic weighted exponential races seeded by local calendar date, game type, difficulty and case ID. The daily questions are distinct when the bank has enough cases. Existing saved questions are pinned before drawing the remaining slots. Row order and the order in which difficulties are played do not change the daily schedule. Switching practice difficulty draws a fresh weighted case; switching daily difficulty restores that slot or selects its scheduled case.

The responsive study dashboard shows a live six-step clue timeline, remaining guesses, guess history and personal accuracy. New clues animate into view, and completed rounds reveal all six clues with a full-width review of the answer, ICD category and case summary. The review receives keyboard focus after completion. Help supports Escape, controls have visible focus styles, and animations respect reduced-motion preferences. The interface uses local SVG icons and a self-hosted copy of [Be Vietnam Pro](https://github.com/google/fonts/tree/main/ofl/bevietnampro) (SIL Open Font License, see `assets/fonts/OFL.txt`) without third-party UI packages or font requests. Each weight is one WOFF2 file covering Latin and Vietnamese, so accented letters never fall back to another font while the page loads.

## Local use

With Deno 2 installed, start the local preview:

```sh
deno task dev
```

Open `http://127.0.0.1:8000/__preview/` to select specialty, case and difficulty, reset a round, and check phone or tablet widths. Case labels include the authored hardness (H1–H5). Explicit preview links bypass weighted selection so any case can be tested at any difficulty. Open `http://127.0.0.1:8000/` for the game alone. Files are read on each request, so reload after editing them. Stop the server with Ctrl-C; use `deno task dev --port=8001` if port 8000 is occupied.

On localhost only, links such as `http://127.0.0.1:8000/?case=245&category=hematology_oncology&difficulty=hard` start the chosen case as a fresh practice round. `category` uses an ID from the revision data and falls back to all specialties if it does not contain that case. These query controls are ignored on the public website.

The preview server binds to this computer's loopback address and serves an explicit list of game files. It does not expose `.internal/`, `.git/`, scripts, tests, or directory listings. Its read permissions also exclude the internal editorial folder. Opening `index.html` directly with `file://` will not reliably load the case CSV.

## Case Data

Cases live in `cases.csv`. Add or edit rows there instead of changing `app.js`.

Important columns:

- `id`, `title`, `diagnosis` (the clinical answer), `aliases` (accepted synonyms, separated by `|`)
- `icd_code`, `icd_label` (the classification category, which may be broader than the clinical answer)
- `clue1` through `clue6`
- `alt_clue1` through `alt_clue6` (optional second vignette; all six or none). Each round shows one set: daily picks by date and keeps it across reloads, practice alternates sets for the same case.
- `summary`
- `pearl1_title`, `pearl1_text`, `pearl2_title`, `pearl2_text` (validated and kept in the data, not shown in the game)
- optional `differential*_name` and `differential*_note` (likewise kept but not shown)

The app validates required fields, unique case IDs and normalized diagnoses, code format, complete explanation pairs, and conflicting accepted answers before starting. Diagnoses and aliases cannot belong to more than one condition, and an ICD code cannot equal another condition's diagnosis or alias; an ICD code or a broad category label may be shared. Code-format checks do not establish that a code is medically appropriate. Anki exports include the selected game type's six clues, answer and summary. Shared scores identify game type and specialty without including the answer.

`deno task import:clues` reads verified patient cases from a sibling `medical-dataset-claude` checkout (`work/clues/VN-MED-XXXX.json`, with optional `.cverify.json` and `.brief.json`) and, with `--write`, replaces `clue1`–`clue6` and `alt_clue1`–`alt_clue6` of the matching rows with the dataset's two vignettes and makes the dataset disease name the `diagnosis`. The previous answer and the dataset aliases stay accepted as `aliases`; a name already used by another case or present in that case's treatment clues is refused. It trusts the dataset's own verification and grounding and imports a case when it has six non-empty ordered clues free of answer terms; when a disease has several cases, the one with the fewest and least severe verifier findings (if a verifier record exists) becomes the primary set and the next best the alternative; it matches diseases by diagnosis or alias, and [scripts/clue-import-map.json](scripts/clue-import-map.json) records manual mappings and exclusions where the game answer is narrower than the dataset disease. Cases 401–511 were added for dataset diseases with no earlier case, cases 512–561 for diseases 151–200 and cases 562–661 for diseases 201–300 (diseases 151–300 from drafts in [scripts/new-case-drafts.json](scripts/new-case-drafts.json) (title, summary, specialties and hardness are unreviewed editorial drafts; the importer creates a case, with its `revision-data.json` and `case-difficulty.json` entries, for any drafted disease that has none). Titles, summaries, specialties and familiarity ratings for cases 512–561 have since been reviewed by the project owner; those for cases 562–661 are not yet reviewed. Titles, ICD codes, explanations and review records are left unchanged by the import, so after an import re-check summaries against the new vignette; the internal ledger reports affected cases as stale until the review records are updated.

`revision-data.json` extends the clinical bank without changing its reviewed CSV rows:

- `categories`: objects with stable `id` and Vietnamese `label` values.
- `cases`: exactly one object per clinical case, containing numeric `caseId` and nonempty `categoryIds`, plus optional `treatmentClues` (exactly six) and `treatmentExplanation`, which must appear together while treatment mode is paused.

Category IDs can overlap between cases but cannot be duplicated within one case; every category must contain at least one condition. The clinical bank, revision bank and difficulty ratings are all required at startup. The difficulty file contains `version: 1` and a `cases` array of `{caseId, hardness}` records, exactly one per case. Unknown IDs, duplicates, missing or out-of-range ratings, and extra public fields are rejected. Public fields are allowlisted to reject accidental metadata additions. The extension cannot replace diagnoses or accepted answers from the clinical bank. Every kept treatment clue is checked for direct diagnosis, alias (including short abbreviations) and code giveaways, using the same normalization as grading and whole-word boundaries. Tests inject these failures, including accent, case and punctuation variants, to ensure validation rejects them. This detects configured answer text; it cannot establish that two differently named diseases are medically distinct or that a clue is clinically unambiguous.

Treatment content describes the fictional case and relevant eligibility conditions. It omits prescribing schedules. The six-step reveal is a game mechanic; urgent interventions may occur simultaneously. Source-check new content internally before updating its review fingerprint.

## Development checks

With Deno 2 installed, run:

```sh
deno task check
```

These checks also run on pushes and pull requests. They require no downloaded JavaScript packages.

After editing `app.js`, `styles.css` or `assets/logo.svg`, run `deno task version:assets` before checking and committing. This stamps content hashes into the HTML asset URLs so browsers load the matching release after a GitHub Pages deployment. The deployment test rejects stale versions.

Editorial references, source-check dates, unresolved questions, and any actual clinician review records belong in the local, Git-ignored `.internal/` folder. They are not loaded by the browser or included in Anki exports. Keep a private backup separately; a public clone will not contain those files. Maintainers who have the local ledger can validate its case fingerprints with:

```sh
deno task check:internal
```

The internal check requires six clinical clue review records and six treatment review records per case, with individual notes and source references. Treatment records also cover their explanation, category membership and underlying clinical case. The validator rejects incomplete coverage and stale records. Editing content requires reviewing the affected claims before updating its fingerprints. These checks track editorial work; they do not establish medical correctness or clinician approval.

The same internal check validates the separate familiarity review against every public hardness value and diagnosis, including individual rationales and calibration sources. Difficulty tests cover sampling boundaries, sustained practice distributions in both games, daily distributions across dates, category constraints, recent-case avoidance, deterministic schedules, missing-data failures and save migration.

Deploy tracked repository files only; do not upload a whole working directory containing `.internal/`.

## Condition-familiarity methodology pilot

The [condition-difficulty research design](docs/condition-difficulty.md) proposes a curriculum-first 0–100 rubric for Vietnamese Y4–Y6 students, production Luna/Terra prompts, validation gates, and an offline Deno pipeline. Run `deno task research:difficulty` to prepare the designated pilot packet when the local reference data is available. All reference candidates, source snapshots, model responses and results remain in `.internal/condition-difficulty/`; the 42 candidate labels require human review. The pilot does not modify public ratings or classify the remaining bank. See the design document for ingestion, pairwise comparison and evaluation commands.

## Internal search-frequency research

Prepare Vietnamese diagnosis and synonym queries for all cases without making network requests:

```sh
deno task research:frequency
```

The plan is saved to `.internal/google-frequency-plan.json`. Each case uses one quoted OR query so overlapping synonym counts are not added together. Automatically selected terms need review; supply replacements with `--terms=.internal/search-terms.json`, an object mapping case IDs to arrays of phrases, such as `{"18":["bệnh tả","dịch tả"]}`.

For DataForSEO, complete any account verification requested in its dashboard, then copy the API login and API password from its [API Access page](https://app.dataforseo.com/api-access) into your local `~/.env` as `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`. The API password differs from your account password. API error 40104 means account verification is still required. Submit one test search using the standard queue:

```sh
deno run --env-file="$HOME/.env" --allow-read --allow-write=.internal \
  --allow-env=DATAFORSEO_LOGIN,DATAFORSEO_PASSWORD --allow-net=api.dataforseo.com \
  scripts/google-frequency.js --provider=dataforseo --collect --limit=1
```

Rerun the same command after a few minutes to retrieve the saved task. Queued tasks and failed retrievals retain their IDs, so retries use GET requests instead of submitting another paid search. The first request uses the real API, not the sandbox's sample data. Records stay in `.internal/google-frequency-dataforseo-results.json`. A valid numeric `se_results_count` is required; wrong tasks, changed queries, locale mismatches, automatic spelling corrections and inconsistent zero counts are rejected. A `did_you_mean` suggestion is recorded separately and accepted only when the reported keyword and Google query URL preserve the original query, with `nfpr=1` in that URL. DataForSEO does not support a strict `lr` page-language filter, so the request uses Vietnamese names, Vietnamese interface language and Vietnam location without claiming every page is Vietnamese. Providers cannot be mixed into a ranking.

The script uses normal priority, depth 10 and one result page, with no extra result features. Requests are spaced by at least 1.25 seconds within a run. The published [base rate](https://dataforseo.com/pricing/google-serp/google-organic-serp-api) is $0.0006 per search, about $0.18 for the current 300 cases before any applicable charges; new-account [trial credit](https://dataforseo.com/faq) is $1. Start with one case to verify the response before increasing `--limit`. For DataForSEO, `--limit` bounds tasks submitted or retrieved during that run. Successful cached cases are skipped. `--refresh` deliberately creates new paid searches. If a submission's outcome is unknown after a timeout or interruption, collection stops until you check the provider's task history; only use `--refresh` after resolving that ambiguity.

For a Serper key, save `SERPER_API_KEY` in your local environment or `~/.env`. Check support for total-result counts with **one request** first:

```sh
deno run --env-file="$HOME/.env" --allow-read --allow-write=.internal \
  --allow-env=SERPER_API_KEY --allow-net=google.serper.dev \
  scripts/google-frequency.js --provider=serper --collect --limit=1
```

Serper's public sample shows result lists without a total count. The adapter accepts an explicit valid `searchInformation.totalResults` if returned; otherwise it records `count_unavailable` and stops. It never substitutes the returned list length. The Serper request uses Vietnamese queries, interface language and Vietnam location, with autocorrection disabled; it does not claim a strict Vietnamese-page restriction. Its records stay separate in `.internal/google-frequency-serper-results.json` and cannot mix with SerpApi counts. Run the one-request check before attempting a larger collection. To prepare a Serper plan offline, run `deno task research:frequency --provider=serper`.

[Google Search Console](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) reports traffic for sites you control and cannot supply web-wide result counts. The optional collection adapter uses [SerpApi](https://serpapi.com/search-api); it requires a separate compatible account and a `SERPAPI_API_KEY` in your local environment. No account is created by this script. Start with a bounded pilot:

```sh
deno task research:frequency --collect --limit=5
```

If the key is stored in `~/.env` and not exported by your shell, load it explicitly:

```sh
deno run --env-file="$HOME/.env" --allow-read --allow-write=.internal \
  --allow-env=SERPAPI_API_KEY --allow-net=serpapi.com \
  scripts/google-frequency.js --collect --limit=5
```

Collection can consume API quota. Use `--case=18` for one case or an explicit `--limit=100` for the full bank. Successful matching queries are reused; `--refresh` requests them again. Collection stops at the first failed, unavailable or corrected-query response. Missing counts remain unknown rather than becoming zero. SerpApi reports and timestamps stay in `.internal/google-frequency-results.json`; other providers use their separate report paths above.

These are estimated matching web pages, not exact text occurrences or measured student knowledge. Google describes result totals as estimates that [may not be accurate](https://developers.google.com/custom-search/v1/reference/rest/v1/Search). Quoted wording, synonym coverage, news and public interest can affect the comparison. The report produces an inverse-percentile `webFrequencyHardness` only after all cases have comparable valid counts; ties stay together. It never changes `case-difficulty.json`. Private methodology notes are in `.internal/google-frequency-method.md`.

## Vietnamese language review

For automated Vietnamese language review and source-backed new-condition intake, see the [copyediting workflow](scripts/language/README.md). It includes native Luna/Terra handoffs, an optional API runner and blinded English-versus-Vietnamese prompt comparisons. Candidates remain private until the separate release checks pass.

## Source-only medical knowledge

The [medical knowledge workflow](docs/medical-knowledge.md) builds one private reference record per disease, using exact extracts from official documents for presentations, epidemiology, investigations, diagnostic criteria, differentials and treatments. Unsupported fields stay empty. ICD mappings require an exact Vietnamese label match to the official catalogue with coding restrictions preserved; other lookups remain separate candidates. Local records and source snapshots are in `.internal/medical-knowledge/`, with a readable `COVERAGE.md` index. This bank supplies evidence for future clue writing; it does not generate or replace game clues.

The [source discovery workflow](docs/medical-source-discovery.md) automates gap-directed Vietnamese searches, new institutional host discovery and public document retrieval. It preserves raw search responses, source originals, URL/redirect receipts and hashes, with an offline verifier. Candidates remain separate from accepted medical passages.

The [central source list](scripts/medical-knowledge/source-sites.json) indexes source sites and collections. The offline `scripts/medical-source-inventory.py` command builds a private readable index and a condition-by-source ledger, distinguishing unsearched sources, grouped searches, retrieved candidates and accepted original-language fields.

## Deploy to GitHub Pages

This repository is a GitHub Pages project site. Push to `main` and GitHub Pages serves the repository root at:

```text
https://souhhcong.github.io/chanle/
```

Keep asset and data URLs relative so the game works under the `/chanle/` path. The `souhhcong.github.io` user site redirects its old root URL here.

The `.nojekyll` file is included so GitHub Pages serves the static assets exactly as written.

## Notes

The cases are fictional prompts for entertainment and study practice only. They are not medical advice and must not be used to diagnose, advise, or treat real patients.

## Sources and licence

The clinical content is drawn from general public medical sources and was verified by medical personnel. Individual source records are kept privately and are not published with the site.

The game, its code and its cases are free to use for study and teaching. Commercial reuse is not permitted. The project is licensed under [Creative Commons Attribution-NonCommercial 4.0](https://creativecommons.org/licenses/by-nc/4.0/) (see [LICENSE](LICENSE)).
