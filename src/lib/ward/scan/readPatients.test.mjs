// Run with npm test. The lists in examples/ are made up (scripts/make_scan_examples.mjs draws them).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { dateIn, FIELDS, readPatients, splitName, tidyFolder, tidyName } from "./readPatients.ts";

const file = (name) => readFileSync(new URL(`./examples/${name}`, import.meta.url), "utf8");
const lines = (text) => text.split("\n").filter(Boolean);
/** What should be read: surname | first names | folder number | birthdate | ward. */
const answers = (name) => lines(file(`${name}.txt`)).map((l) => Object.fromEntries(l.split("|").map((v, i) => [FIELDS[i], v.trim()])));
/** The words another reader (Tesseract) found on the straight picture: text, left, top, right, bottom. */
const tesseract = (name) =>
  lines(file(`${name}.tesseract.tsv`)).map((l) => {
    const [text, left, top, right, bottom] = l.split("\t");
    return { text, left: +left, top: +top, right: +right, bottom: +bottom };
  });
const kind = (name) => (name.startsWith("stickers") ? "stickers" : "list");

/** What's wrong, and whether each of those was marked to check. */
function compare(read, name) {
  const right = answers(name);
  assert.equal(read.length, right.length, `${name}: number of patients`);
  return right.flatMap((answer, i) => FIELDS.filter((f) => read[i][f] !== answer[f]).map((f) => ({ field: f, read: read[i][f], right: answer[f], marked: !!read[i].doubts[f] })));
}

/** The same words on a photo taken turned and from the side. */
function tilted(words, turn, side) {
  const width = Math.max(...words.map((w) => w.right));
  const at = (x, y) => { const d = 1 + (side * x) / width; return [(x - turn * y) / d, (y + turn * x) / d]; };
  return words.map((w) => {
    const corners = [at(w.left, w.top), at(w.right, w.top), at(w.left, w.bottom), at(w.right, w.bottom)];
    const [xs, ys] = [0, 1].map((i) => corners.map((c) => c[i]));
    return { text: w.text, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  });
}

// What the app's own reader found on each example picture, straight and as if photographed.
for (const json of readdirSync(new URL("./examples/", import.meta.url)).filter((f) => f.endsWith(".json"))) {
  const name = json.replace(/(-photo)?\.json$/, "");
  test(`reads ${json}`, () => {
    assert.deepEqual(compare(readPatients(JSON.parse(file(json)), kind(name)), name), []);
  });
}

for (const name of ["list-one-ward", "list-all-wards", "stickers"]) {
  for (const [turn, side] of [[0, 0], [0.03, 0], [-0.03, 0.08], [0.02, -0.08]]) {
    test(`reads ${name} turned ${turn}, from the side ${side}`, () => {
      const wrong = compare(readPatients(tilted(tesseract(name), turn, side), kind(name)), name);
      // Tesseract itself reads four of the wards wrong ("F7" as "Fe"). Nothing else may be wrong, and those have to be marked.
      assert.equal(wrong.length, name === "list-all-wards" ? 4 : 0, JSON.stringify(wrong));
      assert.ok(wrong.every((w) => w.marked && w.field === "ward"), JSON.stringify(wrong));
    });
  }
}

// On a real phone "Surname" was read as "Surnanme", and every surname was lost.
for (const [right, wrong] of Object.entries({ Surname: "Surnanme", Folder: "Fo1der", Birth: "Blrth", First: "Flrst" })) {
  test(`recognises the heading ${right} misread as ${wrong}`, () => {
    const words = tesseract("list-one-ward").map((w) => (w.text === right ? { ...w, text: wrong } : w));
    assert.ok(words.some((w) => w.text === wrong));
    assert.deepEqual(compare(readPatients(words, "list"), "list-one-ward"), []);
  });
}

test("keeps a name that runs over to the next line, and marks it", () => {
  const words = tesseract("list-one-ward");
  const grace = words.find((w) => w.text === "Grace");
  const thandeka = words.find((w) => w.text === "Thandeka");
  const moved = words.map((w) => (w === grace ? { ...w, left: thandeka.left, right: thandeka.left + 70, top: w.top + 26, bottom: w.bottom + 26 } : w));
  const [first, ...rest] = readPatients(moved, "list");
  assert.equal(first.firstName, "Thandeka Grace");
  assert.equal(first.doubts.firstName, "Runs over more than one line");
  assert.ok(rest.every((p) => Object.keys(p.doubts).length === 0));
});

test("marks folder numbers that don't fit the others", () => {
  const words = tesseract("list-one-ward").map((w) => (w.text === "118203947" ? { ...w, text: "11820394" } : w.text === "126640581" ? { ...w, text: "104558213" } : w));
  const marked = readPatients(words, "list").map((p) => p.doubts.folderNumber);
  assert.deepEqual(marked.slice(0, 4), ["On the photo twice", "Most have 9 characters", "On the photo twice", undefined]);
});

test("finds the folder numbers when their heading wasn't read, and marks them", () => {
  for (const name of ["list-one-ward", "list-all-wards"]) {
    const read = readPatients(JSON.parse(file(`${name}.json`)).filter((w) => !["Folder", "No", "MRN"].includes(w.text)), "list");
    assert.deepEqual(compare(read, name), []);
    assert.ok(read.every((p) => p.doubts.folderNumber === "No heading above it"));
  }
});

test("marks what was hard to read", () => {
  const words = JSON.parse(file("list-one-ward.json")).map((w) => (w.text === "118203947" ? { ...w, sure: 0.3 } : w));
  assert.deepEqual(readPatients(words, "list").map((p) => p.doubts.folderNumber).slice(0, 3), [undefined, "Hard to read", undefined]);
});

test("finds no patients where there are none", () => {
  assert.deepEqual(readPatients([], "list"), []);
  assert.deepEqual(readPatients([], "stickers"), []);
  assert.deepEqual(readPatients([{ text: "Hello", left: 0, top: 0, right: 50, bottom: 10 }], "list"), []);
});

test("tidies names, dates and folder numbers", () => {
  assert.equal(tidyName("VAN DER TESTEN,"), "Van der Testen");
  assert.equal(tidyName("O'MOCKERY-SAMPLE"), "O'Mockery-Sample");
  assert.equal(tidyName("EXAMPLE-NKOSl"), "Example-Nkosi");
  assert.equal(tidyName("Thandeka Grace"), "Thandeka Grace");
  assert.equal(tidyName("NomVula SibusiSo"), "Nomvula Sibusiso");
  assert.equal(tidyName("MacKenzie McKay DeVos"), "MacKenzie McKay DeVos");
  assert.equal(dateIn("12-Mar-1961"), "1961-03-12");
  assert.equal(dateIn("1961/03/12"), "1961-03-12");
  assert.equal(dateIn("2/3/1961"), "1961-03-02");
  assert.equal(dateIn("31/02/1961"), null);
  assert.equal(dateIn("12/13/1961"), null);
  assert.deepEqual(tidyFolder("1O4 558 2I3"), { folder: "104558213", changed: true });
  assert.deepEqual(splitName("Van Testen, Jo Ann"), ["Van Testen", "Jo Ann"]);
  assert.deepEqual(splitName("VAN TESTEN Jo"), ["VAN TESTEN", "Jo"]);
  assert.equal(splitName("Jo van Testen"), null);
});
