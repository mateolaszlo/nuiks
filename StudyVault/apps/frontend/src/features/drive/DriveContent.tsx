import type { DriveWorkspaceDriveProps, DriveWorkspaceUploadProps } from "./driveTypes";
import { DriveBreadcrumbs } from "./DriveBreadcrumbs";
import { DriveSurface } from "./DriveSurface";
import { TrashList } from "./TrashList";
import { UploadQueuePanel } from "../uploads/UploadQueuePanel";

export function DriveContent(props: {
  drive: DriveWorkspaceDriveProps;
  uploads: Pick<DriveWorkspaceUploadProps, "uploadQueue" | "uploadFormError" | "activeUploadCount" | "onRetryUpload" | "onDismissUpload">;
  currentView: "drive" | "trash";
  currentFolderLabel: string;
  isBusy: boolean;
}) {
  const { drive, uploads, currentView, currentFolderLabel, isBusy } = props;

  return (
    <section className="surface content-surface drive-content-surface">
      <div className="section-header section-header-drive">
        <div>
          <p className="eyebrow">{currentView === "drive" ? "My Drive" : "Trash"}</p>
          <h2>{currentView === "drive" ? currentFolderLabel : "Trash"}</h2>
        </div>
        <div className="action-row">
          {currentView === "drive" ? (
            <>
              <button
                className="primary-button"
                type="button"
                onClick={() => drive.onShowCreateFolderFormChange(!drive.showCreateFolderForm)}
                disabled={isBusy}
              >
                {drive.showCreateFolderForm ? "Close" : "New Folder"}
              </button>
              <button className="secondary-button" type="button" onClick={() => void drive.onGoUp()} disabled={!drive.canGoUp || isBusy}>
                Up
              </button>
              <button className="secondary-button" type="button" onClick={() => void drive.onRefreshFolder(drive.currentFolderId)} disabled={isBusy}>
                Refresh
              </button>
            </>
          ) : (
            <button className="secondary-button" type="button" onClick={() => void drive.onRefreshTrash()} disabled={isBusy}>
              Refresh
            </button>
          )}
        </div>
      </div>

      {currentView === "drive" ? (
        <>
          <UploadQueuePanel
            currentView={currentView}
            uploadQueue={uploads.uploadQueue}
            uploadFormError={uploads.uploadFormError}
            activeUploadCount={uploads.activeUploadCount}
            onRetryUpload={uploads.onRetryUpload}
            onDismissUpload={uploads.onDismissUpload}
          />
          <DriveBreadcrumbs
            breadcrumbs={drive.breadcrumbs}
            activeDropTarget={drive.activeDropTarget}
            onDropTargetOver={drive.onDropTargetOver}
            canDropIntoParent={drive.canDropIntoParent}
            draggedItem={drive.draggedItem}
            onDropTargetLeave={drive.onDropTargetLeave}
            onExternalUploadDrop={drive.onExternalUploadDrop}
            onMoveDraggedItemTo={drive.onMoveDraggedItemTo}
            onBreadcrumbClick={drive.onBreadcrumbClick}
            isBusy={isBusy}
          />
          {drive.showCreateFolderForm ? (
            <form className="inline-editor create-folder-panel" onSubmit={drive.onCreateFolderSubmit}>
              <label className="stack">
                <span>Folder name</span>
                <input
                  type="text"
                  placeholder="Lecture Notes"
                  value={drive.newFolderName}
                  onChange={(event) => drive.onNewFolderNameChange(event.target.value)}
                  disabled={isBusy}
                />
              </label>
              <p className="muted">Location: {currentFolderLabel}</p>
              <div className="action-row">
                {drive.localActionError?.scope === "create-folder" ? <p className="error-text">{drive.localActionError.message}</p> : null}
              </div>
              <div className="action-row">
                <button className="primary-button" type="submit" disabled={isBusy}>
                  {isBusy ? "Creating…" : "Create Folder"}
                </button>
                <button className="secondary-button" type="button" onClick={drive.onClearCreateFolder} disabled={isBusy}>
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
          <DriveSurface
            activeDropTarget={drive.activeDropTarget}
            currentFolderId={drive.currentFolderId}
            currentItems={drive.currentItems}
            selectedDriveItem={drive.selectedDriveItem}
            drivePanelMode={drive.drivePanelMode}
            draggedItem={drive.draggedItem}
            renameItem={drive.renameItem}
            renameName={drive.renameName}
            moveItem={drive.moveItem}
            moveTargetFolderId={drive.moveTargetFolderId}
            moveDestinations={drive.moveDestinations}
            localActionError={drive.localActionError}
            onRenameNameChange={drive.onRenameNameChange}
            onMoveTargetFolderIdChange={drive.onMoveTargetFolderIdChange}
            onDragStart={drive.onDragStart}
            onDragEnd={drive.onDragEnd}
            onRowContextMenu={drive.onRowContextMenu}
            onDriveRowClick={drive.onDriveRowClick}
            onDriveRowDoubleClick={drive.onDriveRowDoubleClick}
            onDropTargetOver={drive.onDropTargetOver}
            onDropTargetLeave={drive.onDropTargetLeave}
            canDropIntoFolder={drive.canDropIntoFolder}
            onExternalUploadDrop={drive.onExternalUploadDrop}
            onMoveDraggedItemTo={drive.onMoveDraggedItemTo}
            onRenameItemSubmit={drive.onRenameItemSubmit}
            onCancelRename={drive.onCancelRename}
            onMoveItemSubmit={drive.onMoveItemSubmit}
            onCancelMove={drive.onCancelMove}
            onContextMenuTriggerClick={drive.onContextMenuTriggerClick}
            onDriveSurfaceDragOver={drive.onDriveSurfaceDragOver}
            onDriveSurfaceDragLeave={drive.onDriveSurfaceDragLeave}
            onDriveSurfaceDrop={drive.onDriveSurfaceDrop}
            isBusy={isBusy}
          />
        </>
      ) : (
        <TrashList trashItems={drive.trashItems} isBusy={isBusy} onRestoreItem={drive.onRestoreItem} onDeleteItem={drive.onPromptPermanentDelete} />
      )}
    </section>
  );
}
