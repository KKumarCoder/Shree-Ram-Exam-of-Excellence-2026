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
    document.title = "Shree Expo 2027 | Live Registration & Showcase (₹500)";

    // Try prefilling phone from localStorage if available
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
      errs.fatherName = "Please enter father's / guardian's name.";
    }
    const cleanPhone = form.phone.replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      errs.phone = "Enter a valid 10-digit Indian WhatsApp mobile number.";
    }
    if (!form.address.trim() || form.address.trim().length < 3) {
      errs.address = "Please enter residential address or village / city.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      notify.error("Please fill all required fields correctly.");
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
          color: "#0284c7",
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
      {/* Top Navigation & Lookup Button */}
      <div className="expo-container" style={{ paddingTop: "20px" }}>
        <div className="expo-top-bar">
          <div className="expo-brand-pill">
            <img src="/images/school-logo.png" alt="Shree Ram Public School" />
            <span>Shree Ram Public School × ANVAYROBO</span>
          </div>

          <button
            type="button"
            className="expo-lookup-btn"
            onClick={() => {
              setLookupOpen(true);
              setLookupResults(null);
            }}
          >
            <Search size={14} /> Find / Reprint My Expo Pass
          </button>
        </div>
      </div>

      {/* CONFIRMED PASS VIEW (When Registered & Paid) */}
      {confirmedDoc ? (
        <section className="expo-container" style={{ padding: "40px 16px" }}>
          <div className="expo-pass-card">
            <div className="expo-pass-header">
              <div className="expo-pass-school">
                <img src="/images/school-logo.png" alt="School Crest" />
                <div>
                  <h3>SHREE RAM PUBLIC SCHOOL</h3>
                  <span>Shree Expo 2027 Official Entry Pass</span>
                </div>
              </div>

              <div className="expo-pass-id-badge">
                <small>PASS ID / REG NO.</small>
                <strong>{confirmedDoc.registrationNumber}</strong>
              </div>
            </div>

            <div className="expo-pass-body">
              <div className="expo-pass-title">
                <h2>🚀 SHREE EXPO 2027 — ENTRY CONFIRMED</h2>
                <p>Bridging the Gap to Tomorrow's Classroom | Explore • Build • Innovate</p>
              </div>

              <div className="expo-pass-details-grid">
                <div className="expo-pass-item">
                  <label>Student Name</label>
                  <strong>{confirmedDoc.studentName}</strong>
                </div>

                <div className="expo-pass-item">
                  <label>Class</label>
                  <strong>{confirmedDoc.studentClass}</strong>
                </div>

                <div className="expo-pass-item">
                  <label>Father's / Guardian Name</label>
                  <strong>{confirmedDoc.fatherName}</strong>
                </div>

                <div className="expo-pass-item">
                  <label>Registered Phone</label>
                  <strong>+91 {confirmedDoc.phone}</strong>
                </div>

                <div className="expo-pass-item">
                  <label>Gender</label>
                  <strong>{confirmedDoc.gender}</strong>
                </div>

                <div className="expo-pass-item">
                  <label>Registration Fee Paid</label>
                  <strong style={{ color: "#16a34a" }}>₹{confirmedDoc.fee} (CONFIRMED ✅)</strong>
                </div>

                <div className="expo-pass-item" style={{ gridColumn: "1 / -1" }}>
                  <label>Address / Village / City</label>
                  <strong>{confirmedDoc.address}</strong>
                </div>

                <div
                  className="expo-pass-item"
                  style={{
                    gridColumn: "1 / -1",
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    padding: "12px 16px",
                    borderRadius: "10px",
                  }}
                >
                  <label style={{ color: "#15803d" }}>Event Schedule & Venue</label>
                  <strong style={{ color: "#166534", fontSize: "14px" }}>
                    📅 Date: 12th January 2027 &nbsp;|&nbsp; 📍 Venue: Shree Ram Public School Campus
                  </strong>
                </div>
              </div>

              <div className="expo-pass-footer">
                <div>
                  <small style={{ color: "#64748b" }}>Payment Txn ID:</small>{" "}
                  <code>{confirmedDoc.razorpayPaymentId || "rzp_verified"}</code>
                </div>
                <div style={{ fontWeight: 600, color: "#16a34a", display: "flex", alignItems: "center", gap: "4px" }}>
                  <CheckCircle2 size={16} /> Verified Entry Pass
                </div>
              </div>
            </div>
          </div>

          <div className="expo-pass-actions">
            <button
              type="button"
              className="expo-action-btn primary"
              onClick={() => window.print()}
            >
              <Printer size={16} /> Print / Save Pass (PDF)
            </button>

            <button
              type="button"
              className="expo-action-btn secondary"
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
              Register Another Student
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* HERO SECTION */}
          <section className="expo-hero">
            <div className="expo-container">
              <div className="expo-hero-grid">
                {/* Left Text */}
                <div className="expo-hero-text">
                  <div className="expo-meta-ribbon">
                    <span className="expo-meta-item">
                      <Calendar size={15} /> 12th January 2027
                    </span>
                    <span className="expo-meta-item">
                      <MapPin size={15} /> Shree Ram Public School
                    </span>
                    <span className="expo-meta-item gold">
                      <Sparkles size={15} /> Fee: ₹500 ONLY
                    </span>
                  </div>

                  <h1>Shree Expo 2027</h1>

                  <p className="expo-tagline">
                    Bridging the Gap to <strong>Tomorrow's Classroom</strong>. Explore, build, and innovate with hands-on AI, Robotics, and scientific exhibits.
                  </p>

                  <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "24px" }}>
                    <a
                      href="#register-section"
                      className="expo-submit-btn"
                      style={{ maxWidth: "260px", textDecoration: "none" }}
                    >
                      Register Now (₹500) <ArrowRight size={18} />
                    </a>
                  </div>
                </div>

                {/* Right Poster Showcase */}
                <div className="expo-poster-wrap">
                  <span className="expo-poster-badge">Event Poster</span>
                  <img
                    src="/images/shree-expo-2027-poster.jpg"
                    alt="Shree 2027 Expo Poster"
                    className="expo-poster-img"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 4 PILLARS HIGHLIGHTS */}
          <section className="expo-pillars">
            <div className="expo-container">
              <div className="expo-section-title">
                <h2>Explore • Build • Innovate</h2>
                <p>Four exciting domains where young minds showcase real-world projects and creations.</p>
              </div>

              <div className="expo-pillar-grid">
                <div className="expo-pillar-card">
                  <div className="expo-pillar-icon">
                    <Bot size={22} />
                  </div>
                  <div>
                    <h3>Robotics Projects</h3>
                    <p>Automated robots, robotic arms, obstacle-avoiding cars, and hardware innovations.</p>
                  </div>
                </div>

                <div className="expo-pillar-card">
                  <div className="expo-pillar-icon">
                    <FlaskConical size={22} />
                  </div>
                  <div>
                    <h3>Science Innovations</h3>
                    <p>Working scientific models, renewable energy, eco-friendly prototypes, and experiments.</p>
                  </div>
                </div>

                <div className="expo-pillar-card">
                  <div className="expo-pillar-icon">
                    <Cpu size={22} />
                  </div>
                  <div>
                    <h3>Tech Solutions</h3>
                    <p>AI demonstrations, STEM kits, smart coding applications, and modern computing solutions.</p>
                  </div>
                </div>

                <div className="expo-pillar-card">
                  <div className="expo-pillar-icon">
                    <Lightbulb size={22} />
                  </div>
                  <div>
                    <h3>Creative Ideas</h3>
                    <p>Out-of-the-box thinking, futuristic problem-solving designs, and innovative school talent.</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* REGISTRATION FORM SECTION */}
          <section id="register-section" className="expo-form-section">
            <div className="expo-container">
              <div className="expo-form-card">
                <div className="expo-form-header">
                  <div>
                    <h2>Shree Expo 2027 Registration</h2>
                    <p>Fill in the student details to register. Instant online fee payment via Razorpay.</p>
                  </div>

                  <div className="expo-fee-badge">
                    <span>REGISTRATION FEE</span>
                    <strong>₹500 <small style={{ fontSize: "14px" }}>ONLY</small></strong>
                  </div>
                </div>

                <form onSubmit={handleSubmit}>
                  <div className="expo-fields-grid">
                    {/* 1. Student Name */}
                    <div className="expo-field full">
                      <label htmlFor="studentName" className="expo-label">
                        <User size={14} /> Student Full Name <span className="req">*</span>
                      </label>
                      <input
                        id="studentName"
                        type="text"
                        required
                        className={`expo-input ${fieldErrors.studentName ? "has-error" : ""}`}
                        placeholder="e.g. AARAV SHARMA"
                        value={form.studentName}
                        onChange={(e) => {
                          setForm({ ...form, studentName: e.target.value.toUpperCase() });
                          if (fieldErrors.studentName) setFieldErrors({ ...fieldErrors, studentName: "" });
                        }}
                      />
                      {fieldErrors.studentName && <span className="expo-err-msg">{fieldErrors.studentName}</span>}
                    </div>

                    {/* 2. Class */}
                    <div className="expo-field">
                      <label htmlFor="studentClass" className="expo-label">
                        <GraduationCap size={14} /> Class <span className="req">*</span>
                      </label>
                      <select
                        id="studentClass"
                        className={`expo-select ${fieldErrors.studentClass ? "has-error" : ""}`}
                        value={form.studentClass}
                        onChange={(e) => {
                          setForm({ ...form, studentClass: e.target.value });
                          if (fieldErrors.studentClass) setFieldErrors({ ...fieldErrors, studentClass: "" });
                        }}
                      >
                        {CLASS_OPTIONS.map((cls) => (
                          <option key={cls} value={cls}>
                            {cls}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.studentClass && <span className="expo-err-msg">{fieldErrors.studentClass}</span>}
                    </div>

                    {/* 3. Gender */}
                    <div className="expo-field">
                      <label className="expo-label">
                        Gender <span className="req">*</span>
                      </label>
                      <div className="expo-gender-options">
                        {["MALE", "FEMALE", "OTHER"].map((g) => (
                          <button
                            key={g}
                            type="button"
                            className={`expo-gender-btn ${form.gender === g ? "active" : ""}`}
                            onClick={() => setForm({ ...form, gender: g })}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 4. Father's / Guardian Name */}
                    <div className="expo-field">
                      <label htmlFor="fatherName" className="expo-label">
                        <Users size={14} /> Father's / Guardian Name <span className="req">*</span>
                      </label>
                      <input
                        id="fatherName"
                        type="text"
                        required
                        className={`expo-input ${fieldErrors.fatherName ? "has-error" : ""}`}
                        placeholder="e.g. RAJESH SHARMA"
                        value={form.fatherName}
                        onChange={(e) => {
                          setForm({ ...form, fatherName: e.target.value.toUpperCase() });
                          if (fieldErrors.fatherName) setFieldErrors({ ...fieldErrors, fatherName: "" });
                        }}
                      />
                      {fieldErrors.fatherName && <span className="expo-err-msg">{fieldErrors.fatherName}</span>}
                    </div>

                    {/* 5. Phone (WhatsApp) */}
                    <div className="expo-field">
                      <label htmlFor="phone" className="expo-label">
                        <Phone size={14} /> WhatsApp Mobile Number (10 Digits) <span className="req">*</span>
                      </label>
                      <input
                        id="phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        className={`expo-input ${fieldErrors.phone ? "has-error" : ""}`}
                        placeholder="e.g. 9812345678"
                        value={form.phone}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, "").slice(0, 10);
                          setForm({ ...form, phone: val });
                          if (fieldErrors.phone) setFieldErrors({ ...fieldErrors, phone: "" });
                        }}
                      />
                      {fieldErrors.phone && <span className="expo-err-msg">{fieldErrors.phone}</span>}
                    </div>

                    {/* 6. Address */}
                    <div className="expo-field full">
                      <label htmlFor="address" className="expo-label">
                        <Home size={14} /> Residential Address / Village / City <span className="req">*</span>
                      </label>
                      <textarea
                        id="address"
                        rows={2}
                        required
                        className={`expo-textarea ${fieldErrors.address ? "has-error" : ""}`}
                        placeholder="Village / Mohalla, Tehsil, District, Haryana"
                        value={form.address}
                        onChange={(e) => {
                          setForm({ ...form, address: e.target.value.toUpperCase() });
                          if (fieldErrors.address) setFieldErrors({ ...fieldErrors, address: "" });
                        }}
                      />
                      {fieldErrors.address && <span className="expo-err-msg">{fieldErrors.address}</span>}
                    </div>
                  </div>

                  {/* Payment Summary Box */}
                  <div className="expo-pay-box">
                    <div className="expo-pay-info">
                      <CreditCard size={28} />
                      <div>
                        <strong>Instant Online Gateway (Razorpay)</strong>
                        <small>Pay safely with UPI (Google Pay, PhonePe, Paytm), QR Code, Cards or Netbanking</small>
                      </div>
                    </div>

                    <div className="expo-pay-amount">
                      <small>TOTAL PAYABLE</small>
                      <strong>₹500</strong>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <button type="submit" className="expo-submit-btn" disabled={submitting}>
                    {submitting ? (
                      "Opening Payment Window..."
                    ) : (
                      <>
                        <ShieldCheck size={18} /> Pay ₹500 & Complete Registration
                      </>
                    )}
                  </button>
                </form>
              </div>
            </div>
          </section>
        </>
      )}

      {/* LOOKUP MODAL (Find previously confirmed passes) */}
      {lookupOpen && (
        <div className="expo-modal-backdrop" onClick={() => setLookupOpen(false)}>
          <div className="expo-modal-box" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="expo-modal-close"
              onClick={() => setLookupOpen(false)}
            >
              <X size={20} />
            </button>

            <h3 style={{ margin: "0 0 8px", fontSize: "18px", color: "#ffffff" }}>
              Find Your Shree Expo 2027 Pass
            </h3>
            <p style={{ margin: "0 0 20px", fontSize: "13px", color: "#94a3b8" }}>
              Enter the 10-digit registered mobile number to reprint your official entry pass.
            </p>

            <form onSubmit={handleLookup}>
              <div className="expo-field" style={{ marginBottom: "16px" }}>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="Enter 10-digit mobile number"
                  className="expo-input"
                  value={lookupPhone}
                  onChange={(e) => setLookupPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                />
              </div>

              <button
                type="submit"
                className="expo-submit-btn"
                style={{ padding: "12px" }}
                disabled={lookupLoading}
              >
                {lookupLoading ? "Searching..." : "Search Registrations"}
              </button>
            </form>

            {lookupResults && (
              <div style={{ marginTop: "20px", borderTop: "1px solid rgba(56, 189, 248, 0.2)", paddingTop: "16px" }}>
                <span style={{ fontSize: "12px", color: "#38bdf8", fontWeight: 700 }}>
                  FOUND {lookupResults.length} REGISTRATION(S):
                </span>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "10px" }}>
                  {lookupResults.map((r) => (
                    <div
                      key={r._id}
                      style={{
                        background: "#1e293b",
                        padding: "12px",
                        borderRadius: "10px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div>
                        <strong style={{ display: "block", color: "#ffffff", fontSize: "14px" }}>
                          {r.studentName} ({r.studentClass})
                        </strong>
                        <small style={{ color: "#94a3b8" }}>Pass: {r.registrationNumber}</small>
                      </div>

                      <button
                        type="button"
                        className="expo-action-btn primary"
                        style={{ padding: "6px 12px", fontSize: "12px" }}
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
    </main>
  );
}
export default ShreeExpoLive;
