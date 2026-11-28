import { loadApp } from "../scripts/app-harness.js";

function assert(condition, message) { if (!condition) throw new Error(message); }

function welcomeNode(app) {
  const node = app.nodes.get("#welcome") ?? (app.run("$('#welcome')"), app.nodes.get("#welcome"));
  node.shown = 0;
  node.showModal = () => { node.shown += 1; };
  return node;
}

Deno.test("first-time players see the welcome popup once and closing it marks it seen", async () => {
  const app = loadApp();
  await app.run("init()");
  const node = welcomeNode(app);
  app.run("showWelcome()");
  assert(node.shown === 1, "New player did not get the welcome popup");
  assert(app.storage.get("chanle-intro-seen-v1") === undefined, "Popup marked seen before it was closed");
  node.listeners.get("close")();
  assert(app.storage.get("chanle-intro-seen-v1") === "1", "Closing the popup did not mark it seen");
  app.run("showWelcome()");
  assert(node.shown === 1, "Returning player saw the welcome popup again");
});

Deno.test("a player with a round in progress or stored as seen is not welcomed", async () => {
  const seen = loadApp({ "chanle-intro-seen-v1": "1" });
  await seen.run("init()");
  const seenNode = welcomeNode(seen);
  seen.run("showWelcome()");
  assert(seenNode.shown === 0, "Popup shown despite the seen flag");

  const playing = loadApp();
  await playing.run("init()");
  const node = welcomeNode(playing);
  playing.run("attempts = [{text: 'x', correct: false}]; showWelcome()");
  assert(node.shown === 0, "Popup shown during a round in progress");
});

Deno.test("the welcome popup replaces the old inline hint and is dismissible by the start button", () => {
  const html = Deno.readTextFileSync(new URL("../index.html", import.meta.url));
  assert(!html.includes("intro-hint") && !html.includes("Đoán sai hay mở dữ kiện đều mất 1 lượt."), "Old inline hint is still present");
  assert(/<dialog id="welcome"[\s\S]*data-close="welcome"/.test(html), "Welcome dialog has no close button");
});
