import type { BreadcrumbEntry, DriveItem, FolderStats, ActivityRecord } from "../../api/types";
import { buildDriveItemPath, formatBytes, formatDate, formatFolderContents } from "../../app/appUtils";
import type { DrivePanelMode, FolderStatsLoadState } from "../../app/appTypes";

export function DriveDetailsPanel(props: {
  drivePanelMode: DrivePanelMode;
  activities: ActivityRecord[];
  selectedDriveItem: DriveItem | null;
  breadcrumbs: BreadcrumbEntry[];
  selectedFolderStats: FolderStats | null;
  selectedFolderStatsState: FolderStatsLoadState;
  selectedFolderStatsError: string | null;
  onClose: () => void;
}) {
  const {
    drivePanelMode,
    activities,
    selectedDriveItem,
    breadcrumbs,
    selectedFolderStats,
    selectedFolderStatsState,
    selectedFolderStatsError,
    onClose,
  } = props;

  if (drivePanelMode === "activity") {
    return (
      <aside className="activity-column">
        <section className="surface side-card">
          <div className="section-header">
            <div>
              <p className="eyebrow">Recent Activity</p>
              <h2>Recent Activity</h2>
            </div>
          </div>
          <div className="table-list activity-list">
            {activities.length === 0 ? (
              <div className="empty-state empty-state-compact">
                <strong>No activity yet.</strong>
                <p>Activity will appear after the first upload.</p>
              </div>
            ) : null}
            {activities.map((activity) => (
              <div className="activity-row" key={activity.activity_id}>
                <div>
                  <strong>{activity.action}</strong>
                  <p>{activity.filename || "Unnamed item"}</p>
                </div>
                <span>{formatDate(activity.created_at)}</span>
              </div>
            ))}
          </div>
        </section>
      </aside>
    );
  }

  if (drivePanelMode !== "details" || !selectedDriveItem) {
    return null;
  }

  return (
    <aside className="activity-column">
      <section className="surface side-card">
        <div className="section-header">
          <div>
            <p className="eyebrow">Details</p>
            <h2>{selectedDriveItem.name}</h2>
          </div>
          <button className="secondary-button" type="button" onClick={onClose}>
            Close
          </button>
        </div>
        <dl className="detail-list">
          <div className="detail-row">
            <dt>Kind</dt>
            <dd>{selectedDriveItem.kind === "folder" ? "Folder" : "File"}</dd>
          </div>
          <div className="detail-row">
            <dt>Path</dt>
            <dd>{buildDriveItemPath(breadcrumbs, selectedDriveItem)}</dd>
          </div>
          {selectedDriveItem.kind === "folder" ? (
            <div className="detail-row">
              <dt>Contains</dt>
              <dd>
                {selectedFolderStatsState === "loading"
                  ? "Loading…"
                  : selectedFolderStatsState === "ready" && selectedFolderStats
                    ? formatFolderContents(selectedFolderStats.file_count, selectedFolderStats.folder_count)
                    : "Unavailable"}
              </dd>
            </div>
          ) : null}
          {selectedDriveItem.kind === "folder" ? (
            <div className="detail-row">
              <dt>Total Size</dt>
              <dd>
                {selectedFolderStatsState === "loading"
                  ? "Loading…"
                  : selectedFolderStatsState === "ready" && selectedFolderStats
                    ? formatBytes(selectedFolderStats.total_size_bytes)
                    : "Unavailable"}
              </dd>
            </div>
          ) : null}
          {selectedDriveItem.kind === "file" ? (
            <div className="detail-row">
              <dt>Size</dt>
              <dd>{formatBytes(selectedDriveItem.size)}</dd>
            </div>
          ) : null}
          {selectedDriveItem.kind === "file" && selectedDriveItem.mime_type ? (
            <div className="detail-row">
              <dt>Type</dt>
              <dd>{selectedDriveItem.mime_type}</dd>
            </div>
          ) : null}
          <div className="detail-row">
            <dt>Tags</dt>
            <dd>{selectedDriveItem.tags.join(", ") || "No tags"}</dd>
          </div>
          <div className="detail-row">
            <dt>Created</dt>
            <dd>{formatDate(selectedDriveItem.created_at)}</dd>
          </div>
          <div className="detail-row">
            <dt>Updated</dt>
            <dd>{formatDate(selectedDriveItem.updated_at)}</dd>
          </div>
          {selectedDriveItem.kind === "folder" && selectedFolderStatsState === "error" && selectedFolderStatsError ? (
            <div className="detail-row">
              <dt>Stats</dt>
              <dd>{selectedFolderStatsError}</dd>
            </div>
          ) : null}
        </dl>
      </section>
    </aside>
  );
}
