import type { DashboardView, UploadQueueItem } from "../../app/appTypes";

export function UploadQueuePanel(props: {
  currentView: DashboardView;
  uploadQueue: UploadQueueItem[];
  uploadFormError: string | null;
  activeUploadCount: number;
  onRetryUpload: (queueId: string) => void;
  onDismissUpload: (queueId: string) => void;
}) {
  const { currentView, uploadQueue, uploadFormError, activeUploadCount, onRetryUpload, onDismissUpload } = props;
  if (currentView !== "drive" || (uploadQueue.length === 0 && !uploadFormError)) {
    return null;
  }

  return (
    <section className="upload-queue-panel" aria-label="Upload Queue">
      <div className="section-header section-header-compact">
        <div>
          <p className="eyebrow">Uploads</p>
          <h3>Upload Queue</h3>
        </div>
        <span className="section-meta">
          {activeUploadCount} active / {uploadQueue.length} total
        </span>
      </div>
      {uploadFormError ? <div className="error-banner">{uploadFormError}</div> : null}
      <div className="upload-queue-list">
        {uploadQueue.map((item) => (
          <div className={`upload-queue-row upload-status-${item.status}`} key={item.queue_id}>
            <div className="upload-queue-main">
              <div className="upload-queue-title-row">
                <strong title={item.file.name}>{item.file.name}</strong>
                <span className="upload-status-pill">{item.status}</span>
              </div>
              <p className="muted">
                Destination: {item.destination_label}
                {item.tags.length > 0 ? ` • Tags: ${item.tags.join(", ")}` : ""}
              </p>
              {item.status === "uploading" || item.status === "processing" ? (
                <div className="upload-progress-block">
                  <div
                    className="upload-progress-bar"
                    aria-hidden="true"
                    style={{ ["--upload-progress" as string]: `${item.progress}%` }}
                  />
                  <span className="upload-progress-label">
                    {item.status === "processing" ? "Processing…" : `${item.progress}% uploaded`}
                  </span>
                </div>
              ) : null}
              {item.status === "done" ? <p className="muted">Upload finished.</p> : null}
              {item.status === "failed" && item.error_message ? <p className="error-text">Upload failed: {item.error_message}</p> : null}
            </div>
            <div className="table-actions table-actions-inline">
              {item.status === "failed" ? (
                <button className="secondary-button" type="button" onClick={() => onRetryUpload(item.queue_id)}>
                  Retry
                </button>
              ) : null}
              {item.status === "failed" || item.status === "done" ? (
                <button className="secondary-button" type="button" onClick={() => onDismissUpload(item.queue_id)}>
                  Dismiss
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
