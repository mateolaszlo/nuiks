import type { DriveItem } from "../../api/types";
import { formatBytes, formatDate } from "../../app/appUtils";
import { ItemKindBadge } from "../../components/ItemKindBadge";

export function TrashList(props: {
  trashItems: DriveItem[];
  isBusy: boolean;
  onRestoreItem: (item: DriveItem) => Promise<void>;
  onDeleteItem: (item: DriveItem) => void;
}) {
  const { trashItems, isBusy, onRestoreItem, onDeleteItem } = props;

  return (
    <div className="table-list">
      {trashItems.length === 0 ? (
        <div className="empty-state">
          <strong>Trash is empty.</strong>
          <p>Items sent to trash will stay here until restored or purged.</p>
        </div>
      ) : null}
      {trashItems.map((item) => (
        <div className="table-row table-row-trash" key={item.item_id}>
          <div className="table-main">
            <div className="table-title-row">
              <ItemKindBadge kind={item.kind} />
              <strong>{item.name}</strong>
            </div>
            <p className="muted">
              Deleted {formatDate(item.trashed_at)} • Purge scheduled for {formatDate(item.purge_after)}
            </p>
            {item.kind === "file" ? (
              <p className="muted">
                {item.mime_type || "Unknown type"} • {formatBytes(item.size)} • {item.tags.join(", ") || "No tags"}
              </p>
            ) : (
              <p className="muted">Folder • Restore to recover contents metadata.</p>
            )}
          </div>
          <div className="table-actions">
            <button className="primary-button" type="button" onClick={() => void onRestoreItem(item)} disabled={isBusy}>
              Restore
            </button>
            <button className="danger-button" type="button" onClick={() => onDeleteItem(item)} disabled={isBusy}>
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
