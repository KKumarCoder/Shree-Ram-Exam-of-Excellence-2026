import React, { useEffect, useRef, useState, useCallback } from "react";
import { Camera, RotateCcw, Check, X, SwitchCamera, Smartphone } from "lucide-react";
import "./camera-modal.css";

const MAX_OUTPUT_DIMENSION = 1200;
const MAX_PASS_BYTES = 4.5 * 1024 * 1024;

/**
 * Normalizes gallery or mobile-camera photos so oversized (>5 MB) phone camera shots
 * or non-JPG camera captures are safely resized/converted to crisp JPEG under 5 MB.
 */
export async function normalizePhotoFile(file) {
  if (!file) return null;

  const isSupportedDirect =
    ["image/jpeg", "image/png"].includes(file.type) &&
    file.size > 0 &&
    file.size <= MAX_PASS_BYTES;

  if (isSupportedDirect) {
    return file;
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        if (!width || !height) {
          reject(new Error("Selected image could not be read."));
          return;
        }
        if (width > MAX_OUTPUT_DIMENSION || height > MAX_OUTPUT_DIMENSION) {
          const scale = Math.min(
            MAX_OUTPUT_DIMENSION / width,
            MAX_OUTPUT_DIMENSION / height
          );
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Could not process captured photo."));
              return;
            }
            const cleanBase = (file.name || "student-photo")
              .replace(/\.[^.]+$/, "")
              .replace(/[^a-zA-Z0-9_-]/g, "_");
            resolve(
              new File([blob], `${cleanBase}.jpg`, {
                type: "image/jpeg",
                lastModified: Date.now(),
              })
            );
          },
          "image/jpeg",
          0.88
        );
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unsupported image format. Please choose a JPG or PNG photo."));
    };
    img.src = objectUrl;
  });
}

export function CameraPhotoModal({
  open,
  onClose,
  onCapture,
  onFallbackNativeCamera,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facingMode, setFacingMode] = useState("user");
  const [capturedUrl, setCapturedUrl] = useState("");
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [cameraError, setCameraError] = useState("");
  const [starting, setStarting] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearCaptured = useCallback(() => {
    setCapturedUrl((prev) => {
      if (prev) {
        try {
          URL.revokeObjectURL(prev);
        } catch {}
      }
      return "";
    });
    setCapturedBlob(null);
  }, []);

  const startCamera = useCallback(
    async (mode) => {
      stopStream();
      setCameraError("");
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraError(
          "Live camera preview is not supported in this browser. Use the Phone Camera button below."
        );
        return;
      }

      setStarting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1080 },
            height: { ideal: 1350 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const msg =
          err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError"
            ? "Camera permission denied. Allow camera access or tap 'Phone Camera' below."
            : err?.name === "NotFoundError"
            ? "No camera found on this device. You can upload a photo from gallery instead."
            : "Could not start live camera preview. Tap 'Phone Camera' below to take a photo.";
        setCameraError(msg);
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      clearCaptured();
      setCameraError("");
      return;
    }
    if (!capturedUrl) {
      startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedUrl, startCamera, stopStream, clearCaptured]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    // Crop cleanly to 3:4 passport aspect ratio from center of live video frame
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const targetAspect = 3 / 4;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (vw / vh > targetAspect) {
      sw = Math.round(vh * targetAspect);
      sx = Math.round((vw - sw) / 2);
    } else {
      sh = Math.round(vw / targetAspect);
      sy = Math.round((vh - sh) / 2);
    }

    const outW = Math.min(900, sw);
    const outH = Math.round(outW / targetAspect);

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (facingMode === "user") {
      // Un-mirror front selfie capture so name/face orientation matches natural photo
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        stopStream();
        setCapturedBlob(blob);
        setCapturedUrl(url);
      },
      "image/jpeg",
      0.9
    );
  };

  const handleConfirm = () => {
    if (!capturedBlob) return;
    const file = new File([capturedBlob], `student-photo-${Date.now()}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
    const previewUrl = URL.createObjectURL(file);
    onCapture(file, previewUrl);
    clearCaptured();
    onClose();
  };

  const handleRetake = () => {
    clearCaptured();
  };

  const handleToggleCamera = () => {
    setFacingMode((prev) => (prev === "user" ? "environment" : "user"));
  };

  return (
    <div
      className="shree-cam-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Capture Student Passport Photo"
      onClick={onClose}
    >
      <div className="shree-cam-modal" onClick={(e) => e.stopPropagation()}>
        <div className="shree-cam-header">
          <div className="shree-cam-title">
            <Camera size={18} />
            <span>Capture Student Photo</span>
          </div>
          <div className="shree-cam-head-actions">
            {!capturedUrl && !cameraError && (
              <button
                type="button"
                className="shree-cam-icon-btn"
                onClick={handleToggleCamera}
                title="Switch Front / Back Camera"
                aria-label="Switch Camera"
              >
                <SwitchCamera size={18} />
              </button>
            )}
            <button
              type="button"
              className="shree-cam-icon-btn"
              onClick={onClose}
              title="Close Camera"
              aria-label="Close Camera"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="shree-cam-stage">
          {capturedUrl ? (
            <img
              src={capturedUrl}
              alt="Captured student preview"
              className="shree-cam-preview-img"
            />
          ) : cameraError ? (
            <div className="shree-cam-error">
              <Camera size={36} strokeWidth={1.5} />
              <p>{cameraError}</p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`shree-cam-video ${facingMode === "user" ? "mirrored" : ""}`}
              />
              <div className="shree-cam-guide" aria-hidden="true">
                <span className="shree-cam-guide-hint">
                  {starting ? "Starting camera..." : "Center face inside frame"}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="shree-cam-footer">
          {capturedUrl ? (
            <>
              <button
                type="button"
                className="shree-cam-btn secondary"
                onClick={handleRetake}
              >
                <RotateCcw size={16} /> Retake
              </button>
              <button
                type="button"
                className="shree-cam-btn primary"
                onClick={handleConfirm}
              >
                <Check size={16} /> Use This Photo
              </button>
            </>
          ) : (
            <>
              {!cameraError && (
                <button
                  type="button"
                  className="shree-cam-btn primary"
                  disabled={starting}
                  onClick={handleSnap}
                >
                  <Camera size={17} /> {starting ? "Opening..." : "Click Photo"}
                </button>
              )}
              {onFallbackNativeCamera && (
                <button
                  type="button"
                  className={`shree-cam-btn ${cameraError ? "primary" : "secondary"}`}
                  onClick={() => {
                    onClose();
                    onFallbackNativeCamera();
                  }}
                >
                  <Smartphone size={16} /> Phone Camera
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
