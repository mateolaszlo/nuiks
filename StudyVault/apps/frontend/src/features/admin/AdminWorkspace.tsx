import type { RefObject } from "react";

import { formatDate, getHealthDetailPreview } from "../../app/appUtils";
import type { AdminSection } from "../../app/appTypes";
import type {
  AdminAuditEvent,
  AdminErrorRecord,
  AdminHealthSummary,
  AdminPasswordResetResult,
  AdminUserSummary,
} from "../../api/types";
import type { AuthProfile } from "../../auth/keycloak";
import { AppTopBar } from "../../components/AppTopBar";
import { NavButton } from "../../components/NavButton";

export function AdminWorkspace(props: {
  profile: AuthProfile;
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  onLogout: () => void;
  isBusy: boolean;
  profileMenuOpen: boolean;
  onProfileMenuToggle: () => void;
  profileMenuButtonRef: RefObject<HTMLButtonElement | null>;
  profileMenuRef: RefObject<HTMLDivElement | null>;
  error: string | null;
  adminPartialRefreshWarning: string | null;
  activeAdminSection: AdminSection;
  onScrollToAdminSection: (section: AdminSection) => void;
  adminHealth: AdminHealthSummary | null;
  adminUsers: AdminUserSummary[];
  adminAudit: AdminAuditEvent[];
  adminErrors: AdminErrorRecord[];
  passwordResetResult: AdminPasswordResetResult | null;
  onDismissPasswordReset: () => void;
  adminSectionErrors: Partial<Record<AdminSection | "health", string>>;
  adminUsersSectionRef: RefObject<HTMLElement | null>;
  adminAuditSectionRef: RefObject<HTMLElement | null>;
  adminErrorsSectionRef: RefObject<HTMLElement | null>;
  onRefreshAdminPanel: () => Promise<void>;
  onToggleUserEnabled: (user: AdminUserSummary) => Promise<void>;
  onToggleUserAdmin: (user: AdminUserSummary) => Promise<void>;
  onHandlePasswordReset: (userId: string) => Promise<void>;
  expandedHealthDetails: Record<string, boolean>;
  onToggleHealthDetail: (serviceName: string) => void;
}) {
  const {
    profile,
    searchQuery,
    setSearchQuery,
    onLogout,
    isBusy,
    profileMenuOpen,
    onProfileMenuToggle,
    profileMenuButtonRef,
    profileMenuRef,
    error,
    adminPartialRefreshWarning,
    activeAdminSection,
    onScrollToAdminSection,
    adminHealth,
    adminUsers,
    adminAudit,
    adminErrors,
    passwordResetResult,
    onDismissPasswordReset,
    adminSectionErrors,
    adminUsersSectionRef,
    adminAuditSectionRef,
    adminErrorsSectionRef,
    onRefreshAdminPanel,
    onToggleUserEnabled,
    onToggleUserAdmin,
    onHandlePasswordReset,
    expandedHealthDetails,
    onToggleHealthDetail,
  } = props;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-section side-card">
          <p className="eyebrow">Admin Console</p>
          <strong>{profile.displayName}</strong>
          <p className="muted">Operational oversight for users, audit, and service health.</p>
        </div>
        <nav className="sidebar-nav" aria-label="Admin">
          <NavButton active={activeAdminSection === "users"} icon="◫" label="Users" onClick={() => onScrollToAdminSection("users")} disabled={isBusy} />
          <NavButton active={activeAdminSection === "audit"} icon="◪" label="Audit" onClick={() => onScrollToAdminSection("audit")} disabled={isBusy} />
          <NavButton active={activeAdminSection === "errors"} icon="⚠" label="Errors" onClick={() => onScrollToAdminSection("errors")} disabled={isBusy} />
        </nav>
      </aside>

      <section className="workspace">
        <AppTopBar
          profile={profile}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onSearch={(event) => event.preventDefault()}
          onLogout={onLogout}
          isBusy={isBusy}
          title="Admin"
          profileMenuOpen={profileMenuOpen}
          onProfileMenuToggle={onProfileMenuToggle}
          profileMenuButtonRef={profileMenuButtonRef}
          profileMenuRef={profileMenuRef}
        />

        {error ? <div className="error-banner">{error}</div> : null}
        {adminPartialRefreshWarning ? <div className="error-banner">{adminPartialRefreshWarning}</div> : null}

        <div className="workspace-body workspace-body-admin">
          <div className="content-column">
            <section className="summary-grid">
              <article className="surface metric-card">
                <p className="eyebrow">Users</p>
                <h2>{adminHealth?.total_users ?? adminUsers.length}</h2>
                <p className="muted">{adminHealth?.enabled_users ?? 0} enabled • {adminHealth?.admin_users ?? 0} admins</p>
              </article>
              <article className="surface metric-card">
                <p className="eyebrow">Recent Activity</p>
                <h2>{adminHealth?.recent_uploads ?? 0}</h2>
                <p className="muted">
                  Uploads • {adminHealth?.recent_downloads ?? 0} downloads • {adminHealth?.recent_searches ?? 0} searches
                </p>
              </article>
              <article className="surface metric-card">
                <p className="eyebrow">Recent Errors</p>
                <h2>{adminHealth?.recent_errors ?? adminErrors.length}</h2>
                <p className="muted">Application failures captured by the monitoring pipeline.</p>
              </article>
            </section>

            <section className="surface content-surface" ref={adminUsersSectionRef as RefObject<HTMLElement>}>
              <div className="section-header">
                <div>
                  <p className="eyebrow">User Management</p>
                  <h2>Users</h2>
                </div>
                <button className="secondary-button" type="button" onClick={() => void onRefreshAdminPanel()} disabled={isBusy}>
                  Refresh
                </button>
              </div>
              {passwordResetResult ? (
                <div className="notice-card">
                  Temporary password for <strong>{passwordResetResult.username}</strong>: <code>{passwordResetResult.temporary_password}</code>{" "}
                  <button className="secondary-button" type="button" onClick={onDismissPasswordReset} disabled={isBusy}>
                    Dismiss
                  </button>
                </div>
              ) : null}
              {adminSectionErrors.users ? <div className="notice-card notice-card-warning">{adminSectionErrors.users}</div> : null}
              <div className="table-list">
                {adminUsers.map((user) => (
                  <div className="table-row admin-row" key={user.user_id}>
                    <div className="table-main">
                      <div className="table-title-row">
                        <strong>{user.username}</strong>
                        <span className={user.enabled ? "status-ok" : "status-bad"}>{user.enabled ? "Enabled" : "Disabled"}</span>
                      </div>
                      <p className="muted">{user.email || "No email"} • Created {formatDate(user.created_at)}</p>
                      <p className="muted">{user.roles.join(", ") || "No roles"}</p>
                    </div>
                    <div className="table-actions">
                      <button className="secondary-button" type="button" disabled={isBusy} onClick={() => void onToggleUserEnabled(user)}>
                        {user.enabled ? "Disable" : "Enable"}
                      </button>
                      <button className="secondary-button" type="button" disabled={isBusy} onClick={() => void onToggleUserAdmin(user)}>
                        {user.roles.includes("studyvault_admin") ? "Revoke Admin" : "Grant Admin"}
                      </button>
                      <button className="secondary-button" type="button" disabled={isBusy} onClick={() => void onHandlePasswordReset(user.user_id)}>
                        Reset Password
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="split-grid" ref={adminAuditSectionRef as RefObject<HTMLElement>}>
              <article className="surface content-surface">
                <div className="section-header">
                  <div>
                    <p className="eyebrow">Audit</p>
                    <h2>Audit Events</h2>
                  </div>
                </div>
                {adminSectionErrors.audit ? <div className="notice-card notice-card-warning">{adminSectionErrors.audit}</div> : null}
                <div className="table-list">
                  {adminAudit.map((event) => (
                    <div className="table-row compact-row" key={event.event_id}>
                      <div className="table-main">
                        <div className="table-title-row">
                          <strong>{event.event_type}</strong>
                        </div>
                        <p className="muted">{event.message}</p>
                        <p className="muted">
                          {event.actor_username || event.target_username || "Unknown user"}
                          {event.filename ? ` • ${event.filename}` : ""}
                        </p>
                      </div>
                      <span className="table-time">{formatDate(event.created_at)}</span>
                    </div>
                  ))}
                </div>
              </article>

              <article className="surface content-surface">
                <div className="section-header">
                  <div>
                    <p className="eyebrow">System</p>
                    <h2>System Health</h2>
                  </div>
                </div>
                {adminSectionErrors.health ? <div className="notice-card notice-card-warning">{adminSectionErrors.health}</div> : null}
                <div className="table-list">
                  {(adminHealth?.services ?? []).map((service) => (
                    <div className="table-row admin-health-row" key={service.service}>
                      <div className="table-main">
                        <div className="table-title-row">
                          <strong>{service.service}</strong>
                          <span className={service.status === "healthy" ? "status-ok" : "status-bad"}>{service.status}</span>
                        </div>
                        {service.detail ? (
                          <div className="health-detail-block">
                            <p className="muted health-detail-preview">
                              {expandedHealthDetails[service.service] ? service.detail : getHealthDetailPreview(service.detail)}
                            </p>
                            <button
                              className="health-detail-toggle"
                              type="button"
                              onClick={() => onToggleHealthDetail(service.service)}
                              aria-expanded={expandedHealthDetails[service.service] ? "true" : "false"}
                            >
                              {expandedHealthDetails[service.service] ? "Collapse detail" : "Show detail"}
                            </button>
                          </div>
                        ) : (
                          <p className="muted">No detail</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            </section>

            <section className="surface content-surface" ref={adminErrorsSectionRef as RefObject<HTMLElement>}>
              <div className="section-header">
                <div>
                  <p className="eyebrow">Operational Errors</p>
                  <h2>Errors / Low-Level Info</h2>
                </div>
              </div>
              {adminSectionErrors.errors ? <div className="notice-card notice-card-warning">{adminSectionErrors.errors}</div> : null}
              <div className="table-list">
                {adminErrors.length === 0 ? (
                  <div className="empty-state empty-state-compact">
                    <strong>No recent errors detected.</strong>
                    <p>The application logs are currently quiet.</p>
                  </div>
                ) : null}
                {adminErrors.map((record) => (
                  <div className="table-row compact-row" key={record.event_id}>
                    <div className="table-main">
                      <div className="table-title-row">
                        <strong>{record.service}</strong>
                      </div>
                      <p className="muted">{record.message}</p>
                      <p className="muted">
                        {record.event_name || "application_error"}
                        {record.request_id ? ` • ${record.request_id}` : ""}
                      </p>
                    </div>
                    <span className="table-time">{formatDate(record.created_at)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </section>
    </div>
  );
}
