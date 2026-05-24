import { startTransition, useEffect, useMemo, useRef, useState } from "react";

import type { ApiClient } from "../../api/client";
import type { BreadcrumbEntry, DriveItem, FolderStats } from "../../api/types";
import type {
  ContextMenuState,
  DrivePanelMode,
  FolderStatsLoadState,
  LocalActionError,
  MoveDestination,
} from "../../app/appTypes";
import { useDriveItemActions } from "./useDriveItemActions";

type UseDriveSelectionOptions = {
  api: ApiClient;
  currentFolderId: string | null;
  currentItems: DriveItem[];
  breadcrumbs: BreadcrumbEntry[];
  onOpenFolder: (item: DriveItem) => Promise<void>;
  setError: (value: string | null) => void;
  setIsBusy: (value: boolean) => void;
  handleApiFailure: (error: unknown, fallback: string) => string | null;
  loadFolder: (folderId: string | null) => Promise<void>;
  loadTrash: () => Promise<void>;
  loadUserUsage: (options?: { showLoading?: boolean }) => Promise<void>;
};

export function useDriveSelection(options: UseDriveSelectionOptions) {
  const { api, currentFolderId, currentItems, breadcrumbs, onOpenFolder, setError, setIsBusy, handleApiFailure, loadFolder, loadTrash, loadUserUsage } =
    options;

  const [renameItem, setRenameItem] = useState<DriveItem | null>(null);
  const [renameName, setRenameName] = useState("");
  const [moveItem, setMoveItem] = useState<DriveItem | null>(null);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState("");
  const [showCreateFolderForm, setShowCreateFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [selectedDriveItem, setSelectedDriveItem] = useState<DriveItem | null>(null);
  const [drivePanelMode, setDrivePanelMode] = useState<DrivePanelMode>("hidden");
  const [selectedFolderStats, setSelectedFolderStats] = useState<FolderStats | null>(null);
  const [selectedFolderStatsState, setSelectedFolderStatsState] = useState<FolderStatsLoadState>("idle");
  const [selectedFolderStatsError, setSelectedFolderStatsError] = useState<string | null>(null);
  const [pendingPermanentDeleteItem, setPendingPermanentDeleteItem] = useState<DriveItem | null>(null);
  const [localActionError, setLocalActionError] = useState<LocalActionError>(null);

  const folderStatsRequestIdRef = useRef(0);

  const moveDestinations = useMemo<MoveDestination[]>(() => {
    const destinations = new Map<string, MoveDestination>();
    destinations.set("", { value: "", label: "My Drive" });
    for (const entry of breadcrumbs) {
      if (entry.folder_id !== null) {
        destinations.set(entry.folder_id, { value: entry.folder_id, label: entry.name });
      }
    }
    for (const item of currentItems) {
      if (item.kind === "folder" && item.item_id !== moveItem?.item_id) {
        destinations.set(item.item_id, { value: item.item_id, label: item.name });
      }
    }
    return Array.from(destinations.values());
  }, [breadcrumbs, currentItems, moveItem]);

  useEffect(() => {
    if (!contextMenu) {
      return;
    }

    function handlePointerDown() {
      setContextMenu(null);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setContextMenu(null);
      }
    }

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (drivePanelMode !== "details" || selectedDriveItem?.kind !== "folder") {
      folderStatsRequestIdRef.current += 1;
      setSelectedFolderStats(null);
      setSelectedFolderStatsState("idle");
      setSelectedFolderStatsError(null);
      return;
    }

    const requestId = folderStatsRequestIdRef.current + 1;
    folderStatsRequestIdRef.current = requestId;
    setSelectedFolderStats(null);
    setSelectedFolderStatsState("loading");
    setSelectedFolderStatsError(null);

    void api
      .getFolderStats(selectedDriveItem.item_id)
      .then((stats) => {
        if (folderStatsRequestIdRef.current !== requestId) {
          return;
        }
        startTransition(() => {
          setSelectedFolderStats(stats);
          setSelectedFolderStatsState("ready");
          setSelectedFolderStatsError(null);
        });
      })
      .catch((statsError) => {
        if (folderStatsRequestIdRef.current !== requestId) {
          return;
        }
        const message = handleApiFailure(statsError, "Folder stats could not be loaded.");
        if (!message) {
          return;
        }
        startTransition(() => {
          setSelectedFolderStats(null);
          setSelectedFolderStatsState("error");
          setSelectedFolderStatsError(message);
        });
      });
  }, [api, drivePanelMode, handleApiFailure, selectedDriveItem]);

  function resetSelectionState() {
    startTransition(() => {
      setRenameItem(null);
      setRenameName("");
      setMoveItem(null);
      setMoveTargetFolderId("");
      setShowCreateFolderForm(false);
      setNewFolderName("");
      setContextMenu(null);
      setSelectedDriveItem(null);
      setDrivePanelMode("hidden");
      setSelectedFolderStats(null);
      setSelectedFolderStatsState("idle");
      setSelectedFolderStatsError(null);
      setPendingPermanentDeleteItem(null);
      setLocalActionError(null);
    });
  }

  function resetTransientState() {
    setContextMenu(null);
    setSelectedDriveItem(null);
    setDrivePanelMode("hidden");
    setLocalActionError(null);
  }

  function showDriveItemDetails(item: DriveItem) {
    setSelectedDriveItem(item);
    setDrivePanelMode("details");
    setContextMenu(null);
  }

  function toggleDriveActivityPanel() {
    setDrivePanelMode((current) => (current === "activity" ? "hidden" : "activity"));
  }

  function handleContextMenuTriggerClick(event: React.MouseEvent<HTMLButtonElement>, item: DriveItem) {
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    setContextMenu({ item, x: bounds.right - 8, y: bounds.bottom + 8 });
    setError(null);
  }

  function handleRowContextMenu(event: React.MouseEvent<HTMLElement>, item: DriveItem) {
    event.preventDefault();
    setContextMenu({ item, x: event.clientX, y: event.clientY });
    setError(null);
  }

  function handleStartRename(item: DriveItem) {
    setMoveItem(null);
    setMoveTargetFolderId("");
    setRenameItem(item);
    setRenameName(item.name);
    setLocalActionError(null);
    setError(null);
  }

  function handleStartMove(item: DriveItem) {
    setRenameItem(null);
    setRenameName("");
    setMoveItem(item);
    setMoveTargetFolderId(item.parent_folder_id ?? "");
    setLocalActionError(null);
    setError(null);
  }

  function handleCancelRename() {
    setRenameItem(null);
    setRenameName("");
    setLocalActionError(null);
    setError(null);
  }

  function handleCancelMove() {
    setMoveItem(null);
    setMoveTargetFolderId("");
    setLocalActionError(null);
    setError(null);
  }

  const itemActions = useDriveItemActions({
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
  });

  function handleShowCreateFolderFormChange(value: boolean) {
    setShowCreateFolderForm(value);
    setLocalActionError(null);
    setError(null);
  }

  function clearCreateFolderForm() {
    setShowCreateFolderForm(false);
    setNewFolderName("");
    setLocalActionError(null);
    setError(null);
  }

  return {
    renameItem,
    renameName,
    setRenameName,
    moveItem,
    moveTargetFolderId,
    setMoveTargetFolderId,
    showCreateFolderForm,
    newFolderName,
    setNewFolderName,
    contextMenu,
    selectedDriveItem,
    drivePanelMode,
    selectedFolderStats,
    selectedFolderStatsState,
    selectedFolderStatsError,
    pendingPermanentDeleteItem,
    localActionError,
    moveDestinations,
    resetSelectionState,
    resetTransientState,
    showDriveItemDetails,
    toggleDriveActivityPanel,
    handleContextMenuTriggerClick,
    handleRowContextMenu,
    handleStartRename,
    handleStartMove,
    handleCancelRename,
    handleCancelMove,
    ...itemActions,
    closeContextMenu: () => setContextMenu(null),
    closeDetailsPanel: () => setDrivePanelMode("hidden"),
    handleShowCreateFolderFormChange,
    clearCreateFolderForm,
    promptPermanentDelete: setPendingPermanentDeleteItem,
    cancelPermanentDelete: () => setPendingPermanentDeleteItem(null),
  };
}
