import type { DragEvent, FormEvent, MouseEvent, RefObject } from "react";

import type {
  ContextMenuState,
  DashboardView,
  DropTargetKey,
  DrivePanelMode,
  FolderStatsLoadState,
  LocalActionError,
  MoveDestination,
  UploadQueueItem,
  UserStorageUsageLoadState,
} from "../../app/appTypes";
import type {
  ActivityRecord,
  BreadcrumbEntry,
  DriveItem,
  FolderStats,
  UserStorageUsage,
} from "../../api/types";
import type { AuthProfile } from "../../auth/keycloak";

export type UploadInteractionTools = {
  pendingUploadFiles: File[];
  tagInput: string;
  parseTagInput: (value: string) => string[];
  enqueueUploadFiles: (
    files: File[],
    parentFolderId: string | null,
    destinationLabel: string,
    tags: string[],
  ) => boolean;
  resetPendingUploads: () => void;
  setUploadFormError: (value: string | null) => void;
};

export type DriveWorkspaceLayoutProps = {
  sidebarCollapsed: boolean;
  currentView: DashboardView;
  currentFolderLabel: string;
  driveCountLabel: string;
  isBusy: boolean;
  error: string | null;
  profile: AuthProfile;
  profileMenuOpen: boolean;
  profileMenuButtonRef: RefObject<HTMLButtonElement | null>;
  profileMenuRef: RefObject<HTMLDivElement | null>;
  onSidebarCollapsedChange: (value: boolean) => void;
  onProfileMenuToggle: () => void;
  onLogout: () => void;
  onOpenDrive: () => Promise<void>;
  onOpenTrash: () => Promise<void>;
};

export type DriveWorkspaceSearchProps = {
  searchQuery: string;
  searchFormError: string | null;
  searchModeActive: boolean;
  searchResults: DriveItem[];
  onSearchQueryChange: (value: string) => void;
  onSearch: (event: FormEvent<HTMLFormElement>) => void;
  onCloseSearch: () => void;
};

export type DriveWorkspaceUploadProps = {
  pendingUploadFiles: File[];
  tagInput: string;
  uploadQueue: UploadQueueItem[];
  uploadFormError: string | null;
  activeUploadCount: number;
  uploadInputRef: RefObject<HTMLInputElement | null>;
  onPendingUploadFilesChange: (files: File[]) => void;
  onTagInputChange: (value: string) => void;
  onUploadSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onRetryUpload: (queueId: string) => void;
  onDismissUpload: (queueId: string) => void;
};

export type DriveWorkspaceUsageProps = {
  userStorageUsage: UserStorageUsage | null;
  userStorageUsageState: UserStorageUsageLoadState;
  userStorageUsageError: string | null;
  userStorageUsagePercent: number;
  userStorageUsageRemainingBytes: number | null;
};

export type DriveWorkspaceDriveProps = {
  activeDropTarget: DropTargetKey | null;
  draggedItem: DriveItem | null;
  drivePanelMode: DrivePanelMode;
  currentFolderId: string | null;
  canGoUp: boolean;
  showCreateFolderForm: boolean;
  newFolderName: string;
  localActionError: LocalActionError;
  breadcrumbs: BreadcrumbEntry[];
  currentItems: DriveItem[];
  trashItems: DriveItem[];
  selectedDriveItem: DriveItem | null;
  selectedFolderStats: FolderStats | null;
  selectedFolderStatsState: FolderStatsLoadState;
  selectedFolderStatsError: string | null;
  activities: ActivityRecord[];
  contextMenu: ContextMenuState | null;
  pendingPermanentDeleteItem: DriveItem | null;
  renameItem: DriveItem | null;
  renameName: string;
  moveItem: DriveItem | null;
  moveTargetFolderId: string;
  moveDestinations: MoveDestination[];
  onSecondaryAction: () => void;
  onOpenFolder: (item: DriveItem) => Promise<void>;
  onDownload: (itemId: string, name: string) => Promise<void>;
  onGoUp: () => Promise<void>;
  onRefreshFolder: (folderId: string | null) => Promise<void>;
  onRefreshTrash: () => Promise<void>;
  onShowCreateFolderFormChange: (value: boolean) => void;
  onNewFolderNameChange: (value: string) => void;
  onClearCreateFolder: () => void;
  onCreateFolderSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onDriveSurfaceDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDriveSurfaceDragLeave: (event: DragEvent<HTMLDivElement>) => void;
  onDriveSurfaceDrop: (event: DragEvent<HTMLDivElement>) => void;
  onBreadcrumbClick: (entry: BreadcrumbEntry) => Promise<void>;
  canDropIntoParent: (draggedItem: DriveItem | null, targetFolderId: string | null) => boolean;
  onExternalUploadDrop: (
    event: DragEvent<HTMLElement>,
    parentFolderId: string | null,
    destinationLabel: string,
  ) => boolean;
  onDragStart: (item: DriveItem) => void;
  onDragEnd: () => void;
  onDropTargetOver: (event: DragEvent<HTMLElement>, target: DropTargetKey, allowed: boolean) => void;
  onDropTargetLeave: (target: DropTargetKey) => void;
  canDropIntoTrash: (draggedItem: DriveItem | null) => boolean;
  onTrashDraggedItem: () => Promise<void>;
  onRowContextMenu: (event: MouseEvent<HTMLDivElement>, item: DriveItem) => void;
  onDriveRowClick: (event: MouseEvent<HTMLDivElement>, item: DriveItem) => void;
  onDriveRowDoubleClick: (event: MouseEvent<HTMLDivElement>, item: DriveItem) => void;
  canDropIntoFolder: (draggedItem: DriveItem | null, targetFolderId: string) => boolean;
  onMoveDraggedItemTo: (targetFolderId: string | null) => Promise<void>;
  onRenameNameChange: (value: string) => void;
  onMoveTargetFolderIdChange: (value: string) => void;
  onRenameItemSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancelRename: () => void;
  onMoveItemSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancelMove: () => void;
  onContextMenuTriggerClick: (event: MouseEvent<HTMLButtonElement>, item: DriveItem) => void;
  onContextMenuOpenFolder: (itemId: string) => void;
  onContextMenuDownload: (itemId: string) => void;
  onContextMenuShowDetails: (itemId: string) => void;
  onContextMenuRename: (itemId: string) => void;
  onContextMenuMove: (itemId: string) => void;
  onContextMenuTrash: (itemId: string) => void;
  onCloseContextMenu: () => void;
  onCloseDetailsPanel: () => void;
  onRestoreItem: (item: DriveItem) => Promise<void>;
  onPromptPermanentDelete: (item: DriveItem) => void;
  onCancelPermanentDelete: () => void;
  onConfirmPermanentDelete: (item: DriveItem) => Promise<void>;
};
