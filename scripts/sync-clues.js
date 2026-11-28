// One-step clue refresh from the sibling medical-dataset-claude checkout:
//
//   deno task sync:clues            # dry run: what would change
//   deno task sync:clues --write    # import, then run the public checks
//
// Wraps scripts/import-clues.js (all its options, such as --only= and --dataset=, pass through),
// lists the case IDs whose clues or answers changed, and finishes with `deno task check`.
// Review fingerprints are never refreshed: changed cases stay stale in the internal ledger
// until their clues are source-checked.
const write = Deno.args.includes("--write");
const csv = new URL("../cases.csv", import.meta.url);

async function task(name, args = []) {
  const { code } = await new Deno.Command("deno", {
    args: ["task", name, ...args], stdin: "null", stdout: "inherit", stderr: "inherit",
  }).output();
  if (code) {
    console.error(`\n"deno task ${name}" failed (exit ${code}).`);
    Deno.exit(code);
  }
}

const rowsById = (text) => new Map(text.split(/\r?\n(?=")/).slice(1)
  .map((line) => [line.slice(1, line.indexOf('"', 1)), line]));

const before = Deno.readTextFileSync(csv);
await task("import:clues", Deno.args);
if (!write) Deno.exit(0);

const after = Deno.readTextFileSync(csv);
const old = rowsById(before);
const changed = [...rowsById(after)].filter(([id, line]) => old.get(id) !== line).map(([id]) => Number(id));
console.log(changed.length
  ? `\nChanged cases (${changed.length}): ${changed.join(", ")}`
  : "\nNo case changed.");
if (changed.length) console.log("Re-check summaries against the new vignettes; run `deno task check:internal` to see stale review records.");
await task("check");
