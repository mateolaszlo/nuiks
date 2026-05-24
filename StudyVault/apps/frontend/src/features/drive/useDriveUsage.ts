import { startTransition, useEffect, useMemo, useRef, useState } from "react";

import type { ApiClient } from "../../api/client";
import type { UserStorageUsage } from "../../api/types";
import type { UserStorageUsageLoadState } from "../../app/appTypes";

type UseDriveUsageOptions = {
  api: ApiClient;
  authenticated: boolean;
  adminUser: boolean;
  handleApiFailure: (error: unknown, fallback: string) => string | null;
};

export function useDriveUsage(options: UseDriveUsageOptions) {
  const { api, authenticated, adminUser, handleApiFailure } = options;

  const [userStorageUsage, setUserStorageUsage] = useState<UserStorageUsage | null>(null);
  const [userStorageUsageState, setUserStorageUsageState] = useState<UserStorageUsageLoadState>("idle");
  const [userStorageUsageError, setUserStorageUsageError] = useState<string | null>(null);

  const userStorageUsageRequestIdRef = useRef(0);

  const userStorageUsagePercent = useMemo(
    () =>
      userStorageUsage && userStorageUsage.max_bytes > 0
        ? Math.min(100, Math.max(0, (userStorageUsage.used_bytes / userStorageUsage.max_bytes) * 100))
        : 0,
    [userStorageUsage],
  );
  const userStorageUsageRemainingBytes = useMemo(
    () => (userStorageUsage !== null ? Math.max(0, userStorageUsage.max_bytes - userStorageUsage.used_bytes) : null),
    [userStorageUsage],
  );

  useEffect(() => {
    if (!authenticated || adminUser) {
      userStorageUsageRequestIdRef.current += 1;
      setUserStorageUsage(null);
      setUserStorageUsageState("idle");
      setUserStorageUsageError(null);
    }
  }, [adminUser, authenticated]);

  function resetUsageState() {
    userStorageUsageRequestIdRef.current += 1;
    startTransition(() => {
      setUserStorageUsage(null);
      setUserStorageUsageState("idle");
      setUserStorageUsageError(null);
    });
  }

  async function loadUserUsage(options?: { showLoading?: boolean }) {
    const requestId = userStorageUsageRequestIdRef.current + 1;
    userStorageUsageRequestIdRef.current = requestId;
    if (options?.showLoading ?? true) {
      startTransition(() => {
        setUserStorageUsageState("loading");
        setUserStorageUsageError(null);
      });
    }

    try {
      const usage = await api.getUserUsage();
      if (userStorageUsageRequestIdRef.current !== requestId) {
        return;
      }
      startTransition(() => {
        setUserStorageUsage(usage);
        setUserStorageUsageState("ready");
        setUserStorageUsageError(null);
      });
    } catch (usageError) {
      if (userStorageUsageRequestIdRef.current !== requestId) {
        return;
      }
      const message = handleApiFailure(usageError, "Storage usage could not be loaded.");
      if (!message) {
        return;
      }
      startTransition(() => {
        setUserStorageUsageState("error");
        setUserStorageUsageError(message);
      });
    }
  }

  return {
    userStorageUsage,
    userStorageUsageState,
    userStorageUsageError,
    userStorageUsagePercent,
    userStorageUsageRemainingBytes,
    resetUsageState,
    loadUserUsage,
  };
}
