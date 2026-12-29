import React, { useState, useEffect } from "react";
import {
  GraduationCap,
  Download,
  Search,
  CheckCircle,
  Clock,
  ShieldAlert,
  Loader2,
  RefreshCcw,
  FileText,
  FileSpreadsheet,
  Send,
} from "lucide-react";
import { api, downloadBlob } from "../api.js";
import { notify } from "../notifications.js";
import { supportedClasses } from "../portalData.js";

export function AdmitCardView({ canExam, onPdfDownload, stats }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [address, setAddress] = useState("");
  const [school, setSchool] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [registrationMode, setRegistrationMode] = useState("");
  const [downloading, setDownloading] = useState({});
  const [sendingWa, setSendingWa] = useState({});
  const [sentWa, setSentWa] = useState({});
  const [exporting, setExporting] = useState("");

  const handleExport = async (format) => {
    if (exporting) return;
    setExporting(format);
    try {
      const r = await api.get(`/admin/admit-cards/export.${format}`, {
        params: {
          school: school || undefined,
          studentClass: studentClass || undefined,
          registrationMode: registrationMode || undefined,
          address: address.trim() || undefined,
          search: search.trim() || undefined,
        },
        responseType: "blob",
        timeout: 60000,
      });
      const safeAddr = address
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 24);
      const parts = [
        school ? school.toLowerCase() : "",
        studentClass ? `class-${studentClass}` : "",
        registrationMode === "direct" ? "without-otp" : registrationMode === "otp" ? "with-otp" : "",
        safeAddr ? `addr-${safeAddr}` : "",
      ].filter(Boolean);
      const suffix = parts.length ? `-${parts.join("-")}` : "";
      downloadBlob(r.data, `shree-admit-cards${suffix}.${format}`);
      notify.success(
        format === "xlsx"
          ? "Admit card Excel downloaded"
          : "Admit card PDF downloaded"
      );
    } catch (e) {
      notify.error(e.message || `Failed to export ${format.toUpperCase()}`);
    } finally {
      setExporting("");
    }
  };

  const fetchEligibleStudents = async (
    targetPage = page,
    targetSchool = school,
    targetClass = studentClass,
    targetSearch = search,
    targetMode = registrationMode,
    targetAddress = address
  ) => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/registrations", {
        params: {
          status: "CONFIRMED",
          search: targetSearch || undefined,
          address: targetAddress.trim() || undefined,
          school: targetSchool || undefined,
          studentClass: targetClass || undefined,
          registrationMode: targetMode || undefined,
          page: targetPage,
          limit: 25,
        },
      });
      setItems(data.items || []);
      setTotal(data.total || 0);
      setPages(Math.max(1, data.pages || 1));
    } catch (e) {
      notify.error(e.message || "Failed to load eligible candidates");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEligibleStudents(page, school, studentClass, search, registrationMode, address);
  }, [page, school, studentClass, registrationMode]);

  const handleDownload = async (id, regNumber) => {
    setDownloading((prev) => ({ ...prev, [id]: true }));
    try {
      const r = await api.get(`/admin/admit-card/${id}`, {
        responseType: "blob",
      });
      downloadBlob(r.data, `admit-card-${regNumber || id}.pdf`);
      notify.success("Admit card downloaded");
    } catch (e) {
      notify.error(e.message || "Download failed");
    } finally {
      setDownloading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleSendWhatsApp = async (student) => {
    const id = student.id;
    setSendingWa((prev) => ({ ...prev, [id]: true }));
    try {
      const { data } = await api.post(`/admin/admit-cards/${id}/send-whatsapp`);
      setSentWa((prev) => ({ ...prev, [id]: true }));
      notify.success(
        data?.message || `Admit card sent to ${student.guardianPhone || "student"} on WhatsApp.`
      );
    } catch (e) {
      notify.error(e.message || "Failed to send Admit Card on WhatsApp");
    } finally {
      setSendingWa((prev) => ({ ...prev, [id]: false }));
    }
  };

  return (
    <div className="erp-admit-card-view">
      <div className="erp-panel-head" style={{ marginBottom: "20px" }}>
        <div className="erp-panel-title-area">
          <span className="erp-eyebrow">EXAMINATION LOGISTICS</span>
          <h2 style={{ fontSize: "1.8rem", color: "var(--erp-navy)", margin: "4px 0" }}>
            Admit Card Management
          </h2>
          <p>
            Verify eligibility, view roll numbers, and download official examination admit cards for confirmed students.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="erp-btn-soft"
            onClick={() => handleExport("xlsx")}
            disabled={loading || !!exporting}
            title="Export confirmed admit card roster to Excel"
          >
            {exporting === "xlsx" ? (
              <Loader2 size={15} className="admin-spin" />
            ) : (
              <FileSpreadsheet size={15} />
            )}
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            className="erp-btn-soft"
            onClick={() => handleExport("pdf")}
            disabled={loading || !!exporting}
            title="Export confirmed admit card roster to PDF"
          >
            {exporting === "pdf" ? (
              <Loader2 size={15} className="admin-spin" />
            ) : (
              <FileText size={15} />
            )}
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            className="erp-btn-soft"
            onClick={() => fetchEligibleStudents(page, school, studentClass, search, registrationMode, address)}
            disabled={loading}
          >
            <RefreshCcw size={15} className={loading ? "admin-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 4 Cards Overview */}
      <div className="erp-metrics-grid" style={{ marginBottom: "26px" }}>
        <div className="erp-stat-card">
          <div className="erp-stat-card-head">
            <span className="erp-stat-label">Eligible Students</span>
            <div className="erp-stat-icon-holder" style={{ color: "var(--erp-green)" }}>
              <CheckCircle size={18} />
            </div>
          </div>
          <div className="erp-stat-value">{stats?.confirmed ?? 0}</div>
          <div className="erp-stat-note">
            <span className="erp-stat-dot" style={{ background: "var(--erp-green)" }} />
            <span>Approved & payment verified</span>
          </div>
        </div>

        <div className="erp-stat-card">
          <div className="erp-stat-card-head">
            <span className="erp-stat-label">Pending Verification</span>
            <div className="erp-stat-icon-holder" style={{ color: "var(--erp-yellow)" }}>
              <Clock size={18} />
            </div>
          </div>
          <div className="erp-stat-value">{stats?.review ?? 0}</div>
          <div className="erp-stat-note">
            <span className="erp-stat-dot" style={{ background: "var(--erp-yellow)" }} />
            <span>UTR under review</span>
          </div>
        </div>

        <div className="erp-stat-card">
          <div className="erp-stat-card-head">
            <span className="erp-stat-label">Incomplete Proof</span>
            <div className="erp-stat-icon-holder" style={{ color: "var(--erp-orange)" }}>
              <ShieldAlert size={18} />
            </div>
          </div>
          <div className="erp-stat-value">{stats?.incomplete ?? 0}</div>
          <div className="erp-stat-note">
            <span className="erp-stat-dot" style={{ background: "var(--erp-orange)" }} />
            <span>Awaiting payment submission</span>
          </div>
        </div>

        <div className="erp-stat-card">
          <div className="erp-stat-card-head">
            <span className="erp-stat-label">Total Candidate Pool</span>
            <div className="erp-stat-icon-holder" style={{ color: "var(--erp-sky-deep)" }}>
              <GraduationCap size={18} />
            </div>
          </div>
          <div className="erp-stat-value">{stats?.total ?? 0}</div>
          <div className="erp-stat-note">
            <span className="erp-stat-dot" style={{ background: "var(--erp-sky-deep)" }} />
            <span>All registered applications</span>
          </div>
        </div>
      </div>

      {/* Eligible Students Table */}
      <div className="erp-panel-card">
        <div className="erp-panel-head">
          <div className="erp-panel-title-area">
            <h3 style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <span>Confirmed Candidates with Issued Admit Cards</span>
              <span
                style={{
                  fontSize: "0.78rem",
                  fontWeight: 800,
                  padding: "3px 10px",
                  borderRadius: "999px",
                  background: "#E0F2FE",
                  color: "#0369A1",
                  border: "1px solid #BAE6FD",
                }}
              >
                {total} Matching Students
              </span>
            </h3>
            <p>Every student listed below has verified payment and an assigned roll number</p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (page !== 1) setPage(1);
              else fetchEligibleStudents(1, school, studentClass, search, registrationMode, address);
            }}
            style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}
          >
            <select
              aria-label="Filter by school"
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                setPage(1);
              }}
              style={{
                padding: "8px 12px",
                border: "1px solid var(--erp-border)",
                borderRadius: "var(--erp-radius-button)",
                fontSize: "0.84rem",
                background: "var(--erp-surface, #fff)",
                color: "var(--erp-text, inherit)",
              }}
            >
              <option value="">All Schools</option>
              <option value="SRPS">SRPS</option>
              <option value="SHREE_RAM_PUBLIC_SCHOOL">
                Shree Ram Public School
              </option>
              <option value="SRPS_ALL">SRPS + Shree Ram (Combined)</option>
              <option value="OTHER">Other Schools</option>
            </select>
            <select
              aria-label="Filter by class"
              value={studentClass}
              onChange={(e) => {
                setStudentClass(e.target.value);
                setPage(1);
              }}
              style={{
                padding: "8px 12px",
                border: "1px solid var(--erp-border)",
                borderRadius: "var(--erp-radius-button)",
                fontSize: "0.84rem",
                background: "var(--erp-surface, #fff)",
                color: "var(--erp-text, inherit)",
              }}
            >
              <option value="">All Classes</option>
              {supportedClasses.map((cls) => (
                <option key={cls} value={cls}>
                  Class {cls}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by registration mode"
              value={registrationMode}
              onChange={(e) => {
                setRegistrationMode(e.target.value);
                setPage(1);
              }}
              style={{
                padding: "8px 12px",
                border: "1px solid var(--erp-border)",
                borderRadius: "var(--erp-radius-button)",
                fontSize: "0.84rem",
                background: "var(--erp-surface, #fff)",
                color: "var(--erp-text, inherit)",
              }}
            >
              <option value="">All Modes (OTP + Direct)</option>
              <option value="direct">Without OTP (Direct)</option>
              <option value="otp">With WhatsApp OTP</option>
            </select>
            <input
              type="text"
              aria-label="Filter by village or address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Filter village / address / city..."
              style={{
                padding: "8px 14px",
                border: "1px solid var(--erp-border)",
                borderRadius: "var(--erp-radius-button)",
                fontSize: "0.84rem",
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter student or roll number..."
              style={{
                padding: "8px 14px",
                border: "1px solid var(--erp-border)",
                borderRadius: "var(--erp-radius-button)",
                fontSize: "0.84rem",
              }}
            />
            <button type="submit" className="erp-btn-cta" style={{ padding: "8px 14px" }}>
              <Search size={15} />
            </button>
            {(school || studentClass || registrationMode || address || search) && (
              <button
                type="button"
                className="erp-btn-soft"
                onClick={() => {
                  const alreadyClear = page === 1 && !school && !studentClass && !registrationMode;
                  setSchool("");
                  setStudentClass("");
                  setRegistrationMode("");
                  setAddress("");
                  setSearch("");
                  setPage(1);
                  if (alreadyClear) {
                    fetchEligibleStudents(1, "", "", "", "", "");
                  }
                }}
              >
                Reset
              </button>
            )}
          </form>
        </div>

        <div className="erp-table-container">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Roll Number</th>
                <th>Class</th>
                <th>Application Ref</th>
                <th>Guardian Phone</th>
                <th style={{ textAlign: "right" }}>Admit Card / WhatsApp</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "32px" }}>
                    <Loader2 size={20} className="admin-spin" style={{ margin: "auto" }} />
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "32px", color: "var(--erp-text-muted)" }}>
                    No confirmed candidates found matching query.
                  </td>
                </tr>
              ) : (
                items.map((student) => (
                  <tr key={student.id}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <div className="erp-student-name-cell">{student.studentName}</div>
                        {student.registrationMode === "direct" && (
                          <span
                            style={{
                              display: "inline-block",
                              fontSize: "0.66rem",
                              fontWeight: 800,
                              padding: "1px 6px",
                              borderRadius: "4px",
                              background: "#FEF3C7",
                              color: "#92400E",
                              border: "1px solid #FDE68A",
                            }}
                            title="Registered via Direct Without-OTP Form"
                          >
                            Direct (No OTP)
                          </span>
                        )}
                      </div>
                      <small style={{ color: "var(--erp-text-muted)", display: "block" }}>
                        {student.currentSchool}
                      </small>
                      {(student.city || student.address || student.district) && (
                        <small style={{ color: "#475569", display: "block", fontSize: "0.73rem" }}>
                          {[student.city || student.address, student.district]
                            .filter(Boolean)
                            .join(", ")}
                        </small>
                      )}
                    </td>
                    <td>
                      <strong style={{ color: "var(--erp-sky-deep)", letterSpacing: "0.03em" }}>
                        {student.registrationNumber || "Assigned on PDF"}
                      </strong>
                    </td>
                    <td>
                      <div>Class {student.studentClass}</div>
                      {student.studentClass === "11" && student.course && (
                        <span
                          style={{
                            display: "inline-block",
                            fontSize: "0.68rem",
                            fontWeight: 800,
                            padding: "1px 6px",
                            borderRadius: "4px",
                            background: "#E0F2FE",
                            color: "#0369A1",
                            border: "1px solid #BAE6FD",
                            marginTop: "2px",
                          }}
                        >
                          {student.course}
                        </span>
                      )}
                    </td>
                    <td>
                      <code className="erp-student-ref-cell">{student.applicationRef}</code>
                    </td>
                    <td>{student.guardianPhone}</td>
                    <td style={{ textAlign: "right" }}>
                      {canExam ? (
                        <div
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "flex-end",
                            gap: "8px",
                            flexWrap: "wrap",
                          }}
                        >
                          <button
                            type="button"
                            className="erp-btn-soft"
                            disabled={downloading[student.id]}
                            onClick={() => handleDownload(student.id, student.registrationNumber)}
                            style={{
                              color: "var(--erp-sky-deep)",
                              fontWeight: 700,
                              padding: "6px 12px",
                              fontSize: "0.8rem",
                            }}
                          >
                            {downloading[student.id] ? (
                              <Loader2 size={13} className="admin-spin" />
                            ) : (
                              <Download size={13} />
                            )}
                            <span>Download PDF</span>
                          </button>
                          <button
                            type="button"
                            className="erp-btn-soft"
                            disabled={sendingWa[student.id]}
                            onClick={() => handleSendWhatsApp(student)}
                            title={`Send Admit Card on WhatsApp (${student.guardianPhone || "No phone"})`}
                            style={{
                              color: "#15803d",
                              background: "#dcfce7",
                              border: "1px solid #86efac",
                              fontWeight: 700,
                              padding: "6px 12px",
                              fontSize: "0.8rem",
                            }}
                          >
                            {sendingWa[student.id] ? (
                              <Loader2 size={13} className="admin-spin" />
                            ) : sentWa[student.id] ? (
                              <CheckCircle size={13} />
                            ) : (
                              <Send size={13} />
                            )}
                            <span>
                              {sendingWa[student.id]
                                ? "Sending..."
                                : sentWa[student.id]
                                  ? "Sent (Resend)"
                                  : "Send WhatsApp"}
                            </span>
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: "0.74rem", color: "var(--erp-text-muted)" }}>
                          Exam Coordinator role required
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            marginTop: "14px",
            fontSize: "0.84rem",
            color: "var(--erp-text-muted)",
          }}
        >
          <span>
            Showing {items.length} of {total} confirmed candidate(s) · Page {page} of {pages}
          </span>
          {pages > 1 && (
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="erp-btn-soft"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </button>
              <button
                type="button"
                className="erp-btn-soft"
                disabled={page >= pages || loading}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
