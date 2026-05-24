import type { DriveItem } from "../api/types";

export function PermanentDeleteModal(props: {
  pendingPermanentDeleteItem: DriveItem | null;
  isBusy: boolean;
  onCancel: () => void;
  onConfirm: (item: DriveItem) => Promise<void>;
}) {
  const { pendingPermanentDeleteItem, isBusy, onCancel, onConfirm } = props;
  if (!pendingPermanentDeleteItem) {
    return null;
  }

  const description =
    pendingPermanentDeleteItem.kind === "folder"
      ? "Permanently delete this folder and all items inside it? This action cannot be undone."
      : "Permanently delete this file? This action cannot be undone.";

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="permanent-delete-title"
        aria-describedby="permanent-delete-description"
      >
        <div className="section-header">
          <div>
            <p className="eyebrow">Delete Permanently</p>
            <h2 id="permanent-delete-title">{pendingPermanentDeleteItem.name}</h2>
          </div>
        </div>
        <p id="permanent-delete-description" className="muted">
          {description}
        </p>
        <div className="modal-actions">
          <button className="secondary-button" type="button" onClick={onCancel} disabled={isBusy}>
            Cancel
          </button>
          <button
            className="danger-button"
            type="button"
            onClick={() => void onConfirm(pendingPermanentDeleteItem)}
            disabled={isBusy}
          >
            Delete permanently
          </button>
        </div>
      </div>
    </div>
  );
}
