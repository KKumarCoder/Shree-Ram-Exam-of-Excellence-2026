import React, { useState } from "react";
import { ExternalLink, Copy, Check, AlertTriangle } from "lucide-react";

let scriptPromise = null;

/**
 * Loads Razorpay Standard Checkout script once and caches the promise.
 */
export function loadRazorpayScript() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener(
        "error",
        () => {
          scriptPromise = null;
          resolve(false);
        },
        { once: true }
      );
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Detects restricted in-app WebViews (WhatsApp, Facebook, Instagram, Telegram, Android wv)
 * where external UPI intent schemes (tez://, phonepe://, upi://) inside iframes are often blocked.
 */
export function isInAppBrowser() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /WhatsApp|FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|LinkedInApp|Snapchat|MicroMessenger|; wv\)/i.test(
    ua
  );
}

export function isAndroidDevice() {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent || "");
}

export function getChromeIntentUrl(targetUrl) {
  try {
    const u = new URL(
      targetUrl ||
        (typeof window !== "undefined" ? window.location.href : "https://shreeolympiad.srpskanhra.com")
    );
    const stripped = `${u.host}${u.pathname}${u.search}${u.hash}`;
    const fallback = encodeURIComponent(u.toString());
    return `intent://${stripped}#Intent;scheme=${u.protocol.replace(":", "")};package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
  } catch {
    return "";
  }
}

/**
 * Friendly banner shown only inside restricted in-app WebViews (e.g., WhatsApp link preview)
 * so users know how to avoid blank-screen UPI intent blocks.
 */
export function InAppBrowserNotice({ style = {} }) {
  const [copied, setCopied] = useState(false);

  if (!isInAppBrowser()) return null;

  const currentUrl =
    typeof window !== "undefined" ? window.location.href : "";
  const android = isAndroidDevice();
  const intentHref = android ? getChromeIntentUrl(currentUrl) : "";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      try {
        window.prompt("Copy this link and open in Chrome / Safari:", currentUrl);
      } catch {}
    }
  };

  return (
    <div
      role="alert"
      style={{
        background: "#fffbeb",
        border: "1.5px solid #f59e0b",
        borderRadius: "12px",
        padding: "12px 14px",
        marginBottom: "12px",
        color: "#78350f",
        fontSize: "13px",
        lineHeight: 1.5,
        textAlign: "left",
        ...style,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: "8px",
          fontWeight: 700,
          marginBottom: "6px",
          color: "#92400e",
        }}
      >
        <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: "2px" }} />
        <span>
          WhatsApp / In-App Browser Detected — Smooth Payment Tip
        </span>
      </div>
      <p style={{ margin: "0 0 10px 0", fontSize: "12.5px" }}>
        In-app browsers often block Google Pay / PhonePe redirects. For smooth
        payment, <strong>open this page in Chrome / Safari</strong>, OR inside
        Razorpay choose <strong>UPI ID</strong> (e.g. number@ybl / @okaxis) or{" "}
        <strong>Show QR Code</strong>.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
        {android && intentHref && (
          <a
            href={intentHref}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              background: "#073657",
              color: "#ffffff",
              fontWeight: 700,
              fontSize: "12.5px",
              padding: "7px 12px",
              borderRadius: "8px",
              textDecoration: "none",
            }}
          >
            <ExternalLink size={14} /> Open in Chrome
          </a>
        )}
        <button
          type="button"
          onClick={handleCopy}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            background: "#ffffff",
            color: "#92400e",
            border: "1px solid #d97706",
            fontWeight: 700,
            fontSize: "12.5px",
            padding: "7px 12px",
            borderRadius: "8px",
            cursor: "pointer",
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Link Copied!" : "Copy Page Link"}
        </button>
      </div>
    </div>
  );
}

/**
 * Opens Razorpay Standard Checkout cleanly across desktop, mobile browsers, and in-app WebViews:
 * - Omits forced `prefill.method: "upi"` and restrictive custom blocks so Razorpay shows QR, UPI ID, Apps, Cards cleanly.
 * - Uses `redirect: true` + `callback_url` in restricted in-app WebViews (top-level redirect avoids blocked UPI iframes).
 * - Uses `handler` + `visibilitychange`/`focus`/`ondismiss` server reconciliation in normal browsers.
 */
export async function openRazorpayCheckout({
  orderId,
  keyId,
  amount,
  currency = "INR",
  name = "Shree Ram Public School",
  description,
  image,
  prefill = {},
  notes = {},
  callbackUrl,
  verifyPayment,
  reconcilePayment,
  onConfirmed,
  onDismiss,
  onError,
}) {
  const loaded = await loadRazorpayScript();
  if (!loaded || typeof window === "undefined" || !window.Razorpay) {
    throw new Error(
      "Unable to load Razorpay payment gateway. Please check your internet connection."
    );
  }

  const inApp = isInAppBrowser();
  const checkoutImage =
    image || `${window.location.origin}/images/school-logo.png`;

  return new Promise((resolve) => {
    let settled = false;
    let verifying = false;
    let rzpInstance = null;
    let reconcileTimer = null;

    const cleanup = () => {
      if (reconcileTimer) {
        clearTimeout(reconcileTimer);
        reconcileTimer = null;
      }
      document.removeEventListener("visibilitychange", handleReturnToTab);
      window.removeEventListener("focus", handleReturnToTab);
    };

    const tryReconcile = async () => {
      if (settled || verifying || !reconcilePayment) return null;
      try {
        const reg = await reconcilePayment(orderId);
        if (reg && !settled) {
          settled = true;
          cleanup();
          try {
            rzpInstance?.close?.();
          } catch {}
          await onConfirmed?.(reg);
          resolve({ confirmed: true, registration: reg });
          return reg;
        }
      } catch {}
      return null;
    };

    const handleReturnToTab = () => {
      if (settled || verifying) return;
      if (document.visibilityState && document.visibilityState !== "visible") {
        return;
      }
      if (reconcileTimer) clearTimeout(reconcileTimer);
      reconcileTimer = setTimeout(() => {
        tryReconcile();
      }, 1100);
    };

    document.addEventListener("visibilitychange", handleReturnToTab);
    window.addEventListener("focus", handleReturnToTab);

    const options = {
      key: keyId,
      amount,
      currency,
      name,
      description,
      image: checkoutImage,
      order_id: orderId,
      prefill: {
        name: prefill.name || "Student",
        email: prefill.email || undefined,
        contact: prefill.contact || undefined,
      },
      notes,
      theme: {
        color: "#073657",
      },
      modal: {
        backdropclose: false,
        escape: false,
        ondismiss: async () => {
          if (settled) return;
          // Give Razorpay handler or backend webhook a moment, then reconcile
          await new Promise((r) => setTimeout(r, 600));
          if (settled) return;
          const reconciled = await tryReconcile();
          if (reconciled) return;
          settled = true;
          cleanup();
          onDismiss?.();
          resolve({ confirmed: false, dismissed: true });
        },
      },
    };

    if (inApp && callbackUrl) {
      // Top-level redirect checkout prevents cross-origin iframe / UPI intent white screens in WebViews
      options.redirect = true;
      options.callback_url = callbackUrl;
    } else {
      options.handler = async (response) => {
        if (settled) return;
        verifying = true;
        try {
          const reg = await verifyPayment({
            orderId: response.razorpay_order_id,
            paymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          });
          settled = true;
          cleanup();
          await onConfirmed?.(reg);
          resolve({ confirmed: true, registration: reg });
        } catch (err) {
          // Fallback: check server reconcile in case webhook already captured payment
          verifying = false;
          const reconciled = await tryReconcile();
          if (reconciled) return;
          settled = true;
          cleanup();
          onError?.(err?.message || "Payment verification failed.");
          resolve({ confirmed: false, error: err?.message });
        }
      };
    }

    rzpInstance = new window.Razorpay(options);
    rzpInstance.on("payment.failed", (resp) => {
      const desc =
        resp?.error?.description ||
        resp?.error?.reason ||
        "Payment failed. You can retry with UPI ID, QR Code, or Card.";
      onError?.(desc);
    });
    rzpInstance.open();
  });
}
