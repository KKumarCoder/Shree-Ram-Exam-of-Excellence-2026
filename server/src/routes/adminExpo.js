import express from "express";
import { ExpoRegistration, Counter, Audit } from "../models/index.js";
import { adminRoles, randomToken } from "../middleware/auth.js";
import { confirmExpoRegistration } from "./expo.js";
import { expoAdmitPdf } from "../services/expoAdmitPdf.js";
import { sendExpoAdmitCardWhatsApp } from "../services/apitxt/index.js";
import { safeCsv } from "../utils/validation.js";
import { pdfReport } from "../services/adminExport.js";
import { memoryUpload, validateUpload } from "../utils/uploads.js";
import {
  uploadMedia,
  downloadMedia,
  deleteMedia,
  studentPhoto,
} from "../services/media.js";

const router = express.Router();
const writable = adminRoles("SUPER_ADMIN", "ADMIN");
const verifier = adminRoles("SUPER_ADMIN", "ADMIN", "PAYMENT_VERIFIER");
const expoAdminPhotoUpload = memoryUpload("photo", 5, [
  "image/jpeg",
  "image/png",
]);
const expoProjectImageUpload = memoryUpload("image", 5, [
  "image/jpeg",
  "image/png",
]);

function normalizeProjectLinks(rawLinks) {
  if (!Array.isArray(rawLinks)) return [];
  const cleaned = [];
  for (const entry of rawLinks) {
    if (!entry) continue;
    const rawUrl = String(entry.url || "").trim();
    if (!rawUrl) continue;
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw Object.assign(
        new Error(`Invalid project link URL: ${rawUrl}`),
        { status: 400 }
      );
    }
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw Object.assign(
        new Error("Project links must start with http:// or https://"),
        { status: 400 }
      );
    }
    cleaned.push({
      label: String(entry.label || "").trim().slice(0, 80),
      url: parsed.toString().slice(0, 500),
    });
    if (cleaned.length >= 10) break;
  }
  return cleaned;
}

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
  if (query.attendance === "PRESENT") {
    q.checkInAt = { $ne: null };
  } else if (query.attendance === "NOT_CHECKED_IN") {
    q.checkInAt = null;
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
      { projectTitle: rx },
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
    checkedInCount,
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
    ExpoRegistration.countDocuments({
      status: "CONFIRMED",
      checkInAt: { $ne: null },
    }),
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
      checkedInCount,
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
    "Photo Uploaded",
    "Project Title",
    "Project Links",
    "Check-In (IST)",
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
        r.photo?.publicId ? "YES" : "NO",
        r.projectTitle || "",
        Array.isArray(r.projectLinks)
          ? r.projectLinks.map((l) => l.url).filter(Boolean).join(" | ")
          : "",
        r.checkInAt
          ? new Date(r.checkInAt).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            })
          : "",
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
 * 3b. Export Filtered Participants as PDF
 * GET /api/admin/expo/export.pdf
 */
router.get("/export.pdf", async (req, res) => {
  const q = buildExpoFilter(req.query);
  const rows = await ExpoRegistration.find(q).sort({ createdAt: -1 }).lean();

  const columns = [
    "Reg No.",
    "Student Name",
    "Class",
    "Father Name",
    "Phone",
    "Project Title",
    "Status",
    "Payment",
    "Check-In",
  ];

  const dataRows = rows.map((r) => [
    r.registrationNumber || "PENDING",
    r.studentName || "",
    r.studentClass || "",
    r.fatherName || "",
    r.phone || "",
    r.projectTitle || "—",
    r.status || "",
    `${r.paymentMode === "razorpay" ? "ONLINE" : "CASH"} / ${r.paymentStatus || "PENDING"} (Rs.${r.fee ?? 500})`,
    r.checkInAt
      ? new Date(r.checkInAt).toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Kolkata",
        })
      : "—",
  ]);

  const summary = [
    `Total: ${rows.length}`,
    req.query.status ? `Status: ${req.query.status}` : "All Statuses",
    req.query.paymentStatus ? `Payment: ${req.query.paymentStatus}` : "",
    req.query.paymentMode ? `Mode: ${req.query.paymentMode}` : "",
    req.query.attendance ? `Attendance: ${req.query.attendance}` : "",
    req.query.search ? `Search: ${String(req.query.search).slice(0, 60)}` : "",
  ]
    .filter(Boolean)
    .join(" | ");

  const pdfBuffer = await pdfReport(
    columns,
    dataRows,
    "Shree Expo 2027 - Participant Roster",
    summary,
    [1.15, 1.5, 0.85, 1.35, 1.05, 2.1, 1.0, 1.55, 0.95]
  );

  res
    .set("Cache-Control", "private, no-store")
    .attachment("shree-expo-2027-participants.pdf")
    .type("application/pdf")
    .send(pdfBuffer);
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
 * 5b. Upload / Replace Student Passport Photo (Admin)
 * POST /api/admin/expo/:id/photo
 */
router.post("/:id/photo", writable, expoAdminPhotoUpload, async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }
  const metadata = await validateUpload(req.file, "photos");
  const photo = await uploadMedia(req.file.buffer, metadata);
  const prior = doc.photo;

  doc.photo = photo;
  doc.admitCardPdfUrl = "";
  await doc.save();
  await deleteMedia(prior);

  await Audit.create({
    actor: String(req.admin._id),
    action: "EXPO_PHOTO_UPDATED",
    details: {
      expoRegistrationId: String(doc._id),
      registrationNumber: doc.registrationNumber || "DRAFT",
      studentName: doc.studentName,
    },
  });

  res.json({
    success: true,
    message: "Participant photo updated successfully.",
    item: doc,
  });
});

/**
 * 5d. Update Student Project Info (Title, Description, Links)
 * PATCH /api/admin/expo/:id/project
 */
router.patch("/:id/project", writable, async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }

  const { projectTitle, projectDescription, projectLinks } = req.body || {};

  if (projectTitle !== undefined) {
    doc.projectTitle = String(projectTitle || "").trim().slice(0, 160);
  }
  if (projectDescription !== undefined) {
    doc.projectDescription = String(projectDescription || "").trim().slice(0, 2000);
  }
  if (projectLinks !== undefined) {
    doc.projectLinks = normalizeProjectLinks(projectLinks);
  }

  await doc.save();

  await Audit.create({
    actor: String(req.admin._id),
    action: "EXPO_PROJECT_UPDATED",
    details: {
      expoRegistrationId: String(doc._id),
      registrationNumber: doc.registrationNumber || "DRAFT",
      projectTitle: doc.projectTitle,
      linkCount: doc.projectLinks.length,
    },
  });

  res.json({
    success: true,
    message: "Project info saved successfully.",
    item: doc,
  });
});

/**
 * 5e. Upload Relevant Project Image (max 10 per participant)
 * POST /api/admin/expo/:id/project/images
 */
router.post(
  "/:id/project/images",
  writable,
  expoProjectImageUpload,
  async (req, res) => {
    const doc = await ExpoRegistration.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: "Expo participant record not found." });
    }
    if ((doc.projectImages || []).length >= 10) {
      return res.status(400).json({
        error: "Maximum 10 project images allowed per participant.",
      });
    }

    const metadata = await validateUpload(req.file, "photos");
    const uploaded = await uploadMedia(req.file.buffer, metadata);
    const caption = String(req.body?.caption || "").trim().slice(0, 120);

    doc.projectImages.push({
      publicId: uploaded.publicId,
      provider: uploaded.provider || "cloudinary",
      format: uploaded.format || metadata.format || "jpg",
      contentType: uploaded.contentType || metadata.contentType || "image/jpeg",
      caption,
      uploadedAt: new Date(),
    });

    await doc.save();
    const addedImage = doc.projectImages[doc.projectImages.length - 1];

    await Audit.create({
      actor: String(req.admin._id),
      action: "EXPO_PROJECT_IMAGE_ADDED",
      details: {
        expoRegistrationId: String(doc._id),
        registrationNumber: doc.registrationNumber || "DRAFT",
        imageId: String(addedImage._id),
      },
    });

    res.status(201).json({
      success: true,
      message: "Project image uploaded successfully.",
      item: doc,
      image: addedImage,
    });
  }
);

/**
 * 5f. Fetch Project Image (Admin Preview)
 * GET /api/admin/expo/:id/project/images/:imageId
 */
router.get("/:id/project/images/:imageId", async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }
  const imgDoc = doc.projectImages?.id(req.params.imageId);
  if (!imgDoc?.publicId) {
    return res.status(404).json({ error: "Project image not found." });
  }
  const buffer = await downloadMedia(imgDoc);
  res
    .set("Cache-Control", "private, no-store")
    .set("Content-Type", imgDoc.contentType || "image/jpeg")
    .send(buffer);
});

/**
 * 5g. Delete Project Image
 * DELETE /api/admin/expo/:id/project/images/:imageId
 */
router.delete("/:id/project/images/:imageId", writable, async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: "Expo participant record not found." });
  }
  const imgDoc = doc.projectImages?.id(req.params.imageId);
  if (!imgDoc) {
    return res.status(404).json({ error: "Project image not found." });
  }
  const removedMeta = imgDoc.toObject();
  doc.projectImages.pull({ _id: req.params.imageId });
  await doc.save();
  await deleteMedia(removedMeta);

  await Audit.create({
    actor: String(req.admin._id),
    action: "EXPO_PROJECT_IMAGE_DELETED",
    details: {
      expoRegistrationId: String(doc._id),
      registrationNumber: doc.registrationNumber || "DRAFT",
      imageId: String(req.params.imageId),
    },
  });

  res.json({
    success: true,
    message: "Project image removed.",
    item: doc,
  });
});

/**
 * 5c. Fetch Student Passport Photo (Admin Preview)
 * GET /api/admin/expo/:id/photo
 */
router.get("/:id/photo", async (req, res) => {
  const doc = await ExpoRegistration.findById(req.params.id);
  if (!doc?.photo?.publicId) {
    return res.status(404).json({ error: "Participant photo is unavailable." });
  }
  const buffer = await studentPhoto(doc);
  if (!buffer) {
    return res.status(404).json({ error: "Participant photo is unavailable." });
  }
  res
    .set("Cache-Control", "private, no-store")
    .set("Content-Type", doc.photo.contentType)
    .send(buffer);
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
  if (!doc.admitToken) {
    doc.admitToken = randomToken();
    await doc.save();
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
