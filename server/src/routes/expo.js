import express from "express";
import crypto from "crypto";
import { ExpoRegistration, Counter } from "../models/index.js";
import { authenticate, randomToken } from "../middleware/auth.js";
import { expoAdmitPdf } from "../services/expoAdmitPdf.js";
import { sendExpoAdmitCardWhatsApp } from "../services/apitxt/index.js";
import { memoryUpload, validateUpload } from "../utils/uploads.js";
import {
  uploadMedia,
  deleteMedia,
  studentPhoto,
} from "../services/media.js";

const r = express.Router();
const expoPhotoUpload = memoryUpload("photo", 5, ["image/jpeg", "image/png"]);

/**
 * Atomically confirms an ExpoRegistration after payment completion and triggers
 * automatic WhatsApp Admit Card delivery (shree_expo_2027__admit_card) once.
 */
export async function confirmExpoRegistration(
  reg,
  { orderId, paymentId, signature = "" } = {}
) {
  if (!reg) return null;

  if (!reg.registrationNumber) {
    const seq = await Counter.findOneAndUpdate(
      { _id: "EXPO27" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    reg.registrationNumber = `EXPO27-${seq.seq + 1000}`;
  }

  if (!reg.admitToken) {
    reg.admitToken = randomToken();
  }

  reg.status = "CONFIRMED";
  reg.paymentStatus = "SUCCESS";
  if (orderId) reg.razorpayOrderId = orderId;
  if (paymentId) reg.razorpayPaymentId = paymentId;
  if (signature) reg.razorpaySignature = signature;
  if (!reg.confirmedAt) reg.confirmedAt = new Date();
  await reg.save();

  // Atomically claim WhatsApp dispatch so Admit Card is sent strictly AFTER
  // payment completion and never duplicated on retries or webhook overlap.
  const claimed = await ExpoRegistration.findOneAndUpdate(
    {
      _id: reg._id,
      status: "CONFIRMED",
      paymentStatus: "SUCCESS",
      admitCardWhatsAppStatus: { $in: ["PENDING", "FAILED"] },
    },
    { $set: { admitCardWhatsAppStatus: "SENDING", admitCardError: "" } },
    { new: true }
  );

  if (claimed) {
    sendExpoAdmitCardWhatsApp(claimed)
      .then(async (waRes) => {
        if (waRes?.success) {
          await ExpoRegistration.updateOne(
            { _id: claimed._id },
            {
              $set: {
                admitCardWhatsAppStatus: "SENT",
                admitCardSentAt: new Date(),
                admitCardError: "",
              },
            }
          );
        } else {
          await ExpoRegistration.updateOne(
            { _id: claimed._id },
            {
              $set: {
                admitCardWhatsAppStatus: "FAILED",
                admitCardError: waRes?.error || "WhatsApp dispatch failed",
              },
            }
          );
        }
      })
      .catch(async (err) => {
        console.error("[Expo] Async Admit Card WhatsApp error:", err.message);
        await ExpoRegistration.updateOne(
          { _id: claimed._id },
          {
            $set: {
              admitCardWhatsAppStatus: "FAILED",
              admitCardError: err.message || "WhatsApp dispatch error",
            },
          }
        ).catch(() => {});
      });
  }

  return reg;
}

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
 * 1b. Upload Student Passport-Size Photo for an Expo Registration Draft
 */
r.post("/photo", expoPhotoUpload, async (req, res) => {
  const { registrationId, orderId } = req.body || {};
  if (
    !registrationId ||
    !/^[0-9a-fA-F]{24}$/.test(String(registrationId)) ||
    !orderId
  ) {
    return res
      .status(400)
      .json({ error: "Missing registration or payment order reference." });
  }

  const reg = await ExpoRegistration.findOne({
    _id: registrationId,
    razorpayOrderId: String(orderId).trim(),
    status: "DRAFT",
  });
  if (!reg) {
    return res
      .status(404)
      .json({ error: "Draft Expo registration not found for photo upload." });
  }

  const metadata = await validateUpload(req.file, "photos");
  const photo = await uploadMedia(req.file.buffer, metadata);
  const prior = reg.photo;

  const updated = await ExpoRegistration.findByIdAndUpdate(
    reg._id,
    { $set: { photo, admitCardPdfUrl: "" } },
    { new: true }
  );
  if (!updated) {
    await deleteMedia(photo);
    return res.status(404).json({ error: "Registration record not found." });
  }
  await deleteMedia(prior);

  res.json({ success: true, photoUploaded: true });
});

function verifyRazorpaySignature(orderId, paymentId, signature) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    throw Object.assign(new Error("Payment verification configuration error."), {
      status: 500,
    });
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function tryReconcileExpoOrder(reg) {
  if (!reg) return null;
  if (reg.status === "CONFIRMED" && reg.paymentStatus === "SUCCESS") {
    return confirmExpoRegistration(reg);
  }
  if (!reg.razorpayOrderId) return null;

  const expectedPaise = (reg.fee || 500) * 100;
  const list = await rzFetch(
    `orders/${encodeURIComponent(reg.razorpayOrderId)}/payments`
  );
  const items = Array.isArray(list?.items) ? list.items : [];
  let match = items.find(
    (p) =>
      p.order_id === reg.razorpayOrderId &&
      (p.status === "captured" || p.status === "authorized") &&
      p.amount === expectedPaise &&
      p.currency === "INR"
  );
  if (!match) return null;

  if (match.status === "authorized") {
    match = await rzFetch(
      `payments/${encodeURIComponent(match.id)}/capture`,
      {
        method: "POST",
        body: JSON.stringify({ amount: expectedPaise, currency: "INR" }),
      }
    );
  }
  if (match?.status !== "captured") return null;

  return confirmExpoRegistration(reg, {
    orderId: reg.razorpayOrderId,
    paymentId: match.id,
  });
}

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

  if (reg.razorpayOrderId && reg.razorpayOrderId !== orderId) {
    return res.status(400).json({ error: "Payment order ID mismatch." });
  }

  // If already confirmed, ensure WhatsApp admit card dispatch was attempted (idempotent)
  if (reg.status === "CONFIRMED" && reg.paymentStatus === "SUCCESS") {
    await confirmExpoRegistration(reg, { orderId, paymentId, signature });
    return res.json({
      success: true,
      message: "Registration already confirmed.",
      registration: reg,
    });
  }

  if (!verifyRazorpaySignature(orderId, paymentId, signature)) {
    return res.status(400).json({ error: "Invalid payment verification signature." });
  }

  await confirmExpoRegistration(reg, { orderId, paymentId, signature });

  res.json({
    success: true,
    message: "Registration and payment confirmed successfully!",
    registration: reg,
  });
});

/**
 * 2a-reconcile. Check Razorpay order status directly (recovers UPI / mobile tab discards)
 */
r.post("/reconcile", async (req, res) => {
  const { registrationId, orderId } = req.body || {};
  let reg = null;
  if (registrationId && /^[0-9a-fA-F]{24}$/.test(String(registrationId))) {
    reg = await ExpoRegistration.findById(registrationId);
  }
  if (!reg && typeof orderId === "string" && orderId.trim()) {
    reg = await ExpoRegistration.findOne({ razorpayOrderId: orderId.trim() });
  }
  if (!reg) {
    return res.status(404).json({ error: "Expo registration record not found." });
  }

  const confirmed = await tryReconcileExpoOrder(reg).catch(() => null);
  if (confirmed?.status === "CONFIRMED" && confirmed?.paymentStatus === "SUCCESS") {
    return res.json({
      success: true,
      confirmed: true,
      registration: confirmed,
    });
  }
  return res.json({ success: true, confirmed: false });
});

/**
 * 2a-callback. Razorpay form-POST / GET redirect callback for in-app browsers & mobile UPI
 */
r.all("/callback", async (req, res) => {
  const src = req.method === "POST" ? req.body || {} : req.query || {};
  const orderId = src.razorpay_order_id;
  const paymentId = src.razorpay_payment_id;
  const signature = src.razorpay_signature;

  const baseFrontend =
    process.env.FRONTEND_URL && !process.env.FRONTEND_URL.includes("localhost")
      ? process.env.FRONTEND_URL.replace(/\/+$/, "")
      : "https://shreeolympiad.srpskanhra.com";

  if (
    typeof orderId === "string" &&
    typeof paymentId === "string" &&
    typeof signature === "string"
  ) {
    try {
      if (!verifyRazorpaySignature(orderId, paymentId, signature)) {
        return res.redirect(
          303,
          `${baseFrontend}/shreeexpolive?payment_error=${encodeURIComponent(
            "Invalid payment verification signature."
          )}`
        );
      }
      const reg = await ExpoRegistration.findOne({ razorpayOrderId: orderId });
      if (!reg) {
        return res.redirect(
          303,
          `${baseFrontend}/shreeexpolive?payment_error=${encodeURIComponent(
            "Expo registration record not found."
          )}`
        );
      }
      const confirmed = await confirmExpoRegistration(reg, {
        orderId,
        paymentId,
        signature,
      });
      const passRef = confirmed?.registrationNumber || String(confirmed?._id || "");
      return res.redirect(
        303,
        `${baseFrontend}/shreeexpolive?pass=${encodeURIComponent(passRef)}&paid=1`
      );
    } catch (err) {
      return res.redirect(
        303,
        `${baseFrontend}/shreeexpolive?payment_error=${encodeURIComponent(
          err.message || "Payment verification failed."
        )}`
      );
    }
  }

  const errDesc =
    src["error[description]"] ||
    src.error_description ||
    "Payment was not completed. Please try again.";
  return res.redirect(
    303,
    `${baseFrontend}/shreeexpolive?payment_error=${encodeURIComponent(errDesc)}`
  );
});

/**
 * 2b. Stream Official Expo 2027 Admit Card PDF (for WhatsApp Delivery & Student Download)
 */
r.get(["/admit-card/:token", "/admit-card/:token.pdf"], async (req, res) => {
  const token = (req.params.token || "").replace(/\.pdf$/i, "").trim();
  const query = token.toUpperCase().startsWith("EXPO27-")
    ? { registrationNumber: token.toUpperCase() }
    : /^[0-9a-fA-F]{24}$/.test(token)
      ? { _id: token }
      : null;

  if (!query) {
    return res.status(404).send("Expo admit card not found.");
  }

  const reg = await ExpoRegistration.findOne({
    ...query,
    status: "CONFIRMED",
    paymentStatus: "SUCCESS",
  });

  if (!reg) {
    return res
      .status(404)
      .send("Admit card not found or payment has not been completed.");
  }

  if (!reg.admitToken) {
    reg.admitToken = randomToken();
    await reg.save();
  }

  await expoAdmitPdf(res, reg);
});

/**
 * 2c. Serve Confirmed Expo Participant Passport Photo
 */
r.get("/photo/:token", async (req, res) => {
  const token = String(req.params.token || "").trim();
  const query = token.toUpperCase().startsWith("EXPO27-")
    ? { registrationNumber: token.toUpperCase() }
    : /^[0-9a-fA-F]{24}$/.test(token)
      ? { _id: token }
      : null;

  if (!query) return res.status(404).send("Not found.");

  const reg = await ExpoRegistration.findOne({
    ...query,
    status: "CONFIRMED",
    paymentStatus: "SUCCESS",
  });
  if (!reg?.photo?.publicId) {
    return res.status(404).send("Photo not available.");
  }
  const buffer = await studentPhoto(reg);
  if (!buffer) return res.status(404).send("Photo not available.");
  res
    .set("Cache-Control", "private, no-store")
    .set("Content-Type", reg.photo.contentType)
    .send(buffer);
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
