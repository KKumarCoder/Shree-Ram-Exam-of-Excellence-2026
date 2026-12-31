import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Sparkles,
  Users,
  CheckCircle2,
  Clock3,
  IndianRupee,
  Search,
  RefreshCcw,
  Plus,
  Download,
  Eye,
  Pencil,
  Trash2,
  Send,
  FileText,
  X,
  Loader2,
  SlidersHorizontal,
  Banknote,
  Camera,
  Upload,
  FolderKanban,
  Link2,
  Image as ImageIcon,
} from "lucide-react";
import { api, downloadBlob } from "../api.js";
import { notify } from "../notifications.js";
import { CameraPhotoModal, normalizePhotoFile } from "../CameraPhotoModal.jsx";
import { ExpoProjectModal } from "./ExpoProjectModal.jsx";

const CLASS_OPTIONS = [
  "Class 1",
  "Class 2",
  "Class 3",
  "Class 4",
  "Class 5",
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
  "Class 11 (Science)",
  "Class 11 (Commerce/Arts)",
  "Class 12 (Science)",
  "Class 12 (Commerce/Arts)",
  "Other / Open Category",
];

const EMPTY_FORM = {
  studentName: "",
  studentClass: "Class 6",
  fatherName: "",
  phone: "",
  gender: "MALE",
  address: "",
  status: "CONFIRMED",
  paymentStatus: "SUCCESS",
  paymentMode: "cash",
  fee: 500,
  razorpayPaymentId: "",
};

const isCashMode = (mode) => mode === "cash" || mode === "admin_manual";

const formatIst = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      })
    : "-";

export function ShreeExpoView({ canWrite = true, canVerify = false }) {
  const canApproveCash = canWrite || canVerify;
  const [data, setData] = useState({
    items: [],
    total: 0,
    page: 1,
    pages: 1,
    summary: {
      totalCount: 0,
      confirmedCount: 0,
      pendingCount: 0,
      cancelledCount: 0,
      whatsappSentCount: 0,
      checkedInCount: 0,
      cashCount: 0,
      cashRevenue: 0,
      onlineCount: 0,
      onlineRevenue: 0,
      totalRevenue: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState({
    search: "",
    status: "",
    paymentStatus: "",
    paymentMode: "",
    attendance: "",
    page: 1,
    limit: 15,
  });

  // Modals & Action States
  const [viewTarget, setViewTarget] = useState(null);
  const [viewPhotoUrl, setViewPhotoUrl] = useState("");
  const [projectTarget, setProjectTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [cashTarget, setCashTarget] = useState(null);
  const [cashForm, setCashForm] = useState({ fee: 500, receiptNo: "" });
  const [approvingCash, setApprovingCash] = useState(false);
  const [formState, setFormState] = useState(EMPTY_FORM);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const nativeCameraInputRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState("");
  const [sendingWaId, setSendingWaId] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const loadExpoList = useCallback(async () => {
    setLoading(true);
    try {
      const { data: resData } = await api.get("/admin/expo", {
        params: {
          search: filters.search || undefined,
          status: filters.status || undefined,
          paymentStatus: filters.paymentStatus || undefined,
          paymentMode: filters.paymentMode || undefined,
          attendance: filters.attendance || undefined,
          page: filters.page,
          limit: filters.limit,
        },
      });
      setData(resData);
    } catch (e) {
      notify.error(e.message || "Failed to load ShreeExpo participants");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadExpoList();
  }, [loadExpoList]);

  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput ? prev : { ...prev, search: searchInput, page: 1 }
      );
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!viewTarget?._id || !viewTarget?.photo?.publicId) {
      setViewPhotoUrl("");
      return;
    }
    let active = true;
    let url = "";
    api
      .get(`/admin/expo/${viewTarget._id}/photo`, { responseType: "blob" })
      .then(({ data: blob }) => {
        url = URL.createObjectURL(blob);
        if (active) setViewPhotoUrl(url);
        else URL.revokeObjectURL(url);
      })
      .catch(() => {
        if (active) setViewPhotoUrl("");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [viewTarget?._id, viewTarget?.photo?.publicId]);

  const handleSelectedPhotoFile = async (rawFile) => {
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
      setPhotoFile(processed);
      setPhotoPreview(URL.createObjectURL(processed));
    } catch (err) {
      notify.error(err?.message || "Could not process selected photo.");
    }
  };

  const openAddModal = () => {
    setFormState(EMPTY_FORM);
    setPhotoFile(null);
    setPhotoPreview("");
    setAddOpen(true);
  };

  const openEditModal = (item) => {
    setEditTarget(item);
    setPhotoFile(null);
    setPhotoPreview("");
    setFormState({
      studentName: item.studentName || "",
      studentClass: item.studentClass || "Class 6",
      fatherName: item.fatherName || "",
      phone: item.phone || "",
      gender: item.gender || "MALE",
      address: item.address || "",
      status: item.status || "DRAFT",
      paymentStatus: item.paymentStatus || "PENDING",
      paymentMode: item.paymentMode || "razorpay",
      fee: item.fee ?? 500,
      razorpayPaymentId: item.razorpayPaymentId || "",
    });
  };

  const openCashApproveModal = (item) => {
    setCashTarget(item);
    setCashForm({
      fee: item.fee ?? 500,
      receiptNo: item.razorpayPaymentId || "",
    });
  };

  const handleApproveCash = async (e) => {
    e.preventDefault();
    if (!cashTarget?._id) return;
    setApprovingCash(true);
    try {
      const { data: res } = await api.post(
        `/admin/expo/${cashTarget._id}/approve-cash`,
        {
          fee: Number(cashForm.fee),
          receiptNo: cashForm.receiptNo.trim(),
        }
      );
      notify.success(
        res.message || "Cash payment received! Admit card sent on WhatsApp."
      );
      if (viewTarget?._id === cashTarget._id && res?.item) {
        setViewTarget(res.item);
      }
      setCashTarget(null);
      await loadExpoList();
    } catch (err) {
      notify.error(err.message || "Failed to approve cash payment");
    } finally {
      setApprovingCash(false);
    }
  };

  const handleSaveCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data: res } = await api.post("/admin/expo", formState);
      if (photoFile && res?.item?._id) {
        const fd = new FormData();
        fd.append("photo", photoFile);
        await api.post(`/admin/expo/${res.item._id}/photo`, fd, {
          timeout: 45000,
        });
      }
      notify.success(res?.message || "Participant added to ShreeExpo");
      setAddOpen(false);
      setPhotoFile(null);
      setPhotoPreview("");
      await loadExpoList();
    } catch (err) {
      notify.error(err.message || "Failed to add participant");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget?._id) return;
    setSaving(true);
    try {
      const { data: res } = await api.patch(
        `/admin/expo/${editTarget._id}`,
        formState
      );
      let latestItem = res?.item;
      if (photoFile) {
        const fd = new FormData();
        fd.append("photo", photoFile);
        const photoRes = await api.post(
          `/admin/expo/${editTarget._id}/photo`,
          fd,
          { timeout: 45000 }
        );
        if (photoRes?.data?.item) latestItem = photoRes.data.item;
      }
      notify.success("Participant updated successfully");
      setEditTarget(null);
      setPhotoFile(null);
      setPhotoPreview("");
      if (viewTarget?._id === editTarget._id && latestItem) {
        setViewTarget(latestItem);
      }
      await loadExpoList();
    } catch (err) {
      notify.error(err.message || "Failed to update participant");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?._id) return;
    setSaving(true);
    try {
      await api.delete(`/admin/expo/${deleteTarget._id}`);
      notify.success("Participant deleted");
      if (viewTarget?._id === deleteTarget._id) setViewTarget(null);
      setDeleteTarget(null);
      await loadExpoList();
    } catch (err) {
      notify.error(err.message || "Failed to delete participant");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadAdmitCard = async (item) => {
    setDownloadingId(item._id);
    try {
      const res = await api.get(`/admin/expo/${item._id}/admit-card`, {
        responseType: "blob",
      });
      downloadBlob(
        res.data,
        `${item.registrationNumber || item._id}-expo-admit-card.pdf`
      );
      notify.success("Expo Admit Card downloaded");
    } catch (err) {
      notify.error(err.message || "Failed to download Expo Admit Card");
    } finally {
      setDownloadingId("");
    }
  };

  const handleSendWhatsAppAdmitCard = async (item) => {
    setSendingWaId(item._id);
    try {
      const { data: res } = await api.post(
        `/admin/expo/${item._id}/send-admit-card`
      );
      notify.success(res.message || "WhatsApp Admit Card sent!");
      if (viewTarget?._id === item._id && res?.item) {
        setViewTarget(res.item);
      }
      await loadExpoList();
    } catch (err) {
      notify.error(err.message || "Failed to send WhatsApp Admit Card");
    } finally {
      setSendingWaId("");
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await api.get("/admin/expo/export.csv", {
        params: {
          search: filters.search || undefined,
          status: filters.status || undefined,
          paymentStatus: filters.paymentStatus || undefined,
          paymentMode: filters.paymentMode || undefined,
          attendance: filters.attendance || undefined,
        },
        responseType: "blob",
      });
      downloadBlob(res.data, "shree-expo-2027-participants.csv");
      notify.success("ShreeExpo CSV exported");
    } catch (err) {
      notify.error(err.message || "Failed to export CSV");
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const res = await api.get("/admin/expo/export.pdf", {
        params: {
          search: filters.search || undefined,
          status: filters.status || undefined,
          paymentStatus: filters.paymentStatus || undefined,
          paymentMode: filters.paymentMode || undefined,
          attendance: filters.attendance || undefined,
        },
        responseType: "blob",
        timeout: 60000,
      });
      downloadBlob(res.data, "shree-expo-2027-participants.pdf");
      notify.success("ShreeExpo PDF exported");
    } catch (err) {
      notify.error(err.message || "Failed to export PDF");
    } finally {
      setExportingPdf(false);
    }
  };

  const { summary } = data;

  return (
    <div className="erp-expo-view">
      {/* Section Heading & Top Controls */}
      <div className="erp-panel-head" style={{ marginBottom: "20px" }}>
        <div className="erp-panel-title-area">
          <span className="erp-eyebrow">SHREE EXPO 2027 · ROBOTICS &amp; SCIENCE FAIR</span>
          <h2
            style={{
              fontSize: "1.8rem",
              color: "var(--erp-navy)",
              margin: "4px 0",
            }}
          >
            ShreeExpo Participants
          </h2>
          <p>
            Manage participant registrations, payments (₹500), edits, deletions, and official Admit Card PDFs.
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          {canWrite && (
            <button
              type="button"
              className="btn primary"
              style={{
                minHeight: "38px",
                padding: "8px 14px",
                fontSize: "0.84rem",
                borderRadius: "10px",
              }}
              onClick={openAddModal}
            >
              <Plus size={15} /> Cash / Walk-in Entry
            </button>
          )}
          <button
            type="button"
            className="erp-btn-soft"
            onClick={handleExportPdf}
            disabled={exportingPdf || exporting || loading}
          >
            {exportingPdf ? (
              <Loader2 size={15} className="admin-spin" />
            ) : (
              <FileText size={15} />
            )}
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            className="erp-btn-soft"
            onClick={handleExportCsv}
            disabled={exporting || exportingPdf || loading}
          >
            {exporting ? (
              <Loader2 size={15} className="admin-spin" />
            ) : (
              <Download size={15} />
            )}
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            className="erp-btn-soft"
            onClick={loadExpoList}
            disabled={loading}
          >
            <RefreshCcw size={15} className={loading ? "admin-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="erp-metrics-grid" style={{ marginBottom: "22px" }}>
        <div className="erp-stat-card">
          <div className="erp-stat-card-head">
            <span className="erp-stat-label">Total Applications</span>
            <div className="erp-stat-icon-holder">
              <Users size={18} />
            </div>
          </div>
          <div className="erp-stat-value">{summary.totalCount}</div>
          <div className="erp-stat-note">
            <span>All Expo entries</span>
          </div>
        </div>

        <div className="erp-stat-card">
          <div className="erp-stat-card-head">
            <span className="erp-stat-label">Confirmed Participants</span>
            <div
              className="erp-stat-icon-holder"
              style={{ color: "var(--erp-green)" }}
            >
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="erp-stat-value">{summary.confirmedCount}</div>
          <div className="erp-stat-note">
            <span
              className="erp-stat-dot"
              style={{ background: "var(--erp-green)" }}
            />
            <span>
              {summary.whatsappSentCount} WA · {summary.checkedInCount || 0} Checked In
            </span>
          </div>
        </div>

        <div className="erp-stat-card">
          <div className="erp-stat-card-head">
            <span className="erp-stat-label">Pending / Drafts</span>
            <div
              className="erp-stat-icon-holder"
              style={{ color: "var(--erp-yellow)" }}
            >
              <Clock3 size={18} />
            </div>
          </div>
          <div className="erp-stat-value">{summary.pendingCount}</div>
          <div className="erp-stat-note">
            <span
              className="erp-stat-dot"
              style={{ background: "var(--erp-yellow)" }}
            />
            <span>Awaiting payment</span>
          </div>
        </div>

        <div className="erp-stat-card">
          <div className="erp-stat-card-head">
            <span className="erp-stat-label">Expo Fee Collected</span>
            <div
              className="erp-stat-icon-holder"
              style={{ color: "var(--erp-blue)" }}
            >
              <IndianRupee size={18} />
            </div>
          </div>
          <div className="erp-stat-value">
            ₹{Number(summary.totalRevenue || 0).toLocaleString("en-IN")}
          </div>
          <div className="erp-stat-note">
            <span>
              Cash: ₹{Number(summary.cashRevenue || 0).toLocaleString("en-IN")} ({summary.cashCount || 0}) · Online: ₹{Number(summary.onlineRevenue || 0).toLocaleString("en-IN")} ({summary.onlineCount || 0})
            </span>
          </div>
        </div>
      </div>

      {/* Filters & Table Panel */}
      <div className="erp-panel-card">
        <div className="records-filters" style={{ marginBottom: "16px" }}>
          <label style={{ flex: "1 1 260px" }}>
            <span>Search Participant</span>
            <div className="records-search-box">
              <Search size={15} />
              <input
                type="search"
                placeholder="Name, Father, Phone, EXPO27-..., Payment ID"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </label>

          <label>
            <span>Status</span>
            <select
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value,
                  page: 1,
                }))
              }
            >
              <option value="">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="DRAFT">Pending / Draft</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </label>

          <label>
            <span>Payment</span>
            <select
              value={filters.paymentStatus}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  paymentStatus: e.target.value,
                  page: 1,
                }))
              }
            >
              <option value="">All Payments</option>
              <option value="SUCCESS">Paid (SUCCESS)</option>
              <option value="PENDING">Pending</option>
              <option value="FAILED">Failed</option>
            </select>
          </label>

          <label>
            <span>Mode</span>
            <select
              value={filters.paymentMode}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  paymentMode: e.target.value,
                  page: 1,
                }))
              }
            >
              <option value="">All Modes</option>
              <option value="cash">Cash Payment</option>
              <option value="razorpay">Online (Razorpay)</option>
            </select>
          </label>

          <label>
            <span>Attendance</span>
            <select
              value={filters.attendance}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  attendance: e.target.value,
                  page: 1,
                }))
              }
            >
              <option value="">All Attendance</option>
              <option value="PRESENT">Present (Checked In)</option>
              <option value="NOT_CHECKED_IN">Not Checked In</option>
            </select>
          </label>

          <button
            type="button"
            className="btn light records-reset"
            onClick={() => {
              setSearchInput("");
              setFilters({
                search: "",
                status: "",
                paymentStatus: "",
                paymentMode: "",
                attendance: "",
                page: 1,
                limit: 15,
              });
            }}
          >
            <SlidersHorizontal size={15} /> Reset
          </button>
        </div>

        <div className="table-scroll records-table" aria-busy={loading}>
          <table>
            <thead>
              <tr>
                <th>Participant</th>
                <th>Reg ID / Payment</th>
                <th>Class</th>
                <th>Project Info</th>
                <th>Contact &amp; Address</th>
                <th>Status &amp; Admit Card</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "36px" }}>
                    <Loader2 size={18} className="admin-spin" /> Loading
                    ShreeExpo participants…
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "36px" }}>
                    No ShreeExpo participants match these filters yet.
                  </td>
                </tr>
              ) : (
                data.items.map((item) => {
                  const isConfirmed = item.status === "CONFIRMED";
                  const isPaid = item.paymentStatus === "SUCCESS";
                  return (
                    <tr key={item._id}>
                      <td>
                        <strong>{item.studentName}</strong>
                        <small>
                          Father: {item.fatherName} · {item.gender}
                        </small>
                      </td>
                      <td>
                        <strong>
                          {item.registrationNumber || "PENDING"}
                        </strong>
                        <small>
                          {formatIst(item.createdAt)}
                          {item.razorpayPaymentId
                            ? ` · ${item.razorpayPaymentId}`
                            : ""}
                        </small>
                      </td>
                      <td>{item.studentClass}</td>
                      <td style={{ minWidth: "165px", maxWidth: "220px" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "flex-start" }}>
                          {item.projectTitle ? (
                            <strong
                              style={{
                                fontSize: "0.82rem",
                                color: "var(--erp-navy, #0f172a)",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                              }}
                              title={item.projectTitle}
                            >
                              {item.projectTitle}
                            </strong>
                          ) : (
                            <small style={{ opacity: 0.65 }}>No project added</small>
                          )}
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                            {(item.projectImages?.length || 0) > 0 && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  fontSize: "0.7rem",
                                  fontWeight: 700,
                                  color: "#0369a1",
                                  background: "#e0f2fe",
                                  padding: "1px 6px",
                                  borderRadius: "4px",
                                }}
                              >
                                <ImageIcon size={11} /> {item.projectImages.length}
                              </span>
                            )}
                            {(item.projectLinks?.length || 0) > 0 && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  fontSize: "0.7rem",
                                  fontWeight: 700,
                                  color: "#15803d",
                                  background: "#dcfce7",
                                  padding: "1px 6px",
                                  borderRadius: "4px",
                                }}
                              >
                                <Link2 size={11} /> {item.projectLinks.length}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setProjectTarget(item)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "0.72rem",
                                fontWeight: 700,
                                color: "#0369a1",
                                background: "transparent",
                                border: "1px solid rgba(3, 105, 161, 0.35)",
                                borderRadius: "6px",
                                padding: "2px 7px",
                                cursor: "pointer",
                              }}
                              title="View / Edit Project Info, Images & Links"
                            >
                              <FolderKanban size={12} />
                              {item.projectTitle ||
                              item.projectImages?.length ||
                              item.projectLinks?.length
                                ? "Open"
                                : "+ Add"}
                            </button>
                          </div>
                        </div>
                      </td>
                      <td>
                        <strong>{item.phone}</strong>
                        <small>{item.address}</small>
                      </td>
                      <td>
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "4px",
                            alignItems: "flex-start",
                          }}
                        >
                          <span
                            className={`status-pill state-${isConfirmed ? "confirmed" : item.status === "CANCELLED" ? "rejected" : "draft"}`}
                          >
                            {isConfirmed
                              ? `Confirmed · ₹${item.fee ?? 500}`
                              : item.status}
                          </span>
                          <small>
                            {isCashMode(item.paymentMode) ? "CASH" : "ONLINE"} ·{" "}
                            {isPaid ? "PAID" : item.paymentStatus} · WA:{" "}
                            {item.admitCardWhatsAppStatus || "PENDING"}
                            {item.checkInAt ? " · PRESENT ✓" : ""}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="admin-action-group">
                          <button
                            type="button"
                            className="admin-action-btn view-btn"
                            title="View Participant Details"
                            onClick={() => setViewTarget(item)}
                          >
                            <Eye size={14} />
                          </button>

                          {canApproveCash &&
                            (!isConfirmed || !isPaid) &&
                            item.status !== "CANCELLED" && (
                              <button
                                type="button"
                                className="admin-action-btn"
                                style={{
                                  background: "#ecfdf5",
                                  color: "#047857",
                                  border: "1px solid #a7f3d0",
                                  width: "auto",
                                  padding: "0 8px",
                                  gap: "4px",
                                  fontWeight: 700,
                                  fontSize: "11.5px",
                                }}
                                title="Mark Cash Received & Send Admit Card"
                                onClick={() => openCashApproveModal(item)}
                              >
                                <Banknote size={13} /> Cash Paid
                              </button>
                            )}

                          {isConfirmed && (
                            <button
                              type="button"
                              className="admin-action-btn pdf-btn"
                              title="Download Admit Card PDF"
                              disabled={downloadingId === item._id}
                              onClick={() => handleDownloadAdmitCard(item)}
                            >
                              {downloadingId === item._id ? (
                                <Loader2 size={14} className="admin-spin" />
                              ) : (
                                <FileText size={14} />
                              )}
                            </button>
                          )}

                          {isConfirmed && isPaid && (
                            <button
                              type="button"
                              className="admin-action-btn remind-btn"
                              title="Send / Resend Admit Card on WhatsApp"
                              disabled={sendingWaId === item._id}
                              onClick={() => handleSendWhatsAppAdmitCard(item)}
                            >
                              {sendingWaId === item._id ? (
                                <Loader2 size={14} className="admin-spin" />
                              ) : (
                                <Send size={14} />
                              )}
                            </button>
                          )}

                          {canWrite && (
                            <>
                              <button
                                type="button"
                                className="admin-action-btn edit-btn"
                                title="Edit Participant"
                                onClick={() => openEditModal(item)}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="admin-action-btn delete-btn"
                                title="Delete Participant"
                                onClick={() => setDeleteTarget(item)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="records-pagination" style={{ marginTop: "14px" }}>
          <span>
            Showing {data.items.length} of {data.total} participant(s) · Page{" "}
            {data.page} of {data.pages}
          </span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className="btn light"
              disabled={filters.page <= 1 || loading}
              onClick={() =>
                setFilters((prev) => ({ ...prev, page: prev.page - 1 }))
              }
            >
              Prev
            </button>
            <button
              type="button"
              className="btn light"
              disabled={filters.page >= data.pages || loading}
              onClick={() =>
                setFilters((prev) => ({ ...prev, page: prev.page + 1 }))
              }
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* VIEW DETAILS MODAL */}
      {viewTarget && (
        <div
          className="admin-modal-backdrop"
          onClick={() => setViewTarget(null)}
        >
          <div
            className="admin-modal-dialog crud-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="admin-modal-head">
              <div>
                <h3>{viewTarget.studentName}</h3>
                <small>
                  Reg No: {viewTarget.registrationNumber || "PENDING"} · Created{" "}
                  {formatIst(viewTarget.createdAt)}
                </small>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setViewTarget(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-modal-body" style={{ padding: "18px 22px" }}>
              {viewPhotoUrl && (
                <div style={{ marginBottom: "14px", display: "flex", alignItems: "center", gap: "12px" }}>
                  <img
                    src={viewPhotoUrl}
                    alt={`${viewTarget.studentName} passport photo`}
                    style={{
                      width: "76px",
                      height: "88px",
                      objectFit: "cover",
                      borderRadius: "8px",
                      border: "2px solid #cbd5e1",
                    }}
                  />
                  <small style={{ color: "var(--muted)" }}>
                    Student Passport Photo (embedded on Admit Card)
                  </small>
                </div>
              )}
              <div
                className="receipt-summary"
                style={{ margin: "0 0 18px" }}
              >
                <div>
                  <span>Student Name</span>
                  <strong>{viewTarget.studentName}</strong>
                </div>
                <div>
                  <span>Class</span>
                  <strong>{viewTarget.studentClass}</strong>
                </div>
                <div>
                  <span>Gender</span>
                  <strong>{viewTarget.gender}</strong>
                </div>
                <div>
                  <span>Father&apos;s Name</span>
                  <strong>{viewTarget.fatherName}</strong>
                </div>
                <div>
                  <span>Phone</span>
                  <strong>+91 {viewTarget.phone}</strong>
                </div>
                <div>
                  <span>Address</span>
                  <strong>{viewTarget.address}</strong>
                </div>
                <div>
                  <span>Registration Status</span>
                  <strong>{viewTarget.status}</strong>
                </div>
                <div>
                  <span>Payment Mode</span>
                  <strong>
                    {isCashMode(viewTarget.paymentMode)
                      ? "Cash Payment"
                      : "Online (Razorpay)"}
                  </strong>
                </div>
                <div>
                  <span>Payment Status &amp; Fee</span>
                  <strong>
                    {viewTarget.paymentStatus} · ₹{viewTarget.fee ?? 500}
                  </strong>
                </div>
                <div>
                  <span>Razorpay Order ID</span>
                  <strong>{viewTarget.razorpayOrderId || "-"}</strong>
                </div>
                <div>
                  <span>Payment / Cash Receipt ID</span>
                  <strong>{viewTarget.razorpayPaymentId || "-"}</strong>
                </div>
                <div>
                  <span>WhatsApp Admit Card</span>
                  <strong>
                    {viewTarget.admitCardWhatsAppStatus || "PENDING"}
                    {viewTarget.admitCardSentAt
                      ? ` (${formatIst(viewTarget.admitCardSentAt)})`
                      : ""}
                  </strong>
                </div>
                <div>
                  <span>Expo Gate Attendance</span>
                  <strong>
                    {viewTarget.checkInAt
                      ? `Present (${formatIst(viewTarget.checkInAt)})`
                      : "Not Checked In"}
                  </strong>
                </div>
                {viewTarget.admitCardError && (
                  <div>
                    <span>WhatsApp Error</span>
                    <strong style={{ color: "var(--danger)" }}>
                      {viewTarget.admitCardError}
                    </strong>
                  </div>
                )}
              </div>

              <div className="crud-modal-actions">
                {canApproveCash &&
                  (viewTarget.status !== "CONFIRMED" ||
                    viewTarget.paymentStatus !== "SUCCESS") &&
                  viewTarget.status !== "CANCELLED" && (
                    <button
                      type="button"
                      className="btn primary"
                      style={{ background: "#059669", color: "#fff" }}
                      onClick={() => openCashApproveModal(viewTarget)}
                    >
                      <Banknote size={15} /> Mark Cash Received &amp; Send Admit Card
                    </button>
                  )}
                {viewTarget.status === "CONFIRMED" && (
                  <button
                    type="button"
                    className="btn light"
                    onClick={() => handleDownloadAdmitCard(viewTarget)}
                  >
                    <Download size={15} /> Admit Card PDF
                  </button>
                )}
                {viewTarget.status === "CONFIRMED" &&
                  viewTarget.paymentStatus === "SUCCESS" && (
                    <button
                      type="button"
                      className="btn primary"
                      disabled={sendingWaId === viewTarget._id}
                      onClick={() => handleSendWhatsAppAdmitCard(viewTarget)}
                    >
                      <Send size={15} />{" "}
                      {sendingWaId === viewTarget._id
                        ? "Sending..."
                        : "Send WhatsApp Admit Card"}
                    </button>
                  )}
                {canWrite && (
                  <button
                    type="button"
                    className="btn gold"
                    onClick={() => {
                      const target = viewTarget;
                      setViewTarget(null);
                      openEditModal(target);
                    }}
                  >
                    <Pencil size={15} /> Edit
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT MODAL */}
      {(addOpen || editTarget) && (
        <div
          className="admin-modal-backdrop"
          onClick={() => {
            if (!saving) {
              setAddOpen(false);
              setEditTarget(null);
            }
          }}
        >
          <div
            className="admin-modal-dialog crud-modal crud-modal-large"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="admin-modal-head">
              <div>
                <h3>
                  {editTarget
                    ? "Edit ShreeExpo Participant"
                    : "Add ShreeExpo Participant"}
                </h3>
                <small>
                  {editTarget
                    ? `Reg ID: ${editTarget.registrationNumber || "DRAFT"}`
                    : "Manual entry for Shree Expo 2027"}
                </small>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                disabled={saving}
                onClick={() => {
                  setAddOpen(false);
                  setEditTarget(null);
                }}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={editTarget ? handleSaveEdit : handleSaveCreate}
              className="crud-modal-form"
            >
              <div className="crud-form-grid">
                <label className="crud-form-field">
                  <span>Student Name *</span>
                  <input
                    type="text"
                    required
                    value={formState.studentName}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        studentName: e.target.value.toUpperCase(),
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Class *</span>
                  <select
                    value={formState.studentClass}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        studentClass: e.target.value,
                      }))
                    }
                  >
                    {CLASS_OPTIONS.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="crud-form-field">
                  <span>Father&apos;s Name *</span>
                  <input
                    type="text"
                    required
                    value={formState.fatherName}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        fatherName: e.target.value.toUpperCase(),
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Phone Number (10 Digits) *</span>
                  <input
                    type="tel"
                    maxLength={10}
                    required
                    value={formState.phone}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        phone: e.target.value.replace(/\D/g, "").slice(0, 10),
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Gender *</span>
                  <select
                    value={formState.gender}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        gender: e.target.value,
                      }))
                    }
                  >
                    <option value="MALE">MALE</option>
                    <option value="FEMALE">FEMALE</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                </label>

                <label className="crud-form-field">
                  <span>Fee (₹)</span>
                  <input
                    type="number"
                    min={0}
                    value={formState.fee}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        fee: Number(e.target.value || 0),
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Payment Mode</span>
                  <select
                    value={formState.paymentMode}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        paymentMode: e.target.value,
                      }))
                    }
                  >
                    <option value="cash">Cash Payment (School Counter)</option>
                    <option value="razorpay">Online (Razorpay)</option>
                  </select>
                </label>

                <label className="crud-form-field">
                  <span>Registration Status</span>
                  <select
                    value={formState.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value;
                      setFormState((prev) => ({
                        ...prev,
                        status: nextStatus,
                        paymentStatus:
                          nextStatus === "CONFIRMED"
                            ? "SUCCESS"
                            : nextStatus === "DRAFT"
                              ? "PENDING"
                              : prev.paymentStatus,
                      }));
                    }}
                  >
                    <option value="CONFIRMED">CONFIRMED (Cash Received — Issue Pass &amp; WA)</option>
                    <option value="DRAFT">PENDING CASH (Hold Admit Card Until Approved)</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </label>

                <label className="crud-form-field">
                  <span>Payment Status</span>
                  <select
                    value={formState.paymentStatus}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        paymentStatus: e.target.value,
                      }))
                    }
                  >
                    <option value="SUCCESS">SUCCESS (Paid)</option>
                    <option value="PENDING">PENDING</option>
                    <option value="FAILED">FAILED</option>
                  </select>
                </label>

                <label className="crud-form-field">
                  <span>Cash Receipt / Payment Txn ID (Optional)</span>
                  <input
                    type="text"
                    placeholder="Auto-generates CASH-... if empty"
                    value={formState.razorpayPaymentId}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        razorpayPaymentId: e.target.value,
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field span-2">
                  <span>Address / Village / City *</span>
                  <input
                    type="text"
                    required
                    value={formState.address}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        address: e.target.value.toUpperCase(),
                      }))
                    }
                  />
                </label>

                <div className="crud-form-field span-2">
                  <span>Student Passport-Size Photo (Optional for Admin, shown on Admit Card)</span>
                  <div className="shree-photo-row">
                    <label
                      className="shree-photo-card"
                      htmlFor="admin-expo-photo-input"
                    >
                      <input
                        id="admin-expo-photo-input"
                        type="file"
                        accept="image/jpeg,image/png,image/*"
                        style={{ display: "none" }}
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          e.target.value = "";
                          if (f) handleSelectedPhotoFile(f);
                        }}
                      />
                      {photoPreview ? (
                        <img
                          src={photoPreview}
                          alt="Preview"
                          className="shree-photo-thumb"
                        />
                      ) : (
                        <div className="shree-photo-badge">
                          <Upload size={14} />
                        </div>
                      )}
                      <div className="shree-photo-meta">
                        <span className="shree-photo-title">
                          {photoFile
                            ? photoFile.name
                            : editTarget?.photo?.publicId
                              ? "Photo already uploaded (Change)"
                              : "Upload student photo"}
                        </span>
                        <span className="shree-photo-hint">JPG / PNG · Camera or Browse</span>
                      </div>
                      <span className="shree-photo-btn">
                        {photoFile || editTarget?.photo?.publicId ? "Change" : "Browse"}
                      </span>
                    </label>
                    <button
                      type="button"
                      className="shree-photo-camera-btn"
                      title="Open Camera"
                      onClick={() => setCameraOpen(true)}
                    >
                      <Camera size={17} />
                      <span>Camera</span>
                    </button>
                    <input
                      ref={nativeCameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="user"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = "";
                        if (f) handleSelectedPhotoFile(f);
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="crud-modal-actions">
                <button
                  type="button"
                  className="btn light"
                  disabled={saving}
                  onClick={() => {
                    setAddOpen(false);
                    setEditTarget(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn primary" disabled={saving}>
                  {saving ? "Saving..." : editTarget ? "Update Participant" : "Save Participant"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* APPROVE CASH PAYMENT MODAL */}
      {cashTarget && (
        <div
          className="admin-modal-backdrop"
          onClick={() => !approvingCash && setCashTarget(null)}
        >
          <div
            className="admin-modal-dialog crud-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="admin-modal-head">
              <div>
                <h3>Approve Cash Payment</h3>
                <small>
                  {cashTarget.studentName} · +91 {cashTarget.phone}
                </small>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                disabled={approvingCash}
                onClick={() => setCashTarget(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleApproveCash} className="crud-modal-form">
              <div
                style={{
                  background: "#ecfdf5",
                  border: "1px solid #a7f3d0",
                  color: "#065f46",
                  borderRadius: "10px",
                  padding: "10px 12px",
                  fontSize: "13px",
                  lineHeight: 1.45,
                  marginBottom: "14px",
                }}
              >
                Marking <strong>Cash Received</strong> will confirm{" "}
                <strong>{cashTarget.studentName}</strong>&apos;s Shree Expo 2027
                registration, generate Pass ID (<code>EXPO27-XXXX</code>), and
                automatically send the Admit Card PDF on WhatsApp (
                <code>+91 {cashTarget.phone}</code>).
              </div>

              <div className="crud-form-grid">
                <label className="crud-form-field">
                  <span>Cash Amount Received (₹) *</span>
                  <input
                    type="number"
                    min={0}
                    required
                    value={cashForm.fee}
                    onChange={(e) =>
                      setCashForm((prev) => ({
                        ...prev,
                        fee: Number(e.target.value || 0),
                      }))
                    }
                  />
                </label>

                <label className="crud-form-field">
                  <span>Cash Receipt / Slip No. (Optional)</span>
                  <input
                    type="text"
                    placeholder="Auto-generates if blank"
                    value={cashForm.receiptNo}
                    onChange={(e) =>
                      setCashForm((prev) => ({
                        ...prev,
                        receiptNo: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <div className="crud-modal-actions">
                <button
                  type="button"
                  className="btn light"
                  disabled={approvingCash}
                  onClick={() => setCashTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn primary"
                  style={{ background: "#059669", color: "#fff" }}
                  disabled={approvingCash}
                >
                  {approvingCash ? (
                    <>
                      <Loader2 size={15} className="admin-spin" /> Approving...
                    </>
                  ) : (
                    <>
                      <Banknote size={15} /> Confirm Cash Received &amp; Send Admit Card
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          className="admin-modal-backdrop"
          onClick={() => !saving && setDeleteTarget(null)}
        >
          <div
            className="admin-modal-dialog crud-modal crud-delete-dialog"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="admin-modal-head danger-head">
              <div>
                <h3>Delete Expo Participant</h3>
                <small>
                  {deleteTarget.registrationNumber || "DRAFT"} ·{" "}
                  {deleteTarget.studentName}
                </small>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                disabled={saving}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-modal-body" style={{ padding: "20px 22px" }}>
              <p style={{ margin: "0 0 18px" }}>
                Are you sure you want to permanently remove{" "}
                <strong>{deleteTarget.studentName}</strong> ({deleteTarget.phone}
                ) from ShreeExpo? This action cannot be undone.
              </p>

              <div className="crud-modal-actions">
                <button
                  type="button"
                  className="btn light"
                  disabled={saving}
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn primary"
                  style={{ background: "var(--danger)", color: "#fff" }}
                  disabled={saving}
                  onClick={handleConfirmDelete}
                >
                  {saving ? "Deleting..." : "Delete Permanently"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {projectTarget && (
        <ExpoProjectModal
          item={projectTarget}
          canWrite={canWrite}
          onClose={() => setProjectTarget(null)}
          onUpdated={(updated) => {
            if (!updated?._id) return;
            setProjectTarget((prev) =>
              prev && prev._id === updated._id ? updated : prev
            );
            setData((prev) => ({
              ...prev,
              items: prev.items.map((row) =>
                row._id === updated._id ? updated : row
              ),
            }));
            if (viewTarget?._id === updated._id) {
              setViewTarget(updated);
            }
          }}
        />
      )}
      <CameraPhotoModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file, previewUrl) => {
          setPhotoFile(file);
          setPhotoPreview(previewUrl);
          notify.success("Photo captured!");
        }}
        onFallbackNativeCamera={() => nativeCameraInputRef.current?.click()}
      />
    </div>
  );
}
