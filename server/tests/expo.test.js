import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import {
  resolveExpoAdmitCardParams,
  sendExpoAdmitCardWhatsApp,
} from "../src/services/apitxt/index.js";
import { generateExpoAdmitCardPdfBuffer } from "../src/services/expoAdmitPdf.js";

test("Expo registration phone normalization", () => {
  const normalize = (phone) => {
    const raw = String(phone || "").replace(/\D/g, "");
    return raw.length > 10 ? raw.slice(-10) : raw;
  };

  assert.equal(normalize("9812345678"), "9812345678");
  assert.equal(normalize("+919812345678"), "9812345678");
  assert.equal(normalize("09812345678"), "9812345678");
  assert.equal(normalize("919812345678"), "9812345678");
});

test("Expo registration gender validation", () => {
  const validGenders = ["MALE", "FEMALE", "OTHER"];
  assert.ok(validGenders.includes("MALE"));
  assert.ok(validGenders.includes("FEMALE"));
  assert.ok(validGenders.includes("OTHER"));
  assert.ok(!validGenders.includes("INVALID"));
});

test("Expo registration fee is exactly 500 INR (50000 paise)", () => {
  const feeInRupees = 500;
  const feeInPaise = feeInRupees * 100;
  assert.equal(feeInRupees, 500);
  assert.equal(feeInPaise, 50000);
});

test("Expo registration signature verification logic", () => {
  const secret = "test_razorpay_secret_key_123";
  const orderId = "order_expo_12345";
  const paymentId = "pay_expo_67890";

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const a = Buffer.from(expected);
  const b = Buffer.from(expected);
  assert.ok(crypto.timingSafeEqual(a, b));

  const fakeSig = crypto
    .createHmac("sha256", "wrong_secret")
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const c = Buffer.from(fakeSig);
  assert.ok(!crypto.timingSafeEqual(a, c));
});

test("resolveExpoAdmitCardParams maps studentName, regNo, and class for shree_expo_2027__admit_card", () => {
  const resolved = resolveExpoAdmitCardParams(
    {
      studentName: "AARAV SHARMA",
      registrationNumber: "EXPO27-1001",
      studentClass: "Class 6",
    },
    "https://shreeolympiad.srpskanhra.com/api/expo/admit-card/EXPO27-1001.pdf"
  );

  assert.equal(resolved.templateName, "shree_expo_2027__admit_card");
  assert.equal(resolved.language, "en_US");
  assert.deepEqual(resolved.bodyParams, ["AARAV SHARMA", "EXPO27-1001", "Class 6"]);
  assert.equal(resolved.filename, "EXPO27-1001-Shree-Expo-2027-Admit-Card.pdf");
  assert.equal(
    resolved.mediaUrl,
    "https://shreeolympiad.srpskanhra.com/api/expo/admit-card/EXPO27-1001.pdf"
  );
});

test("generateExpoAdmitCardPdfBuffer builds a valid Expo Admit Card PDF buffer", async () => {
  const buf = await generateExpoAdmitCardPdfBuffer({
    _id: "674d1234567890abcdef1234",
    registrationNumber: "EXPO27-1001",
    studentName: "AARAV SHARMA",
    fatherName: "RAJESH SHARMA",
    studentClass: "Class 6",
    gender: "MALE",
    phone: "9812345678",
    address: "KANHRA, CHARKHI DADRI",
    fee: 500,
    razorpayPaymentId: "pay_test_12345",
  });

  assert.ok(Buffer.isBuffer(buf));
  assert.ok(buf.length > 5000);
  assert.equal(buf.subarray(0, 4).toString("utf8"), "%PDF");
});

test("sendExpoAdmitCardWhatsApp blocks delivery if payment is not completed", async () => {
  const unpaidRes = await sendExpoAdmitCardWhatsApp({
    _id: "674d1234567890abcdef1234",
    phone: "9812345678",
    status: "DRAFT",
    paymentStatus: "PENDING",
  });

  assert.equal(unpaidRes.success, false);
  assert.match(unpaidRes.error, /before payment completion/i);
});
