import type { ApiError } from "../api/client";
import { isApiError } from "../api/client";
import type { BreadcrumbEntry, DriveItem } from "../api/types";
import { SAFE_ADMIN_ERROR_CONTEXT_KEYS, type AdminDataSection } from "./appTypes";

export function formatDate(value: string | null): string {
  if (!value) {
    return "Unknown";
  }
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatBytes(value: number | null | undefined): string {
  if (!value) {
    return "0 B";
  }
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  if (value < 1024 * 1024 * 1024) {
    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function formatFolderContents(fileCount: number, folderCount: number): string {
  return `${fileCount} file${fileCount === 1 ? "" : "s"}, ${folderCount} folder${folderCount === 1 ? "" : "s"}`;
}

export function readNumericContextValue(
  context: Record<string, string | number | boolean | null>,
  key: string,
): number | null {
  const value = context[key];
  return typeof value === "number" ? value : null;
}

export function buildUploadSizeLimitMessage(files: File[]): string {
  const limitLabel = formatBytes(99 * 1024 * 1024);
  if (files.length === 1) {
    return `${files[0].name} exceeds the current upload limit of ${limitLabel}.`;
  }
  return `${files.length} files exceed the current upload limit of ${limitLabel}.`;
}

export function getHealthDetailPreview(detail: string, maxLength = 96): string {
  if (detail.length <= maxLength) {
    return detail;
  }
  return `${detail.slice(0, maxLength).trimEnd()}…`;
}

export function buildAdminFailureSummary(failedSections: AdminDataSection[]): string | null {
  if (failedSections.length === 0) {
    return null;
  }
  const labels = failedSections.map((section) => {
    switch (section) {
      case "users":
        return "Users";
      case "audit":
        return "Audit";
      case "health":
        return "Health";
      case "errors":
        return "Errors";
    }
  });
  return `Some admin data could not be refreshed: ${labels.join(", ")}. Displayed data may be incomplete.`;
}

export function getSafeAdminContextText(error: ApiError): string | null {
  const safeEntries = SAFE_ADMIN_ERROR_CONTEXT_KEYS.flatMap((key) => {
    const value = error.context[key];
    return value === undefined || value === null ? [] : [[key, String(value)] as const];
  });
  if (safeEntries.length === 0) {
    return null;
  }
  return safeEntries
    .map(([key, value]) => {
      switch (key) {
        case "service":
          return `Service ${value}`;
        case "target_username":
          return `User ${value}`;
        case "target_user_id":
          return `User id ${value}`;
        case "requested_limit":
          return `Requested limit ${value}`;
        case "max_limit":
          return `Max limit ${value}`;
        case "operation":
          return `Operation ${value}`;
      }
    })
    .join(" • ");
}

export function getAdminErrorMessage(error: unknown, fallback: string): string {
  if (isApiError(error)) {
    const contextText = getSafeAdminContextText(error);
    switch (error.code) {
      case "service_unavailable":
      case "storage_unavailable":
        return contextText
          ? `${error.message}. ${contextText}. Try again in a moment.`
          : `${error.message}. Try again in a moment.`;
      case "admin_access_required":
        return "You no longer have permission to perform this admin action.";
      default:
        return contextText ? `${error.message}. ${contextText}.` : error.message;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

export function getBootstrapErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  if (typeof error === "string" && error.trim()) {
    return error;
  }
  if (typeof error === "object" && error !== null) {
    const candidate = error as { message?: unknown; error?: unknown; detail?: unknown };
    if (typeof candidate.message === "string" && candidate.message.trim()) {
      return candidate.message;
    }
    if (typeof candidate.error === "string" && candidate.error.trim()) {
      return candidate.error;
    }
    if (typeof candidate.detail === "string" && candidate.detail.trim()) {
      return candidate.detail;
    }
  }
  return "Authentication setup failed. Retry in a moment.";
}

export function buildDriveItemPath(breadcrumbs: BreadcrumbEntry[], item: DriveItem): string {
  return [...breadcrumbs.map((entry) => entry.name), item.name].join(" / ");
}

export function getSearchErrorMessage(error: unknown): string {
  if (isApiError(error)) {
    if (error.code === "search_query_too_long") {
      return error.message;
    }
    if (error.category === "unavailable") {
      return "Search is temporarily unavailable. Try again in a moment.";
    }
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Search failed";
}

export function getUploadErrorMessage(error: unknown): string {
  if (isApiError(error)) {
    if (error.code === "upload_empty_file") {
      return "This file is empty. Choose a file with content before uploading.";
    }
    if (error.code === "upload_size_exceeded") {
      return "This file is too large for the current upload limit.";
    }
    if (error.code === "quota_exceeded") {
      const incomingBytes = readNumericContextValue(error.context, "incoming_file_bytes");
      const remainingBytes = readNumericContextValue(error.context, "remaining_bytes");
      if (incomingBytes !== null && remainingBytes !== null) {
        return `Not enough storage space. ${formatBytes(incomingBytes)} would exceed your remaining ${formatBytes(remainingBytes)}.`;
      }
      return "Not enough storage space for this upload.";
    }
    if (error.code === "storage_unavailable") {
      return "File storage is temporarily unavailable. Retry the upload in a moment.";
    }
    if (error.code === "downstream_sync_failed") {
      return "The file was stored, but metadata sync failed. Retry to restore a consistent view.";
    }
    if (error.code === "upload_network_error") {
      return "Upload could not reach the server. Check your connection and try again.";
    }
    if (error.code === "rate_limited") {
      return "Too many upload attempts were sent in a short time. Wait a moment and try again.";
    }
    if (error.code === "unauthorized") {
      return "Your session expired. Sign in again and retry the upload.";
    }
    if (error.code === "forbidden") {
      return "You do not have permission to upload to this location.";
    }
    if (error.code === "not_found") {
      return "The upload destination could not be found. Refresh the workspace and try again.";
    }
    if (error.code === "conflict") {
      return "An item with the same name already exists in the destination.";
    }
    if (error.code === "invalid_request") {
      return "The upload request was invalid. Check the file and try again.";
    }
    if (error.code === "service_unavailable") {
      return "Upload service is temporarily unavailable. Try again in a moment.";
    }
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Upload failed";
}

export function getAuthRecoveryMessage(error: unknown): string {
  if (isApiError(error)) {
    if (error.code === "missing_bearer_token" || error.code === "invalid_token" || error.code === "unknown_signing_key") {
      return "Your session expired or became invalid. Sign in again.";
    }
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Your session expired. Sign in again.";
}
