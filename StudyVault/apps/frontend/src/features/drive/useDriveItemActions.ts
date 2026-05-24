import type { ApiClient } from "../../api/client";
import type { DriveItem } from "../../api/types";
import type { LocalActionError } from "../../app/appTypes";

type UseDriveItemActionsOptions = {
  api: ApiClient;
  currentFolderId: string | null;
  currentItems: DriveItem[];
  renameItem: DriveItem | null;
  renameName: string;
  moveItem: DriveItem | null;
  moveTargetFolderId: string;
  newFolderName: string;
  selectedDriveItem: DriveItem | null;
  setIsBusy: (value: boolean) => void;
  setError: (value: string | null) => void;
  setLocalActionError: (value: LocalActionError) => void;
  setRenameItem: (value: DriveItem | null) => void;
  setRenameName: (value: string) => void;
  setMoveItem: (value: DriveItem | null) => void;
  setMoveTargetFolderId: (value: string) => void;
  setShowCreateFolderForm: (value: boolean) => void;
  setNewFolderName: (value: string) => void;
  setSelectedDriveItem: (value: DriveItem | null) => void;
  setDrivePanelMode: (value: "hidden" | "details" | "activity") => void;
  setPendingPermanentDeleteItem: (value: DriveItem | null) => void;
  showDriveItemDetails: (item: DriveItem) => void;
  handleStartRename: (item: DriveItem) => void;
  handleStartMove: (item: DriveItem) => void;
  setContextMenu: (value: { item: DriveItem; x: number; y: number } | null) => void;
  handleApiFailure: (error: unknown, fallback: string) => string | null;
  loadFolder: (folderId: string | null) => Promise<void>;
  loadTrash: () => Promise<void>;
  loadUserUsage: (options?: { showLoading?: boolean }) => Promise<void>;
  onOpenFolder: (item: DriveItem) => Promise<void>;
};

export function useDriveItemActions(options: UseDriveItemActionsOptions) {
  const {
    api,
    currentFolderId,
    currentItems,
    renameItem,
    renameName,
    moveItem,
    moveTargetFolderId,
    newFolderName,
    selectedDriveItem,
    setIsBusy,
    setError,
    setLocalActionError,
    setRenameItem,
    setRenameName,
    setMoveItem,
    setMoveTargetFolderId,
    setShowCreateFolderForm,
    setNewFolderName,
    setSelectedDriveItem,
    setDrivePanelMode,
    setPendingPermanentDeleteItem,
    showDriveItemDetails,
    handleStartRename,
    handleStartMove,
    setContextMenu,
    handleApiFailure,
    loadFolder,
    loadTrash,
    loadUserUsage,
    onOpenFolder,
  } = options;

  async function handleCreateFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = newFolderName.trim();
    if (!trimmedName) {
      setLocalActionError({ scope: "create-folder", message: "Enter a folder name." });
      return;
    }

    try {
      setIsBusy(true);
      setLocalActionError(null);
      setError(null);
      await api.createFolder(trimmedName, currentFolderId);
      setNewFolderName("");
      setShowCreateFolderForm(false);
      await loadFolder(currentFolderId);
      setError(null);
    } catch (createFolderError) {
      const message = handleApiFailure(createFolderError, "Folder creation failed");
      if (message) {
        setLocalActionError({ scope: "create-folder", message });
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRenameItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renameItem) {
      return;
    }
    const trimmedName = renameName.trim();
    if (!trimmedName) {
      setLocalActionError({ scope: "rename", itemId: renameItem.item_id, message: "Enter a name." });
      return;
    }

    try {
      setIsBusy(true);
      setLocalActionError(null);
      setError(null);
      if (renameItem.kind === "folder") {
        await api.renameFolder(renameItem.item_id, trimmedName);
      } else {
        await api.renameFile(renameItem.item_id, trimmedName);
      }
      setRenameItem(null);
      setRenameName("");
      await loadFolder(currentFolderId);
      setError(null);
    } catch (renameError) {
      const message = handleApiFailure(renameError, "Rename failed");
      if (message) {
        setLocalActionError({ scope: "rename", itemId: renameItem.item_id, message });
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleMoveItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!moveItem) {
      return;
    }

    try {
      setIsBusy(true);
      setLocalActionError(null);
      setError(null);
      const targetFolderId = moveTargetFolderId || null;
      if (moveItem.kind === "folder") {
        await api.moveFolder(moveItem.item_id, targetFolderId);
      } else {
        await api.moveFile(moveItem.item_id, targetFolderId);
      }
      setMoveItem(null);
      setMoveTargetFolderId("");
      await loadFolder(currentFolderId);
      setError(null);
    } catch (moveError) {
      const message = handleApiFailure(moveError, "Move failed");
      if (message) {
        setLocalActionError({ scope: "move", itemId: moveItem.item_id, message });
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleTrashItem(item: DriveItem) {
    try {
      setIsBusy(true);
      setRenameItem(null);
      setRenameName("");
      setMoveItem(null);
      setMoveTargetFolderId("");
      if (item.kind === "folder") {
        await api.trashFolder(item.item_id);
      } else {
        await api.trashFile(item.item_id);
      }
      await Promise.all([loadFolder(currentFolderId), loadUserUsage({ showLoading: false })]);
      setError(null);
    } catch (trashError) {
      const message = handleApiFailure(trashError, "Move to trash failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRestoreItem(item: DriveItem) {
    try {
      setIsBusy(true);
      if (item.kind === "folder") {
        await api.restoreFolder(item.item_id);
      } else {
        await api.restoreFile(item.item_id);
      }
      await Promise.all([loadTrash(), loadUserUsage({ showLoading: false })]);
      setError(null);
    } catch (restoreError) {
      const message = handleApiFailure(restoreError, "Restore failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handlePermanentDeleteItem(item: DriveItem) {
    try {
      setIsBusy(true);
      if (item.kind === "folder") {
        await api.hardDeleteFolder(item.item_id);
      } else {
        await api.hardDeleteFile(item.item_id);
      }
      if (selectedDriveItem?.item_id === item.item_id) {
        setSelectedDriveItem(null);
        setDrivePanelMode("hidden");
      }
      setPendingPermanentDeleteItem(null);
      await Promise.all([loadTrash(), loadUserUsage({ showLoading: false })]);
      setError(null);
    } catch (deleteError) {
      setPendingPermanentDeleteItem(null);
      const message = handleApiFailure(deleteError, "Permanent delete failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDownload(fileId: string, filename: string) {
    try {
      setIsBusy(true);
      const blob = await api.downloadFile(fileId);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setError(null);
    } catch (downloadError) {
      const message = handleApiFailure(downloadError, "Download failed");
      if (message) {
        setError(message);
      }
    } finally {
      setIsBusy(false);
    }
  }

  function handleContextMenuOpenFolder(itemId: string) {
    setContextMenu(null);
    const item = currentItems.find((candidate) => candidate.item_id === itemId);
    if (item) {
      void onOpenFolder(item);
    }
  }

  function handleContextMenuDownload(itemId: string) {
    setContextMenu(null);
    const item = currentItems.find((candidate) => candidate.item_id === itemId);
    if (item) {
      void handleDownload(item.item_id, item.name);
    }
  }

  function handleContextMenuShowDetails(itemId: string) {
    const item = currentItems.find((candidate) => candidate.item_id === itemId);
    if (item) {
      showDriveItemDetails(item);
    }
  }

  function handleContextMenuRename(itemId: string) {
    const item = currentItems.find((candidate) => candidate.item_id === itemId);
    if (item) {
      setContextMenu(null);
      showDriveItemDetails(item);
      handleStartRename(item);
    }
  }

  function handleContextMenuMove(itemId: string) {
    const item = currentItems.find((candidate) => candidate.item_id === itemId);
    if (item) {
      setContextMenu(null);
      showDriveItemDetails(item);
      handleStartMove(item);
    }
  }

  function handleContextMenuTrash(itemId: string) {
    const item = currentItems.find((candidate) => candidate.item_id === itemId);
    if (item) {
      void handleTrashItem(item);
    }
  }

  return {
    handleCreateFolder,
    handleRenameItem,
    handleMoveItem,
    handleTrashItem,
    handleRestoreItem,
    handlePermanentDeleteItem,
    handleDownload,
    handleContextMenuOpenFolder,
    handleContextMenuDownload,
    handleContextMenuShowDetails,
    handleContextMenuRename,
    handleContextMenuMove,
    handleContextMenuTrash,
  };
}
