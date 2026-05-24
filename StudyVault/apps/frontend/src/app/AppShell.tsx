import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ApiClient, isApiError, isAuthApiError, isPermissionApiError } from "../api/client";
import {
  type AuthProfile,
  getAccessToken,
  getAuthProfile,
  initializeAuth,
  isAdmin,
  isAuthenticated,
  login,
  logout,
  refreshAuthProfile,
  register,
} from "../auth/keycloak";
import { ANONYMOUS_PROFILE, type LoadState } from "./appTypes";
import { getAuthRecoveryMessage, getBootstrapErrorMessage } from "./appUtils";
import { AuthScreen } from "../features/auth/AuthScreen";
import { AdminWorkspace } from "../features/admin/AdminWorkspace";
import { useAdminWorkspace } from "../features/admin/useAdminWorkspace";
import { DriveWorkspace } from "../features/drive/DriveWorkspace";
import { useDriveWorkspace } from "../features/drive/useDriveWorkspace";
import { useUploadQueue } from "../features/uploads/useUploadQueue";

export default function AppShell() {
  const api = useMemo(() => new ApiClient(getAccessToken), []);
  const [authState, setAuthState] = useState<LoadState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [profile, setProfile] = useState<AuthProfile>(ANONYMOUS_PROFILE);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [adminUser, setAdminUser] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const profileMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const driveResetRef = useRef<(() => void) | null>(null);
  const clearUploadErrorRef = useRef<((value: string | null) => void) | null>(null);

  const enterAuthRecovery = useCallback((recoveryError: unknown) => {
    startTransition(() => {
      setAuthenticated(false);
      setProfile(ANONYMOUS_PROFILE);
      setProfileMenuOpen(false);
      setAdminUser(false);
      setSearchQuery("");
      driveResetRef.current?.();
      clearUploadErrorRef.current?.(null);
      setError(getAuthRecoveryMessage(recoveryError));
    });
  }, []);

  const handleApiFailure = useCallback((apiError: unknown, fallback: string): string | null => {
    if (isAuthApiError(apiError)) {
      enterAuthRecovery(apiError);
      return null;
    }
    if (isPermissionApiError(apiError)) {
      return apiError.message;
    }
    if (isApiError(apiError)) {
      return apiError.message;
    }
    if (apiError instanceof Error) {
      return apiError.message;
    }
    return fallback;
  }, [enterAuthRecovery]);

  const driveWorkspace = useDriveWorkspace({
    api,
    authenticated,
    adminUser,
    isBusy,
    setIsBusy,
    setError,
    handleApiFailure,
  });

  const adminWorkspace = useAdminWorkspace({
    api,
    adminUser,
    setIsBusy,
    setError,
    onAuthRecovery: enterAuthRecovery,
  });

  const uploadWorkspace = useUploadQueue({
    api,
    currentFolderIdRef: driveWorkspace.currentFolderIdRef,
    currentViewRef: driveWorkspace.currentViewRef,
    loadFolder: driveWorkspace.loadFolder,
    loadUserUsage: driveWorkspace.loadUserUsage,
    refreshActivitiesBestEffort: driveWorkspace.refreshActivitiesBestEffort,
    handleApiFailure,
    enterAuthRecovery,
    setError,
  });

  driveResetRef.current = driveWorkspace.resetDriveState;
  clearUploadErrorRef.current = uploadWorkspace.setUploadFormError;

  useEffect(() => {
    if (!profileMenuOpen) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (profileMenuRef.current?.contains(target) || profileMenuButtonRef.current?.contains(target)) {
        return;
      }
      setProfileMenuOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setProfileMenuOpen(false);
      }
    }

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileMenuOpen]);

  async function refreshProfileState() {
    const nextProfile = await refreshAuthProfile();
    const nextAuthenticated = isAuthenticated();
    const nextAdminUser = isAdmin();
    startTransition(() => {
      setProfile(nextProfile);
      setAuthenticated(nextAuthenticated);
      setAdminUser(nextAdminUser);
    });
    return { nextAuthenticated, nextAdminUser };
  }

  useEffect(() => {
    async function bootstrap() {
      try {
        const loggedIn = await initializeAuth();
        const authReady = loggedIn || isAuthenticated();
        const profileReady = getAuthProfile();
        const adminReady = isAdmin();
        setAuthenticated(authReady);
        setProfile(profileReady);
        setAdminUser(adminReady);
        setAuthState("ready");
        setError(null);
        if (authReady) {
          try {
            if (adminReady) {
              await adminWorkspace.refreshAdminPanel();
            } else {
              await Promise.all([
                driveWorkspace.loadFolder(null),
                driveWorkspace.loadUserUsage({ showLoading: true }),
              ]);
            }
          } catch (dashboardError) {
            const message = handleApiFailure(dashboardError, "Workspace bootstrap failed");
            if (message) {
              setError(message);
            }
          }
        }
      } catch (bootstrapError) {
        setAuthState("error");
        setError(getBootstrapErrorMessage(bootstrapError));
      }
    }

    void bootstrap();
  }, []);

  useEffect(() => {
    if (!authenticated) {
      return;
    }

    function handleWindowFocus() {
      void refreshProfileState().catch((refreshError) => {
        if (isAuthApiError(refreshError)) {
          enterAuthRecovery(refreshError);
        }
      });
    }

    window.addEventListener("focus", handleWindowFocus);
    return () => {
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [authenticated]);

  if (authState === "loading") {
    return (
      <main className="auth-shell">
        <section className="auth-stage">
          <div className="auth-brand-row">
            <div className="brand-mark" aria-hidden="true">
              <span className="brand-mark-blue" />
              <span className="brand-mark-green" />
              <span className="brand-mark-yellow" />
            </div>
            <div>
              <p className="eyebrow">StudyVault</p>
              <h1>Loading StudyVault…</h1>
            </div>
          </div>
          <p className="muted">Preparing your workspace.</p>
        </section>
      </main>
    );
  }

  if (authState === "error") {
    return (
      <main className="auth-shell">
        <section className="auth-stage">
          <div className="auth-brand-row">
            <div className="brand-mark" aria-hidden="true">
              <span className="brand-mark-blue" />
              <span className="brand-mark-green" />
              <span className="brand-mark-yellow" />
            </div>
            <div>
              <p className="eyebrow">StudyVault</p>
              <h1>Authentication setup failed.</h1>
            </div>
          </div>
          {error ? <p className="error-text">{error}</p> : null}
        </section>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <AuthScreen
        title="A Google Drive-style workspace for StudyVault"
        subtitle="Sign in to upload study materials, organize folders, search files and folders, and review recent activity."
        error={error}
        onLogin={() => void login()}
        onRegister={() => void register()}
      />
    );
  }

  return adminUser ? (
    <AdminWorkspace
      profile={profile}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
      onLogout={() => {
        setProfileMenuOpen(false);
        void logout();
      }}
      isBusy={isBusy}
      profileMenuOpen={profileMenuOpen}
      onProfileMenuToggle={() => setProfileMenuOpen((current) => !current)}
      profileMenuButtonRef={profileMenuButtonRef}
      profileMenuRef={profileMenuRef}
      error={error}
      adminPartialRefreshWarning={adminWorkspace.adminPartialRefreshWarning}
      activeAdminSection={adminWorkspace.activeAdminSection}
      onScrollToAdminSection={adminWorkspace.scrollToAdminSection}
      adminHealth={adminWorkspace.adminHealth}
      adminUsers={adminWorkspace.adminUsers}
      adminAudit={adminWorkspace.adminAudit}
      adminErrors={adminWorkspace.adminErrors}
      passwordResetResult={adminWorkspace.passwordResetResult}
      onDismissPasswordReset={() => adminWorkspace.setPasswordResetResult(null)}
      adminSectionErrors={adminWorkspace.adminSectionErrors}
      adminUsersSectionRef={adminWorkspace.adminUsersSectionRef}
      adminAuditSectionRef={adminWorkspace.adminAuditSectionRef}
      adminErrorsSectionRef={adminWorkspace.adminErrorsSectionRef}
      onRefreshAdminPanel={adminWorkspace.refreshAdminPanel}
      onToggleUserEnabled={(user) =>
        adminWorkspace.handleAdminAction(() =>
          user.enabled ? api.disableUser(user.user_id) : api.enableUser(user.user_id),
        )
      }
      onToggleUserAdmin={(user) =>
        adminWorkspace.handleAdminAction(() =>
          user.roles.includes("studyvault_admin") ? api.revokeAdmin(user.user_id) : api.grantAdmin(user.user_id),
        )
      }
      onHandlePasswordReset={adminWorkspace.handlePasswordReset}
      expandedHealthDetails={adminWorkspace.expandedHealthDetails}
      onToggleHealthDetail={adminWorkspace.toggleHealthDetail}
    />
  ) : (
    <DriveWorkspace
      layout={{
        sidebarCollapsed: driveWorkspace.sidebarCollapsed,
        currentView: driveWorkspace.currentView,
        currentFolderLabel: driveWorkspace.currentFolderLabel,
        driveCountLabel: driveWorkspace.driveCountLabel,
        isBusy,
        error,
        profile,
        profileMenuOpen,
        profileMenuButtonRef,
        profileMenuRef,
        onSidebarCollapsedChange: driveWorkspace.setSidebarCollapsed,
        onProfileMenuToggle: () => setProfileMenuOpen((current) => !current),
        onLogout: () => {
          setProfileMenuOpen(false);
          void logout();
        },
        onOpenDrive: driveWorkspace.handleOpenDrive,
        onOpenTrash: driveWorkspace.handleOpenTrash,
      }}
      search={{
        searchQuery,
        searchFormError: driveWorkspace.searchFormError,
        searchModeActive: driveWorkspace.searchModeActive,
        searchResults: driveWorkspace.searchResults,
        onSearchQueryChange: (value) => {
          setSearchQuery(value);
          if (driveWorkspace.searchFormError) {
            driveWorkspace.clearSearchMode();
          }
        },
        onSearch: (event) => driveWorkspace.handleSearch(event, searchQuery),
        onCloseSearch: () => {
          setSearchQuery("");
          driveWorkspace.clearSearchMode();
        },
      }}
      uploads={{
        pendingUploadFiles: uploadWorkspace.pendingUploadFiles,
        tagInput: uploadWorkspace.tagInput,
        uploadQueue: uploadWorkspace.uploadQueue,
        uploadFormError: uploadWorkspace.uploadFormError,
        activeUploadCount: uploadWorkspace.activeUploadCount,
        uploadInputRef: uploadWorkspace.uploadInputRef,
        onPendingUploadFilesChange: (files) => {
          uploadWorkspace.setPendingUploadFiles(files);
          uploadWorkspace.setUploadFormError(null);
        },
        onTagInputChange: uploadWorkspace.setTagInput,
        onUploadSubmit: (event) => driveWorkspace.handleUpload(event, uploadWorkspace),
        onRetryUpload: uploadWorkspace.retryUpload,
        onDismissUpload: uploadWorkspace.dismissUpload,
      }}
      usage={{
        userStorageUsage: driveWorkspace.userStorageUsage,
        userStorageUsageState: driveWorkspace.userStorageUsageState,
        userStorageUsageError: driveWorkspace.userStorageUsageError,
        userStorageUsagePercent: driveWorkspace.userStorageUsagePercent,
        userStorageUsageRemainingBytes: driveWorkspace.userStorageUsageRemainingBytes,
      }}
      drive={{
        activeDropTarget: driveWorkspace.activeDropTarget,
        draggedItem: driveWorkspace.draggedItem,
        drivePanelMode: driveWorkspace.drivePanelMode,
        currentFolderId: driveWorkspace.currentFolderId,
        canGoUp: driveWorkspace.canGoUp,
        showCreateFolderForm: driveWorkspace.showCreateFolderForm,
        newFolderName: driveWorkspace.newFolderName,
        localActionError: driveWorkspace.localActionError,
        breadcrumbs: driveWorkspace.breadcrumbs,
        currentItems: driveWorkspace.currentItems,
        trashItems: driveWorkspace.trashItems,
        selectedDriveItem: driveWorkspace.selectedDriveItem,
        selectedFolderStats: driveWorkspace.selectedFolderStats,
        selectedFolderStatsState: driveWorkspace.selectedFolderStatsState,
        selectedFolderStatsError: driveWorkspace.selectedFolderStatsError,
        activities: driveWorkspace.activities,
        contextMenu: driveWorkspace.contextMenu,
        pendingPermanentDeleteItem: driveWorkspace.pendingPermanentDeleteItem,
        renameItem: driveWorkspace.renameItem,
        renameName: driveWorkspace.renameName,
        moveItem: driveWorkspace.moveItem,
        moveTargetFolderId: driveWorkspace.moveTargetFolderId,
        moveDestinations: driveWorkspace.moveDestinations,
        onSecondaryAction: driveWorkspace.toggleDriveActivityPanel,
        onOpenFolder: driveWorkspace.handleOpenFolder,
        onDownload: driveWorkspace.handleDownload,
        onGoUp: driveWorkspace.handleGoUp,
        onRefreshFolder: driveWorkspace.loadFolder,
        onRefreshTrash: driveWorkspace.loadTrash,
        onShowCreateFolderFormChange: driveWorkspace.handleShowCreateFolderFormChange,
        onNewFolderNameChange: driveWorkspace.setNewFolderName,
        onClearCreateFolder: driveWorkspace.clearCreateFolderForm,
        onCreateFolderSubmit: driveWorkspace.handleCreateFolder,
        onDriveSurfaceDragOver: driveWorkspace.handleDriveSurfaceDragOver,
        onDriveSurfaceDragLeave: driveWorkspace.handleDriveSurfaceDragLeave,
        onDriveSurfaceDrop: (event) => driveWorkspace.handleDriveSurfaceDrop(event, uploadWorkspace),
        onBreadcrumbClick: driveWorkspace.handleBreadcrumbClick,
        canDropIntoParent: driveWorkspace.canDropIntoParent,
        onExternalUploadDrop: (event, targetFolderId, destinationLabel) =>
          driveWorkspace.handleExternalUploadDrop(event, targetFolderId, destinationLabel, uploadWorkspace),
        onDragStart: driveWorkspace.handleDragStart,
        onDragEnd: driveWorkspace.handleDragEnd,
        onDropTargetOver: driveWorkspace.handleDropTargetOver,
        onDropTargetLeave: driveWorkspace.handleDropTargetLeave,
        canDropIntoTrash: driveWorkspace.canDropIntoTrash,
        onTrashDraggedItem: driveWorkspace.trashDraggedItem,
        onRowContextMenu: driveWorkspace.handleRowContextMenu,
        onDriveRowClick: driveWorkspace.handleDriveRowClick,
        onDriveRowDoubleClick: driveWorkspace.handleDriveRowDoubleClick,
        canDropIntoFolder: driveWorkspace.canDropIntoFolder,
        onMoveDraggedItemTo: driveWorkspace.moveDraggedItemTo,
        onRenameNameChange: driveWorkspace.setRenameName,
        onMoveTargetFolderIdChange: driveWorkspace.setMoveTargetFolderId,
        onRenameItemSubmit: driveWorkspace.handleRenameItem,
        onCancelRename: driveWorkspace.handleCancelRename,
        onMoveItemSubmit: driveWorkspace.handleMoveItem,
        onCancelMove: driveWorkspace.handleCancelMove,
        onContextMenuTriggerClick: driveWorkspace.handleContextMenuTriggerClick,
        onContextMenuOpenFolder: driveWorkspace.handleContextMenuOpenFolder,
        onContextMenuDownload: driveWorkspace.handleContextMenuDownload,
        onContextMenuShowDetails: driveWorkspace.handleContextMenuShowDetails,
        onContextMenuRename: driveWorkspace.handleContextMenuRename,
        onContextMenuMove: driveWorkspace.handleContextMenuMove,
        onContextMenuTrash: driveWorkspace.handleContextMenuTrash,
        onCloseContextMenu: driveWorkspace.closeContextMenu,
        onCloseDetailsPanel: driveWorkspace.closeDetailsPanel,
        onRestoreItem: driveWorkspace.handleRestoreItem,
        onPromptPermanentDelete: driveWorkspace.promptPermanentDelete,
        onCancelPermanentDelete: driveWorkspace.cancelPermanentDelete,
        onConfirmPermanentDelete: driveWorkspace.handlePermanentDeleteItem,
      }}
    />
  );
}
