import { startTransition, useEffect, useMemo, useRef, useState } from "react";

import { type ApiClient, isAuthApiError } from "../../api/client";
import type { ActivityRecord, BreadcrumbEntry, DriveItem } from "../../api/types";
import { ROOT_BREADCRUMB, type DashboardView } from "../../app/appTypes";
import { getSearchErrorMessage } from "../../app/appUtils";

type UseDriveDataOptions = {
  api: ApiClient;
  setIsBusy: (value: boolean) => void;
  setError: (value: string | null) => void;
  handleApiFailure: (error: unknown, fallback: string) => string | null;
};

export function useDriveData(options: UseDriveDataOptions) {
  const { api, setIsBusy, setError, handleApiFailure } = options;

  const [currentView, setCurrentView] = useState<DashboardView>("drive");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([ROOT_BREADCRUMB]);
  const [currentItems, setCurrentItems] = useState<DriveItem[]>([]);
  const [trashItems, setTrashItems] = useState<DriveItem[]>([]);
  const [searchResults, setSearchResults] = useState<DriveItem[]>([]);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [searchModeActive, setSearchModeActive] = useState(false);
  const [searchFormError, setSearchFormError] = useState<string | null>(null);

  const currentFolderIdRef = useRef<string | null>(null);
  const currentViewRef = useRef<DashboardView>("drive");

  const currentFolderLabel = breadcrumbs[breadcrumbs.length - 1]?.name ?? ROOT_BREADCRUMB.name;
  const canGoUp = breadcrumbs.length > 1;
  const driveCountLabel = useMemo(
    () =>
      currentView === "drive"
        ? `${currentItems.length} item${currentItems.length === 1 ? "" : "s"}`
        : `${trashItems.length} item${trashItems.length === 1 ? "" : "s"}`,
    [currentItems.length, currentView, trashItems.length],
  );

  useEffect(() => {
    currentFolderIdRef.current = currentFolderId;
  }, [currentFolderId]);

  useEffect(() => {
    currentViewRef.current = currentView;
  }, [currentView]);

  function resetDataState() {
    startTransition(() => {
      setCurrentView("drive");
      setCurrentFolderId(null);
      setBreadcrumbs([ROOT_BREADCRUMB]);
      setCurrentItems([]);
      setTrashItems([]);
      setSearchResults([]);
      setActivities([]);
      setSearchModeActive(false);
      setSearchFormError(null);
    });
  }

  async function loadActivitiesBestEffort(): Promise<ActivityRecord[] | null> {
    try {
      return await api.listActivity();
    } catch (activityError) {
      if (isAuthApiError(activityError)) {
        throw activityError;
      }
      return null;
    }
  }

  async function refreshActivitiesBestEffort(): Promise<void> {
    const latestActivity = await loadActivitiesBestEffort();
    if (latestActivity !== null) {
      startTransition(() => {
        setActivities(latestActivity);
      });
    }
  }

  async function loadFolder(folderId: string | null) {
    const catalogPromise = api.listCatalogItems(folderId);
    const breadcrumbsPromise =
      folderId === null ? Promise.resolve({ breadcrumbs: [ROOT_BREADCRUMB] }) : api.getBreadcrumbs(folderId);
    const [catalogPayload, breadcrumbPayload, activityPayload] = await Promise.all([
      catalogPromise,
      breadcrumbsPromise,
      loadActivitiesBestEffort(),
    ]);
    startTransition(() => {
      setCurrentFolderId(folderId);
      setCurrentView("drive");
      setBreadcrumbs(breadcrumbPayload.breadcrumbs);
      setCurrentItems(catalogPayload.items);
      if (activityPayload !== null) {
        setActivities(activityPayload);
      }
      setSearchModeActive(false);
      setSearchResults([]);
      setSearchFormError(null);
    });
  }

  async function loadTrash() {
    const [trashPayload, activityPayload] = await Promise.all([api.listTrash(), loadActivitiesBestEffort()]);
    startTransition(() => {
      setCurrentView("trash");
      setTrashItems(trashPayload.items);
      if (activityPayload !== null) {
        setActivities(activityPayload);
      }
      setSearchModeActive(false);
      setSearchResults([]);
      setSearchFormError(null);
    });
  }

  function clearSearchMode() {
    setSearchResults([]);
    setSearchModeActive(false);
    setSearchFormError(null);
  }

  async function handleSearch(event: React.FormEvent<HTMLFormElement>, searchQuery: string) {
    event.preventDefault();
    if (!searchQuery.trim()) {
      clearSearchMode();
      setError(null);
      return;
    }

    try {
      setIsBusy(true);
      setSearchFormError(null);
      const payload = await api.search(searchQuery.trim(), { kind: "all" });
      startTransition(() => {
        setSearchResults(payload);
        setSearchModeActive(true);
      });
      setError(null);
    } catch (searchError) {
      if (isAuthApiError(searchError)) {
        handleApiFailure(searchError, "Authentication required");
      } else {
        setSearchFormError(getSearchErrorMessage(searchError));
      }
    } finally {
      setIsBusy(false);
    }
  }

  return {
    currentView,
    currentFolderId,
    breadcrumbs,
    currentItems,
    trashItems,
    searchResults,
    activities,
    searchModeActive,
    searchFormError,
    currentFolderLabel,
    canGoUp,
    driveCountLabel,
    currentFolderIdRef,
    currentViewRef,
    resetDataState,
    loadFolder,
    loadTrash,
    loadActivitiesBestEffort,
    refreshActivitiesBestEffort,
    clearSearchMode,
    handleSearch,
  };
}
