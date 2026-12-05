import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Mail,
  Bell,
  Loader2,
  Pencil,
  Save,
  Camera,
  Upload,
  Users,
} from "lucide-react";
import { api } from "./api.js";
import { notify } from "./notifications.js";
import { supportedClasses } from "./portalData.js";
import { CameraPhotoModal, normalizePhotoFile } from "./CameraPhotoModal.jsx";

const labels = {
  UNDER_REVIEW: "Payment under review",
  PAID: "Approved",
  REJECTED: "Rejected",
  DRAFT: "Draft (Pending)",
  AWAITING_PAYMENT: "Awaiting payment",
  PAYMENT_SUBMITTED: "Payment submitted",
  PAYMENT_UNDER_VERIFICATION: "Payment review",
  CONFIRMING: "Confirming",
  CONFIRMED: "Approved (Confirmed)",
  APPROVED: "Approved (Confirmed)",
  OTP_VERIFIED: "Mobile verified (Payment pending)",
  PAYMENT_PENDING: "Payment pending",
  PAYMENT_REJECTED: "Payment rejected",
  CANCELLED: "Cancelled / Superseded",
};

const dateLabel = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "—";

function Badge({ status }) {
  return (
    <span className={`review-badge state-${status?.toLowerCase()}`}>
      {labels[status] || status}
    </span>
  );
}

export function StudentDetailModal({
  selectedStudentDetail,
  onClose,
  canPay,
  onRefresh,
}) {
  const [reminding, setReminding] = useState(false);
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoRevision, setPhotoRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [newPhotoFile, setNewPhotoFile] = useState(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const nativeCamRef = useRef(null);

  const studentId = selectedStudentDetail?.student?._id;

  useEffect(() => {
    setEditing(false);
    setNewPhotoFile(null);
    setNewPhotoPreview("");
    if (!studentId) {
      setPhotoUrl("");
      return;
    }
    let active = true;
    let url = "";
    api
      .get(`/admin/registrations/${studentId}/photo`, { responseType: "blob" })
      .then(({ data: blob }) => {
        url = URL.createObjectURL(blob);
        if (active) setPhotoUrl(url);
        else URL.revokeObjectURL(url);
      })
      .catch(() => {
        if (active) setPhotoUrl("");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [studentId, photoRevision]);

  if (!selectedStudentDetail) return null;

  const { student, payment, auditLog, reminderLogs, siblings } = selectedStudentDetail;

  const handleSelectedPhoto = async (rawFile) => {
    if (!rawFile) return;
    try {
      const processed = await normalizePhotoFile(rawFile);
      if (
        !processed ||
        !["image/jpeg", "image/png"].includes(processed.type) ||
        processed.size > 5 * 1024 * 1024
      ) {
        notify.error("Please select a JPG or PNG photo under 5 MB.");
        return;
      }
      setNewPhotoFile(processed);
      setNewPhotoPreview(URL.createObjectURL(processed));
    } catch (err) {
      notify.error(err?.message || "Could not process selected photo.");
    }
  };

  const openEditMode = () => {
    setEditForm({
      studentName: student.studentName || "",
      studentClass: String(student.studentClass || "5"),
      course: student.course || "",
      gender: student.gender || "MALE",
      dob: student.dob || "",
      currentSchool: student.currentSchool || "",
      guardianName: student.guardianName || "",
      guardianPhone: student.guardianPhone || "",
      email: student.email || "",
      address: student.address || "",
      city: student.city || "",
      district: student.district || "",
      state: student.state || "HARYANA",
      pincode: student.pincode || "",
      registrationNumber: student.registrationNumber || "",
      status: student.status || "DRAFT",
    });
    setNewPhotoFile(null);
    setNewPhotoPreview("");
    setEditing(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/admin/registrations/${student._id}`, editForm);
      if (newPhotoFile) {
        const fd = new FormData();
        fd.append("photo", newPhotoFile);
        await api.post(`/admin/registrations/${student._id}/photo`, fd, {
          timeout: 45000,
        });
        setPhotoRevision((v) => v + 1);
      }
      notify.success(
        newPhotoFile
          ? "Student profile & photo updated!"
          : "Student profile updated!"
      );
      setEditing(false);
      setNewPhotoFile(null);
      setNewPhotoPreview("");
      if (onRefresh) onRefresh(student._id);
    } catch (err) {
      notify.error(
        err.response?.data?.error || err.message || "Failed to update student."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSendReminder = async () => {
    if (reminding) return;
    if (
      !window.confirm(
        `Send WhatsApp registration reminder to the guardian of ${student.studentName}?`
      )
    )
      return;

    setReminding(true);
    try {
      const { data } = await api.post(`/admin/registrations/${student._id}/remind`);
      notify.success("WhatsApp reminder sent");
      if (onRefresh) onRefresh(student._id);
    } catch (err) {
      notify.error("WhatsApp reminder failed");
    } finally {
      setReminding(false);
    }
  };

  return (
    <div className="admin-modal-backdrop" onClick={onClose}>
      <div
        className="admin-modal-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="admin-modal-head">
          <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
            <div
              style={{
                width: "52px",
                height: "60px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                overflow: "hidden",
                background: "#f1f5f9",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {newPhotoPreview || photoUrl ? (
                <img
                  src={newPhotoPreview || photoUrl}
                  alt={`${student.studentName} photo`}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <Users size={22} color="#64748b" />
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <h3>{student.studentName}</h3>
              <small>
                Class {student.studentClass}
                {student.studentClass === "11" && student.course
                  ? ` (${student.course})`
                  : ""}{" "}
                · Ref: {student.applicationRef}
                {student.registrationNumber ? ` · Reg: ${student.registrationNumber}` : ""}
              </small>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {canPay && !editing && (
              <button
                type="button"
                className="btn light"
                style={{ minHeight: "34px", padding: "5px 12px", fontSize: "12.5px" }}
                onClick={openEditMode}
              >
                <Pencil size={14} /> Edit Profile / Photo
              </button>
            )}
            <button
              type="button"
              className="admin-modal-close"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="admin-modal-body">
          {editing ? (
            <form onSubmit={handleSaveProfile} className="crud-modal-form" style={{ marginBottom: "18px" }}>
              <div className="crud-form-grid">
                <div
                  className="crud-form-field full-col"
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "10px 12px",
                  }}
                >
                  <span>Change Student Profile Photo (Admit Card &amp; Check-In)</span>
                  <div className="shree-photo-row" style={{ marginTop: "6px" }}>
                    <label
                      className="shree-photo-card"
                      htmlFor="detail-modal-student-photo"
                    >
                      <input
                        id="detail-modal-student-photo"
                        type="file"
                        accept="image/jpeg,image/png,image/*"
                        style={{ display: "none" }}
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          e.target.value = "";
                          if (f) handleSelectedPhoto(f);
                        }}
                      />
                      <div className="shree-photo-badge">
                        <Upload size={14} />
                      </div>
                      <div className="shree-photo-meta">
                        <span className="shree-photo-title">
                          {newPhotoFile
                            ? newPhotoFile.name
                            : photoUrl
                              ? "Change existing photo"
                              : "Upload student photo"}
                        </span>
                        <span className="shree-photo-hint">JPG / PNG · Camera or Browse</span>
                      </div>
                      <span className="shree-photo-btn">Browse</span>
                    </label>
                    <button
                      type="button"
                      className="shree-photo-camera-btn"
                      onClick={() => setCameraOpen(true)}
                    >
                      <Camera size={17} />
                      <span>Camera</span>
                    </button>
                    <input
                      ref={nativeCamRef}
                      type="file"
                      accept="image/*"
                      capture="user"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = "";
                        if (f) handleSelectedPhoto(f);
                      }}
                    />
                  </div>
                </div>

                <label className="crud-form-field">
                  <span>Student Name *</span>
                  <input
                    type="text"
                    required
                    value={editForm.studentName || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, studentName: e.target.value.toUpperCase() }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Class *</span>
                  <select
                    value={editForm.studentClass || "5"}
                    onChange={(e) => {
                      const cls = e.target.value;
                      setEditForm((p) => ({
                        ...p,
                        studentClass: cls,
                        course: cls === "11" ? p.course : "",
                      }));
                    }}
                  >
                    {supportedClasses.map((c) => (
                      <option key={c} value={c}>
                        Class {c}
                      </option>
                    ))}
                  </select>
                </label>

                {editForm.studentClass === "11" && (
                  <label className="crud-form-field">
                    <span>Stream / Course</span>
                    <select
                      value={editForm.course || ""}
                      onChange={(e) => setEditForm((p) => ({ ...p, course: e.target.value }))}
                    >
                      <option value="">-- Select Stream --</option>
                      <option value="PCM">PCM (Non-Medical)</option>
                      <option value="PCB">PCB (Medical)</option>
                      <option value="ARTS">ARTS</option>
                      <option value="COMMERCE">COMMERCE</option>
                    </select>
                  </label>
                )}

                <label className="crud-form-field">
                  <span>Gender</span>
                  <select
                    value={editForm.gender || "MALE"}
                    onChange={(e) => setEditForm((p) => ({ ...p, gender: e.target.value }))}
                  >
                    <option value="MALE">MALE</option>
                    <option value="FEMALE">FEMALE</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                </label>

                <label className="crud-form-field">
                  <span>Date of Birth</span>
                  <input
                    type="date"
                    value={editForm.dob || ""}
                    onChange={(e) => setEditForm((p) => ({ ...p, dob: e.target.value }))}
                  />
                </label>

                <label className="crud-form-field">
                  <span>Current School</span>
                  <input
                    type="text"
                    value={editForm.currentSchool || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, currentSchool: e.target.value.toUpperCase() }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Guardian Name *</span>
                  <input
                    type="text"
                    required
                    value={editForm.guardianName || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, guardianName: e.target.value.toUpperCase() }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Guardian Mobile (10 digits) *</span>
                  <input
                    type="tel"
                    required
                    pattern="^[6-9]\d{9}$"
                    value={editForm.guardianPhone || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        guardianPhone: e.target.value.replace(/\D/g, "").slice(0, 10),
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Email (Optional)</span>
                  <input
                    type="email"
                    value={editForm.email || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, email: e.target.value.toLowerCase().trim() }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Registration / Roll No.</span>
                  <input
                    type="text"
                    value={editForm.registrationNumber || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        registrationNumber: e.target.value.toUpperCase(),
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>City</span>
                  <input
                    type="text"
                    value={editForm.city || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, city: e.target.value.toUpperCase() }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>District</span>
                  <input
                    type="text"
                    value={editForm.district || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, district: e.target.value.toUpperCase() }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>State</span>
                  <input
                    type="text"
                    value={editForm.state || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, state: e.target.value.toUpperCase() }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Pincode</span>
                  <input
                    type="text"
                    value={editForm.pincode || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        pincode: e.target.value.replace(/\D/g, "").slice(0, 6),
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field full-col">
                  <span>Address</span>
                  <input
                    type="text"
                    value={editForm.address || ""}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, address: e.target.value.toUpperCase() }))
                    }
                  />
                </label>
              </div>

              <div className="crud-modal-actions">
                <button
                  type="button"
                  className="btn light"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn primary" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 size={15} className="admin-spin" /> Saving…
                    </>
                  ) : (
                    <>
                      <Save size={15} /> Save Profile &amp; Photo
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="detail-cards-grid">
            <div className="detail-card">
              <span className="card-label">Guardian Information</span>
              <div className="card-item">
                <span>Name</span>
                <strong>{student.guardianName}</strong>
              </div>
              <div className="card-item">
                <span>Mobile</span>
                <strong>{student.guardianPhone}</strong>
              </div>
              <div className="card-item">
                <span>Email</span>
                <strong>{student.email || "—"}</strong>
              </div>
            </div>

            <div className="detail-card">
              <span className="card-label">Student Information</span>
              <div className="card-item">
                <span>Date of Birth</span>
                <strong>{student.dob}</strong>
              </div>
              <div className="card-item">
                <span>Gender</span>
                <strong>{student.gender || "MALE"}</strong>
              </div>
              <div className="card-item">
                <span>Current School</span>
                <strong>{student.currentSchool}</strong>
              </div>
              {student.studentClass === "11" && (
                <div className="card-item">
                  <span>Stream / Course</span>
                  <strong style={{ color: "#0284C7", fontWeight: 800 }}>
                    {student.course || "Not Selected"}
                  </strong>
                </div>
              )}
              <div className="card-item">
                <span>Location</span>
                <strong>
                  {student.city}, {student.district}, {student.state} - {student.pincode}
                </strong>
              </div>
            </div>
          </div>
          )}

          <div className="detail-card full-width">
            <span className="card-label">Application Status Breakdown</span>
            <div className="status-chips-row">
              <div className="status-chip">
                <span>Overall</span>
                <Badge status={student.status} />
              </div>
              <div className="status-chip">
                <span>Contact Verification</span>
                <strong className="chip-value">
                  {student.verificationStatus || (student.verifiedAt ? "verified" : "pending")}
                </strong>
              </div>
              <div className="status-chip">
                <span>Application Stage</span>
                <strong className="chip-value">
                  {student.applicationStatus || "draft"}
                </strong>
              </div>
              <div className="status-chip">
                <span>Payment Stage</span>
                <strong className="chip-value">
                  {student.paymentStatus || "not_submitted"}
                </strong>
              </div>
            </div>
          </div>

          {payment && (
            <div className="detail-card full-width">
              <span className="card-label">Payment Information</span>
              <div className="payment-info-row">
                <div>
                  <span>Mode</span>
                  <strong>
                    {payment.mode === "razorpay"
                      ? "Online (Razorpay)"
                      : "Manual (UPI / Bank)"}
                  </strong>
                </div>
                <div>
                  <span>Amount</span>
                  <strong>₹{payment.amount}</strong>
                </div>
                <div>
                  <span>UTR / Payment ID</span>
                  <strong className="utr-badge">
                    {payment.utr || payment.providerPaymentId || "—"}
                  </strong>
                </div>
                <div>
                  <span>Payment Status</span>
                  <strong className="status-text">{payment.status}</strong>
                </div>
              </div>
              {payment.reviewNote && (
                <p className="payment-note">Review Note: {payment.reviewNote}</p>
              )}
            </div>
          )}

          {siblings?.length > 0 && (
            <div className="detail-card full-width">
              <span className="card-label">
                Other Students Under Same Guardian Mobile ({siblings.length})
              </span>
              <div className="siblings-chips">
                {siblings.map((sib) => (
                  <div key={sib.id} className="sibling-badge">
                    <strong>{sib.studentName}</strong> (Class {sib.studentClass}
                    {sib.studentClass === "11" && sib.course
                      ? ` - ${sib.course}`
                      : ""}) ·{" "}
                    {sib.applicationRef} · <Badge status={sib.status} />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="detail-card full-width">
            <span className="card-label">Status & Audit History</span>
            <div className="history-timeline">
              {student.statusHistory?.length ? (
                student.statusHistory.map((h, i) => (
                  <div key={i} className="history-step">
                    <small>{dateLabel(h.changedAt)}</small>
                    <span>
                      <strong>{h.from}</strong> → <strong>{h.to}</strong>
                    </span>
                    {h.reason && <p>{h.reason}</p>}
                    <small>Actor: {h.actor}</small>
                  </div>
                ))
              ) : (
                <p className="no-history-text">
                  Created on {dateLabel(student.createdAt)}. No status changes recorded.
                </p>
              )}
            </div>
          </div>

          <div className="detail-card full-width">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "10px",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <span className="card-label" style={{ margin: 0 }}>
                Reminder Delivery History ({reminderLogs?.length || 0})
              </span>
              {canPay &&
                ["DRAFT", "OTP_VERIFIED", "PAYMENT_PENDING"].includes(student.status) &&
                student.applicationStatus !== "approved" && (
                  <button
                    type="button"
                    className="btn primary small remind-btn"
                    disabled={reminding}
                    onClick={handleSendReminder}
                  >
                    {reminding ? (
                      <Loader2 size={13} className="admin-spin" />
                    ) : (
                      <Bell size={13} />
                    )}
                    Send WhatsApp Reminder Now
                  </button>
                )}
            </div>
            {reminderLogs?.length ? (
              <div className="reminder-logs-table" style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    fontSize: "13px",
                    borderCollapse: "collapse",
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        background: "#f8fafc",
                        textAlign: "left",
                        borderBottom: "1px solid #e2e8f0",
                      }}
                    >
                      <th style={{ padding: "8px 10px" }}>Attempt</th>
                      <th style={{ padding: "8px 10px" }}>Trigger</th>
                      <th style={{ padding: "8px 10px" }}>Status</th>
                      <th style={{ padding: "8px 10px" }}>Recipient</th>
                      <th style={{ padding: "8px 10px" }}>Sent At</th>
                      <th style={{ padding: "8px 10px" }}>Message ID / Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reminderLogs.map((log, i) => (
                      <tr key={log._id || i} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "8px 10px", fontWeight: "600" }}>
                          #{log.attemptNumber}
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          {log.triggerType} ({log.triggeredBy})
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              fontSize: "11px",
                              fontWeight: "700",
                              background:
                                log.status === "SENT"
                                  ? "#dcfce7"
                                  : log.status === "FAILED"
                                  ? "#fee2e2"
                                  : "#fef3c7",
                              color:
                                log.status === "SENT"
                                  ? "#15803d"
                                  : log.status === "FAILED"
                                  ? "#b91c1c"
                                  : "#b45309",
                            }}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td style={{ padding: "8px 10px", color: "#64748b" }}>
                          {log.recipientEmail}
                        </td>
                        <td style={{ padding: "8px 10px" }}>{dateLabel(log.sentAt)}</td>
                        <td
                          style={{
                            padding: "8px 10px",
                            fontFamily: "monospace",
                            fontSize: "11px",
                            color: log.errorDetail ? "#dc2626" : "#64748b",
                          }}
                        >
                          {log.providerMessageId || log.errorDetail || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="no-history-text" style={{ margin: "8px 0" }}>
                No WhatsApp reminders dispatched yet for this application. (Scheduled attempts will appear here).
              </p>
            )}
          </div>
        </div>
      </div>
      <CameraPhotoModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file, previewUrl) => {
          setNewPhotoFile(file);
          setNewPhotoPreview(previewUrl);
          notify.success("Photo captured! Click Save Profile & Photo.");
        }}
        onFallbackNativeCamera={() => nativeCamRef.current?.click()}
      />
    </div>
  );
}
