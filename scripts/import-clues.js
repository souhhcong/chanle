// Import verified six-clue patient cases from the medical-dataset-claude project
// into cases.csv: clue1-clue6, plus the dataset disease name as the answer
// (the previous answer and dataset aliases become accepted aliases).
//
//   deno task import:clues            # dry run: report matches and rejections
//   deno task import:clues --write    # replace clue1-clue6 for imported cases
//
// New cases: a dataset disease with no case yet and an entry in scripts/new-case-drafts.json
//   { "VN-MED-0151": { "title", "summary", "categoryIds": [...], "hardness": 1-5 } }
// becomes a new case (next free ID). Titles, summaries, categories and hardness are editorial
// drafts for the project owner to review; ICD code and label, answer and aliases come from the
// dataset catalog. The case is also added to revision-data.json, case-difficulty.json and the map.
//
// scripts/clue-import-map.json overrides matching per dataset disease:
//   { "VN-MED-0022": { "caseId": 42, "case": "K02", "note": "..." } }  map (optional case pick)
//   { "VN-MED-0034": { "skip": "reason" } }                           never import
// Diseases that only share an ICD code with a case are reported until mapped.
//
// Options:
//   --dataset=<dir>   dataset project root (default: ../medical-dataset-claude)
//   --only=VN-MED-0001,VN-MED-0002   limit to these dataset diseases
//
// Both dataset vignettes per disease are imported: one into clue1-clue6, the next best into
// alt_clue1-alt_clue6 (the game picks one set per round).
// Only clue, alt clue, diagnosis and aliases columns change. Titles, ICD codes, summaries, pearls, differentials,
// treatment data and difficulty ratings are left alone, and review fingerprints
// are never refreshed: imported clues must be source-checked before the
// internal ledger is updated.
import { loadApp } from "./app-harness.js";

const ROOT = new URL("../", import.meta.url);
const CSV_URL = new URL("cases.csv", ROOT);
const MAP_URL = new URL("scripts/clue-import-map.json", ROOT);
const DRAFTS_URL = new URL("scripts/new-case-drafts.json", ROOT);
const REVISION_URL = new URL("revision-data.json", ROOT);
const DIFFICULTY_URL = new URL("case-difficulty.json", ROOT);
const CLUE_FIELDS = ["clue1", "clue2", "clue3", "clue4", "clue5", "clue6"];
const ALT_FIELDS = CLUE_FIELDS.map((field) => `alt_${field}`);
// Verifier findings do not block a disease (the dataset is re-verified upstream);
// they only rank its alternative cases so the least-flagged one is imported.
const SEVERITY = { none: 0, minor: 1, major: 10, critical: 100 };

function parseArgs(args) {
  const options = { write: false, dataset: null, only: null };
  for (const arg of args) {
    if (arg === "--write") options.write = true;
    else if (arg.startsWith("--dataset=")) options.dataset = arg.slice(10);
    else if (arg.startsWith("--only=")) options.only = new Set(arg.slice(7).split(",").filter(Boolean));
    else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

const readJson = (path) => {
  try {
    return JSON.parse(Deno.readTextFileSync(path));
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return null;
    throw new Error(`${path}: ${error.message}`);
  }
};

const quote = (value) => `"${String(value).replaceAll("\"", "\"\"")}"`;

export function serializeCsv(rows, headers) {
  return [headers, ...rows.map((row) => headers.map((header) => row[header]))]
    .map((items) => items.map(quote).join(",")).join("\n") + "\n";
}

// Find the cases.csv row for a dataset disease: an explicit map entry first,
// then a unique name/alias match, then a unique ICD-10 match.
export function matchRow(disease, rows, normalize, override) {
  if (override !== undefined) {
    if (override?.skip) return { skip: `map: ${override.skip}` };
    const row = rows.find((item) => Number(item.id) === override?.caseId);
    const caseId = override?.caseId;
    return row ? { row, how: "map" } : { error: `mapped case ${caseId} does not exist` };
  }
  const names = new Set([
    disease.name_vi, disease.name_en, disease.icd10?.official_name_vi,
    ...(disease.aliases_vi ?? []),
  ].filter(Boolean).map(normalize));
  const labels = (row) => [row.diagnosis, ...row.aliases.split("|")].map(normalize).filter(Boolean);
  const byName = rows.filter((row) => labels(row).some((label) => names.has(label)));
  if (byName.length === 1) return { row: byName[0], how: "name" };
  if (byName.length > 1) return { error: `ambiguous name match: cases ${byName.map((row) => row.id).join(", ")}` };

  const codes = [...new Set([...(disease.icd10?.codes ?? []), disease.icd10?.code, disease.icd10_candidate]
    .filter(Boolean))];
  const byCode = rows.filter((row) => codes.some((code) => row.icd_code === code || row.icd_code.startsWith(`${code}.`)));
  // A shared ICD code often means the game answer is narrower than the dataset
  // disease (cirrhosis vs primary biliary cholangitis), so never import on it.
  if (byCode.length) {
    return { skip: `ICD candidate ${byCode.map((row) => `case ${row.id} ${row.diagnosis}`).join(", ")}; confirm in clue-import-map.json` };
  }
  return { skip: "no matching case in cases.csv" };
}

// Reasons a dataset case cannot be published; an empty list means it is eligible.
// The dataset is verified and grounded upstream, so verification and grounding
// records are not required here; verifier severity, when present, only ranks
// alternative cases. Only game-integrity checks gate: six non-empty ordered
// clues that do not name the answer.
export function caseProblems(item, { verify, answers, forbidden, normalize }) {
  const problems = [];
  let severity = 0;
  const clues = [...(item.clues ?? [])].sort((a, b) => a.order - b.order);
  if (clues.length !== 6 || clues.some((clue, index) => clue.order !== index + 1)) {
    problems.push("needs clues ordered 1-6");
  }
  if (clues.some((clue) => typeof clue.text_vi !== "string" || !clue.text_vi.trim())) problems.push("has an empty clue");
  for (const clue of clues) {
    const verdict = verify?.clues.find((record) => record.case_id === item.case_id && record.order === clue.order);
    const status = verdict ? `${verdict.status}/${verdict.severity}` : "missing";
    // Minor findings do not outrank case order; major and critical ones do.
    const weight = SEVERITY[verdict?.severity] ?? 0;
    if (weight >= SEVERITY.major) severity += weight;
    const text = ` ${normalize(clue.text_vi ?? "")} `;
    const leak = [...answers, ...forbidden].find((term) => term && text.includes(` ${term} `));
    if (leak) problems.push(`clue ${clue.order} names the answer ("${leak}")`);
  }
  return { problems, clues, severity };
}

// Use the dataset name as the answer. The previous answer stays accepted as an
// alias, and dataset aliases are added. A label already owned by another case,
// or one that would give away this case's treatment clues, is refused.
export function renameAnswer(row, disease, { owners, treatmentClues, normalize }) {
  const refused = [];
  const free = (label) => {
    const key = normalize(label);
    if (!key) return false;
    const owner = owners.get(key);
    if (owner && owner !== row.id) {
      refused.push(`"${label}" belongs to case ${owner}`);
      return false;
    }
    if (treatmentClues.some((clue) => ` ${normalize(clue)} `.includes(` ${key} `))) {
      refused.push(`"${label}" appears in a treatment clue`);
      return false;
    }
    return true;
  };
  const target = disease.name_vi?.trim();
  const diagnosis = target && target !== row.diagnosis && free(target) ? target : row.diagnosis;
  const aliases = row.aliases.split("|").map((item) => item.trim())
    .filter((item) => item && (diagnosis === row.diagnosis || normalize(item) !== normalize(diagnosis)));
  const has = (label) => [diagnosis, ...aliases].some((item) => normalize(item) === normalize(label));
  for (const label of [row.diagnosis, ...(disease.aliases_vi ?? [])]) {
    if (!has(label) && free(label)) aliases.push(label.trim());
  }
  // Keep the replaced answer first so it reads as the main synonym.
  if (diagnosis !== row.diagnosis) {
    aliases.splice(aliases.indexOf(row.diagnosis), 1);
    aliases.unshift(row.diagnosis);
  }
  for (const label of [diagnosis, ...aliases]) owners.set(normalize(label), row.id);
  return { diagnosis, aliases: aliases.join("|"), refused };
}

// Create a bare row (clues filled later by the normal import) for each drafted disease that
// has no case yet, and record the new IDs in the map. Returns the created rows.
export function addDraftRows({ rows, headers, catalog, drafts, map }) {
  const created = [];
  let nextId = Math.max(0, ...rows.map((row) => Number(row.id))) + 1;
  for (const [id, draft] of Object.entries(drafts)) {
    if (Object.hasOwn(map, id) || !catalog.has(id)) continue;
    const disease = catalog.get(id);
    const code = disease.icd10?.code ?? disease.icd10_candidate;
    const row = Object.fromEntries(headers.map((header) => [header, ""]));
    Object.assign(row, {
      id: String(nextId), title: draft.title, icd_code: code,
      icd_label: disease.icd10?.official_name_vi ?? disease.name_vi,
      diagnosis: disease.name_vi,
      aliases: [disease.name_en, ...(disease.aliases_vi ?? [])].filter(Boolean).join("|"),
      summary: draft.summary,
    });
    map[id] = { caseId: nextId, note: "new case created for the dataset disease" };
    rows.push(row);
    created.push({ row, id, draft });
    nextId += 1;
  }
  return created;
}

export function planImport({ rows, normalize, catalog, clueDir, map, only, treatment = new Map() }) {
  const plan = { updates: [], skipped: [], rejected: [] };
  const claimed = new Map();
  const owners = new Map();
  for (const row of rows) {
    for (const label of [row.diagnosis, ...row.aliases.split("|"), row.icd_code]) {
      if (normalize(label)) owners.set(normalize(label), row.id);
    }
  }
  const files = [...Deno.readDirSync(clueDir)]
    .map((entry) => entry.name).filter((name) => /^VN-MED-\d{4}\.json$/.test(name)).sort();
  for (const file of files) {
    const id = file.slice(0, -5);
    if (only && !only.has(id)) continue;
    const source = readJson(new URL(file, clueDir));
    // Names in the clue file are the corrected ones; the catalog supplies ICD data
    // and names for older files that do not carry them.
    const names = Object.fromEntries(["name_vi", "name_en", "aliases_vi"]
      .filter((key) => source[key]?.length).map((key) => [key, source[key]]));
    if (!catalog.has(id) && !names.name_vi) {
      plan.rejected.push({ id, reason: "no disease name in the clue file or data/catalog.jsonl" });
      continue;
    }
    const disease = { ...catalog.get(id), ...names };
    const override = Object.hasOwn(map, id) ? map[id] : undefined;
    const match = matchRow(disease, rows, normalize, override);
    if (match.skip) {
      plan.skipped.push({ id, name: disease.name_vi, reason: match.skip });
      continue;
    }
    if (match.error) {
      plan.rejected.push({ id, name: disease.name_vi, reason: match.error });
      continue;
    }
    const row = match.row;
    if (claimed.has(row.id)) {
      plan.rejected.push({ id, name: disease.name_vi, reason: `case ${row.id} already matched by ${claimed.get(row.id)}` });
      continue;
    }
    claimed.set(row.id, id);

    const context = {
      verify: readJson(new URL(`${id}.cverify.json`, clueDir)),
      answers: [row.diagnosis, ...row.aliases.split("|"), row.icd_code, disease.name_vi, ...(disease.aliases_vi ?? [])]
        .filter(Boolean).map(normalize),
      forbidden: (readJson(new URL(`${id}.brief.json`, clueDir))?.forbidden_terms ?? []).map(normalize),
      normalize,
    };
    const preferred = override?.case ? `${id}-${override.case}` : null;
    const reasons = [];
    const eligible = [];
    for (const item of source.cases ?? []) {
      const { problems, clues, severity } = caseProblems(item, context);
      if (problems.length) reasons.push(`${item.case_id}: ${problems.join("; ")}`);
      else eligible.push({ item, clues, severity });
    }
    // Both vignettes are imported: the preferred (or least-flagged) one is the primary set,
    // the next best becomes the alternative set the game rotates in.
    eligible.sort((a, b) => (b.item.case_id === preferred) - (a.item.case_id === preferred) ||
      a.severity - b.severity || a.item.case_id.localeCompare(b.item.case_id));
    const chosen = eligible[0];
    const alternative = eligible[1] ?? null;
    if (!chosen) {
      plan.rejected.push({ id, name: disease.name_vi, caseId: row.id, reason: reasons.join(" | ") || `no case ${preferred}` });
      continue;
    }
    const answer = renameAnswer(row, disease, {
      owners, normalize, treatmentClues: treatment.get(Number(row.id)) ?? [],
    });
    plan.updates.push({
      id, caseId: Number(row.id), diagnosis: row.diagnosis, how: match.how,
      sourceCase: chosen.item.case_id, clues: chosen.clues.map((clue) => clue.text_vi.trim()),
      altCase: alternative?.item.case_id ?? null,
      altClues: alternative ? alternative.clues.map((clue) => clue.text_vi.trim()) : ALT_FIELDS.map(() => ""),
      newDiagnosis: answer.diagnosis, newAliases: answer.aliases, refused: answer.refused,
      changed: CLUE_FIELDS.some((field, index) => row[field] !== chosen.clues[index].text_vi.trim()) ||
        ALT_FIELDS.some((field, index) => (row[field] ?? "") !== (alternative?.clues[index].text_vi.trim() ?? "")) ||
        answer.diagnosis !== row.diagnosis || answer.aliases !== row.aliases,
    });
  }
  return plan;
}

if (import.meta.main) {
  const options = parseArgs(Deno.args);
  const dataset = new URL(`${options.dataset ?? "../medical-dataset-claude"}/`, ROOT);
  const clueDir = new URL("work/clues/", dataset);
  const catalog = new Map(Deno.readTextFileSync(new URL("data/catalog.jsonl", dataset))
    .split("\n").filter(Boolean).map((line) => JSON.parse(line)).map((item) => [item.disease_id, item]));
  const map = readJson(MAP_URL) ?? {};
  
  const app = loadApp();
  const normalize = (value) => app.context.normalize(String(value));
  const csv = Deno.readTextFileSync(CSV_URL);
  const rows = app.run("parseCsv(csvText)");
  const existing = Object.keys(rows[0]);
  if (serializeCsv(rows, existing) !== csv) throw new Error("cases.csv does not round-trip; refusing to rewrite it");
  // Alternative clue columns are appended on first import.
  const headers = [...existing, ...ALT_FIELDS.filter((field) => !existing.includes(field))];
  for (const row of rows) for (const field of ALT_FIELDS) row[field] ??= "";

  const drafts = readJson(DRAFTS_URL) ?? {};
  const created = addDraftRows({ rows, headers, catalog, drafts, map });
  const treatment = new Map(app.revision.cases.map((item) => [item.caseId, item.treatmentClues]));
  const plan = planImport({ rows, normalize, catalog, clueDir, map, only: options.only, treatment });
  // A drafted case that could not import clues is dropped rather than left half-built.
  const imported = new Set(plan.updates.map((update) => update.caseId));
  const added = created.filter((item) => imported.has(Number(item.row.id)));
  for (const item of created) {
    if (imported.has(Number(item.row.id))) continue;
    rows.splice(rows.indexOf(item.row), 1);
    delete map[item.id];
  }
  for (const update of plan.updates) {
    const renamed = update.newDiagnosis !== update.diagnosis ? ` => ${update.newDiagnosis}` : "";
    console.log(`${update.changed ? "UPDATE" : "same  "} ${update.id} -> case ${update.caseId} ${update.diagnosis}${renamed} [${update.how}, ${update.sourceCase}${update.altCase ? ` + ${update.altCase}` : ", no alternative"}]`);
    for (const reason of update.refused) console.log(`         name refused: ${reason}`);
  }
  for (const item of plan.skipped) console.log(`skip   ${item.id} ${item.name}: ${item.reason}`);
  for (const item of plan.rejected) console.log(`REJECT ${item.id} ${item.name ?? ""}${item.caseId ? ` (case ${item.caseId})` : ""}: ${item.reason}`);
  const changed = plan.updates.filter((update) => update.changed);
  console.log(`\n${plan.updates.length} importable (${changed.length} changed, ${added.length} new), ${plan.skipped.length} skipped, ${plan.rejected.length} rejected.`);

  if (!options.write) {
    console.log("Dry run; pass --write to update cases.csv.");
  } else if (changed.length) {
    for (const update of changed) {
      const row = rows.find((item) => Number(item.id) === update.caseId);
      CLUE_FIELDS.forEach((field, index) => { row[field] = update.clues[index]; });
      ALT_FIELDS.forEach((field, index) => { row[field] = update.altClues[index]; });
      row.diagnosis = update.newDiagnosis;
      row.aliases = update.newAliases;
    }
    const files = [CSV_URL, REVISION_URL, DIFFICULTY_URL, MAP_URL].map((url) => [url, Deno.readTextFileSync(url)]);
    Deno.writeTextFileSync(CSV_URL, serializeCsv(rows, headers));
    if (added.length) {
      const writeJson = (url, value) => Deno.writeTextFileSync(url, `${JSON.stringify(value, null, 2)}\n`);
      const revision = JSON.parse(files[1][1]);
      const difficulty = JSON.parse(files[2][1]);
      for (const { row, draft } of added) {
        revision.cases.push({ caseId: Number(row.id), categoryIds: draft.categoryIds });
        difficulty.cases.push({ caseId: Number(row.id), hardness: draft.hardness });
      }
      writeJson(REVISION_URL, revision);
      writeJson(DIFFICULTY_URL, difficulty);
      writeJson(MAP_URL, map);
    }
    // Re-run the app's own startup validation on the written files; restore them if that fails.
    try {
      loadApp();
    } catch (error) {
      for (const [url, text] of files) Deno.writeTextFileSync(url, text);
      throw new Error(`Imported bank failed app validation; files restored. ${error.message}`);
    }
    console.log(`Updated ${changed.length} cases (clues, answers, aliases), ${added.length} of them new. Review records were not changed.`);
  }
}
