import assert from "node:assert/strict";
import { test } from "node:test";
import { addFromStart, findAlready } from "./already.ts";

const person = (more = {}) => ({ firstName: "Thandeka Grace", surname: "Example-Nkosi", folderNumber: "104558213", birthDate: "1961-03-12", ward: "F7", left: null, deleted: null, ...more });
const known = (more, listName = null) => ({ patient: person(more), listName });
const look = (...list) => findAlready(person(), list);

test("knows a patient by the folder number, however it's typed", () => {
  assert.equal(look(known({ folderNumber: "104 558 213", surname: "Other", firstName: "", birthDate: null })).sure, true);
});
test("knows a patient by name and birthdate without the folder number", () => {
  for (const folderNumber of ["", "999999999"]) assert.equal(look(known({ folderNumber, firstName: "THANDEKA", surname: "Example Nkosi" })).sure, true);
});
test("isn't sure about a folder number that's nearly the same, or only a name", () => {
  assert.equal(look(known({ folderNumber: "104558218", birthDate: null })).sure, false);
  assert.equal(look(known({ folderNumber: "104558231", birthDate: null })).sure, false);
  assert.equal(look(known({ folderNumber: "", birthDate: null })).sure, false);
});
test("doesn't mix up different people", () => {
  assert.equal(look(known({ folderNumber: "104558218", surname: "Other", firstName: "A", birthDate: "1970-01-01" })), null);
  assert.equal(look(known({ folderNumber: "200000000", birthDate: "1970-01-01" })), null);
  assert.equal(look(known({ folderNumber: "", firstName: "", surname: "", birthDate: null })), null);
  assert.equal(findAlready({ firstName: "", surname: "", folderNumber: "", birthDate: "" }, [known({ folderNumber: "", firstName: "", surname: "", birthDate: null })]), null);
});
test("prefers this list, on a ward and not deleted", () => {
  const deleted = { deleted: { at: "2026-12-30", by: "x" } };
  const left = { left: { how: "discharged", on: "2026-12-30" } };
  assert.equal(look(known({}, "Firm B"), known(deleted), known(left)).patient.left?.how, "discharged");
  assert.equal(look(known(deleted), known({}, "Firm B")).listName, "Firm B");
  assert.equal(look(known({ folderNumber: "104558218" }), known({}, "Firm B")).sure, true);
});
test("ticks who's new, unsure or deleted", () => {
  assert.equal(addFromStart(null), true);
  assert.equal(addFromStart(look(known({}))), false);
  assert.equal(addFromStart(look(known({ folderNumber: "", birthDate: null }))), true);
  assert.equal(addFromStart(look(known({ deleted: { at: "2026-12-30", by: "x" } }))), true);
});
