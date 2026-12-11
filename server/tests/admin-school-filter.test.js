import test from "node:test";
import assert from "node:assert/strict";
import {
  recordFilters,
  registrationQuery,
  buildSchoolCondition,
} from "../src/services/adminRecords.js";

test("recordFilters accepts valid school filter options and rejects invalid ones", () => {
  for (const s of ["SRPS", "SHREE_RAM_PUBLIC_SCHOOL", "SRPS_ALL", "OTHER"]) {
    assert.equal(recordFilters({ school: s.toLowerCase() }).school, s);
  }
  assert.throws(
    () => recordFilters({ school: "INVALID_SCHOOL" }),
    (err) => err.status === 400
  );
});

test("buildSchoolCondition matches SRPS and Shree Ram Public School variants accurately", () => {
  const srpsCond = buildSchoolCondition("SRPS");
  assert.ok(srpsCond.currentSchool.test("SRPS"));
  assert.ok(srpsCond.currentSchool.test("SRPS KANHRA"));
  assert.ok(srpsCond.currentSchool.test("SRPS KANHRA CHARKHI DADRI"));
  assert.ok(!srpsCond.currentSchool.test("PRS INTERNATIONAL SCHOOL"));
  assert.ok(!srpsCond.currentSchool.test("RPS MGARH"));

  const fullCond = buildSchoolCondition("SHREE_RAM_PUBLIC_SCHOOL");
  assert.ok(fullCond.currentSchool.test("SHREE RAM PUBLIC SCHOOL"));
  assert.ok(fullCond.currentSchool.test("SHREE RAM PUBLIC SCHOOL KANHRA"));
  assert.ok(fullCond.currentSchool.test("SHREE RAM  PUBLIC SCHOOL KANHRA"));
  assert.ok(fullCond.currentSchool.test("SHREE RAM SCHOOL KANHRA"));
  assert.ok(!fullCond.currentSchool.test("MS BERLA"));

  const otherCond = buildSchoolCondition("OTHER");
  assert.equal(otherCond.$nor.length, 2);
});

test("registrationQuery combines status, school, and search cleanly with $and", () => {
  const filters = recordFilters({
    status: "CONFIRMED",
    school: "SRPS",
    search: "AARAV",
  });
  const q = registrationQuery(filters);
  assert.ok(Array.isArray(q.$and));
  assert.equal(q.$and.length, 3);
});
