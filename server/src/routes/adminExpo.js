import express from "express";
import { ExpoRegistration, Counter, Audit } from "../models/index.js";
import { adminRoles } from "../middleware/auth.js";
import { confirmExpoRegistration } from "./expo.js";
import { expoAdmitPdf } from "../services/expoAdmitPdf.js";
import { sendExpoAdmitCardWhatsApp } from "../services/apitxt/index.js";
import { safeCsv } from "../utils/validation.js";

const router = express.Router();
const writable = adminRoles("SUPER_ADMIN", "ADMIN");
const verifier = adminRoles("SUPER_ADMIN", "ADMIN", "PAYMENT_VERIFIER");

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildExpoFilter(query = {}) {
  const q = {};
  if (query.status && ["DRAFT", "CONFIRMED", "CANCELLED"].includes(query.status)) {
    q.status = query.status;
  }
  if (
    query.paymentStatus &&
    ["PENDING", "SUCCESS", "FAILED"].includes(query.paymentStatus)
  ) {
    q.paymentStatus = query.paymentStatus;
  }
  if (query.gender && ["MALE", "FEMALE", "OTHER"].includes(query.gender)) {
    q.gender = query.gender;
  }
  if (query.paymentMode === "cash") {
    q.paymentMode = { $in: ["cash", "admin_manual"] };
  } else if (query.paymentMode === "razorpay") {
    q.paymentMode = "razorpay";
  }
  if (query.search && String(query.search).trim()) {
    const rx = new RegExp(escapeRegex(String(query.search).trim()), "i");
    q.$or = [
      { studentName: rx },
      { fatherName: rx },
      { phone: rx },
      { registrationNumber: rx },
      { studentClass: rx },
      { address: rx },
      { razorpayPaymentId: rx },
      { razorpayOrderId: rx },
    ];
  }
  return q;
}

/**
 * 1. List ShreeExpo Participants + Summary Metrics
 * GET /api/admin/expo
 */
router.get("/", async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 15));
  const q = buildExpoFilter(req.query);

  const [
    items,
    total,
    totalCount,
    confirmedCount,
    pendingCount,
    cancelledCount,
    whatsappSentCount,
    revenueAgg,
  ] = await Promise.all([
    ExpoRegistration.find(q)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ExpoRegistration.countDocuments(q),
    ExpoRegistration.countDocuments({}),
    ExpoRegistration.countDocuments({ status: "CONFIRMED" }),
    ExpoRegistration.countDocuments({ status: "DRAFT" }),
    ExpoRegistration.countDocuments({ status: "CANCELLED" }),
    ExpoRegistration.countDocuments({ admitCardWhatsAppStatus: "SENT" }),
    ExpoRegistration.aggregate([
      { $match: { status: "CONFIRMED", paymentStatus: "SUCCESS" } },
      {
        $group: {
          _id: {
            $cond: [
              { $in: ["$paymentMode", ["cash", "admin_manual"]] },
              "cash",
              "online",
            ],
          },
          count: { $sum: 1 },
          revenue: { $sum: { $ifNull: ["$fee", 500] } },
        },
      },
    ]),
  ]);

  let cashCount = 0;
  let cashRevenue = 0;
  let onlineCount = 0;
  let onlineRevenue = 0;
  for (const row of revenueAgg || []) {
    if (row._id === "cash") {
      cashCount = row.count || 0;
      cashRevenue = row.revenue || 0;
    } else {
      onlineCount = row.count || 0;
      onlineRevenue = row.revenue || 0;
    }
  }

  res.json({
    items,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    limit,
    summary: {
      totalCount,
      confirmedCount,
      pendingCount,
      cancelledCount,
      whatsappSentCount,
      cashCount,
      cashRevenue,
      onlineCount,
      onlineRevenue,
      totalRevenue: cashRevenue + onlineRevenue,
    },
  });
});

/**
 * 2. Create Expo Participant Manually (Admin)
 * POST /api/admin/expo
 */
router.post("/", writable, async (req, res) => {
  const {
    studentName,
    studentClass,
    fatherName,
    phone,
    gender = "MALE",
    address,
    status = "CONFIRMED",
    paymentStatus = "SUCCESS",
    paymentMode = "cash",
    fee = 500,
    razorpayPaymentId = "",
  } = req.body || {};

  if (!studentName || String(studentName).trim().length < 2) {
    return res.status(400).json({ error: "Valid student name is required." });
  }
  if (!studentClass || !String(studentClass).trim()) {
    return res.status(400).json({ error: "Class is required." });
  }
  if (!fatherName || String(fatherName).trim().length < 2) {
    return res.status(400).json({ error: "Father / guardian name is required." });
  }

  const rawPhone = String(phone || "").replace(/\D/g, "");
  const cleanPhone = rawPhone.length > 10 ? rawPhone.slice(-10) : rawPhone;
  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return res
      .status(400)
      .json({ error: "Valid 10-digit Indian phone number is required." });
  }

  if (!address || String(address).trim().length < 3) {
    return res.status(400).json({ error: "Residential address is required." });
  }

  const cleanGender = ["MALE", "FEMALE", "OTHER"].includes(
    String(gender).toUpperCase()
  )
    ? String(gender).toUpperCase()
    : "MALE";

  const cleanStatus = ["DRAFT", "CONFIRMED", "CANCELLED"].includes(status)
    ? status
    : "CONFIRMED";
  const cleanPayStatus = ["PENDING", "SUCCESS", "FAILED"].includes(
    paymentStatus
  )
    ? paymentStatus
    : cleanStatus === "CONFIRMED"
      ? "SUCCESS"
      : "PENDING";

  const cleanMode = ["cash", "razorpay", "admin_manual"].includes(
    String(paymentMode || "").toLowerCase()
  )
    ? String(paymentMode).toLowerCase()
    : razorpayPaymentId && String(razorpayPaymentId).startsWith("pay_")
      ? "razorpay"
      : "cash";

  const isConfirmedPaid =
    cleanStatus === "CONFIRMED" && cleanPayStatus === "SUCCESS";
  const receiptRef = razorpayPaymentId
    ? String(razorpayPaymentId).trim()
    : isConfirmedPaid && cleanMode === "cash"
      ? `CASH-${Date.now().toString().slice(-6)}`
      : null;

  let doc = await ExpoRegistration.create({
    studentName: String(studentName).trim().toUpperCase(),
    studentClass: String(studentClass).trim(),
    fatherName: String(fatherName).trim().toUpperCase(),
    phone: cleanPhone,
    gender: cleanGender,
    address: String(address).trim().toUpperCase(),
    fee: Number(fee) >= 0 ? Number(fee) : 500,
    paymentMode: cleanMode,
    paymentStatus: cleanPayStatus,
    razorpayPaymentId: receiptRef,
    status: isConfirmedPaid ? "DRAFT" : cleanStatus,
    confirmedAt: null,
  });

  if (isConfirmedPaid) {
    doc = await confirmExpoRegistration(doc, { paymentId: receiptRef || "" });
  }

  await Audit.create({
    actor: String(req.admin._id),
    action: "EXPO_REGISTRATION_CREATED",
    details: {
      expoRegistrationId: String(doc._id),
      registrationNumber: doc.registrationNumber || "DRAFT",
      studentName: doc.studentName,
      paymentMode: doc.paymentMode,
      paymentStatus: doc.paymentStatus,
    },
  });

  res.status(201).json({
    success: true,
    message: isConfirmedPaid
      ? `Cash entry confirmed! Pass ${doc.registrationNumber} issued & WhatsApp Admit Card sent.`
      : "Walk-in entry saved as Pending Cash. Approve Cash Received when paid.",
    item: doc,
  });
});

/**
 * 3. Export Filtered Participants as CSV
 * GET /api/admin/expo/export.csv
 */
router.get("/export.csv", async (req, res) => {
  const q = buildExpoFilter(req.query);
  const rows = await ExpoRegistration.find(q).sort({ createdAt: -1 }).lean();

  const headers = [
    "Registration No.",
    "Student Name",
    "Class",
    "Gender",
    "Father Name",
    "Phone",
    "Address",
    "Status",
    "Payment Mode",
    "Payment Status",
    "Fee (INR)",
    "Payment / Receipt ID",
    "Order ID",
    "WhatsApp Admit Card",
    "Created At",
  ];

  const lines = [
    headers.map(safeCsv).join(","),
    ...rows.map((r) =>
      [
        r.registrationNumber || "PENDING",
        r.studentName,
        r.studentClass,
        r.gender,
        r.fatherName,
        r.phone,
        r.address,
        r.status,
        r.paymentMode === "razorpay" ? "ONLINE" : "CASH",
        r.paymentStatus,
        r.fee ?? 500,
        r.razorpayPaymentId || "",
        r.razorpayOrderId || "",
        r.admitCardWhatsAppStatus || "PENDING",
        r.createdAt ? new Date(r.createdAt).toISOString() : "",
      ]
        .map(safeCsv)
        .join(",")
    ),
  ];

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="shree-expo-2027-participants.csv"'
  );
  res.send("\uFEFF" + lines.join("\n"));
});

/**
 * 4. Update / Edit Participant Info or Status
 * PATCH /api/admin/expo/:id
 */
router.patch("/:id", writable, async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }

  const wasConfirmedPaid =
    doc.status === "CONFIRMED" && doc.paymentStatus === "SUCCESS";

  const {
    studentName,
    studentClass,
    fatherName,
    phone,
    gender,
    address,
    status,
    paymentStatus,
    paymentMode,
    fee,
    razorpayPaymentId,
  } = req.body || {};

  if (studentName !== undefined) {
    if (String(studentName).trim().length < 2) {
      return res.status(400).json({ error: "Valid student name is required." });
    }
    doc.studentName = String(studentName).trim().toUpperCase();
  }

  if (studentClass !== undefined) {
    if (!String(studentClass).trim()) {
      return res.status(400).json({ error: "Class is required." });
    }
    doc.studentClass = String(studentClass).trim();
  }

  if (fatherName !== undefined) {
    if (String(fatherName).trim().length < 2) {
      return res.status(400).json({ error: "Valid father name is required." });
    }
    doc.fatherName = String(fatherName).trim().toUpperCase();
  }

  if (phone !== undefined) {
    const raw = String(phone).replace(/\D/g, "");
    const cleanPhone = raw.length > 10 ? raw.slice(-10) : raw;
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return res
        .status(400)
        .json({ error: "Enter a valid 10-digit mobile number." });
    }
    doc.phone = cleanPhone;
  }

  if (gender !== undefined) {
    const g = String(gender).toUpperCase().trim();
    if (!["MALE", "FEMALE", "OTHER"].includes(g)) {
      return res.status(400).json({ error: "Invalid gender value." });
    }
    doc.gender = g;
  }

  if (address !== undefined) {
    if (String(address).trim().length < 3) {
      return res.status(400).json({ error: "Valid address is required." });
    }
    doc.address = String(address).trim().toUpperCase();
  }

  if (fee !== undefined && !Number.isNaN(Number(fee)) && Number(fee) >= 0) {
    doc.fee = Number(fee);
  }

  if (razorpayPaymentId !== undefined) {
    doc.razorpayPaymentId = String(razorpayPaymentId || "").trim() || null;
  }

  if (paymentMode !== undefined) {
    const cleanMode = String(paymentMode).toLowerCase().trim();
    if (["cash", "razorpay", "admin_manual"].includes(cleanMode)) {
      doc.paymentMode = cleanMode;
    }
  }

  if (paymentStatus !== undefined) {
    if (!["PENDING", "SUCCESS", "FAILED"].includes(paymentStatus)) {
      return res.status(400).json({ error: "Invalid payment status." });
    }
    doc.paymentStatus = paymentStatus;
  }

  if (status !== undefined) {
    if (!["DRAFT", "CONFIRMED", "CANCELLED"].includes(status)) {
      return res.status(400).json({ error: "Invalid registration status." });
    }
    doc.status = status;
  }

  // Clear cached PDF URL so regenerated admit card reflects latest edited info
  doc.admitCardPdfUrl = "";

  if (!wasConfirmedPaid && doc.status === "CONFIRMED" && doc.paymentStatus === "SUCCESS") {
    if (doc.paymentMode === "cash" && !doc.razorpayPaymentId) {
      doc.razorpayPaymentId = `CASH-${Date.now().toString().slice(-6)}`;
    }
    await confirmExpoRegistration(doc, {
      paymentId: doc.razorpayPaymentId || "",
    });
  } else {
    // Assign registration number if marked CONFIRMED and missing one
    if (doc.status === "CONFIRMED" && !doc.registrationNumber) {
      const seq = await Counter.findOneAndUpdate(
        { _id: "EXPO27" },
        { $inc: { seq: 1 } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      doc.registrationNumber = `EXPO27-${seq.seq + 1000}`;
      if (!doc.confirmedAt) doc.confirmedAt = new Date();
    }
    await doc.save();
  }

  await Audit.create({
    actor: String(req.admin._id),
    action: "EXPO_REGISTRATION_UPDATED",
    details: {
      expoRegistrationId: String(doc._id),
      registrationNumber: doc.registrationNumber || "DRAFT",
      studentName: doc.studentName,
      status: doc.status,
      paymentMode: doc.paymentMode,
      paymentStatus: doc.paymentStatus,
    },
  });

  res.json({
    success: true,
    message: "Expo participant updated successfully.",
    item: doc,
  });
});

/**
 * 4b. Approve Cash Payment -> Confirm Pass & Send WhatsApp Admit Card
 * POST /api/admin/expo/:id/approve-cash
 */
router.post("/:id/approve-cash", verifier, async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }
  if (doc.status === "CANCELLED") {
    return res.status(400).json({
      error: "Cancelled registrations cannot be approved. Change status from Cancelled first.",
    });
  }
  if (doc.status === "CONFIRMED" && doc.paymentStatus === "SUCCESS") {
    return res.json({
      success: true,
      message: "Participant payment is already confirmed.",
      item: doc,
    });
  }

  const { fee, receiptNo } = req.body || {};
  if (fee !== undefined && !Number.isNaN(Number(fee)) && Number(fee) >= 0) {
    doc.fee = Number(fee);
  }

  const finalReceipt =
    String(receiptNo || "").trim() ||
    doc.razorpayPaymentId ||
    `CASH-${Date.now().toString().slice(-6)}`;

  doc.paymentMode = "cash";
  doc.razorpayPaymentId = finalReceipt;
  doc.admitCardPdfUrl = "";

  const confirmed = await confirmExpoRegistration(doc, {
    paymentId: finalReceipt,
  });

  await Audit.create({
    actor: String(req.admin._id),
    action: "EXPO_CASH_PAYMENT_APPROVED",
    details: {
      expoRegistrationId: String(confirmed._id),
      registrationNumber: confirmed.registrationNumber,
      studentName: confirmed.studentName,
      fee: confirmed.fee,
      receiptNo: finalReceipt,
    },
  });

  res.json({
    success: true,
    message: `Cash payment received! Pass ${confirmed.registrationNumber} issued & WhatsApp Admit Card queued.`,
    item: confirmed,
  });
});

/**
 * 5. Delete Participant Record
 * DELETE /api/admin/expo/:id
 */
router.delete("/:id", writable, async (req, res) => {
  const doc = await ExpoRegistration.findByIdAndDelete(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }

  await Audit.create({
    actor: String(req.admin._id),
    action: "EXPO_REGISTRATION_DELETED",
    details: {
      expoRegistrationId: String(doc._id),
      registrationNumber: doc.registrationNumber || "DRAFT",
      studentName: doc.studentName,
      phone: doc.phone,
    },
  });

  res.json({
    success: true,
    message: "Expo participant deleted successfully.",
  });
});

/**
 * 6. Download / Preview Official Expo Admit Card PDF (Admin)
 * GET /api/admin/expo/:id/admit-card
 */
router.get("/:id/admit-card", async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }
  if (doc.status !== "CONFIRMED") {
    return res
      .status(400)
      .json({ error: "Admit card can only be generated for confirmed participants." });
  }
  await expoAdmitPdf(res, doc);
});

/**
 * 7. Send / Resend Official Expo Admit Card on WhatsApp
 * POST /api/admin/expo/:id/send-admit-card
 */
router.post("/:id/send-admit-card", verifier, async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }
  if (doc.status !== "CONFIRMED" || doc.paymentStatus !== "SUCCESS") {
    return res.status(400).json({
      error: "Payment must be completed and registration confirmed before sending Admit Card.",
    });
  }

  const result = await sendExpoAdmitCardWhatsApp(doc);
  if (result.success) {
    doc.admitCardWhatsAppStatus = "SENT";
    doc.admitCardSentAt = new Date();
    doc.admitCardError = "";
    await doc.save();

    await Audit.create({
      actor: String(req.admin._id),
      action: "EXPO_ADMIT_CARD_SENT",
      details: {
        expoRegistrationId: String(doc._id),
        registrationNumber: doc.registrationNumber,
        phone: doc.phone,
        requestId: result.requestId,
      },
    });

    return res.json({
      success: true,
      message: `Admit card sent to +91 ${doc.phone} on WhatsApp.`,
      item: doc,
    });
  } else {
    doc.admitCardWhatsAppStatus = "FAILED";
    doc.admitCardError = result.error || "WhatsApp dispatch failed";
    await doc.save();
    return res.status(502).json({
      error: result.error || "Failed to dispatch WhatsApp Admit Card.",
    });
  }
});

export default router;
