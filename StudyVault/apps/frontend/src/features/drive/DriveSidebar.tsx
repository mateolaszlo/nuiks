import type { CSSProperties, RefObject } from "react";

import { formatBytes } from "../../app/appUtils";
import { NavButton } from "../../components/NavButton";
import type {
  DriveWorkspaceDriveProps,
  DriveWorkspaceLayoutProps,
  DriveWorkspaceUploadProps,
  DriveWorkspaceUsageProps,
} from "./driveTypes";

export function DriveSidebar(props: {
  layout: DriveWorkspaceLayoutProps;
  uploads: DriveWorkspaceUploadProps;
  usage: DriveWorkspaceUsageProps;
  drive: DriveWorkspaceDriveProps;
}) {
  const { layout, uploads, usage, drive } = props;
  const {
    sidebarCollapsed,
    currentView,
    currentFolderLabel,
    driveCountLabel,
    isBusy,
    onSidebarCollapsedChange,
    onOpenDrive,
    onOpenTrash,
  } = layout;
  const { pendingUploadFiles, tagInput, uploadInputRef, onPendingUploadFilesChange, onTagInputChange, onUploadSubmit } = uploads;
  const {
    userStorageUsage,
    userStorageUsageState,
    userStorageUsageError,
    userStorageUsagePercent,
    userStorageUsageRemainingBytes,
  } = usage;
  const { activeDropTarget, draggedItem, onDropTargetOver, onDropTargetLeave, canDropIntoTrash, onTrashDraggedItem } = drive;

  return (
    <aside className={sidebarCollapsed ? "sidebar sidebar-collapsed" : "sidebar"}>
      <div className="sidebar-section">
        <button
          className="secondary-button sidebar-toggle"
          type="button"
          onClick={() => onSidebarCollapsedChange(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {sidebarCollapsed ? "☰" : "⟨"}
        </button>
      </div>
      <nav className="sidebar-nav" aria-label="Primary">
        <NavButton
          active={currentView === "drive"}
          icon="▣"
          label="My Drive"
          onClick={() => void onOpenDrive()}
          disabled={isBusy}
          hideLabel={sidebarCollapsed}
        />
        <NavButton
          active={currentView === "trash"}
          icon="⌦"
          label="Trash"
          onClick={() => void onOpenTrash()}
          disabled={isBusy}
          hideLabel={sidebarCollapsed}
          className={activeDropTarget === "trash" ? "nav-button-drop-target" : ""}
          onDragOver={(event) => onDropTargetOver(event, "trash", canDropIntoTrash(draggedItem))}
          onDragLeave={() => onDropTargetLeave("trash")}
          onDrop={(event) => {
            event.preventDefault();
            void onTrashDraggedItem();
          }}
        />
      </nav>
      {!sidebarCollapsed ? (
        <>
          <section className="sidebar-section side-card">
            <p className="eyebrow">Current Location</p>
            <strong>{currentFolderLabel}</strong>
            <p className="muted">{driveCountLabel}</p>
          </section>
          <section className="sidebar-section side-card">
            <h2>Upload</h2>
            <form className="stack" onSubmit={onUploadSubmit}>
              <p className="muted">Destination: {currentFolderLabel}</p>
              <label className="stack">
                <span>Files</span>
                <input
                  id="upload-file"
                  type="file"
                  ref={uploadInputRef as RefObject<HTMLInputElement>}
                  multiple
                  onChange={(event) => onPendingUploadFilesChange(Array.from(event.target.files ?? []))}
                />
              </label>
              {pendingUploadFiles.length > 0 ? (
                <p className="muted">
                  {pendingUploadFiles.length} file{pendingUploadFiles.length === 1 ? "" : "s"} selected
                </p>
              ) : null}
              <label className="stack">
                <span>Tags</span>
                <input
                  id="upload-tags"
                  type="text"
                  placeholder="math, notes, finals"
                  value={tagInput}
                  onChange={(event) => onTagInputChange(event.target.value)}
                />
              </label>
              <button className="primary-button" type="submit" disabled={pendingUploadFiles.length === 0}>
                Add to Upload Queue
              </button>
            </form>
          </section>
          <section className="sidebar-section side-card">
            <p className="eyebrow">Storage</p>
            {userStorageUsage ? (
              <>
                <div
                  className="storage-usage-bar"
                  role="progressbar"
                  aria-label="Storage usage"
                  aria-valuemin={0}
                  aria-valuemax={userStorageUsage.max_bytes}
                  aria-valuenow={Math.min(userStorageUsage.used_bytes, userStorageUsage.max_bytes)}
                  style={{ "--storage-usage": `${userStorageUsagePercent}%` } as CSSProperties}
                />
                <strong>{`${formatBytes(userStorageUsage.used_bytes)} / ${formatBytes(userStorageUsage.max_bytes)} used`}</strong>
                <p className="muted">{`${formatBytes(userStorageUsageRemainingBytes)} remaining`}</p>
                {userStorageUsageState === "loading" ? <p className="muted">Refreshing usage…</p> : null}
              </>
            ) : null}
            {!userStorageUsage && userStorageUsageState === "loading" ? <p className="muted">Loading current usage…</p> : null}
            {userStorageUsageState === "error" ? <p className="muted">{userStorageUsageError ?? "Storage usage is unavailable."}</p> : null}
          </section>
        </>
      ) : null}
    </aside>
  );
}
