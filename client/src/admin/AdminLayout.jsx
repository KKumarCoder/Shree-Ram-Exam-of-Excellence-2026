import React, { useState } from "react";
import {
  LayoutDashboard,
  Users,
  Receipt,
  ScanLine,
  GraduationCap,
  Menu,
} from "lucide-react";
import { AdminSidebar } from "./AdminSidebar.jsx";
import { AdminTopbar } from "./AdminTopbar.jsx";
import "./admin-theme.css";

export function AdminLayout({
  active,
  onSelectSection,
  activeTitle,
  canPay,
  canExam,
  canSet,
  me,
  onLogout,
  stats,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const fourthTab = canExam
    ? { id: "checkin", label: "Check-in", Icon: ScanLine }
    : { id: "admit_cards", label: "Admits", Icon: GraduationCap };

  const bottomItems = [
    { id: "dashboard", label: "Overview", Icon: LayoutDashboard },
    { id: "registrations", label: "Students", Icon: Users },
    {
      id: "payments",
      label: "Payments",
      Icon: Receipt,
      badge: stats?.review > 0 ? stats.review : null,
    },
    fourthTab,
  ];

  return (
    <div className="erp-admin-shell">
      <AdminSidebar
        active={active}
        onSelectSection={onSelectSection}
        canPay={canPay}
        canExam={canExam}
        canSet={canSet}
        me={me}
        onLogout={onLogout}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        stats={stats}
      />

      <div className="erp-main-container">
        <AdminTopbar
          activeTitle={activeTitle}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          onSearchSubmit={onSearchSubmit}
          stats={stats}
          me={me}
          onOpenMobile={() => setMobileOpen(true)}
          onQuickNavigate={onSelectSection}
        />

        <main className="erp-workspace-content" id="admin-workspace-content">
          {children}
        </main>

        <nav className="erp-mobile-bottom-nav" aria-label="Quick admin navigation">
          {bottomItems.map(({ id, label, Icon, badge }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                className={`erp-bottom-nav-item ${isActive ? "active" : ""}`}
                onClick={() => onSelectSection(id)}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{label}</span>
                {badge != null && (
                  <span className="erp-bottom-nav-badge">{badge}</span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            className={`erp-bottom-nav-item ${mobileOpen ? "active" : ""}`}
            onClick={() => setMobileOpen(true)}
            aria-label="Open all admin modules"
          >
            <Menu size={19} aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
