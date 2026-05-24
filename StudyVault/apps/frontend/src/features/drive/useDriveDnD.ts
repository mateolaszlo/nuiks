import { useEffect, useRef, useState } from "react";

import type { ApiClient } from "../../api/client";
import type { DriveItem } from "../../api/types";
import type { DropTargetKey } from "../../app/appTypes";
import type { UploadInteractionTools } from "./driveTypes";

type UseDriveDnDOptions = {
  api: ApiClient;
  authenticated: boolean;
  adminUser: boolean;
  isBusy: boolean;
  currentFolderId: string | null;
  currentFolderLabel: string;
  setIsBusy: (value: boolean) => void;
  setError: (value: string | null) => void;
  handleApiFailure: (error: unknown, fallback: string) => string | null;
  loadFolder: (folderId: string | null) => Promise<void>;
  onRowSelect: (item: DriveItem) => void;
  onFolderOpen: (item: DriveItem) => void;
  onClearEditing: () => void;
};

export function useDriveDnD(options: UseDriveDnDOptions) {
  const {
    api,
    authenticated,
    adminUser,
    isBusy,
    currentFolderId,
    currentFolderLabel,
    setIsBusy,
    setError,
    handleApiFailure,
    loadFolder,
    onRowSelect,
    onFolderOpen,
    onClearEditing,
  } = options;

  const [draggedItem, setDraggedItem] = useState<DriveItem | null>(null);
  const [activeDropTarget, setActiveDropTarget] = useState<DropTargetKey | null>(null);
  const suppressFolderOpenUntilRef = useRef(0);
  const draggedItemRef = useRef<DriveItem | null>(null);
  const dragOperationInProgressRef = useRef(false);

  useEffect(() => {
    if (!authenticated || adminUser) {
      return;
    }

    function handleWindowFileDrag(event: DragEvent) {
      if (draggedItem !== null) {
        return;
      }
      const dataTransfer = event.dataTransfer;
      const types = Array.from(dataTransfer?.types ?? []);
      const hasFileDrag = types.includes("Files") || (dataTransfer?.files.length ?? 0) > 0;
      if (!hasFileDrag) {
        return;
      }
      event.preventDefault();
      if (event.type === "dragover" && dataTransfer) {
        dataTransfer.dropEffect = "copy";
      }
    }

    window.addEventListener("dragover", handleWindowFileDrag);
    window.addEventListener("drop", handleWindowFileDrag);
    return () => {
      window.removeEventListener("dragover", handleWindowFileDrag);
      window.removeEventListener("drop", handleWindowFileDrag);
    };
  }, [adminUser, authenticated, draggedItem]);

  function clearDragState() {
    draggedItemRef.current = null;
    dragOperationInProgressRef.current = false;
    setDraggedItem(null);
    setActiveDropTarget(null);
  }

  function isSameParentTarget(item: DriveItem, targetFolderId: string | null): boolean {
    return (item.parent_folder_id ?? null) === targetFolderId;
  }

  function canDropIntoFolder(item: DriveItem | null, targetFolderId: string): boolean {
    const activeItem = item ?? draggedItemRef.current;
    if (!activeItem) {
      return false;
    }
    if (activeItem.kind === "folder" && activeItem.item_id === targetFolderId) {
      return false;
    }
    return !isSameParentTarget(activeItem, targetFolderId);
  }

  function canDropIntoParent(item: DriveItem | null, targetFolderId: string | null): boolean {
    const activeItem = item ?? draggedItemRef.current;
    if (!activeItem) {
      return false;
    }
    return !isSameParentTarget(activeItem, targetFolderId);
  }

  function canDropIntoTrash(item: DriveItem | null): boolean {
    return (item ?? draggedItemRef.current) !== null;
  }

  function hasExternalFiles(event: React.DragEvent<HTMLElement>): boolean {
    if (draggedItemRef.current) {
      return false;
    }
    const types = Array.from(event.dataTransfer.types ?? []);
    return types.includes("Files") && event.dataTransfer.files.length > 0;
  }

  function getDroppedFiles(event: React.DragEvent<HTMLElement>): File[] {
    return Array.from(event.dataTransfer.files ?? []);
  }

  function handleDragStart(item: DriveItem) {
    suppressFolderOpenUntilRef.current = Date.now() + 250;
    draggedItemRef.current = item;
    dragOperationInProgressRef.current = false;
    setDraggedItem(item);
    setActiveDropTarget(null);
    onClearEditing();
    setError(null);
  }

  function handleDragEnd() {
    suppressFolderOpenUntilRef.current = Date.now() + 250;
    if (dragOperationInProgressRef.current) {
      setDraggedItem(null);
      setActiveDropTarget(null);
      return;
    }
    clearDragState();
  }

  function shouldIgnoreRowClick(event: React.MouseEvent<HTMLElement>): boolean {
    const target = event.target as HTMLElement | null;
    return Boolean(target?.closest("button, input, select, option, textarea, form, label, a"));
  }

  function handleDriveRowClick(event: React.MouseEvent<HTMLElement>, item: DriveItem) {
    if (shouldIgnoreRowClick(event)) {
      return;
    }
    onRowSelect(item);
  }

  function handleDriveRowDoubleClick(event: React.MouseEvent<HTMLElement>, item: DriveItem) {
    if (item.kind !== "folder" || shouldIgnoreRowClick(event)) {
      return;
    }
    if (Date.now() < suppressFolderOpenUntilRef.current) {
      return;
    }
    onFolderOpen(item);
  }

  function handleDropTargetOver(event: React.DragEvent<HTMLElement>, targetKey: DropTargetKey, canDrop: boolean) {
    if (!canDrop || isBusy) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (activeDropTarget !== targetKey) {
      setActiveDropTarget(targetKey);
    }
  }

  function handleDropTargetLeave(targetKey: DropTargetKey) {
    if (activeDropTarget === targetKey) {
      setActiveDropTarget(null);
    }
  }

  function handleDriveSurfaceDragOver(event: React.DragEvent<HTMLElement>) {
    if (isBusy || !hasExternalFiles(event)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (activeDropTarget !== "drive-surface") {
      setActiveDropTarget("drive-surface");
    }
  }

  function handleDriveSurfaceDragLeave(event: React.DragEvent<HTMLElement>) {
    if (activeDropTarget !== "drive-surface") {
      return;
    }
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) {
      return;
    }
    setActiveDropTarget(null);
  }

  function handleDriveSurfaceDrop(event: React.DragEvent<HTMLElement>, uploadTools: UploadInteractionTools) {
    if (!hasExternalFiles(event)) {
      return;
    }
    event.preventDefault();
    const droppedFiles = getDroppedFiles(event);
    setActiveDropTarget(null);
    if (droppedFiles.length === 0) {
      return;
    }
    uploadTools.enqueueUploadFiles(
      droppedFiles,
      currentFolderId,
      currentFolderLabel,
      uploadTools.parseTagInput(uploadTools.tagInput),
    );
  }

  function handleExternalUploadDrop(
    event: React.DragEvent<HTMLElement>,
    targetFolderId: string | null,
    destinationLabel: string,
    uploadTools: UploadInteractionTools,
  ) {
    if (!hasExternalFiles(event)) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    const droppedFiles = getDroppedFiles(event);
    setActiveDropTarget(null);
    if (droppedFiles.length === 0) {
      return true;
    }
    uploadTools.enqueueUploadFiles(
      droppedFiles,
      targetFolderId,
      destinationLabel,
      uploadTools.parseTagInput(uploadTools.tagInput),
    );
    return true;
  }

  async function moveDraggedItemTo(targetFolderId: string | null) {
    const activeItem = draggedItemRef.current ?? draggedItem;
    if (!activeItem || isSameParentTarget(activeItem, targetFolderId)) {
      clearDragState();
      return;
    }

    try {
      dragOperationInProgressRef.current = true;
      setIsBusy(true);
      if (activeItem.kind === "folder") {
        await api.moveFolder(activeItem.item_id, targetFolderId);
      } else {
        await api.moveFile(activeItem.item_id, targetFolderId);
      }
      await loadFolder(currentFolderId);
      setError(null);
    } catch (moveError) {
      const message = handleApiFailure(moveError, "Move failed");
      if (message) {
        setError(message);
      }
    } finally {
      clearDragState();
      setIsBusy(false);
    }
  }

  async function trashDraggedItem() {
    const activeItem = draggedItemRef.current ?? draggedItem;
    if (!activeItem) {
      clearDragState();
      return;
    }

    try {
      dragOperationInProgressRef.current = true;
      setIsBusy(true);
      if (activeItem.kind === "folder") {
        await api.trashFolder(activeItem.item_id);
      } else {
        await api.trashFile(activeItem.item_id);
      }
      await loadFolder(currentFolderId);
      setError(null);
    } catch (trashError) {
      const message = handleApiFailure(trashError, "Move to trash failed");
      if (message) {
        setError(message);
      }
    } finally {
      clearDragState();
      setIsBusy(false);
    }
  }

  return {
    draggedItem,
    activeDropTarget,
    clearDragState,
    canDropIntoFolder,
    canDropIntoParent,
    canDropIntoTrash,
    handleDragStart,
    handleDragEnd,
    handleDriveRowClick,
    handleDriveRowDoubleClick,
    handleDropTargetOver,
    handleDropTargetLeave,
    handleDriveSurfaceDragOver,
    handleDriveSurfaceDragLeave,
    handleDriveSurfaceDrop,
    handleExternalUploadDrop,
    moveDraggedItemTo,
    trashDraggedItem,
  };
}
