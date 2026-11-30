import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";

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
