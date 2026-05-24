import type { DragEvent as ReactDragEvent, FormEvent, MouseEvent as ReactMouseEvent } from "react";

import type { DropTargetKey, DrivePanelMode, LocalActionError, MoveDestination } from "../../app/appTypes";
import type { DriveItem } from "../../api/types";
import { ItemKindBadge } from "../../components/ItemKindBadge";

export function DriveGrid(props: {
  items: DriveItem[];
  selectedDriveItem: DriveItem | null;
  drivePanelMode: DrivePanelMode;
  draggedItem: DriveItem | null;
  activeDropTarget: DropTargetKey | null;
  isBusy: boolean;
  renameItem: DriveItem | null;
  renameName: string;
  moveItem: DriveItem | null;
  moveTargetFolderId: string;
  moveDestinations: MoveDestination[];
  localActionError: LocalActionError;
  onRenameNameChange: (value: string) => void;
  onMoveTargetFolderIdChange: (value: string) => void;
  onDragStart: (item: DriveItem) => void;
  onDragEnd: () => void;
  onContextMenu: (event: ReactMouseEvent<HTMLDivElement>, item: DriveItem) => void;
  onRowClick: (event: ReactMouseEvent<HTMLDivElement>, item: DriveItem) => void;
  onRowDoubleClick: (event: ReactMouseEvent<HTMLDivElement>, item: DriveItem) => void;
  onDropTargetOver: (event: ReactDragEvent<HTMLElement>, target: DropTargetKey, allowed: boolean) => void;
  onDropTargetLeave: (target: DropTargetKey) => void;
  canDropIntoFolder: (draggedItem: DriveItem | null, targetFolderId: string) => boolean;
  onExternalUploadDrop: (event: ReactDragEvent<HTMLElement>, parentFolderId: string | null, destinationLabel: string) => boolean;
  onMoveDraggedItemTo: (targetFolderId: string | null) => Promise<void>;
  onRenameSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancelRename: () => void;
  onMoveSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancelMove: () => void;
  onContextMenuTriggerClick: (event: ReactMouseEvent<HTMLButtonElement>, item: DriveItem) => void;
}) {
  const {
    items,
    selectedDriveItem,
    drivePanelMode,
    draggedItem,
    activeDropTarget,
    isBusy,
    renameItem,
    renameName,
    moveItem,
    moveTargetFolderId,
    moveDestinations,
    localActionError,
    onRenameNameChange,
    onMoveTargetFolderIdChange,
    onDragStart,
    onDragEnd,
    onContextMenu,
    onRowClick,
    onRowDoubleClick,
    onDropTargetOver,
    onDropTargetLeave,
    canDropIntoFolder,
    onExternalUploadDrop,
    onMoveDraggedItemTo,
    onRenameSubmit,
    onCancelRename,
    onMoveSubmit,
    onCancelMove,
    onContextMenuTriggerClick,
  } = props;

  return (
    <>
      {items.map((item) => (
        <div
          className={[
            "drive-tile",
            selectedDriveItem?.item_id === item.item_id && drivePanelMode === "details" ? "drive-tile-selected" : "",
            draggedItem?.item_id === item.item_id ? "drive-tile-dragging" : "",
            item.kind === "folder" && activeDropTarget === `folder:${item.item_id}` ? "drive-tile-drop-target" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          key={item.item_id}
          draggable={!isBusy}
          onDragStart={() => onDragStart(item)}
          onDragEnd={onDragEnd}
          onContextMenu={(event) => onContextMenu(event, item)}
          onClick={(event) => onRowClick(event, item)}
          onDoubleClick={(event) => onRowDoubleClick(event, item)}
          onDragOver={
            item.kind === "folder"
              ? (event) => onDropTargetOver(event, `folder:${item.item_id}`, canDropIntoFolder(draggedItem, item.item_id))
              : undefined
          }
          onDragLeave={item.kind === "folder" ? () => onDropTargetLeave(`folder:${item.item_id}`) : undefined}
          onDrop={
            item.kind === "folder"
              ? (event) => {
                  if (onExternalUploadDrop(event, item.item_id, item.name)) {
                    return;
                  }
                  event.preventDefault();
                  void onMoveDraggedItemTo(item.item_id);
                }
              : undefined
          }
        >
          <div className="drive-tile-main">
            <div className="drive-tile-title">
              <ItemKindBadge kind={item.kind} />
              <strong className="drive-tile-name" title={item.name}>
                {item.name}
              </strong>
            </div>
            {renameItem?.item_id === item.item_id ? (
              <form className="inline-editor drive-tile-editor" onSubmit={onRenameSubmit}>
                <label className="stack">
                  <span>Rename {item.kind}</span>
                  <input type="text" value={renameName} onChange={(event) => onRenameNameChange(event.target.value)} disabled={isBusy} />
                </label>
                <div className="action-row">
                  {localActionError?.scope === "rename" && localActionError.itemId === item.item_id ? (
                    <p className="error-text">{localActionError.message}</p>
                  ) : null}
                </div>
                <div className="action-row">
                  <button className="primary-button" type="submit" disabled={isBusy}>
                    {isBusy ? "Saving…" : "Save"}
                  </button>
                  <button className="secondary-button" type="button" onClick={onCancelRename} disabled={isBusy}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
            {moveItem?.item_id === item.item_id ? (
              <form className="inline-editor drive-tile-editor" onSubmit={onMoveSubmit}>
                <label className="stack">
                  <span>Move {item.kind} to</span>
                  <select value={moveTargetFolderId} onChange={(event) => onMoveTargetFolderIdChange(event.target.value)} disabled={isBusy}>
                    {moveDestinations.map((destination) => (
                      <option key={destination.value || "root"} value={destination.value}>
                        {destination.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="action-row">
                  {localActionError?.scope === "move" && localActionError.itemId === item.item_id ? (
                    <p className="error-text">{localActionError.message}</p>
                  ) : null}
                </div>
                <div className="action-row">
                  <button className="primary-button" type="submit" disabled={isBusy}>
                    {isBusy ? "Moving…" : "Move"}
                  </button>
                  <button className="secondary-button" type="button" onClick={onCancelMove} disabled={isBusy}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
          </div>
          <div className="drive-tile-actions">
            <button
              className="row-menu-button"
              type="button"
              aria-label={`More actions for ${item.name}`}
              title={`More actions for ${item.name}`}
              onClick={(event) => onContextMenuTriggerClick(event, item)}
              disabled={isBusy}
            >
              ⋮
            </button>
          </div>
        </div>
      ))}
    </>
  );
}
