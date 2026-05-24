import type { DropTargetKey } from "../../app/appTypes";
import type { DriveWorkspaceDriveProps } from "./driveTypes";

export function DriveBreadcrumbs(props: Pick<
  DriveWorkspaceDriveProps,
  "breadcrumbs" | "activeDropTarget" | "onDropTargetOver" | "canDropIntoParent" | "draggedItem" | "onDropTargetLeave" | "onExternalUploadDrop" | "onMoveDraggedItemTo" | "onBreadcrumbClick"
> & { isBusy: boolean }) {
  const {
    breadcrumbs,
    activeDropTarget,
    onDropTargetOver,
    canDropIntoParent,
    draggedItem,
    onDropTargetLeave,
    onExternalUploadDrop,
    onMoveDraggedItemTo,
    onBreadcrumbClick,
    isBusy,
  } = props;

  if (breadcrumbs.length <= 1) {
    return null;
  }

  return (
    <div className="breadcrumbs" aria-label="Breadcrumbs">
      {breadcrumbs.map((entry, index) => {
        const isLast = index === breadcrumbs.length - 1;
        const dropTargetKey: DropTargetKey =
          entry.folder_id === null ? "breadcrumb:root" : `breadcrumb:${entry.folder_id}`;
        return (
          <div
            className={["breadcrumb-segment", activeDropTarget === dropTargetKey ? "breadcrumb-drop-target" : ""]
              .filter(Boolean)
              .join(" ")}
            key={`${entry.folder_id ?? "root"}-${index}`}
            onDragOver={(event) => onDropTargetOver(event, dropTargetKey, canDropIntoParent(draggedItem, entry.folder_id ?? null))}
            onDragLeave={() => onDropTargetLeave(dropTargetKey)}
            onDrop={(event) => {
              if (onExternalUploadDrop(event, entry.folder_id ?? null, entry.name)) {
                return;
              }
              event.preventDefault();
              void onMoveDraggedItemTo(entry.folder_id ?? null);
            }}
          >
            {index > 0 ? <span className="breadcrumb-separator">/</span> : null}
            {isLast ? (
              <span className="breadcrumb-current">{entry.name}</span>
            ) : (
              <button className="breadcrumb-button" type="button" onClick={() => void onBreadcrumbClick(entry)} disabled={isBusy}>
                {entry.name}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
