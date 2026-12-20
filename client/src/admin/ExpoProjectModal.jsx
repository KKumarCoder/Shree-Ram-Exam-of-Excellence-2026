import React, { useState, useEffect, useRef } from "react";
import {
  X,
  FolderKanban,
  Link2,
  Plus,
  Trash2,
  Upload,
  Camera,
  Loader2,
  ExternalLink,
  Image as ImageIcon,
  Save,
} from "lucide-react";
import { api } from "../api.js";
import { notify } from "../notifications.js";
import { CameraPhotoModal, normalizePhotoFile } from "../CameraPhotoModal.jsx";

export function ExpoProjectModal({ item, canWrite = true, onClose, onUpdated }) {
  const [title, setTitle] = useState(item?.projectTitle || "");
  const [description, setDescription] = useState(item?.projectDescription || "");
  const [links, setLinks] = useState(
    Array.isArray(item?.projectLinks) ? item.projectLinks : []
  );
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [images, setImages] = useState(
    Array.isArray(item?.projectImages) ? item.projectImages : []
  );
  const [imageUrls, setImageUrls] = useState({});
  const [caption, setCaption] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingImgId, setDeletingImgId] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileInputRef = useRef(null);
  const nativeCamRef = useRef(null);
  const createdUrlsRef = useRef([]);

  useEffect(() => {
    setTitle(item?.projectTitle || "");
    setDescription(item?.projectDescription || "");
    setLinks(Array.isArray(item?.projectLinks) ? item.projectLinks : []);
    setImages(Array.isArray(item?.projectImages) ? item.projectImages : []);
  }, [item?._id]);

  // Load authenticated blob preview URLs for each stored project image
  useEffect(() => {
    let active = true;
    const itemId = item?._id;
    if (!itemId) return undefined;

    images.forEach((imgDoc) => {
      const imgId = imgDoc._id;
      if (!imgId || imageUrls[imgId]) return;
      api
        .get(`/admin/expo/${itemId}/project/images/${imgId}`, {
          responseType: "blob",
        })
        .then((res) => {
          if (!active) return;
          const url = URL.createObjectURL(res.data);
          createdUrlsRef.current.push(url);
          setImageUrls((prev) => ({ ...prev, [imgId]: url }));
        })
        .catch(() => {});
    });

    return () => {
      active = false;
    };
  }, [item?._id, images]);

  useEffect(() => {
    return () => {
      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      createdUrlsRef.current = [];
    };
  }, []);

  const handleAddLink = () => {
    const trimmedUrl = newLinkUrl.trim();
    if (!trimmedUrl) {
      notify.error("Enter a valid link URL (https://...)");
      return;
    }
    let normalized = trimmedUrl;
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }
    try {
      const parsed = new URL(normalized);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("invalid");
      }
    } catch {
      notify.error("Please enter a valid URL starting with http:// or https://");
      return;
    }
    if (links.length >= 10) {
      notify.error("Maximum 10 project links allowed.");
      return;
    }
    setLinks((prev) => [
      ...prev,
      { label: newLinkLabel.trim(), url: normalized },
    ]);
    setNewLinkLabel("");
    setNewLinkUrl("");
  };

  const handleRemoveLink = (idx) => {
    setLinks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!canWrite) return;
    setSaving(true);
    try {
      const { data } = await api.patch(`/admin/expo/${item._id}/project`, {
        projectTitle: title.trim(),
        projectDescription: description.trim(),
        projectLinks: links,
      });
      notify.success(data?.message || "Project info saved!");
      onUpdated?.(data.item);
      onClose?.();
    } catch (err) {
      notify.error(err.message || "Failed to save project info");
    } finally {
      setSaving(false);
    }
  };

  const uploadProjectFile = async (rawFile) => {
    if (!rawFile || !canWrite) return;
    setUploading(true);
    try {
      const normalized = await normalizePhotoFile(rawFile);
      const fd = new FormData();
      fd.append("image", normalized);
      if (caption.trim()) {
        fd.append("caption", caption.trim());
      }
      const { data } = await api.post(
        `/admin/expo/${item._id}/project/images`,
        fd,
        {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 45000,
        }
      );
      setImages(data.item?.projectImages || []);
      setCaption("");
      notify.success("Project image uploaded!");
      onUpdated?.(data.item);
    } catch (err) {
      notify.error(err.message || "Failed to upload image (JPEG/PNG max 5MB)");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (nativeCamRef.current) nativeCamRef.current.value = "";
    }
  };

  const handleDeleteImage = async (imgId) => {
    if (!canWrite || deletingImgId) return;
    setDeletingImgId(imgId);
    try {
      const { data } = await api.delete(
        `/admin/expo/${item._id}/project/images/${imgId}`
      );
      setImages(data.item?.projectImages || []);
      setImageUrls((prev) => {
        const next = { ...prev };
        delete next[imgId];
        return next;
      });
      notify.success("Project image removed");
      onUpdated?.(data.item);
    } catch (err) {
      notify.error(err.message || "Failed to remove image");
    } finally {
      setDeletingImgId("");
    }
  };

  if (!item) return null;

  return (
    <div
      className="admin-modal-backdrop"
      onClick={() => !saving && !uploading && onClose?.()}
    >
      <div
        className="admin-modal-dialog crud-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="expo-project-modal-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: "700px",
          width: "95%",
          maxHeight: "90vh",
          overflowY: "auto",
          background: "#ffffff",
          color: "#0f172a",
          borderRadius: "16px",
          boxShadow: "0 24px 60px rgba(15, 23, 42, 0.28)",
          border: "1px solid #e2e8f0",
        }}
      >
        <div
          className="admin-modal-head"
          style={{
            background: "#f8fafc",
            borderBottom: "1px solid #e2e8f0",
            padding: "16px 22px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "10px",
                background: "#e0f2fe",
                color: "#0369a1",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <FolderKanban size={20} />
            </div>
            <div>
              <h3
                id="expo-project-modal-title"
                style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "#0f172a" }}
              >
                Project Info
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#475569", fontWeight: 600 }}>
                {item.studentName} · {item.studentClass} ·{" "}
                {item.registrationNumber || "PENDING"}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="admin-modal-close"
            disabled={saving || uploading}
            onClick={onClose}
            aria-label="Close"
            style={{ color: "#475569" }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} className="admin-modal-body" style={{ padding: "20px 22px", display: "grid", gap: "16px", background: "#ffffff" }}>
          <div>
            <label
              htmlFor="expo-project-title"
              style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, marginBottom: "6px", color: "#1e293b" }}
            >
              Project Title
            </label>
            <input
              id="expo-project-title"
              type="text"
              maxLength={160}
              disabled={!canWrite || saving}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Smart Solar Irrigation Robot"
              className="admin-input"
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                color: "#0f172a",
                fontSize: "0.9rem",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="expo-project-desc"
              style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, marginBottom: "6px", color: "#1e293b" }}
            >
              Project Description / Notes
            </label>
            <textarea
              id="expo-project-desc"
              rows={3}
              maxLength={2000}
              disabled={!canWrite || saving}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary, components used, judge notes, table number, etc."
              className="admin-input"
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                color: "#0f172a",
                fontSize: "0.9rem",
                resize: "vertical",
              }}
            />
          </div>

          {/* Relevant Links */}
          <div
            style={{
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              padding: "14px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                fontWeight: 700,
                fontSize: "0.85rem",
                color: "#0f172a",
                marginBottom: "10px",
              }}
            >
              <Link2 size={15} color="#0369a1" /> Relevant Links ({links.length}/10)
            </div>

            {links.length > 0 && (
              <div style={{ display: "grid", gap: "6px", marginBottom: "10px" }}>
                {links.map((lk, idx) => (
                  <div
                    key={`${lk.url}-${idx}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      padding: "6px 10px",
                      borderRadius: "8px",
                      background: "rgba(2, 132, 199, 0.06)",
                      border: "1px solid rgba(2, 132, 199, 0.16)",
                      fontSize: "0.82rem",
                    }}
                  >
                    <a
                      href={lk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        color: "#0369a1",
                        fontWeight: 600,
                        wordBreak: "break-all",
                      }}
                    >
                      <ExternalLink size={13} />
                      <span>{lk.label || lk.url}</span>
                    </a>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLink(idx)}
                        className="admin-action-btn delete-btn"
                        title="Remove link"
                        style={{ padding: "4px" }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {canWrite && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1.5fr auto",
                  gap: "6px",
                  alignItems: "center",
                }}
              >
                <input
                  type="text"
                  maxLength={80}
                  value={newLinkLabel}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                  placeholder="Label (e.g. Demo Video)"
                  className="admin-input"
                  style={{ padding: "7px 10px", fontSize: "0.82rem" }}
                />
                <input
                  type="text"
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://youtube.com/..."
                  className="admin-input"
                  style={{ padding: "7px 10px", fontSize: "0.82rem" }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddLink();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="btn light"
                  style={{ padding: "7px 11px", fontSize: "0.8rem" }}
                >
                  <Plus size={14} /> Add
                </button>
              </div>
            )}
          </div>

          {/* Relevant Images */}
          <div
            style={{
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              padding: "14px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
                marginBottom: "10px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontWeight: 700,
                  fontSize: "0.85rem",
                  color: "#0f172a",
                }}
              >
                <ImageIcon size={15} color="#0369a1" /> Project Images ({images.length}/10)
              </div>

              {canWrite && (
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <input
                    type="text"
                    maxLength={120}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Caption (optional)"
                    className="admin-input"
                    style={{ padding: "6px 9px", fontSize: "0.8rem", width: "145px" }}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    hidden
                    onChange={(e) => uploadProjectFile(e.target.files?.[0])}
                  />
                  <input
                    ref={nativeCamRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    capture="environment"
                    hidden
                    onChange={(e) => uploadProjectFile(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className="btn light"
                    disabled={uploading || images.length >= 10}
                    onClick={() => fileInputRef.current?.click()}
                    style={{ padding: "6px 10px", fontSize: "0.8rem" }}
                  >
                    {uploading ? (
                      <Loader2 size={13} className="admin-spin" />
                    ) : (
                      <Upload size={13} />
                    )}{" "}
                    Upload
                  </button>
                  <button
                    type="button"
                    className="btn light"
                    disabled={uploading || images.length >= 10}
                    onClick={() => setCameraOpen(true)}
                    style={{ padding: "6px 10px", fontSize: "0.8rem" }}
                  >
                    <Camera size={13} /> Camera
                  </button>
                </div>
              )}
            </div>

            {images.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.82rem", color: "#64748b" }}>
                No project images uploaded yet. Upload JPEG/PNG photos (max 5MB each).
              </p>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
                  gap: "10px",
                }}
              >
                {images.map((imgDoc) => {
                  const previewUrl = imageUrls[imgDoc._id];
                  return (
                    <div
                      key={imgDoc._id}
                      style={{
                        position: "relative",
                        border: "1px solid var(--border, #e2e8f0)",
                        borderRadius: "8px",
                        overflow: "hidden",
                        background: "#f8fafc",
                      }}
                    >
                      {previewUrl ? (
                        <a
                          href={previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open full image"
                        >
                          <img
                            src={previewUrl}
                            alt={imgDoc.caption || "Project image"}
                            style={{
                              width: "100%",
                              height: "92px",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                        </a>
                      ) : (
                        <div
                          style={{
                            height: "92px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Loader2 size={16} className="admin-spin" />
                        </div>
                      )}
                      {imgDoc.caption && (
                        <div
                          style={{
                            padding: "4px 6px",
                            fontSize: "0.7rem",
                            color: "#334155",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                          title={imgDoc.caption}
                        >
                          {imgDoc.caption}
                        </div>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          disabled={deletingImgId === imgDoc._id}
                          onClick={() => handleDeleteImage(imgDoc._id)}
                          title="Delete image"
                          style={{
                            position: "absolute",
                            top: "4px",
                            right: "4px",
                            border: "none",
                            background: "rgba(220, 38, 38, 0.9)",
                            color: "#fff",
                            borderRadius: "6px",
                            padding: "4px",
                            cursor: "pointer",
                            display: "inline-flex",
                          }}
                        >
                          {deletingImgId === imgDoc._id ? (
                            <Loader2 size={12} className="admin-spin" />
                          ) : (
                            <Trash2 size={12} />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className="crud-modal-actions"
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "10px",
              paddingTop: "8px",
              borderTop: "1px solid #e2e8f0",
            }}
          >
            <button
              type="button"
              className="btn light"
              disabled={saving || uploading}
              onClick={onClose}
            >
              Close
            </button>
            {canWrite && (
              <button
                type="submit"
                className="btn primary"
                disabled={saving || uploading}
              >
                {saving ? (
                  <>
                    <Loader2 size={14} className="admin-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <Save size={14} /> Save Project Info
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>

      <CameraPhotoModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => {
          setCameraOpen(false);
          uploadProjectFile(file);
        }}
        onFallbackNativeCamera={() => nativeCamRef.current?.click()}
      />
    </div>
  );
}
