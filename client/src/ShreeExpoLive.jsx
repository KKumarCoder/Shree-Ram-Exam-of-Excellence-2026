import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Sparkles,
  Calendar,
  MapPin,
  Bot,
  FlaskConical,
  Cpu,
  Lightbulb,
  CreditCard,
  CheckCircle2,
  Printer,
  Search,
  X,
  ShieldCheck,
  User,
  Users,
  Phone,
  Home,
  GraduationCap,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import { api } from "./api.js";
import { notify } from "./notifications.js";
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

  // Lookup modal state
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResults, setLookupResults] = useState(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.title = "Shree Expo 2027 | Registration Form (₹500)";

    // Try prefilling phone from localStorage if previously entered
    try {
      const savedPhone = localStorage.getItem("shree_last_phone");
      if (savedPhone) {
        setForm((prev) => ({ ...prev, phone: savedPhone }));
      }
    } catch {}
  }, []);

  const loadRazorpayScript = () =>
    new Promise((resolve) => {
      if (typeof window === "undefined") return resolve(false);
      if (window.Razorpay) return resolve(true);
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });

  const validate = () => {
    const errs = {};
    if (!form.studentName.trim() || form.studentName.trim().length < 2) {
      errs.studentName = "Please enter student's full name.";
    }
    if (!form.studentClass.trim()) {
      errs.studentClass = "Please select or specify student's class.";
    }
    if (!form.fatherName.trim() || form.fatherName.trim().length < 2) {
      errs.fatherName = "Please enter father's or guardian's name.";
    }
    const cleanPhone = form.phone.replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      errs.phone = "Enter a valid 10-digit Indian WhatsApp mobile number.";
    }
    if (!form.address.trim() || form.address.trim().length < 3) {
      errs.address = "Please enter complete residential address or village / city.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      notify.error("Please fill in all required fields marked with an asterisk (*).");
      return;
    }

    setSubmitting(true);
    try {
      // 1. Ensure Razorpay checkout script is loaded
      const rzpLoaded = await loadRazorpayScript();
      if (!rzpLoaded) {
        throw new Error("Unable to load Razorpay payment gateway. Please check your internet connection.");
      }

      // Save phone for future convenience
      try {
        localStorage.setItem("shree_last_phone", form.phone.trim());
      } catch {}

      // 2. Create Expo Registration draft & Razorpay order
      const { data: orderData } = await api.post("/expo/order", {
        ...form,
        phone: form.phone.replace(/\D/g, "").slice(-10),
      });

      if (!orderData?.orderId) {
        throw new Error("Could not initialize payment order.");
      }

      // 3. Launch Razorpay Checkout Modal
      const options = {
        key: orderData.key,
        amount: orderData.amount, // 50000 paise = ₹500
        currency: orderData.currency || "INR",
        name: "Shree Ram Public School",
        description: `Shree Expo 2027 Registration Fee — ${orderData.studentName}`,
        image: window.location.origin + "/images/school-logo.png",
        order_id: orderData.orderId,
        prefill: {
          name: orderData.studentName,
          contact: orderData.phone,
        },
        theme: {
          color: "#073657",
        },
        modal: {
          backdropclose: false,
          escape: false,
          ondismiss: () => {
            setSubmitting(false);
            notify.info("Payment window closed. You can complete registration anytime.");
          },
        },
        handler: async (response) => {
          try {
            // 4. Verify payment signature on backend
            const { data: verifyData } = await api.post("/expo/verify", {
              registrationId: orderData.registrationId,
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
            });

            if (verifyData?.registration) {
              setConfirmedDoc(verifyData.registration);
              notify.success("Payment successful! Shree Expo 2027 Pass generated.");
              window.scrollTo({ top: 0, behavior: "smooth" });
            } else {
              throw new Error("Payment verification response incomplete.");
            }
          } catch (err) {
            notify.error(err.message || "Failed to verify payment with server.");
          } finally {
            setSubmitting(false);
          }
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp) => {
        setSubmitting(false);
        notify.error(resp.error?.description || "Payment failed. Please try again.");
      });
      rzp.open();
    } catch (err) {
      setSubmitting(false);
      notify.error(err.message || "Failed to start registration.");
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
        {/* Navigation & Header Strip */}
        <div className="expo-nav-bar">
          <div className="expo-school-brand">
            <img src="/images/school-logo.png" alt="School Crest" />
            <span>Shree Ram Public School × ANVAYROBO</span>
          </div>

          <button
            type="button"
            className="expo-find-pass-btn"
            onClick={() => {
              setLookupOpen(true);
              setLookupResults(null);
            }}
          >
            <Search size={14} /> Find / Reprint My Pass
          </button>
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
                <div className="expo-pass-event-title">
                  <h2>SHREE EXPO 2027 — ENTRY CONFIRMED</h2>
                  <p>Bridging the Gap to Tomorrow's Classroom | Explore • Build • Innovate</p>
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
                    <strong style={{ color: "#16a34a" }}>₹{confirmedDoc.fee} (PAID ONLINE)</strong>
                  </div>

                  <div className="expo-pass-field" style={{ gridColumn: "1 / -1" }}>
                    <label>Address / Village / City</label>
                    <strong>{confirmedDoc.address}</strong>
                  </div>

                  <div className="expo-pass-schedule">
                    <label>📅 Event Date & Venue</label>
                    <strong>12th January 2027 · Shree Ram Public School Campus</strong>
                  </div>
                </div>
              </div>

              <div className="expo-pass-foot">
                <div>
                  Payment Ref: <code>{confirmedDoc.razorpayPaymentId || "Verified"}</code>
                </div>
                <div style={{ fontWeight: 700, color: "#16a34a", display: "flex", alignItems: "center", gap: "4px" }}>
                  <CheckCircle2 size={16} /> Verified Entry Pass
                </div>
              </div>
            </div>

            <div className="expo-pass-btns">
              <button
                type="button"
                className="btn primary"
                onClick={() => window.print()}
              >
                <Printer size={16} /> Print / Download Pass
              </button>

              <button
                type="button"
                className="btn light"
                onClick={() => {
                  setConfirmedDoc(null);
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
          <>
            {/* HERO SECTION */}
            <section className="expo-hero-card">
              <div className="expo-badge-row">
                <span className="expo-badge">
                  <Calendar size={14} /> 12th January 2027
                </span>
                <span className="expo-badge">
                  <MapPin size={14} /> Shree Ram Public School
                </span>
                <span className="expo-badge gold">
                  <Sparkles size={14} /> Fee: ₹500 Only
                </span>
              </div>

              <div className="expo-hero-split">
                <div>
                  <h1 className="expo-hero-title">Shree Expo 2027</h1>
                  <p className="expo-hero-tagline">
                    Bridging the Gap to <strong>Tomorrow's Classroom</strong>. Explore, build, and innovate with hands-on AI, Robotics, and scientific exhibits presented in collaboration with <strong>ANVAYROBO</strong>.
                  </p>

                  <a
                    href="#registration-form"
                    className="btn primary"
                    style={{ textDecoration: "none" }}
                  >
                    Register Online (₹500) <ArrowRight size={16} />
                  </a>
                </div>

                <div className="expo-poster-frame">
                  <img
                    src="/images/shree-expo-2027-poster.jpg"
                    alt="Shree Expo 2027 Official Poster"
                    className="expo-poster-img"
                  />
                </div>
              </div>
            </section>

            {/* 4 PILLARS */}
            <section className="expo-pillars-grid">
              <div className="expo-pillar-item">
                <div className="expo-pillar-icon-box">
                  <Bot size={20} />
                </div>
                <div>
                  <h3>Robotics Projects</h3>
                  <p>Smart robots, automated robotic arms, and mechanical inventions.</p>
                </div>
              </div>

              <div className="expo-pillar-item">
                <div className="expo-pillar-icon-box">
                  <FlaskConical size={20} />
                </div>
                <div>
                  <h3>Science Innovations</h3>
                  <p>Working models, green energy prototypes, and science experiments.</p>
                </div>
              </div>

              <div className="expo-pillar-item">
                <div className="expo-pillar-icon-box">
                  <Cpu size={20} />
                </div>
                <div>
                  <h3>Tech Solutions</h3>
                  <p>AI demonstrations, IoT automation, coding kits, and tech displays.</p>
                </div>
              </div>

              <div className="expo-pillar-item">
                <div className="expo-pillar-icon-box">
                  <Lightbulb size={20} />
                </div>
                <div>
                  <h3>Creative Ideas</h3>
                  <p>Problem-solving ideas, young student inventions, and awards.</p>
                </div>
              </div>
            </section>

            {/* CLEAN, SIMPLE, PROFESSIONAL REGISTRATION FORM */}
            <section id="registration-form" className="expo-form-container">
              <div className="expo-form-head">
                <div>
                  <h2>Student Registration Form</h2>
                  <p>Please enter student details carefully to register for Shree Expo 2027.</p>
                </div>

                <div className="expo-price-box">
                  <small>Registration Fee</small>
                  <strong>₹500 <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>ONLY</span></strong>
                </div>
              </div>

              <form onSubmit={handleSubmit} noValidate>
                <div className="expo-form-grid">
                  {/* 1. Student Name */}
                  <div className="expo-form-group">
                    <label htmlFor="studentName" className="expo-input-label">
                      <User size={14} /> Student Full Name <span className="req">*</span>
                    </label>
                    <input
                      id="studentName"
                      type="text"
                      required
                      placeholder="e.g. AARAV SHARMA"
                      className={`expo-ctrl-input ${fieldErrors.studentName ? "error" : ""}`}
                      value={form.studentName}
                      onChange={(e) => {
                        setForm({ ...form, studentName: e.target.value.toUpperCase() });
                        if (fieldErrors.studentName) setFieldErrors({ ...fieldErrors, studentName: "" });
                      }}
                    />
                    {fieldErrors.studentName && (
                      <span className="expo-field-error">{fieldErrors.studentName}</span>
                    )}
                  </div>

                  {/* 2. Class */}
                  <div className="expo-form-group">
                    <label htmlFor="studentClass" className="expo-input-label">
                      <GraduationCap size={14} /> Class <span className="req">*</span>
                    </label>
                    <select
                      id="studentClass"
                      className={`expo-ctrl-select ${fieldErrors.studentClass ? "error" : ""}`}
                      value={form.studentClass}
                      onChange={(e) => {
                        setForm({ ...form, studentClass: e.target.value });
                        if (fieldErrors.studentClass) setFieldErrors({ ...fieldErrors, studentClass: "" });
                      }}
                    >
                      {CLASS_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.studentClass && (
                      <span className="expo-field-error">{fieldErrors.studentClass}</span>
                    )}
                  </div>

                  {/* 3. Father's Name */}
                  <div className="expo-form-group">
                    <label htmlFor="fatherName" className="expo-input-label">
                      <Users size={14} /> Father's / Guardian Name <span className="req">*</span>
                    </label>
                    <input
                      id="fatherName"
                      type="text"
                      required
                      placeholder="e.g. RAJESH SHARMA"
                      className={`expo-ctrl-input ${fieldErrors.fatherName ? "error" : ""}`}
                      value={form.fatherName}
                      onChange={(e) => {
                        setForm({ ...form, fatherName: e.target.value.toUpperCase() });
                        if (fieldErrors.fatherName) setFieldErrors({ ...fieldErrors, fatherName: "" });
                      }}
                    />
                    {fieldErrors.fatherName && (
                      <span className="expo-field-error">{fieldErrors.fatherName}</span>
                    )}
                  </div>

                  {/* 4. Phone */}
                  <div className="expo-form-group">
                    <label htmlFor="phone" className="expo-input-label">
                      <Phone size={14} /> WhatsApp Mobile Number (10 Digits) <span className="req">*</span>
                    </label>
                    <input
                      id="phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      placeholder="e.g. 9812345678"
                      className={`expo-ctrl-input ${fieldErrors.phone ? "error" : ""}`}
                      value={form.phone}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "").slice(0, 10);
                        setForm({ ...form, phone: val });
                        if (fieldErrors.phone) setFieldErrors({ ...fieldErrors, phone: "" });
                      }}
                    />
                    {fieldErrors.phone && (
                      <span className="expo-field-error">{fieldErrors.phone}</span>
                    )}
                  </div>

                  {/* 5. Gender */}
                  <div className="expo-form-group">
                    <label className="expo-input-label">
                      Gender <span className="req">*</span>
                    </label>
                    <div className="expo-gender-group">
                      {["MALE", "FEMALE", "OTHER"].map((g) => (
                        <button
                          key={g}
                          type="button"
                          className={`expo-gender-pill ${form.gender === g ? "selected" : ""}`}
                          onClick={() => setForm({ ...form, gender: g })}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 6. Address */}
                  <div className="expo-form-group">
                    <label htmlFor="address" className="expo-input-label">
                      <Home size={14} /> Residential Address / Village / City <span className="req">*</span>
                    </label>
                    <input
                      id="address"
                      type="text"
                      required
                      placeholder="Village / Town, Tehsil, District, State"
                      className={`expo-ctrl-input ${fieldErrors.address ? "error" : ""}`}
                      value={form.address}
                      onChange={(e) => {
                        setForm({ ...form, address: e.target.value.toUpperCase() });
                        if (fieldErrors.address) setFieldErrors({ ...fieldErrors, address: "" });
                      }}
                    />
                    {fieldErrors.address && (
                      <span className="expo-field-error">{fieldErrors.address}</span>
                    )}
                  </div>
                </div>

                {/* Payment Breakdown Box */}
                <div className="expo-payment-callout">
                  <div className="expo-payment-left">
                    <CreditCard size={26} className="expo-payment-icon" />
                    <div>
                      <strong>Instant Online Payment (Razorpay)</strong>
                      <small>Pay seamlessly via UPI (Google Pay, PhonePe, Paytm), QR Code, Cards or Netbanking</small>
                    </div>
                  </div>

                  <div className="expo-payment-right">
                    <small>Total Fee</small>
                    <strong>₹500</strong>
                  </div>
                </div>

                {/* Submit Action */}
                <button type="submit" className="expo-pay-btn" disabled={submitting}>
                  {submitting ? (
                    "Connecting to Payment Gateway..."
                  ) : (
                    <>
                      <ShieldCheck size={18} /> Pay ₹500 & Register Now
                    </>
                  )}
                </button>
              </form>
            </section>
          </>
        )}

        {/* LOOKUP MODAL */}
        {lookupOpen && (
          <div className="expo-modal-overlay" onClick={() => setLookupOpen(false)}>
            <div className="expo-modal-dialog" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="expo-modal-x"
                onClick={() => setLookupOpen(false)}
              >
                <X size={20} />
              </button>

              <h3 style={{ margin: "0 0 6px", fontSize: "1.2rem", fontWeight: 800 }}>
                Find Your Expo Pass
              </h3>
              <p style={{ margin: "0 0 18px", fontSize: "0.86rem", color: "var(--muted)" }}>
                Enter the registered 10-digit mobile number to reprint your entry pass.
              </p>

              <form onSubmit={handleLookup}>
                <div style={{ marginBottom: "14px" }}>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    placeholder="Enter 10-digit mobile number"
                    className="expo-ctrl-input"
                    value={lookupPhone}
                    onChange={(e) => setLookupPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  />
                </div>

                <button
                  type="submit"
                  className="expo-pay-btn"
                  style={{ minHeight: "42px" }}
                  disabled={lookupLoading}
                >
                  {lookupLoading ? "Searching..." : "Search Registrations"}
                </button>
              </form>

              {lookupResults && (
                <div style={{ marginTop: "18px", borderTop: "1px solid var(--edge)", paddingTop: "14px" }}>
                  <span style={{ fontSize: "0.78rem", color: "var(--accent)", fontWeight: 700 }}>
                    FOUND {lookupResults.length} REGISTRATION(S):
                  </span>
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "10px" }}>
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
                          <strong style={{ display: "block", fontSize: "0.92rem", color: "var(--text)" }}>
                            {r.studentName} ({r.studentClass})
                          </strong>
                          <small style={{ color: "var(--muted)" }}>Pass: {r.registrationNumber}</small>
                        </div>

                        <button
                          type="button"
                          className="btn primary"
                          style={{ minHeight: "34px", padding: "6px 14px", fontSize: "0.8rem" }}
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
    </main>
  );
}
export default ShreeExpoLive;
