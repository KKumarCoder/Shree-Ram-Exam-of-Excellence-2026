import React, { useState, useEffect, useRef } from "react";
import {
  Check,
  CheckCircle2,
  Printer,
  Search,
  X,
  ShieldCheck,
  Image as ImageIcon,
  RotateCcw,
  Download,
  Upload,
  Camera,
} from "lucide-react";
import { api } from "./api.js";
import { notify } from "./notifications.js";
import {
  loadRazorpayScript,
  openRazorpayCheckout,
  InAppBrowserNotice,
} from "./razorpayHelper.jsx";
import { CameraPhotoModal, normalizePhotoFile } from "./CameraPhotoModal.jsx";
import "./shree-expo-live.css";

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

export function ShreeExpoLive() {
  const [form, setForm] = useState({
    studentName: "",
    studentClass: "Class 6",
    fatherName: "",
    phone: "",
    gender: "MALE",
    address: "",
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmedDoc, setConfirmedDoc] = useState(null);
  const [paymentError, setPaymentError] = useState("");
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const nativeCameraInputRef = useRef(null);

  const handleSelectedPhotoFile = async (rawFile) => {
    if (!rawFile) return;
    try {
      const processed = await normalizePhotoFile(rawFile);
      if (
        !processed ||
        !["image/jpeg", "image/png"].includes(processed.type) ||
        processed.size > 5 * 1024 * 1024
      ) {
        notify.error("Please upload a JPG or PNG image under 5 MB.");
        setPhoto(null);
        setPhotoPreview(null);
        return;
      }
      setPhoto(processed);
      setPhotoPreview(URL.createObjectURL(processed));
      setFieldErrors((prev) => ({ ...prev, photo: "" }));
    } catch (err) {
      notify.error(err?.message || "Could not process selected photo.");
      setPhoto(null);
      setPhotoPreview(null);
    }
  };

  // Modals
  const [posterOpen, setPosterOpen] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResults, setLookupResults] = useState(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.title = "Shree Expo 2027 | Registration Form (₹500)";
    loadRazorpayScript();

    try {
      const savedPhone = localStorage.getItem("shree_last_phone");
      if (savedPhone) {
        setForm((prev) => ({ ...prev, phone: savedPhone }));
      }
      const params = new URLSearchParams(window.location.search);
      const passRef = params.get("pass");
      const paidFlag = params.get("paid");
      const errMsg = params.get("payment_error");

      if (passRef) {
        api
          .get(`/expo/registration/${encodeURIComponent(passRef.trim())}`)
          .then(({ data }) => {
            if (
              data?.registration &&
              data.registration.status === "CONFIRMED"
            ) {
              setConfirmedDoc(data.registration);
              if (paidFlag === "1") {
                notify.success(
                  "Payment successful! Shree Expo 2027 Pass generated."
                );
              }
            }
          })
          .catch(() => {});
      } else if (errMsg) {
        setPaymentError(errMsg);
        notify.error(errMsg);
      }
    } catch { }
  }, []);

  const validate = () => {
    const errs = {};
    if (!form.studentName.trim() || form.studentName.trim().length < 2) {
      errs.studentName = "Please enter student's full name.";
    }
    if (!form.studentClass.trim()) {
      errs.studentClass = "Please select student's class.";
    }
    if (!form.fatherName.trim() || form.fatherName.trim().length < 2) {
      errs.fatherName = "Please enter father's / guardian's name.";
    }
    const cleanPhone = form.phone.replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      errs.phone = "Enter a valid 10-digit WhatsApp mobile number.";
    }
    if (!form.address.trim() || form.address.trim().length < 3) {
      errs.address = "Please enter complete residential address / village / city.";
    }
    if (!photo) {
      errs.photo = "Please upload or click student's passport-size photo.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      notify.error("Please fill in all required fields marked with (*).");
      return;
    }

    setPaymentError("");
    setSubmitting(true);
    try {
      try {
        localStorage.setItem("shree_last_phone", form.phone.trim());
      } catch { }

      const { data: orderData } = await api.post("/expo/order", {
        ...form,
        phone: form.phone.replace(/\D/g, "").slice(-10),
      });

      if (!orderData?.orderId) {
        throw new Error("Could not initialize payment order.");
      }

      if (photo) {
        const fd = new FormData();
        fd.append("registrationId", String(orderData.registrationId));
        fd.append("orderId", String(orderData.orderId));
        fd.append("photo", photo);
        await api.post("/expo/photo", fd, { timeout: 45000 });
      }

      await openRazorpayCheckout({
        orderId: orderData.orderId,
        keyId: orderData.key,
        amount: orderData.amount,
        currency: orderData.currency || "INR",
        name: "Shree Ram Public School",
        description: `Shree Expo 2027 Registration Fee — ${orderData.studentName}`,
        prefill: {
          name: orderData.studentName,
          contact: orderData.phone,
        },
        callbackUrl: `${window.location.origin}/api/expo/callback`,
        verifyPayment: async ({ orderId, paymentId, signature }) => {
          const { data: verifyData } = await api.post("/expo/verify", {
            registrationId: orderData.registrationId,
            orderId,
            paymentId,
            signature,
          });
          if (!verifyData?.registration) {
            throw new Error("Payment verification response incomplete.");
          }
          return verifyData.registration;
        },
        reconcilePayment: async (orderId) => {
          const { data: recData } = await api.post("/expo/reconcile", {
            registrationId: orderData.registrationId,
            orderId,
          });
          return recData?.confirmed ? recData.registration : null;
        },
        onConfirmed: (reg) => {
          setConfirmedDoc(reg);
          notify.success(
            "Payment successful! Shree Expo 2027 Pass generated."
          );
          window.scrollTo({ top: 0, behavior: "smooth" });
        },
        onDismiss: () => {
          notify.info(
            "Payment window closed. You can complete registration anytime."
          );
        },
        onError: (desc) => {
          notify.error(desc || "Payment failed. Please try again.");
        },
      });
    } catch (err) {
      notify.error(err.message || "Failed to start registration.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    const clean = lookupPhone.replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(clean)) {
      notify.error("Please enter a valid 10-digit mobile number.");
      return;
    }

    setLookupLoading(true);
    try {
      const { data } = await api.post("/expo/lookup", { phone: clean });
      if (data?.registrations?.length) {
        setLookupResults(data.registrations);
      } else {
        notify.error("No confirmed registrations found for this mobile number.");
      }
    } catch (err) {
      notify.error(err.message || "No registration found.");
    } finally {
      setLookupLoading(false);
    }
  };

  return (
    <main className="expo-page">
      <div className="expo-shell">
        {/* Compact Event Summary & Action Strip */}
        <div className="expo-event-strip">
          <div className="expo-strip-left">
            <img
              src="/images/shree-expo-2027-poster.jpg"
              alt="Shree Expo 2027 Poster"
              className="expo-strip-thumb"
              onClick={() => setPosterOpen(true)}
              title="Click to enlarge event poster"
            />
            <div className="expo-strip-meta">
              <strong>Shree Expo 2027 · Shree Ram Public School × ANVAYROBO</strong>
              <span>📅 12th Jan 2027 · Robotics, Science & AI Showcase · Fee: ₹500</span>
            </div>
          </div>

          <div className="expo-strip-actions">
            <button
              type="button"
              className="expo-pill-btn"
              onClick={() => setPosterOpen(true)}
            >
              <ImageIcon size={14} /> View Poster
            </button>

            <button
              type="button"
              className="expo-pill-btn"
              onClick={() => {
                setLookupOpen(true);
                setLookupResults(null);
              }}
            >
              <Search size={14} /> Find / Reprint Pass
            </button>
          </div>
        </div>

        {/* CONFIRMED ENTRY PASS VIEW */}
        {confirmedDoc ? (
          <section className="expo-pass-wrapper">
            <div className="expo-pass-ticket">
              <div className="expo-pass-top">
                <div className="expo-pass-top-left">
                  <img src="/images/school-logo.png" alt="School crest" />
                  <div>
                    <h3>SHREE RAM PUBLIC SCHOOL</h3>
                    <span>Official Entry Pass · Shree Expo 2027</span>
                  </div>
                </div>

                <div className="expo-pass-reg-box">
                  <small>REGISTRATION ID</small>
                  <strong>{confirmedDoc.registrationNumber}</strong>
                </div>
              </div>

              <div className="expo-pass-body">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "14px",
                    flexWrap: "wrap",
                  }}
                >
                  <div className="expo-pass-event-title" style={{ flex: 1 }}>
                    <h2>SHREE EXPO 2027 — ENTRY CONFIRMED</h2>
                    <p>
                      Bridging the Gap to Tomorrow's Classroom | Explore • Build •
                      Innovate
                    </p>
                  </div>
                  {confirmedDoc.photo?.publicId && (
                    <img
                      src={`/api/expo/photo/${encodeURIComponent(
                        confirmedDoc.registrationNumber || confirmedDoc._id
                      )}?t=${Date.now()}`}
                      alt={`${confirmedDoc.studentName} photo`}
                      style={{
                        width: "74px",
                        height: "84px",
                        objectFit: "cover",
                        borderRadius: "8px",
                        border: "2px solid #073657",
                        flexShrink: 0,
                      }}
                    />
                  )}
                </div>

                <div className="expo-pass-grid">
                  <div className="expo-pass-field">
                    <label>Student Name</label>
                    <strong>{confirmedDoc.studentName}</strong>
                  </div>

                  <div className="expo-pass-field">
                    <label>Class</label>
                    <strong>{confirmedDoc.studentClass}</strong>
                  </div>

                  <div className="expo-pass-field">
                    <label>Father's / Guardian Name</label>
                    <strong>{confirmedDoc.fatherName}</strong>
                  </div>

                  <div className="expo-pass-field">
                    <label>Contact Phone</label>
                    <strong>+91 {confirmedDoc.phone}</strong>
                  </div>

                  <div className="expo-pass-field">
                    <label>Gender</label>
                    <strong>{confirmedDoc.gender}</strong>
                  </div>

                  <div className="expo-pass-field">
                    <label>Registration Fee</label>
                    <strong style={{ color: "#16a34a" }}>
                      ₹{confirmedDoc.fee} (
                      {confirmedDoc.paymentMode === "cash" ||
                      confirmedDoc.paymentMode === "admin_manual"
                        ? "PAID IN CASH"
                        : "PAID ONLINE"}
                      )
                    </strong>
                  </div>

                  <div className="expo-pass-field" style={{ gridColumn: "1 / -1" }}>
                    <label>Address / Village / City</label>
                    <strong>{confirmedDoc.address}</strong>
                  </div>

                  <div className="expo-pass-schedule">
                    <label>📅 Event Date, Time &amp; Venue</label>
                    <strong>
                      12th January 2027 · 8:00 AM onwards · Shree Ram Public School Campus
                    </strong>
                    <span
                      style={{
                        display: "block",
                        marginTop: "6px",
                        fontSize: "0.78rem",
                        color: "#16a34a",
                        fontWeight: 600,
                      }}
                    >
                      ✅ Official Admit Card PDF has been sent to +91 {confirmedDoc.phone} on WhatsApp.
                    </span>
                  </div>
                </div>
              </div>

              <div className="expo-pass-foot">
                <div>
                  Payment Ref:{" "}
                  <code>{confirmedDoc.razorpayPaymentId || "Verified"}</code>
                </div>
                <div
                  style={{
                    fontWeight: 700,
                    color: "#16a34a",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <CheckCircle2 size={16} /> Verified Entry Pass
                </div>
              </div>
            </div>

            <div className="expo-pass-btns">
              <a
                href={`/api/expo/admit-card/${encodeURIComponent(
                  confirmedDoc.registrationNumber || confirmedDoc._id
                )}.pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn primary"
                style={{ textDecoration: "none" }}
              >
                <Download size={16} /> Download Admit Card (PDF)
              </a>

              <button
                type="button"
                className="btn light"
                onClick={() => window.print()}
              >
                <Printer size={16} /> Print Pass
              </button>

              <button
                type="button"
                className="btn light"
                onClick={() => {
                  setConfirmedDoc(null);
                  setPhoto(null);
                  setPhotoPreview(null);
                  setForm({
                    studentName: "",
                    studentClass: "Class 6",
                    fatherName: "",
                    phone: "",
                    gender: "MALE",
                    address: "",
                  });
                }}
              >
                <RotateCcw size={15} /> Register Another Student
              </button>
            </div>
          </section>
        ) : (
          /* CLEAN STRUCTURED PAPER REGISTRATION FORM */
          <section className="expo-paper-sheet">
            <div className="expo-paper-frame">
              {/* Centered Title & Subtitle */}
              <div className="expo-sheet-header">
                <div className="expo-sheet-school">
                  <img src="/images/school-logo.png" alt="School Crest" />
                  <span>Shree Ram Public School × ANVAYROBO</span>
                </div>
                <h1 className="expo-sheet-title">REGISTRATION FORM</h1>
                <hr className="expo-title-rule" />
                <p className="expo-sheet-subtitle">
                  Shree Expo 2027 — Bridging the Gap to Tomorrow's Classroom
                  (Robotics, Science &amp; AI Showcase). Fill in the details
                  below and complete registration with ₹500 online fee.
                </p>
              </div>

              <form onSubmit={handleSubmit} noValidate>
                {/* SECTION 1 BAR: STUDENT DETAILS */}
                <div className="expo-section-bar" style={{ marginTop: 0 }}>
                  STUDENT DETAILS
                </div>

                <div className="expo-rows-stack">
                  {/* 1. Student Name */}
                  <div
                    className={`expo-field-row ${fieldErrors.studentName ? "has-error" : ""}`}
                  >
                    <label htmlFor="studentName" className="expo-row-label">
                      <span>Name</span>
                      <span className="req">*</span>
                    </label>
                    <div className="expo-row-control">
                      <input
                        id="studentName"
                        type="text"
                        required
                        placeholder="Student Full Name"
                        className="expo-row-input"
                        value={form.studentName}
                        onChange={(e) => {
                          setForm({
                            ...form,
                            studentName: e.target.value.toUpperCase(),
                          });
                          if (fieldErrors.studentName)
                            setFieldErrors({ ...fieldErrors, studentName: "" });
                        }}
                      />
                      {fieldErrors.studentName && (
                        <span className="expo-row-err">
                          {fieldErrors.studentName}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 2. Class */}
                  <div
                    className={`expo-field-row ${fieldErrors.studentClass ? "has-error" : ""}`}
                  >
                    <label htmlFor="studentClass" className="expo-row-label">
                      <span>Class</span>
                      <span className="req">*</span>
                    </label>
                    <div className="expo-row-control">
                      <select
                        id="studentClass"
                        className="expo-row-select"
                        value={form.studentClass}
                        onChange={(e) => {
                          setForm({ ...form, studentClass: e.target.value });
                          if (fieldErrors.studentClass)
                            setFieldErrors({ ...fieldErrors, studentClass: "" });
                        }}
                      >
                        {CLASS_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.studentClass && (
                        <span className="expo-row-err">
                          {fieldErrors.studentClass}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 3. Gender */}
                  <div className="expo-field-row">
                    <span className="expo-row-label">
                      <span>Gender</span>
                      <span className="req">*</span>
                    </span>
                    <div className="expo-row-control">
                      <div
                        className="expo-checkbox-row"
                        role="radiogroup"
                        aria-label="Gender"
                      >
                        {[
                          { val: "MALE", label: "Male" },
                          { val: "FEMALE", label: "Female" },
                          { val: "OTHER", label: "Other" },
                        ].map((g) => {
                          const isChecked = form.gender === g.val;
                          return (
                            <button
                              key={g.val}
                              type="button"
                              role="radio"
                              aria-checked={isChecked}
                              className={`expo-checkbox-opt ${isChecked ? "checked" : ""}`}
                              onClick={() => setForm({ ...form, gender: g.val })}
                            >
                              <span className="expo-square-box">
                                {isChecked && <Check size={11} strokeWidth={3.5} />}
                              </span>
                              <span>{g.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* 3b. Student Passport-Size Photo */}
                  <div
                    className={`expo-field-row ${fieldErrors.photo ? "has-error" : ""}`}
                  >
                    <label className="expo-row-label">
                      <span>Student Photo</span>
                      <span className="req">*</span>
                    </label>
                    <div className="expo-row-control">
                      <div className="shree-photo-row">
                        <label
                          className="shree-photo-card"
                          htmlFor="expo-student-photo-input"
                        >
                          <input
                            id="expo-student-photo-input"
                            type="file"
                            accept="image/jpeg,image/png,image/*"
                            style={{ display: "none" }}
                            onChange={(e) => {
                              const file = e.target.files?.[0] || null;
                              e.target.value = "";
                              if (file) handleSelectedPhotoFile(file);
                            }}
                          />
                          {photoPreview ? (
                            <img
                              src={photoPreview}
                              alt="Student preview"
                              className="shree-photo-thumb"
                            />
                          ) : (
                            <div className="shree-photo-badge">
                              <Upload size={14} />
                            </div>
                          )}
                          <div className="shree-photo-meta">
                            <span className="shree-photo-title">
                              {photo
                                ? photo.name
                                : "Upload or click photo"}
                            </span>
                            <span className="shree-photo-hint">
                              Passport photo (Admit Card)
                            </span>
                          </div>
                          <span className="shree-photo-btn">
                            {photo ? "Change" : "Browse"}
                          </span>
                        </label>
                        <button
                          type="button"
                          className="shree-photo-camera-btn"
                          title="Open Camera to Click Student Photo"
                          aria-label="Open Camera to Click Student Photo"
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
                            const file = e.target.files?.[0] || null;
                            e.target.value = "";
                            if (file) handleSelectedPhotoFile(file);
                          }}
                        />
                      </div>
                      {fieldErrors.photo && (
                        <span className="expo-row-err">{fieldErrors.photo}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* SECTION 2 BAR: GUARDIAN & CONTACT DETAILS */}
                <div className="expo-section-bar">CONTACT DETAILS</div>

                <div className="expo-rows-stack">
                  {/* 4. Father's Name */}
                  <div
                    className={`expo-field-row ${fieldErrors.fatherName ? "has-error" : ""}`}
                  >
                    <label htmlFor="fatherName" className="expo-row-label">
                      <span>Father Name</span>
                      <span className="req">*</span>
                    </label>
                    <div className="expo-row-control">
                      <input
                        id="fatherName"
                        type="text"
                        required
                        placeholder="Father / Guardian Name"
                        className="expo-row-input"
                        value={form.fatherName}
                        onChange={(e) => {
                          setForm({
                            ...form,
                            fatherName: e.target.value.toUpperCase(),
                          });
                          if (fieldErrors.fatherName)
                            setFieldErrors({ ...fieldErrors, fatherName: "" });
                        }}
                      />
                      {fieldErrors.fatherName && (
                        <span className="expo-row-err">
                          {fieldErrors.fatherName}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 5. Phone Number */}
                  <div
                    className={`expo-field-row ${fieldErrors.phone ? "has-error" : ""}`}
                  >
                    <label htmlFor="phone" className="expo-row-label">
                      <span>Phone No.</span>
                      <span className="req">*</span>
                    </label>
                    <div className="expo-row-control">
                      <input
                        id="phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        placeholder="10-digit WhatsApp Number"
                        className="expo-row-input"
                        value={form.phone}
                        onChange={(e) => {
                          const val = e.target.value
                            .replace(/\D/g, "")
                            .slice(0, 10);
                          setForm({ ...form, phone: val });
                          if (fieldErrors.phone)
                            setFieldErrors({ ...fieldErrors, phone: "" });
                        }}
                      />
                      {fieldErrors.phone && (
                        <span className="expo-row-err">{fieldErrors.phone}</span>
                      )}
                    </div>
                  </div>

                  {/* 6. Address */}
                  <div
                    className={`expo-field-row ${fieldErrors.address ? "has-error" : ""}`}
                  >
                    <label htmlFor="address" className="expo-row-label">
                      <span>Address</span>
                      <span className="req">*</span>
                    </label>
                    <div className="expo-row-control">
                      <input
                        id="address"
                        type="text"
                        required
                        placeholder="Village / Street, City, District"
                        className="expo-row-input"
                        value={form.address}
                        onChange={(e) => {
                          setForm({
                            ...form,
                            address: e.target.value.toUpperCase(),
                          });
                          if (fieldErrors.address)
                            setFieldErrors({ ...fieldErrors, address: "" });
                        }}
                      />
                      {fieldErrors.address && (
                        <span className="expo-row-err">
                          {fieldErrors.address}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* SECTION 3 BAR: OTHER INFORMATIONS */}
                <div className="expo-section-bar">OTHER INFORMATIONS</div>

                <div className="expo-rows-stack">
                  <div className="expo-field-row">
                    <span className="expo-row-label">Event Date</span>
                    <div className="expo-row-control">
                      <span className="expo-static-val">12th January 2027</span>
                    </div>
                  </div>

                  <div className="expo-field-row">
                    <span className="expo-row-label">Venue</span>
                    <div className="expo-row-control">
                      <span className="expo-static-val">
                        Shree Ram Public School
                      </span>
                    </div>
                  </div>

                  <div className="expo-field-row">
                    <span className="expo-row-label">Registration Fee</span>
                    <div className="expo-row-control">
                      <div className="expo-currency-inner">
                        <span className="expo-currency-symbol">₹</span>
                        <span className="expo-currency-amount">500 ONLY</span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="expo-bottom-note">
                  Note: Immediately after completing the ₹500 online payment via
                  UPI, QR, Card or Netbanking, your official Shree Expo 2027
                  Entry Pass (EXPO27-XXXX) will be generated on screen for
                  printing or PDF download.
                </p>

                <InAppBrowserNotice />

                {paymentError && (
                  <div
                    role="alert"
                    style={{
                      background: "#fef2f2",
                      border: "1.5px solid #ef4444",
                      color: "#991b1b",
                      borderRadius: "10px",
                      padding: "10px 14px",
                      marginBottom: "12px",
                      fontSize: "13px",
                      fontWeight: 600,
                    }}
                  >
                    {paymentError}
                  </div>
                )}

                <button
                  type="submit"
                  className="expo-submit-action"
                  disabled={submitting}
                >
                  {submitting ? (
                    "Opening Razorpay Payment..."
                  ) : (
                    <>
                      <ShieldCheck size={18} /> Pay ₹500 &amp; Submit Registration
                    </>
                  )}
                </button>
              </form>

              <div className="expo-sheet-website">
                SHREEOLYMPIAD.SRPSKANHRA.COM
              </div>
            </div>
          </section>
        )}

        {/* POSTER LIGHTBOX MODAL */}
        {posterOpen && (
          <div
            className="expo-modal-overlay"
            onClick={() => setPosterOpen(false)}
          >
            <div
              className="expo-modal-dialog poster-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="expo-modal-x"
                aria-label="Close poster"
                onClick={() => setPosterOpen(false)}
              >
                <X size={18} />
              </button>
              <img
                src="/images/shree-expo-2027-poster.jpg"
                alt="Shree Expo 2027 Official Poster"
                style={{
                  width: "100%",
                  height: "auto",
                  borderRadius: "8px",
                  display: "block",
                }}
              />
            </div>
          </div>
        )}

        {/* LOOKUP MODAL */}
        {lookupOpen && (
          <div
            className="expo-modal-overlay"
            onClick={() => setLookupOpen(false)}
          >
            <div
              className="expo-modal-dialog"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="expo-modal-x"
                aria-label="Close lookup"
                onClick={() => setLookupOpen(false)}
              >
                <X size={18} />
              </button>

              <h3 style={{ margin: "0 0 6px", fontSize: "1.15rem", fontWeight: 800 }}>
                Find Your Expo Pass
              </h3>
              <p
                style={{
                  margin: "0 0 16px",
                  fontSize: "0.85rem",
                  color: "var(--muted)",
                }}
              >
                Enter the registered 10-digit mobile number to reprint your entry
                pass.
              </p>

              <form onSubmit={handleLookup}>
                <div style={{ marginBottom: "12px" }}>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    placeholder="Enter 10-digit mobile number"
                    value={lookupPhone}
                    onChange={(e) =>
                      setLookupPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                    }
                    style={{ width: "100%" }}
                  />
                </div>

                <InAppBrowserNotice />

                {paymentError && (
                  <div
                    role="alert"
                    style={{
                      background: "#fef2f2",
                      border: "1.5px solid #ef4444",
                      color: "#991b1b",
                      borderRadius: "10px",
                      padding: "10px 14px",
                      marginBottom: "12px",
                      fontSize: "13px",
                      fontWeight: 600,
                    }}
                  >
                    {paymentError}
                  </div>
                )}

                <button
                  type="submit"
                  className="expo-submit-action"
                  disabled={lookupLoading}
                >
                  {lookupLoading ? "Searching..." : "Search Registrations"}
                </button>
              </form>

              {lookupResults && (
                <div
                  style={{
                    marginTop: "18px",
                    borderTop: "1px solid var(--edge)",
                    paddingTop: "14px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.78rem",
                      color: "var(--accent)",
                      fontWeight: 700,
                    }}
                  >
                    FOUND {lookupResults.length} REGISTRATION(S):
                  </span>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                      marginTop: "10px",
                    }}
                  >
                    {lookupResults.map((r) => (
                      <div
                        key={r._id}
                        style={{
                          background: "var(--surface-soft)",
                          border: "1px solid var(--edge)",
                          padding: "12px",
                          borderRadius: "8px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <div>
                          <strong
                            style={{
                              display: "block",
                              fontSize: "0.92rem",
                              color: "var(--text)",
                            }}
                          >
                            {r.studentName} ({r.studentClass})
                          </strong>
                          <small style={{ color: "var(--muted)" }}>
                            Pass: {r.registrationNumber}
                          </small>
                        </div>

                        <button
                          type="button"
                          className="btn primary"
                          style={{
                            minHeight: "34px",
                            padding: "6px 14px",
                            fontSize: "0.8rem",
                          }}
                          onClick={() => {
                            setConfirmedDoc(r);
                            setLookupOpen(false);
                          }}
                        >
                          View Pass
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <CameraPhotoModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file, previewUrl) => {
          setPhoto(file);
          setPhotoPreview(previewUrl);
          setFieldErrors((prev) => ({ ...prev, photo: "" }));
          notify.success("Photo clicked! Ready for Admit Card.");
        }}
        onFallbackNativeCamera={() => nativeCameraInputRef.current?.click()}
      />
    </main>
  );
}
export default ShreeExpoLive;
