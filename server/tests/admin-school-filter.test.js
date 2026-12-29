import test from "node:test";
import assert from "node:assert/strict";
import {
  recordFilters,
  registrationQuery,
  buildSchoolCondition,
} from "../src/services/adminRecords.js";
import {
  admitCardExportData,
  reportData,
} from "../src/services/adminExport.js";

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

test("recordFilters and registrationQuery filter direct (without OTP) vs OTP registrations", () => {
  assert.equal(recordFilters({ registrationMode: "DIRECT" }).registrationMode, "direct");
  assert.equal(recordFilters({ registrationMode: "otp" }).registrationMode, "otp");
  assert.throws(
    () => recordFilters({ registrationMode: "invalid" }),
    (err) => err.status === 400
  );

  const directQ = registrationQuery(recordFilters({ registrationMode: "direct" }));
  assert.deepEqual(directQ.$and, [{ registrationMode: "direct" }]);

  const otpQ = registrationQuery(recordFilters({ registrationMode: "otp" }));
  assert.deepEqual(otpQ.$and, [{ registrationMode: { $ne: "direct" } }]);
});

test("recordFilters validates minPhoneCount filter for repeated mobile numbers", () => {
  assert.equal(recordFilters({}).minPhoneCount, 0);
  assert.equal(recordFilters({ minPhoneCount: "5" }).minPhoneCount, 5);
  assert.equal(recordFilters({ minPhoneCount: "2" }).minPhoneCount, 2);
  assert.throws(
    () => recordFilters({ minPhoneCount: "1" }),
    (err) => err.status === 400
  );
  assert.throws(
    () => recordFilters({ minPhoneCount: "abc" }),
    (err) => err.status === 400
  );
});

test("recordFilters and registrationQuery filter by address / village across address fields", () => {
  const filters = recordFilters({ address: "Kanhra" });
  assert.equal(filters.address, "Kanhra");
  const q = registrationQuery(filters);
  assert.ok(Array.isArray(q.$and));
  assert.equal(q.$and.length, 1);
  assert.deepEqual(
    q.$and[0].$or.map((c) => Object.keys(c)[0]),
    ["address", "city", "district", "state", "pincode"]
  );
});

test("admitCardExportData outputs exact required and optional headers and row mapping", () => {
  const { columns, rows } = admitCardExportData([
    {
      studentName: "ROHIT",
      registrationNumber: "SHREE27-1296",
      applicationRef: "APP-B79D15B021",
      studentClass: "11",
      course: "ARTS",
      seat: "",
      guardianPhone: "9991569316",
      dob: "2007-06-27",
    },
    {
      studentName: "VANSH",
      registrationNumber: "SHREE27-1294",
      applicationRef: "APP-2542460DE5",
      studentClass: "6",
      course: "",
      seat: "R1-05",
      guardianPhone: "8059012870",
      dob: "2016-02-16",
    },
  ]);

  assert.deepEqual(columns, [
    "fullName",
    "Registation No",
    "className",
    "RollNo",
    "MobileNumber",
    "DateOfBirth",
  ]);
  assert.deepEqual(rows[0], [
    "ROHIT",
    "SHREE27-1296",
    "11 (ARTS)",
    "SHREE27-1296",
    "9991569316",
    "2007-06-27",
  ]);
  assert.deepEqual(rows[1], [
    "VANSH",
    "SHREE27-1294",
    "6",
    "R1-05",
    "8059012870",
    "2016-02-16",
  ]);
  assert.deepEqual(
    reportData(
      [
        {
          studentName: "ROHIT",
          registrationNumber: "SHREE27-1296",
          applicationRef: "APP-B79D15B021",
          studentClass: "11",
          course: "ARTS",
          seat: "",
          guardianPhone: "9991569316",
          dob: "2007-06-27",
        },
      ],
      false
    ),
    { columns, rows: [rows[0]] }
  );
});
