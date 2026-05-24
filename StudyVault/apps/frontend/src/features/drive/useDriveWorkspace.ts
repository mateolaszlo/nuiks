import { startTransition, useState } from "react";

import { type ApiClient } from "../../api/client";
import type { DriveItem } from "../../api/types";
import { useDriveData } from "./useDriveData";
import { useDriveDnD } from "./useDriveDnD";
import { type UploadInteractionTools } from "./driveTypes";
import { useDriveSelection } from "./useDriveSelection";
import { useDriveUsage } from "./useDriveUsage";

type UseDriveWorkspaceOptions = {
  api: ApiClient;
  authenticated: boolean;
  adminUser: boolean;
  isBusy: boolean;
  setIsBusy: (value: boolean) => void;
  setError: (value: string | null) => void;
  handleApiFailure: (error: unknown, fallback: string) => string | null;
};

export function useDriveWorkspace(options: UseDriveWorkspaceOptions) {
  const { api, authenticated, adminUser, isBusy, setIsBusy, setError, handleApiFailure } = options;

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const data = useDriveData({
    api,
    setIsBusy,
    setError,
    handleApiFailure,
  });

  const usage = useDriveUsage({
    api,
    authenticated,
    adminUser,
    handleApiFailure,
  });

  async function handleOpenFolder(item: DriveItem) {
    if (item.kind !== "folder") {
      return;
    }

    try {
      setIsBusy(true);
      await data.loadFolder(item.item_id);
      selection.resetTransientState();
      setError(null);
    } catch (navigationError) {
      const message = handleApiFailure(navigationError, "Folder load failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  const selection = useDriveSelection({
    api,
    currentFolderId: data.currentFolderId,
    currentItems: data.currentItems,
    breadcrumbs: data.breadcrumbs,
    onOpenFolder: handleOpenFolder,
    setError,
    setIsBusy,
    handleApiFailure,
    loadFolder: data.loadFolder,
    loadTrash: data.loadTrash,
    loadUserUsage: usage.loadUserUsage,
  });

  async function handleOpenDrive() {
    try {
      setIsBusy(true);
      await data.loadFolder(data.currentFolderId);
      selection.resetTransientState();
      setError(null);
    } catch (navigationError) {
      const message = handleApiFailure(navigationError, "Drive load failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleOpenTrash() {
    try {
      setIsBusy(true);
      selection.clearCreateFolderForm();
      selection.handleCancelRename();
      selection.handleCancelMove();
      await data.loadTrash();
      selection.resetTransientState();
      setError(null);
    } catch (navigationError) {
      const message = handleApiFailure(navigationError, "Trash load failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleGoUp() {
    if (!data.canGoUp) {
      return;
    }

    const nextFolderId = data.breadcrumbs[data.breadcrumbs.length - 2]?.folder_id ?? null;
    try {
      setIsBusy(true);
      await data.loadFolder(nextFolderId);
      selection.resetTransientState();
      setError(null);
    } catch (navigationError) {
      const message = handleApiFailure(navigationError, "Folder load failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleBreadcrumbClick(entry: (typeof data.breadcrumbs)[number]) {
    const targetFolderId = entry.folder_id;
    if (targetFolderId === data.currentFolderId || (targetFolderId === null && data.currentFolderId === null)) {
      return;
    }

    try {
      setIsBusy(true);
      await data.loadFolder(targetFolderId);
      selection.resetTransientState();
      setError(null);
    } catch (navigationError) {
      const message = handleApiFailure(navigationError, "Folder load failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  function handleUpload(event: React.FormEvent<HTMLFormElement>, uploadTools: UploadInteractionTools) {
    event.preventDefault();
    if (uploadTools.pendingUploadFiles.length === 0) {
      uploadTools.setUploadFormError("Choose at least one file before uploading.");
      return;
    }

    uploadTools.setUploadFormError(null);
    uploadTools.enqueueUploadFiles(
      uploadTools.pendingUploadFiles,
      data.currentFolderId,
      data.currentFolderLabel,
      uploadTools.parseTagInput(uploadTools.tagInput),
    );
    uploadTools.resetPendingUploads();
  }

  const dnd = useDriveDnD({
    api,
    authenticated,
    adminUser,
    isBusy,
    currentFolderId: data.currentFolderId,
    currentFolderLabel: data.currentFolderLabel,
    setIsBusy,
    setError,
    handleApiFailure,
    loadFolder: data.loadFolder,
    onRowSelect: selection.showDriveItemDetails,
    onFolderOpen: (item) => {
      void handleOpenFolder(item);
    },
    onClearEditing: () => {
      selection.closeContextMenu();
      selection.handleCancelRename();
      selection.handleCancelMove();
    },
  });

  function resetDriveState() {
    startTransition(() => {
      data.resetDataState();
      selection.resetSelectionState();
      usage.resetUsageState();
      setSidebarCollapsed(false);
      dnd.clearDragState();
    });
  }

  return {
    currentView: data.currentView,
    currentFolderId: data.currentFolderId,
    breadcrumbs: data.breadcrumbs,
    currentItems: data.currentItems,
    trashItems: data.trashItems,
    searchResults: data.searchResults,
    activities: data.activities,
    searchFormError: data.searchFormError,
    searchModeActive: data.searchModeActive,
    currentFolderLabel: data.currentFolderLabel,
    canGoUp: data.canGoUp,
    driveCountLabel: data.driveCountLabel,
    currentFolderIdRef: data.currentFolderIdRef,
    currentViewRef: data.currentViewRef,
    sidebarCollapsed,
    setSidebarCollapsed,
    userStorageUsage: usage.userStorageUsage,
    userStorageUsageState: usage.userStorageUsageState,
    userStorageUsageError: usage.userStorageUsageError,
    userStorageUsagePercent: usage.userStorageUsagePercent,
    userStorageUsageRemainingBytes: usage.userStorageUsageRemainingBytes,
    renameItem: selection.renameItem,
    renameName: selection.renameName,
    setRenameName: selection.setRenameName,
    moveItem: selection.moveItem,
    moveTargetFolderId: selection.moveTargetFolderId,
    setMoveTargetFolderId: selection.setMoveTargetFolderId,
    showCreateFolderForm: selection.showCreateFolderForm,
    newFolderName: selection.newFolderName,
    setNewFolderName: selection.setNewFolderName,
    contextMenu: selection.contextMenu,
    selectedDriveItem: selection.selectedDriveItem,
    drivePanelMode: selection.drivePanelMode,
    selectedFolderStats: selection.selectedFolderStats,
    selectedFolderStatsState: selection.selectedFolderStatsState,
    selectedFolderStatsError: selection.selectedFolderStatsError,
    pendingPermanentDeleteItem: selection.pendingPermanentDeleteItem,
    localActionError: selection.localActionError,
    moveDestinations: selection.moveDestinations,
    draggedItem: dnd.draggedItem,
    activeDropTarget: dnd.activeDropTarget,
    resetDriveState,
    loadFolder: data.loadFolder,
    loadTrash: data.loadTrash,
    loadUserUsage: usage.loadUserUsage,
    refreshActivitiesBestEffort: data.refreshActivitiesBestEffort,
    clearSearchMode: data.clearSearchMode,
    handleSearch: data.handleSearch,
    handleUpload,
    handleOpenDrive,
    handleOpenTrash,
    handleOpenFolder,
    handleGoUp,
    handleBreadcrumbClick,
    toggleDriveActivityPanel: selection.toggleDriveActivityPanel,
    handleTrashItem: selection.handleTrashItem,
    handleCreateFolder: selection.handleCreateFolder,
    handleRenameItem: selection.handleRenameItem,
    handleMoveItem: selection.handleMoveItem,
    handleRestoreItem: selection.handleRestoreItem,
    handlePermanentDeleteItem: selection.handlePermanentDeleteItem,
    handleDownload: selection.handleDownload,
    canDropIntoFolder: dnd.canDropIntoFolder,
    canDropIntoParent: dnd.canDropIntoParent,
    canDropIntoTrash: dnd.canDropIntoTrash,
    handleDragStart: dnd.handleDragStart,
    handleDragEnd: dnd.handleDragEnd,
    handleDropTargetOver: dnd.handleDropTargetOver,
    handleDropTargetLeave: dnd.handleDropTargetLeave,
    handleDriveSurfaceDragOver: dnd.handleDriveSurfaceDragOver,
    handleDriveSurfaceDragLeave: dnd.handleDriveSurfaceDragLeave,
    handleDriveSurfaceDrop: dnd.handleDriveSurfaceDrop,
    handleExternalUploadDrop: dnd.handleExternalUploadDrop,
    moveDraggedItemTo: dnd.moveDraggedItemTo,
    trashDraggedItem: dnd.trashDraggedItem,
    handleRowContextMenu: selection.handleRowContextMenu,
    handleDriveRowClick: dnd.handleDriveRowClick,
    handleDriveRowDoubleClick: dnd.handleDriveRowDoubleClick,
    handleContextMenuTriggerClick: selection.handleContextMenuTriggerClick,
    handleCancelRename: selection.handleCancelRename,
    handleCancelMove: selection.handleCancelMove,
    handleContextMenuOpenFolder: selection.handleContextMenuOpenFolder,
    handleContextMenuDownload: selection.handleContextMenuDownload,
    handleContextMenuShowDetails: selection.handleContextMenuShowDetails,
    handleContextMenuRename: selection.handleContextMenuRename,
    handleContextMenuMove: selection.handleContextMenuMove,
    handleContextMenuTrash: selection.handleContextMenuTrash,
    closeContextMenu: selection.closeContextMenu,
    closeDetailsPanel: selection.closeDetailsPanel,
    handleShowCreateFolderFormChange: selection.handleShowCreateFolderFormChange,
    clearCreateFolderForm: selection.clearCreateFolderForm,
    promptPermanentDelete: selection.promptPermanentDelete,
    cancelPermanentDelete: selection.cancelPermanentDelete,
  };
}
