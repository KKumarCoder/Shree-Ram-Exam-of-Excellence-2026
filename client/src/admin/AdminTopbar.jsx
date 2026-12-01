import React, { useState } from "react";
import {
  Search,
  Bell,
  Moon,
  Sun,
  Monitor,
  Menu,
  X,
} from "lucide-react";
import { useThemeMode } from "../theme.js";

export function AdminTopbar({
  activeTitle = "Overview",
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  stats,
  me,
  onOpenMobile,
  onQuickNavigate,
}) {
  const { mode, resolved, cycleThemeMode } = useThemeMode();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const ThemeIcon = mode === "system" ? Monitor : resolved === "dark" ? Moon : Sun;
  const themeLabel = mode === "system" ? "System" : mode === "dark" ? "Dark" : "Light";

  const pendingNotifications = (stats?.review || 0) + (stats?.suspectedDuplicatesCount || 0);

  const getInitials = (email) => {
    if (!email) return "SA";
    const parts = email.split("@")[0].split(/[._-]/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return email.slice(0, 2).toUpperCase();
  };

  return (
    <>
      <header className="erp-topbar">
        <div className="erp-topbar-left">
          <button
            type="button"
            className="erp-mobile-menu-toggle"
            onClick={onOpenMobile}
            aria-label="Toggle navigation menu"
          >
            <Menu size={22} />
          </button>
          <div className="erp-breadcrumb">
            <span>Workspace</span>
            <span>/</span>
            <strong>{activeTitle}</strong>
          </div>
        </div>

        <form
          className="erp-search-pill"
          onSubmit={(e) => {
            e.preventDefault();
            if (onSearchSubmit) onSearchSubmit(searchQuery);
          }}
        >
          <Search size={16} />
          <input
            type="text"
            value={searchQuery || ""}
            onChange={(e) => onSearchChange?.(e.target.value)}
            placeholder="Search students, applications, UTR..."
            aria-label="Search students and applications"
          />
          <span className="erp-search-shortcut">⌘K</span>
        </form>

        <div className="erp-topbar-right">
          <button
            type="button"
            className="erp-top-icon-btn erp-mobile-search-toggle"
            onClick={() => setMobileSearchOpen((v) => !v)}
            title="Search students or UTR"
            aria-label="Toggle search"
            aria-expanded={mobileSearchOpen}
          >
            {mobileSearchOpen ? <X size={17} /> : <Search size={17} />}
          </button>

          <button
            type="button"
            className="erp-top-icon-btn"
            onClick={cycleThemeMode}
            title={`Theme: ${themeLabel} (click to cycle Light / Dark / System)`}
            aria-label={`Theme: ${themeLabel}`}
          >
            <ThemeIcon size={17} />
          </button>

          <div className="erp-status-pill">
            <span className="erp-status-dot" />
            <span>Olympiad workspace</span>
          </div>

          <button
            type="button"
            className="erp-top-icon-btn"
            onClick={() => onQuickNavigate?.("payments")}
            title={`${pendingNotifications} pending operational items`}
            aria-label="Notifications"
          >
            <Bell size={17} />
            {pendingNotifications > 0 && (
              <span className="erp-notification-badge">{pendingNotifications}</span>
            )}
          </button>

          <div className="erp-top-user-pill">
            <div className="erp-top-avatar">
              {getInitials(me?.email)}
            </div>
            <div className="erp-top-user-info">
              <strong>{me?.email?.split("@")[0] || "Administrator"}</strong>
              <small>{me?.role ? me.role.replace(/_/g, " ") : "SUPER ADMIN"}</small>
            </div>
          </div>
        </div>
      </header>

      {mobileSearchOpen && (
        <form
          className="erp-mobile-search-bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (onSearchSubmit) onSearchSubmit(searchQuery);
            setMobileSearchOpen(false);
          }}
        >
          <Search size={16} />
          <input
            type="text"
            autoFocus
            value={searchQuery || ""}
            onChange={(e) => onSearchChange?.(e.target.value)}
            placeholder="Search student, ref, phone or UTR..."
            aria-label="Mobile search students and applications"
          />
          <button type="submit" className="erp-btn-cta" style={{ minHeight: "34px", padding: "6px 12px", fontSize: "0.78rem" }}>
            Go
          </button>
        </form>
      )}
    </>
  );
}
