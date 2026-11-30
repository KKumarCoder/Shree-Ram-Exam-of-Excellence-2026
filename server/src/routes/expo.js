import express from "express";
import crypto from "crypto";
import { ExpoRegistration, Counter } from "../models/index.js";
import { authenticate } from "../middleware/auth.js";

const r = express.Router();

function rzAuth() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new Error("Razorpay credentials are not configured on the server.");
  }
  return "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
}

async function rzFetch(route, init = {}) {
  const response = await fetch("https://api.razorpay.com/v1/" + route, {
    ...init,
    headers: {
      Authorization: rzAuth(),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error("Razorpay API error:", response.status, errText);
    throw Object.assign(
      new Error(
        "Payment provider rejected the request: " +
          (errText || response.statusText)
      ),
      { status: 502 }
    );
  }
  return response.json();
}

/**
 * 1. Create Expo Registration Draft and Razorpay Order (₹500)
 */
r.post("/order", async (req, res) => {
  const { studentName, studentClass, fatherName, phone, gender, address } =
    req.body || {};

  if (!studentName || typeof studentName !== "string" || studentName.trim().length < 2) {
    return res.status(400).json({ error: "Please enter a valid student name." });
  }
  if (!studentClass || typeof studentClass !== "string" || !studentClass.trim()) {
    return res.status(400).json({ error: "Please select or enter student class." });
  }
  if (!fatherName || typeof fatherName !== "string" || fatherName.trim().length < 2) {
    return res.status(400).json({ error: "Please enter father's / guardian's name." });
  }

  const rawPhone = String(phone || "").replace(/\D/g, "");
  const cleanPhone = rawPhone.length > 10 ? rawPhone.slice(-10) : rawPhone;
  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return res
      .status(400)
      .json({ error: "Please enter a valid 10-digit Indian WhatsApp/mobile number." });
  }

  const validGenders = ["MALE", "FEMALE", "OTHER"];
  const cleanGender = String(gender || "MALE").toUpperCase().trim();
  if (!validGenders.includes(cleanGender)) {
    return res.status(400).json({ error: "Please select a valid gender." });
  }

  if (!address || typeof address !== "string" || address.trim().length < 3) {
    return res.status(400).json({ error: "Please enter complete residential address / village / city." });
  }

  // Create pending registration draft
  const reg = await ExpoRegistration.create({
    studentName: studentName.trim().toUpperCase(),
    studentClass: studentClass.trim(),
    fatherName: fatherName.trim().toUpperCase(),
    phone: cleanPhone,
    gender: cleanGender,
    address: address.trim().toUpperCase(),
    fee: 500,
    paymentMode: "razorpay",
    paymentStatus: "PENDING",
    status: "DRAFT",
  });

  // Create Razorpay Order for ₹500 (50,000 paise)
  const order = await rzFetch("orders", {
    method: "POST",
    body: JSON.stringify({
      amount: 500 * 100,
      currency: "INR",
      receipt: `EXP_${reg._id.toString().slice(-8)}`,
      notes: {
        event: "SHREE EXPO 2027",
        studentName: reg.studentName,
        fatherName: reg.fatherName,
        phone: reg.phone,
        class: reg.studentClass,
        registrationId: String(reg._id),
      },
    }),
  });

  reg.razorpayOrderId = order.id;
  await reg.save();

  res.json({
    success: true,
    registrationId: reg._id,
    orderId: order.id,
    key: process.env.RAZORPAY_KEY_ID,
    amount: 50000,
    currency: "INR",
    studentName: reg.studentName,
    fatherName: reg.fatherName,
    phone: reg.phone,
    studentClass: reg.studentClass,
  });
});

/**
 * 2. Verify Razorpay Payment Signature and Confirm Registration
 */
r.post("/verify", async (req, res) => {
  const { registrationId, orderId, paymentId, signature } = req.body || {};

  if (!registrationId || !orderId || !paymentId || !signature) {
    return res.status(400).json({ error: "Missing required payment verification fields." });
  }

  const reg = await ExpoRegistration.findById(registrationId);
  if (!reg) {
    return res.status(404).json({ error: "Expo registration record not found." });
  }

  // If already confirmed, return success (idempotent)
  if (reg.status === "CONFIRMED" && reg.paymentStatus === "SUCCESS") {
    return res.json({
      success: true,
      message: "Registration already confirmed.",
      registration: reg,
    });
  }

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    return res.status(500).json({ error: "Payment verification configuration error." });
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(400).json({ error: "Invalid payment verification signature." });
  }

  // Assign sequential registration number atomically if not assigned
  if (!reg.registrationNumber) {
    const seq = await Counter.findOneAndUpdate(
      { _id: "EXPO27" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    reg.registrationNumber = `EXPO27-${seq.seq + 1000}`;
  }

  reg.status = "CONFIRMED";
  reg.paymentStatus = "SUCCESS";
  reg.razorpayOrderId = orderId;
  reg.razorpayPaymentId = paymentId;
  reg.razorpaySignature = signature;
  reg.confirmedAt = new Date();
  await reg.save();

  res.json({
    success: true,
    message: "Registration and payment confirmed successfully!",
    registration: reg,
  });
});

/**
 * 3. Fetch Single Confirmed Expo Registration (for Pass Display / Print)
 */
r.get("/registration/:id", async (req, res) => {
  const { id } = req.params;
  let reg = null;

  if (id.startsWith("EXPO27-")) {
    reg = await ExpoRegistration.findOne({ registrationNumber: id.trim().toUpperCase() });
  } else if (/^[0-9a-fA-F]{24}$/.test(id)) {
    reg = await ExpoRegistration.findById(id);
  }

  if (!reg) {
    return res.status(404).json({ error: "Registration not found." });
  }

  res.json({ success: true, registration: reg });
});

/**
 * 4. Lookup Confirmed Registrations by 10-digit Phone
 */
r.post("/lookup", async (req, res) => {
  const { phone } = req.body || {};
  const rawPhone = String(phone || "").replace(/\D/g, "");
  const cleanPhone = rawPhone.length > 10 ? rawPhone.slice(-10) : rawPhone;

  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return res.status(400).json({ error: "Please enter a valid 10-digit mobile number." });
  }

  const registrations = await ExpoRegistration.find({
    phone: cleanPhone,
    status: "CONFIRMED",
  }).sort({ createdAt: -1 });

  if (!registrations.length) {
    return res.status(404).json({
      error: "No confirmed Shree Expo 2027 registration found for this mobile number.",
    });
  }

  res.json({ success: true, registrations });
});

/**
 * 5. Admin List & Summary (Protected)
 */
r.get("/admin/list", authenticate("admin"), async (req, res) => {
  const list = await ExpoRegistration.find().sort({ createdAt: -1 });
  const totalCount = list.length;
  const confirmedCount = list.filter((r) => r.status === "CONFIRMED").length;
  const totalRevenue = confirmedCount * 500;

  res.json({
    success: true,
    totalCount,
    confirmedCount,
    totalRevenue,
    registrations: list,
  });
});

export default r;
