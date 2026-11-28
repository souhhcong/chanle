import { loadApp } from "../scripts/app-harness.js";

function assert(condition, message) { if (!condition) throw new Error(message); }

Deno.test("cases carry one or two complete clue sets and the round shows exactly one", async () => {
  const app = loadApp();
  await app.run("init()");
  assert(app.run("CASES.every(c => c.clueSets.length >= 1 && c.clueSets.every(s => s.length === 6 && s.every(Boolean)))"), "Incomplete clue set");
  assert(app.run("CASES.filter(c => c.clueSets.length === 2).length") > 100, "Alternative sets were not imported");
  assert(app.run("CASES.filter(c => c.clueSets.length === 2).every(c => c.clueSets[0].join('|') !== c.clueSets[1].join('|'))"), "Clue sets are identical");
  app.run("mode='practice'; setCase(CASES.find(c => c.clueSets.length === 2))");
  assert(app.run("activeClues() === currentCase.clues && currentCase.clues.length === 6"), "Round does not use one six-clue set");
});

Deno.test("practice alternates clue sets for the same case and daily rounds keep their set", async () => {
  const app = loadApp();
  await app.run("init()");
  const first = app.run("mode='practice'; setCase(CASES.find(c => c.clueSets.length === 2)); currentCase.clueSet");
  const second = app.run("setCase(CASES.find(c => c.clueSets.length === 2)); currentCase.clueSet");
  assert(first !== second, "Practice repeated the same clue set for the same case");
  app.run("mode='daily'; setCase(dailyCase(), true)");
  const daily = app.run("currentCase.clueSet");
  app.run("saveDailyState(); setCase(dailyCase(), true)");
  assert(app.run("currentCase.clueSet") === daily, "Daily round changed clue set after reload");
});

Deno.test("an incomplete alternative clue set is rejected", async () => {
  const app = loadApp();
  let message = "";
  try {
    app.run("validateCaseRows([{...caseRows[0], alt_clue1: 'x', alt_clue2: '', alt_clue3: '', alt_clue4: '', alt_clue5: '', alt_clue6: ''}])");
  } catch (error) { message = error.message; }
  assert(/incomplete alternative clue set/.test(message), "Partial alternative set accepted");
});
