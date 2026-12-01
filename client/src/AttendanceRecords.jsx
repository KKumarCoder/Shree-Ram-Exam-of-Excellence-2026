import React, { useEffect, useRef, useState } from "react";
import {
  Download,
  RefreshCcw,
  Search,
  Pencil,
  Trash2,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Award,
  Send,
  Eye,
  CheckCircle2,
  Clock3,
} from "lucide-react";
import { api, downloadBlob } from "./api.js";
import { notify } from "./notifications.js";
import { supportedClasses } from "./portalData.js";
import { ResponsiveFilterSheet } from "./components/ResponsiveUI.jsx";
import "./attendance.css";
import "./admin-records.css";

const initial = {
  search: "",
  studentClass: "",
  attendance: "",
  from: "",
  to: "",
  page: 1,
  limit: 5,
};
const dateLabel = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const istInput = (value) =>
  new Date(new Date(value).getTime() + 330 * 60000).toISOString().slice(0, 16);
export function AttendanceRecords({
  refreshKey,
  canEdit,
  onUnauthorized,
  onChanged,
  delayHours: propDelayHours,
}) {
  const [delayHours, setDelayHours] = useState(propDelayHours ?? 4);
  const [filters, setFilters] = useState(initial),
    [search, setSearch] = useState("");
  const [data, setData] = useState({
    items: [],
    total: 0,
    present: 0,
    notCheckedIn: 0,
    pages: 0,
  });

  useEffect(() => {
    if (propDelayHours != null) {
      setDelayHours(propDelayHours);
    } else {
      api
        .get("/settings")
        .then((r) => {
          if (r.data?.certificateDelayHours != null) {
            setDelayHours(r.data.certificateDelayHours);
          }
        })
        .catch(() => {});
    }
  }, [propDelayHours, refreshKey]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const [exporting, setExporting] = useState(""),
    [target, setTarget] = useState(null),
    [reason, setReason] = useState("");
  const [time, setTime] = useState(""),
    [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState("");
  const [sendingCertId, setSendingCertId] = useState("");
  const [runningWorker, setRunningWorker] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const dialog = useRef(null),
    saveLock = useRef(false),
    exportLock = useRef(false);

  async function sendCertificate(studentId) {
    if (sendingCertId) return;
    setSendingCertId(studentId);
    try {
      const res = await api.post(`/admin/certificate/send/${studentId}`);
      notify.success("Certificate sent");
      setRevision((v) => v + 1);
      onChanged?.();
    } catch (err) {
      notify.error("Certificate failed");
    } finally {
      setSendingCertId("");
    }
  }

  async function triggerWorker() {
    if (runningWorker) return;
    setRunningWorker(true);
    try {
      const res = await api.post("/admin/certificate/process-eligible");
      if (res.data.processed > 0) {
        notify.success(`Certificates sent: ${res.data.successCount}`);
      } else {
        notify.info("No eligible students");
      }
      setRevision((v) => v + 1);
    } catch (err) {
      notify.error("Batch dispatch failed");
    } finally {
      setRunningWorker(false);
    }
  }

  function previewCertificate(studentId) {
    window.open(`/api/admin/certificate/preview/${studentId}`, "_blank");
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api
      .get("/admin/attendance", { params: filters, signal: controller.signal })
      .then(({ data: result }) => {
        if (controller.signal.aborted) return;
        const pages = Math.max(1, result.pages);
        if (filters.page > pages) {
          setFilters((f) => ({ ...f, page: pages }));
          return;
        }
        setData(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          if (e.status === 401) onUnauthorized();
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, refreshKey, revision]);
  useEffect(() => {
    if (target && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [target]);
  const change = (key, value) =>
    setFilters((f) => ({ ...f, [key]: value, page: 1 }));
  function open(student, remove = false) {
    setTarget({ student, remove });
    setTime(istInput(student.checkInAt || new Date()));
    setReason("");
    setSaveError("");
  }
  function close() {
    if (saveLock.current) return;
    dialog.current.close();
    setTarget(null);
  }
  async function save(event) {
    event.preventDefault();
    if (saveLock.current || !target) return;
    saveLock.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const body = {
        expectedCheckInAt: target.student.checkInAt || null,
        reason: reason.trim(),
      };
      if (!target.remove)
        body.checkInAt = new Date(`${time}:00+05:30`).toISOString();
      const url = `/admin/attendance/${target.student.id}`;
      const result = target.remove
        ? await api.delete(url, { data: body })
        : await api.patch(url, body);
      notify.success(result.data.message);
      dialog.current.close();
      setTarget(null);
      onChanged?.();
    } catch (e) {
      setSaveError(e.message);
      if (e.status === 401) onUnauthorized();
    } finally {
      saveLock.current = false;
      setSaving(false);
      setRevision((v) => v + 1);
    }
  }
  async function download(format) {
    if (exportLock.current) return;
    exportLock.current = true;
    setExporting(format);
    try {
      const result = await api.get(`/admin/attendance/export.${format}`, {
        params: filters,
        responseType: "blob",
        timeout: 60000,
      });
      downloadBlob(result.data, `shree-attendance.${format}`);
      notify.success("Attendance exported");
    } catch (e) {
      notify.error(e.message);
      if (e.status === 401) onUnauthorized();
    } finally {
      exportLock.current = false;
      setExporting("");
    }
  }
  const pages = Math.max(1, data.pages);
  return (
    <section className="attendance-records" aria-label="Attendance records">
      <div className="attendance-heading">
        <div>
          <span className="records-kicker">EXAM DAY REGISTER</span>
          <h2>Attendance</h2>
          <p>Filter, review and export student check-ins.</p>
        </div>
        <button
          className="btn light"
          disabled={loading}
          onClick={() => setRevision((v) => v + 1)}
        >
          <RefreshCcw size={16} /> Refresh list
        </button>
      </div>
      <div className="attendance-metrics" aria-live="polite">
        <div>
          <strong>{data.total}</strong>
          <span>Matching students</span>
        </div>
        <div>
          <strong>{data.present}</strong>
          <span>Present</span>
        </div>
        <div>
          <strong>{data.notCheckedIn}</strong>
          <span>Not checked in</span>
        </div>
      </div>
      <form
        className="records-filters attendance-filters"
        onSubmit={(e) => {
          e.preventDefault();
          change("search", search.trim());
        }}
      >
        <label className="records-search">
          <span>Search student / registration</span>
          <div>
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, reference, guardian or mobile"
            />
            <button type="submit" aria-label="Search attendance">
              <Search size={16} />
            </button>
          </div>
        </label>
        <div className="resp-filter-desktop-bar">
          <label>
            <span>Class</span>
            <select
              aria-label="Attendance class"
              value={filters.studentClass}
              onChange={(e) => change("studentClass", e.target.value)}
            >
              <option value="">All classes</option>
              {supportedClasses.map((studentClass) => (
                <option key={studentClass}>{studentClass}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Attendance</span>
            <select
              value={filters.attendance}
              onChange={(e) => change("attendance", e.target.value)}
            >
              <option value="">All students</option>
              <option value="PRESENT">Present</option>
              <option value="NOT_CHECKED_IN">Not checked in</option>
            </select>
          </label>
          <label>
            <span>Check-in from (IST)</span>
            <input
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => change("from", e.target.value)}
            />
          </label>
          <label>
            <span>Check-in to (IST)</span>
            <input
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) => change("to", e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn light"
            onClick={() => {
              setFilters(initial);
              setSearch("");
            }}
          >
            Reset filters
          </button>
        </div>
        <div className="resp-filter-mobile-bar">
          <ResponsiveFilterSheet
            open={filterSheetOpen}
            onOpen={() => setFilterSheetOpen(true)}
            onClose={() => setFilterSheetOpen(false)}
            activeCount={[filters.studentClass, filters.attendance, filters.from, filters.to].filter(Boolean).length}
            title="Filter Attendance"
            onReset={() => {
              setFilters(initial);
              setSearch("");
            }}
          >
            <label>
              <span>Class</span>
              <select
                value={filters.studentClass}
                onChange={(e) => change("studentClass", e.target.value)}
              >
                <option value="">All classes</option>
                {supportedClasses.map((studentClass) => (
                  <option key={studentClass}>{studentClass}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Attendance</span>
              <select
                value={filters.attendance}
                onChange={(e) => change("attendance", e.target.value)}
              >
                <option value="">All students</option>
                <option value="PRESENT">Present</option>
                <option value="NOT_CHECKED_IN">Not checked in</option>
              </select>
            </label>
            <label>
              <span>Check-in from (IST)</span>
              <input
                type="date"
                value={filters.from}
                max={filters.to || undefined}
                onChange={(e) => change("from", e.target.value)}
              />
            </label>
            <label>
              <span>Check-in to (IST)</span>
              <input
                type="date"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(e) => change("to", e.target.value)}
              />
            </label>
          </ResponsiveFilterSheet>
        </div>
      </form>
      {(filters.from || filters.to) && (
        <p className="attendance-note">
          Date filters apply to check-in time. Students who have not checked in
          have no check-in date.
        </p>
      )}
      <div className="records-toolbar">
        <span>
          {loading
            ? "Loading attendance…"
            : `${data.total} matching students · exports include all matching pages`}
        </span>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            type="button"
            className="btn light"
            disabled={loading || runningWorker}
            onClick={triggerWorker}
            title={`Scan attendance & dispatch certificates to students who checked in over ${delayHours} hour(s) ago`}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            {runningWorker ? (
              <Loader2 size={16} className="admin-spin" />
            ) : (
              <Award size={16} />
            )}
            Process {delayHours}h Certificates
          </button>
          {["xlsx", "pdf"].map((format) => (
            <button
              key={format}
              className={`btn attendance-export ${format}`}
              disabled={loading || !!error || !!exporting}
              onClick={() => download(format)}
            >
              {exporting === format ? (
                <Loader2 size={16} className="admin-spin" />
              ) : (
                <Download size={16} />
              )}
              {format === "xlsx" ? "Excel" : "PDF"}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <div className="records-error" role="alert">
          {error}
          <button
            className="btn light"
            onClick={() => setRevision((v) => v + 1)}
          >
            Retry
          </button>
        </div>
      )}
      <div className="table-scroll records-table resp-desktop-only" aria-busy={loading}>
        <table>
          <thead>
            <tr>
              <th>Student</th>
              <th>Registration</th>
              <th>Class</th>
              <th>Attendance</th>
              <th>Check-in (IST)</th>
              <th>Certificate (Auto {delayHours}h)</th>
              {canEdit && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {data.items.map((student) => (
              <tr key={student.id}>
                <td>
                  <strong>{student.studentName}</strong>
                  <small>{student.guardianName}</small>
                </td>
                <td>{student.registrationNumber || student.applicationRef}</td>
                <td>{student.studentClass}</td>
                <td>
                  <span
                    className={`status-pill ${student.checkInAt ? "present" : "absent"}`}
                  >
                    {student.checkInAt ? "Present" : "Not checked in"}
                  </span>
                </td>
                <td>{dateLabel(student.checkInAt)}</td>
                <td>
                  {student.certificateIssuedAt ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                      <span
                        className="status-pill present"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          width: "fit-content",
                        }}
                      >
                        <CheckCircle2 size={12} /> Issued & Delivered
                      </span>
                      <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                        {student.certificateNumber || "Official Cert"}
                      </small>
                    </div>
                  ) : student.checkInAt ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                      <span
                        className="status-pill"
                        style={{
                          background: "var(--warn-bg, #fef3c7)",
                          color: "var(--warn-fg, #92400e)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          width: "fit-content",
                        }}
                      >
                        <Clock3 size={12} /> Pending (Auto {delayHours}h)
                      </span>
                      <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                        {new Date(student.checkInAt).getTime() + delayHours * 3600000 <= Date.now()
                          ? "Due for auto-dispatch"
                          : `Auto-send at ${new Date(new Date(student.checkInAt).getTime() + delayHours * 3600000).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}`}
                      </small>
                    </div>
                  ) : (
                    <span style={{ color: "var(--muted)", fontSize: "12px" }}>
                      Awaiting exam check-in
                    </span>
                  )}
                </td>
                {canEdit && (
                  <td>
                    <div className="record-actions">
                      {student.checkInAt ? (
                        <>
                          <button
                            type="button"
                            className="admin-action-btn view-btn"
                            onClick={() => previewCertificate(student.id)}
                            title="Preview Certificate PDF"
                            aria-label="Preview Certificate PDF"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn remind-btn"
                            disabled={sendingCertId === student.id}
                            onClick={() => sendCertificate(student.id)}
                            title={
                              student.certificateIssuedAt
                                ? "Resend Certificate to WhatsApp"
                                : "Send certificate right now to WhatsApp"
                            }
                            aria-label="Send Certificate to WhatsApp"
                          >
                            {sendingCertId === student.id ? (
                              <Loader2 size={15} className="admin-spin" />
                            ) : (
                              <Send size={15} />
                            )}
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn edit-btn"
                            disabled={loading || !!error || saving}
                            onClick={() => open(student)}
                            title="Edit check-in time"
                            aria-label="Edit check-in time"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn delete-btn"
                            disabled={loading || !!error || saving}
                            onClick={() => open(student, true)}
                            title="Delete attendance entry"
                            aria-label="Delete attendance entry"
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="admin-action-btn approve-btn"
                          disabled={loading || !!error || saving}
                          onClick={() => open(student)}
                          title="Mark student present"
                          aria-label="Mark student present"
                        >
                          <UserCheck size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!data.items.length && (
          <div className="records-empty">
            <UserCheck size={28} />
            <strong>
              {loading
                ? "Loading attendance…"
                : error
                  ? "Attendance unavailable"
                  : "No matching students"}
            </strong>
            <p>Adjust your filters or reset to view all confirmed students.</p>
          </div>
        )}
      </div>

      {/* Mobile Cards View (<= 767px) */}
      <div className="resp-mobile-only" aria-busy={loading} style={{ marginTop: "12px" }}>
        {!data.items.length ? (
          <div className="records-empty">
            <UserCheck size={28} />
            <strong>
              {loading
                ? "Loading attendance…"
                : error
                  ? "Attendance unavailable"
                  : "No matching students"}
            </strong>
            <p>Adjust your filters or reset to view all confirmed students.</p>
          </div>
        ) : (
          <div className="resp-card-list">
            {data.items.map((student) => (
              <article key={student.id} className="resp-record-card">
                <div className="resp-record-card-head">
                  <div>
                    <h4 className="resp-record-card-title">{student.studentName}</h4>
                    <span className="resp-record-card-sub">
                      {student.guardianName} · Class {student.studentClass}
                    </span>
                  </div>
                  <span className={`status-pill ${student.checkInAt ? "present" : "absent"}`}>
                    {student.checkInAt ? "Present" : "Not checked in"}
                  </span>
                </div>
                <div className="resp-record-card-meta">
                  <div className="resp-record-meta-item">
                    <span>Reg / Ref</span>
                    <strong>{student.registrationNumber || student.applicationRef}</strong>
                  </div>
                  <div className="resp-record-meta-item">
                    <span>Check-in (IST)</span>
                    <strong>{dateLabel(student.checkInAt)}</strong>
                  </div>
                  <div className="resp-record-meta-item" style={{ gridColumn: "1 / -1" }}>
                    <span>Certificate</span>
                    <strong>
                      {student.certificateIssuedAt
                        ? `Issued (${student.certificateNumber || "Official Cert"})`
                        : student.checkInAt
                          ? `Pending Auto ${delayHours}h`
                          : "Awaiting exam check-in"}
                    </strong>
                  </div>
                </div>
                {canEdit && (
                  <div className="resp-record-card-actions">
                    {student.checkInAt ? (
                      <>
                        <button
                          type="button"
                          className="admin-action-btn view-btn"
                          onClick={() => previewCertificate(student.id)}
                          title="Preview Certificate PDF"
                          aria-label="Preview Certificate PDF"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="admin-action-btn remind-btn"
                          disabled={sendingCertId === student.id}
                          onClick={() => sendCertificate(student.id)}
                          title="Send Certificate to WhatsApp"
                          aria-label="Send Certificate to WhatsApp"
                        >
                          {sendingCertId === student.id ? (
                            <Loader2 size={15} className="admin-spin" />
                          ) : (
                            <Send size={15} />
                          )}
                        </button>
                        <button
                          type="button"
                          className="admin-action-btn edit-btn"
                          disabled={loading || !!error || saving}
                          onClick={() => open(student)}
                          title="Edit check-in time"
                          aria-label="Edit check-in time"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="admin-action-btn delete-btn"
                          disabled={loading || !!error || saving}
                          onClick={() => open(student, true)}
                          title="Delete attendance entry"
                          aria-label="Delete attendance entry"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="erp-btn-cta"
                        style={{ flex: 1, justifyContent: "center" }}
                        disabled={loading || !!error || saving}
                        onClick={() => open(student)}
                      >
                        <UserCheck size={15} /> Mark Present
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
      <div className="records-pagination">
        <span>
          {data.total
            ? `${(filters.page - 1) * filters.limit + 1}–${Math.min(filters.page * filters.limit, data.total)} of ${data.total}`
            : "0 records"}
        </span>
        <label>
          Rows per page{" "}
          <select
            value={filters.limit}
            onChange={(e) => change("limit", Number(e.target.value))}
          >
            {[5, 10, 25, 50, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <nav aria-label="Attendance pagination">
          <button
            disabled={loading || filters.page === 1}
            onClick={() => change("page", 1)}
          >
            First
          </button>
          <button
            aria-label="Previous attendance page"
            disabled={loading || filters.page === 1}
            onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            Page {filters.page} of {pages}
          </span>
          <button
            aria-label="Next attendance page"
            disabled={loading || filters.page >= pages}
            onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
          >
            <ChevronRight size={16} />
          </button>
          <button
            disabled={loading || filters.page >= pages}
            onClick={() => setFilters((f) => ({ ...f, page: pages }))}
          >
            Last
          </button>
        </nav>
      </div>
      <dialog
        ref={dialog}
        className="review-dialog attendance-dialog"
        onCancel={(e) => {
          if (saveLock.current) e.preventDefault();
          else setTarget(null);
        }}
        onClose={() => {
          if (!saveLock.current) setTarget(null);
        }}
        aria-labelledby="attendance-edit-title"
      >
        <form onSubmit={save}>
          <span className="records-kicker">ATTENDANCE CORRECTION</span>
          <h2 id="attendance-edit-title">
            {target?.remove
              ? "Delete attendance entry?"
              : target?.student.checkInAt
                ? "Edit attendance"
                : "Mark student present"}
          </h2>
          <p>
            {target?.student.studentName} · {target?.student.registrationNumber}
          </p>
          {target?.remove ? (
            <p>
              The student will be marked “Not checked in”. Their registration
              and payment remain unchanged.
            </p>
          ) : (
            <label>
              <span>Check-in date and time (India / IST)</span>
              <input
                type="datetime-local"
                value={time}
                max={istInput(new Date())}
                onChange={(e) => setTime(e.target.value)}
                required
              />
            </label>
          )}
          <label>
            <span>Reason for correction</span>
            <textarea
              autoFocus
              required
              minLength={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this attendance entry needs changing"
            />
          </label>
          <small>Changes are recorded in the admin audit history.</small>
          {saveError && (
            <p role="alert" className="records-error">
              {saveError}
            </p>
          )}
          <div className="dialog-actions">
            <button
              type="button"
              className="btn light"
              disabled={saving}
              onClick={close}
            >
              Cancel
            </button>
            <button
              className={`btn ${target?.remove ? "reject-submit" : "primary"}`}
              disabled={saving || reason.trim().length < 3}
            >
              {saving
                ? "Saving…"
                : target?.remove
                  ? "Delete attendance"
                  : "Save attendance"}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
