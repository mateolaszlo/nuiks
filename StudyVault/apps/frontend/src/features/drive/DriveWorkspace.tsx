import type { CSSProperties, RefObject } from "react";

import type { DropTargetKey } from "../../app/appTypes";
import { formatBytes } from "../../app/appUtils";
import { AppTopBar } from "../../components/AppTopBar";
import { PermanentDeleteModal } from "../../components/PermanentDeleteModal";
import { DriveContent } from "./DriveContent";
import { DriveContextMenu } from "./DriveContextMenu";
import { DriveDetailsPanel } from "./DriveDetailsPanel";
import { DriveSidebar } from "./DriveSidebar";
import { SearchResultsPanel } from "./SearchResultsPanel";
import type {
  DriveWorkspaceDriveProps,
  DriveWorkspaceLayoutProps,
  DriveWorkspaceSearchProps,
  DriveWorkspaceUploadProps,
  DriveWorkspaceUsageProps,
} from "./driveTypes";

export function DriveWorkspace(props: {
  layout: DriveWorkspaceLayoutProps;
  search: DriveWorkspaceSearchProps;
  uploads: DriveWorkspaceUploadProps;
  usage: DriveWorkspaceUsageProps;
  drive: DriveWorkspaceDriveProps;
}) {
  const {
    layout,
    search,
    uploads,
    usage,
    drive,
  } = props;
  const {
    sidebarCollapsed,
    currentView,
    currentFolderLabel,
    driveCountLabel,
    isBusy,
    error,
    profile,
    profileMenuOpen,
    profileMenuButtonRef,
    profileMenuRef,
    onSidebarCollapsedChange,
    onProfileMenuToggle,
    onLogout,
    onOpenDrive,
    onOpenTrash,
  } = layout;
  const { searchQuery, searchFormError, searchModeActive, searchResults, onSearchQueryChange, onSearch, onCloseSearch } = search;
  const {
    pendingUploadFiles,
    tagInput,
    uploadQueue,
    uploadFormError,
    activeUploadCount,
    uploadInputRef,
    onPendingUploadFilesChange,
    onTagInputChange,
    onUploadSubmit,
    onRetryUpload,
    onDismissUpload,
  } = uploads;
  const {
    userStorageUsage,
    userStorageUsageState,
    userStorageUsageError,
    userStorageUsagePercent,
    userStorageUsageRemainingBytes,
  } = usage;
  const {
    activeDropTarget,
    draggedItem,
    drivePanelMode,
    currentFolderId,
    canGoUp,
    showCreateFolderForm,
    newFolderName,
    localActionError,
    breadcrumbs,
    currentItems,
    trashItems,
    selectedDriveItem,
    selectedFolderStats,
    selectedFolderStatsState,
    selectedFolderStatsError,
    activities,
    contextMenu,
    pendingPermanentDeleteItem,
    renameItem,
    renameName,
    moveItem,
    moveTargetFolderId,
    moveDestinations,
    onSecondaryAction,
    onOpenFolder,
    onDownload,
    onGoUp,
    onRefreshFolder,
    onRefreshTrash,
    onShowCreateFolderFormChange,
    onNewFolderNameChange,
    onClearCreateFolder,
    onCreateFolderSubmit,
    onDriveSurfaceDragOver,
    onDriveSurfaceDragLeave,
    onDriveSurfaceDrop,
    onBreadcrumbClick,
    canDropIntoParent,
    onExternalUploadDrop,
    onDragStart,
    onDragEnd,
    onDropTargetOver,
    onDropTargetLeave,
    canDropIntoTrash,
    onTrashDraggedItem,
    onRowContextMenu,
    onDriveRowClick,
    onDriveRowDoubleClick,
    canDropIntoFolder,
    onMoveDraggedItemTo,
    onRenameNameChange,
    onMoveTargetFolderIdChange,
    onRenameItemSubmit,
    onCancelRename,
    onMoveItemSubmit,
    onCancelMove,
    onContextMenuTriggerClick,
    onContextMenuOpenFolder,
    onContextMenuDownload,
    onContextMenuShowDetails,
    onContextMenuRename,
    onContextMenuMove,
    onContextMenuTrash,
    onCloseContextMenu,
    onCloseDetailsPanel,
    onRestoreItem,
    onPromptPermanentDelete,
    onCancelPermanentDelete,
    onConfirmPermanentDelete,
  } = drive;

  return (
    <div
      className={[
        "app-shell",
        "app-shell-drive",
        sidebarCollapsed ? "app-shell-sidebar-collapsed" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <DriveSidebar layout={layout} uploads={uploads} usage={usage} drive={drive} />

      <section className="workspace">
        <AppTopBar
          profile={profile}
          searchQuery={searchQuery}
          onSearchQueryChange={onSearchQueryChange}
          onSearch={onSearch}
          onLogout={onLogout}
          isBusy={isBusy}
          title="Drive"
          secondaryActionLabel="Activity"
          secondaryActionActive={drivePanelMode === "activity"}
          onSecondaryAction={onSecondaryAction}
          profileMenuOpen={profileMenuOpen}
          onProfileMenuToggle={onProfileMenuToggle}
          profileMenuButtonRef={profileMenuButtonRef}
          profileMenuRef={profileMenuRef}
        />

        {error ? <div className="error-banner">{error}</div> : null}
        {searchFormError ? <p className="error-text">{searchFormError}</p> : null}

        <div className={drivePanelMode === "hidden" ? "workspace-body workspace-body-drive-full" : "workspace-body"}>
          <div className="content-column">
            <SearchResultsPanel
              searchModeActive={searchModeActive}
              searchResults={searchResults}
              isBusy={isBusy}
              onCloseSearch={onCloseSearch}
              onOpenFolder={onOpenFolder}
              onDownload={onDownload}
            />

            <DriveContent
              drive={drive}
              uploads={{
                uploadQueue,
                uploadFormError,
                activeUploadCount,
                onRetryUpload,
                onDismissUpload,
              }}
              currentView={currentView}
              currentFolderLabel={currentFolderLabel}
              isBusy={isBusy}
            />
          </div>

          <DriveDetailsPanel
            drivePanelMode={drivePanelMode}
            activities={activities}
            selectedDriveItem={selectedDriveItem}
            breadcrumbs={breadcrumbs}
            selectedFolderStats={selectedFolderStats}
            selectedFolderStatsState={selectedFolderStatsState}
            selectedFolderStatsError={selectedFolderStatsError}
            onClose={onCloseDetailsPanel}
          />
        </div>

        <PermanentDeleteModal
          pendingPermanentDeleteItem={pendingPermanentDeleteItem}
          isBusy={isBusy}
          onCancel={onCancelPermanentDelete}
          onConfirm={onConfirmPermanentDelete}
        />
        <DriveContextMenu
          contextMenu={contextMenu}
          onOpenFolder={onContextMenuOpenFolder}
          onDownload={onContextMenuDownload}
          onShowDetails={onContextMenuShowDetails}
          onRename={onContextMenuRename}
          onMove={onContextMenuMove}
          onTrash={onContextMenuTrash}
          onClose={onCloseContextMenu}
        />
      </section>
    </div>
  );
}
