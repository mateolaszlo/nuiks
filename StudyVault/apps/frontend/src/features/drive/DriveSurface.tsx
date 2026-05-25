import { DriveGrid } from "./DriveGrid";
import type { DriveWorkspaceDriveProps } from "./driveTypes";

export function DriveSurface(
  props: Pick<
    DriveWorkspaceDriveProps,
    | "activeDropTarget"
    | "currentFolderId"
    | "currentItems"
    | "selectedDriveItem"
    | "drivePanelMode"
    | "draggedItem"
    | "renameItem"
    | "renameName"
    | "moveItem"
    | "moveTargetFolderId"
    | "moveDestinations"
    | "localActionError"
    | "onRenameNameChange"
    | "onMoveTargetFolderIdChange"
    | "onDragStart"
    | "onDragEnd"
    | "onRowContextMenu"
    | "onDriveRowClick"
    | "onDriveRowDoubleClick"
    | "onDropTargetOver"
    | "onDropTargetLeave"
    | "canDropIntoFolder"
    | "onExternalUploadDrop"
    | "onMoveDraggedItemTo"
    | "onRenameItemSubmit"
    | "onCancelRename"
    | "onMoveItemSubmit"
    | "onCancelMove"
    | "onContextMenuTriggerClick"
    | "onDriveSurfaceDragOver"
    | "onDriveSurfaceDragLeave"
    | "onDriveSurfaceDrop"
  > & { isBusy: boolean }
) {
  const {
    activeDropTarget,
    currentFolderId,
    currentItems,
    selectedDriveItem,
    drivePanelMode,
    draggedItem,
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
    onRowContextMenu,
    onDriveRowClick,
    onDriveRowDoubleClick,
    onDropTargetOver,
    onDropTargetLeave,
    canDropIntoFolder,
    onExternalUploadDrop,
    onMoveDraggedItemTo,
    onRenameItemSubmit,
    onCancelRename,
    onMoveItemSubmit,
    onCancelMove,
    onContextMenuTriggerClick,
    onDriveSurfaceDragOver,
    onDriveSurfaceDragLeave,
    onDriveSurfaceDrop,
    isBusy,
  } = props;

  return (
    <div
      className={[
        "drive-drop-surface",
        currentItems.length === 0 ? "drive-drop-surface-empty" : "",
        activeDropTarget === "drive-surface" ? "drive-drop-surface-active" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      onDragOver={onDriveSurfaceDragOver}
      onDragLeave={onDriveSurfaceDragLeave}
      onDrop={onDriveSurfaceDrop}
    >
      {currentItems.length === 0 ? (
        <div className="empty-state drive-empty-state">
          <strong>{currentFolderId ? "This folder is empty." : "Your drive is empty."}</strong>
          <p>{currentFolderId ? "Upload or create a folder here." : "Upload a file or create a folder to get started."}</p>
        </div>
      ) : null}
      <div className="drive-grid">
        <DriveGrid
          items={currentItems}
          selectedDriveItem={selectedDriveItem}
          drivePanelMode={drivePanelMode}
          draggedItem={draggedItem}
          activeDropTarget={activeDropTarget}
          isBusy={isBusy}
          renameItem={renameItem}
          renameName={renameName}
          moveItem={moveItem}
          moveTargetFolderId={moveTargetFolderId}
          moveDestinations={moveDestinations}
          localActionError={localActionError}
          onRenameNameChange={onRenameNameChange}
          onMoveTargetFolderIdChange={onMoveTargetFolderIdChange}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onContextMenu={onRowContextMenu}
          onRowClick={onDriveRowClick}
          onRowDoubleClick={onDriveRowDoubleClick}
          onDropTargetOver={onDropTargetOver}
          onDropTargetLeave={onDropTargetLeave}
          canDropIntoFolder={canDropIntoFolder}
          onExternalUploadDrop={onExternalUploadDrop}
          onMoveDraggedItemTo={onMoveDraggedItemTo}
          onRenameSubmit={onRenameItemSubmit}
          onCancelRename={onCancelRename}
          onMoveSubmit={onMoveItemSubmit}
          onCancelMove={onCancelMove}
          onContextMenuTriggerClick={onContextMenuTriggerClick}
        />
      </div>
    </div>
  );
}
