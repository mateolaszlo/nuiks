import { startTransition, useEffect, useMemo, useRef, useState } from "react";

import { isAuthApiError, type ApiClient } from "../../api/client";
import type { DashboardView, UploadQueueItem } from "../../app/appTypes";
import {
  DONE_UPLOAD_DISMISS_DELAY_MS,
  MAX_ACTIVE_UPLOADS,
  MAX_CLIENT_UPLOAD_BYTES,
  UPLOAD_WARNING_DISMISS_DELAY_MS,
} from "../../app/appTypes";
import { buildUploadSizeLimitMessage, getUploadErrorMessage } from "../../app/appUtils";

type UseUploadQueueOptions = {
  api: ApiClient;
  currentFolderIdRef: React.RefObject<string | null>;
  currentViewRef: React.RefObject<DashboardView>;
  loadFolder: (folderId: string | null) => Promise<void>;
  loadUserUsage: (options?: { showLoading?: boolean }) => Promise<void>;
  refreshActivitiesBestEffort: () => Promise<void>;
  handleApiFailure: (error: unknown, fallback: string) => string | null;
  enterAuthRecovery: (error: unknown) => void;
  setError: (value: string | null) => void;
};

export function useUploadQueue(options: UseUploadQueueOptions) {
  const {
    api,
    currentFolderIdRef,
    currentViewRef,
    loadFolder,
    loadUserUsage,
    refreshActivitiesBestEffort,
    handleApiFailure,
    enterAuthRecovery,
    setError,
  } = options;

  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([]);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [uploadFormError, setUploadFormError] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const inFlightUploadIdsRef = useRef<Set<string>>(new Set());
  const uploadDismissTimeoutsRef = useRef<Map<string, number>>(new Map());
  const uploadWarningTimeoutRef = useRef<number | null>(null);

  const activeUploadCount = useMemo(
    () => uploadQueue.filter((item) => item.status === "uploading" || item.status === "processing").length,
    [uploadQueue],
  );

  function parseTagInput(value: string): string[] {
    return value
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
  }

  function clearUploadDismissTimeout(queueId: string) {
    const timeoutId = uploadDismissTimeoutsRef.current.get(queueId);
    if (timeoutId === undefined) {
      return;
    }
    window.clearTimeout(timeoutId);
    uploadDismissTimeoutsRef.current.delete(queueId);
  }

  function updateUploadQueueItem(queueId: string, updater: (item: UploadQueueItem) => UploadQueueItem) {
    setUploadQueue((current) => current.map((item) => (item.queue_id === queueId ? updater(item) : item)));
  }

  function enqueueUploadFiles(
    files: File[],
    parentFolderId: string | null,
    destinationLabel: string,
    tags: string[],
  ) {
    if (files.length === 0) {
      return false;
    }

    const acceptedFiles = files.filter((file) => file.size <= MAX_CLIENT_UPLOAD_BYTES);
    const oversizedFiles = files.filter((file) => file.size > MAX_CLIENT_UPLOAD_BYTES);

    if (acceptedFiles.length === 0) {
      setUploadFormError(buildUploadSizeLimitMessage(oversizedFiles));
      return false;
    }

    setUploadQueue((current) => [
      ...current,
      ...acceptedFiles.map((file) => ({
        queue_id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        file,
        parent_folder_id: parentFolderId,
        destination_label: destinationLabel,
        tags,
        status: "queued" as const,
        progress: 0,
      })),
    ]);
    setUploadFormError(oversizedFiles.length > 0 ? buildUploadSizeLimitMessage(oversizedFiles) : null);
    setError(null);
    return true;
  }

  async function processUploadQueueItem(item: UploadQueueItem) {
    updateUploadQueueItem(item.queue_id, (current) => ({
      ...current,
      status: "uploading",
      progress: current.progress > 0 ? current.progress : 0,
      error_message: undefined,
    }));

    try {
      const uploaded = await api.uploadFileWithProgress(item.file, item.tags, item.parent_folder_id, {
        onProgress: (percent) => {
          updateUploadQueueItem(item.queue_id, (current) => ({
            ...current,
            status: current.status === "processing" ? "processing" : "uploading",
            progress: percent,
          }));
        },
        onProcessing: () => {
          updateUploadQueueItem(item.queue_id, (current) => ({
            ...current,
            status: "processing",
            progress: 100,
          }));
        },
      });

      updateUploadQueueItem(item.queue_id, (current) => ({
        ...current,
        status: "done",
        progress: 100,
        persisted_file_id: uploaded.file_id,
        error_message: undefined,
      }));

      let refreshError: unknown = null;
      if (
        currentViewRef.current === "drive" &&
        (item.parent_folder_id ?? null) === (currentFolderIdRef.current ?? null)
      ) {
        try {
          await Promise.all([loadFolder(currentFolderIdRef.current), loadUserUsage({ showLoading: false })]);
        } catch (postUploadRefreshError) {
          refreshError = postUploadRefreshError;
        }
      } else {
        try {
          await Promise.all([refreshActivitiesBestEffort(), loadUserUsage({ showLoading: false })]);
        } catch (postUploadRefreshError) {
          refreshError = postUploadRefreshError;
        }
      }
      if (refreshError) {
        const message = handleApiFailure(refreshError, "Upload completed, but the workspace could not be refreshed.");
        if (message) {
          setError(message);
        }
      } else {
        setError(null);
      }
    } catch (uploadError) {
      if (isAuthApiError(uploadError)) {
        enterAuthRecovery(uploadError);
      }
      updateUploadQueueItem(item.queue_id, (current) => ({
        ...current,
        status: "failed",
        error_message: getUploadErrorMessage(uploadError),
      }));
    } finally {
      inFlightUploadIdsRef.current.delete(item.queue_id);
    }
  }

  function retryUpload(queueId: string) {
    clearUploadDismissTimeout(queueId);
    updateUploadQueueItem(queueId, (item) => ({
      ...item,
      status: "queued",
      progress: 0,
      error_message: undefined,
    }));
    setError(null);
  }

  function dismissUpload(queueId: string) {
    clearUploadDismissTimeout(queueId);
    setUploadQueue((current) => current.filter((item) => item.queue_id !== queueId));
  }

  useEffect(() => {
    const availableSlots = MAX_ACTIVE_UPLOADS - activeUploadCount;
    if (availableSlots <= 0) {
      return;
    }

    const queuedItems = uploadQueue
      .filter((item) => item.status === "queued" && !inFlightUploadIdsRef.current.has(item.queue_id))
      .slice(0, availableSlots);
    for (const item of queuedItems) {
      inFlightUploadIdsRef.current.add(item.queue_id);
      void processUploadQueueItem(item);
    }
  }, [activeUploadCount, uploadQueue]);

  useEffect(() => {
    const doneIds = new Set(uploadQueue.filter((item) => item.status === "done").map((item) => item.queue_id));

    for (const item of uploadQueue) {
      if (item.status === "done" && !uploadDismissTimeoutsRef.current.has(item.queue_id)) {
        const timeoutId = window.setTimeout(() => {
          uploadDismissTimeoutsRef.current.delete(item.queue_id);
          dismissUpload(item.queue_id);
        }, DONE_UPLOAD_DISMISS_DELAY_MS);
        uploadDismissTimeoutsRef.current.set(item.queue_id, timeoutId);
      }
      if (item.status !== "done") {
        clearUploadDismissTimeout(item.queue_id);
      }
    }

    for (const [queueId, timeoutId] of uploadDismissTimeoutsRef.current.entries()) {
      if (!doneIds.has(queueId)) {
        window.clearTimeout(timeoutId);
        uploadDismissTimeoutsRef.current.delete(queueId);
      }
    }
  }, [uploadQueue]);

  useEffect(() => {
    return () => {
      for (const timeoutId of uploadDismissTimeoutsRef.current.values()) {
        window.clearTimeout(timeoutId);
      }
      uploadDismissTimeoutsRef.current.clear();
      if (uploadWarningTimeoutRef.current !== null) {
        window.clearTimeout(uploadWarningTimeoutRef.current);
        uploadWarningTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!uploadFormError) {
      if (uploadWarningTimeoutRef.current !== null) {
        window.clearTimeout(uploadWarningTimeoutRef.current);
        uploadWarningTimeoutRef.current = null;
      }
      return;
    }

    if (uploadWarningTimeoutRef.current !== null) {
      window.clearTimeout(uploadWarningTimeoutRef.current);
    }
    uploadWarningTimeoutRef.current = window.setTimeout(() => {
      setUploadFormError(null);
      uploadWarningTimeoutRef.current = null;
    }, UPLOAD_WARNING_DISMISS_DELAY_MS);

    return () => {
      if (uploadWarningTimeoutRef.current !== null) {
        window.clearTimeout(uploadWarningTimeoutRef.current);
        uploadWarningTimeoutRef.current = null;
      }
    };
  }, [uploadFormError]);

  function resetPendingUploads() {
    setPendingUploadFiles([]);
    if (uploadInputRef.current) {
      uploadInputRef.current.value = "";
    }
  }

  return {
    pendingUploadFiles,
    setPendingUploadFiles,
    uploadQueue,
    uploadFormError,
    setUploadFormError,
    tagInput,
    setTagInput,
    uploadInputRef,
    activeUploadCount,
    parseTagInput,
    enqueueUploadFiles,
    retryUpload,
    dismissUpload,
    resetPendingUploads,
  };
}
