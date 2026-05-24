import type { ApiError } from "../api/client";
import type { BreadcrumbEntry, DriveItem, FolderStats, UserStorageUsage } from "../api/types";
import type { AuthProfile } from "../auth/keycloak";

export type LoadState = "loading" | "ready" | "error";
export type DashboardView = "drive" | "trash";
export type MoveDestination = { value: string; label: string };
export type DropTargetKey = "drive-surface" | "trash" | `folder:${string}` | `breadcrumb:${string}` | "breadcrumb:root";
export type ContextMenuState = { item: DriveItem; x: number; y: number };
export type AdminSection = "users" | "audit" | "errors";
export type AdminDataSection = AdminSection | "health";
export type DrivePanelMode = "hidden" | "details" | "activity";
export type FolderStatsLoadState = "idle" | "loading" | "ready" | "error";
export type UserStorageUsageLoadState = "idle" | "loading" | "ready" | "error";
export type UploadStatus = "queued" | "uploading" | "processing" | "done" | "failed";
export type LocalActionError =
  | { scope: "create-folder"; message: string }
  | { scope: "rename"; itemId: string; message: string }
  | { scope: "move"; itemId: string; message: string }
  | null;
export type UploadQueueItem = {
  queue_id: string;
  file: File;
  parent_folder_id: string | null;
  destination_label: string;
  tags: string[];
  status: UploadStatus;
  progress: number;
  persisted_file_id?: string;
  error_message?: string;
};

export type SearchResultsPanelProps = {
  searchModeActive: boolean;
  searchResults: DriveItem[];
  isBusy: boolean;
  onCloseSearch: () => void;
  onOpenFolder: (item: DriveItem) => Promise<void>;
  onDownload: (itemId: string, filename: string) => Promise<void>;
};

export type UploadQueuePanelProps = {
  currentView: DashboardView;
  uploadQueue: UploadQueueItem[];
  uploadFormError: string | null;
  activeUploadCount: number;
  onRetryUpload: (queueId: string) => void;
  onDismissUpload: (queueId: string) => void;
};

export type DriveDetailsPanelProps = {
  drivePanelMode: DrivePanelMode;
  activities: { activity_id: string; action: string; filename: string | null; created_at: string }[];
  selectedDriveItem: DriveItem | null;
  breadcrumbs: BreadcrumbEntry[];
  selectedFolderStats: FolderStats | null;
  selectedFolderStatsState: FolderStatsLoadState;
  selectedFolderStatsError: string | null;
  onClose: () => void;
};

export type PermanentDeleteModalProps = {
  pendingPermanentDeleteItem: DriveItem | null;
  isBusy: boolean;
  onCancel: () => void;
  onConfirm: (item: DriveItem) => Promise<void>;
};

export type UserStorageUsagePanelProps = {
  userStorageUsage: UserStorageUsage | null;
  userStorageUsageState: UserStorageUsageLoadState;
  userStorageUsageError: string | null;
  userStorageUsagePercent: number;
  userStorageUsageRemainingBytes: number | null;
};

export const ROOT_BREADCRUMB: BreadcrumbEntry = { folder_id: null, name: "My Drive" };
export const MAX_ACTIVE_UPLOADS = 2;
export const DONE_UPLOAD_DISMISS_DELAY_MS = 1500;
export const MAX_CLIENT_UPLOAD_BYTES = 99 * 1024 * 1024;
export const UPLOAD_WARNING_DISMISS_DELAY_MS = 5000;
export const SAFE_ADMIN_ERROR_CONTEXT_KEYS = [
  "service",
  "target_user_id",
  "target_username",
  "requested_limit",
  "max_limit",
  "operation",
] as const;

export const ANONYMOUS_PROFILE: AuthProfile = {
  displayName: "Anonymous",
  email: null,
  username: null,
  avatarLabel: "A",
  manageAccountUrl: `${window.location.origin}/realms/studyvault/account/`,
};

export type SafeAdminContextKey = (typeof SAFE_ADMIN_ERROR_CONTEXT_KEYS)[number];
export type AdminApiError = ApiError;
