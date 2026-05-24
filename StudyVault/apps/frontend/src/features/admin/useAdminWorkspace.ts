import { startTransition, useEffect, useRef, useState } from "react";

import { isAuthApiError } from "../../api/client";
import type {
  AdminAuditEvent,
  AdminErrorRecord,
  AdminHealthSummary,
  AdminPasswordResetResult,
  AdminUserSummary,
} from "../../api/types";
import type { ApiClient } from "../../api/client";
import type { AdminDataSection, AdminSection } from "../../app/appTypes";
import { buildAdminFailureSummary, getAdminErrorMessage } from "../../app/appUtils";

type UseAdminWorkspaceOptions = {
  api: ApiClient;
  adminUser: boolean;
  setIsBusy: (value: boolean) => void;
  setError: (value: string | null) => void;
  onAuthRecovery: (error: unknown) => void;
};

export function useAdminWorkspace(options: UseAdminWorkspaceOptions) {
  const { api, adminUser, setIsBusy, setError, onAuthRecovery } = options;

  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [adminAudit, setAdminAudit] = useState<AdminAuditEvent[]>([]);
  const [adminErrors, setAdminErrors] = useState<AdminErrorRecord[]>([]);
  const [adminHealth, setAdminHealth] = useState<AdminHealthSummary | null>(null);
  const [adminPartialRefreshWarning, setAdminPartialRefreshWarning] = useState<string | null>(null);
  const [adminSectionErrors, setAdminSectionErrors] = useState<Partial<Record<AdminDataSection, string>>>({});
  const [passwordResetResult, setPasswordResetResult] = useState<AdminPasswordResetResult | null>(null);
  const [activeAdminSection, setActiveAdminSection] = useState<AdminSection>("users");
  const [expandedHealthDetails, setExpandedHealthDetails] = useState<Record<string, boolean>>({});

  const pendingAdminSectionRef = useRef<AdminSection | null>(null);
  const pendingAdminSectionTimeoutRef = useRef<number | null>(null);
  const adminUsersSectionRef = useRef<HTMLElement | null>(null);
  const adminAuditSectionRef = useRef<HTMLElement | null>(null);
  const adminErrorsSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!adminUser && passwordResetResult !== null) {
      setPasswordResetResult(null);
    }
  }, [adminUser, passwordResetResult]);

  useEffect(() => {
    if (!adminUser) {
      return;
    }

    const sections: Array<{ key: AdminSection; element: HTMLElement | null }> = [
      { key: "users", element: adminUsersSectionRef.current },
      { key: "audit", element: adminAuditSectionRef.current },
      { key: "errors", element: adminErrorsSectionRef.current },
    ];
    const visibleSections = sections.filter((section) => section.element !== null);
    if (visibleSections.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntry = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => right.intersectionRatio - left.intersectionRatio)[0];
        if (!visibleEntry) {
          return;
        }
        const nextSection = visibleSections.find((section) => section.element === visibleEntry.target);
        if (nextSection) {
          const pendingSection = pendingAdminSectionRef.current;
          if (pendingSection && nextSection.key !== pendingSection) {
            return;
          }
          if (pendingSection === nextSection.key) {
            pendingAdminSectionRef.current = null;
            if (pendingAdminSectionTimeoutRef.current !== null) {
              window.clearTimeout(pendingAdminSectionTimeoutRef.current);
              pendingAdminSectionTimeoutRef.current = null;
            }
          }
          setActiveAdminSection((current) => (current === nextSection.key ? current : nextSection.key));
        }
      },
      {
        root: null,
        threshold: [0.2, 0.45, 0.7],
        rootMargin: "-100px 0px -45% 0px",
      },
    );

    for (const section of visibleSections) {
      observer.observe(section.element!);
    }

    return () => {
      observer.disconnect();
      if (pendingAdminSectionTimeoutRef.current !== null) {
        window.clearTimeout(pendingAdminSectionTimeoutRef.current);
        pendingAdminSectionTimeoutRef.current = null;
      }
      pendingAdminSectionRef.current = null;
    };
  }, [adminUser]);

  async function refreshAdminPanel() {
    const results = await Promise.allSettled([
      api.listAdminUsers(),
      api.listAdminAudit(),
      api.getAdminHealth(),
      api.listAdminErrors(),
    ]);

    const firstAuthFailure = results.find(
      (result) => result.status === "rejected" && isAuthApiError(result.reason),
    );
    if (firstAuthFailure && firstAuthFailure.status === "rejected") {
      throw firstAuthFailure.reason;
    }

    const [usersPayload, auditPayload, healthPayload, errorsPayload] = results;
    const nextSectionErrors: Partial<Record<AdminDataSection, string>> = {};
    const failedSections: AdminDataSection[] = [];

    if (usersPayload.status === "rejected") {
      nextSectionErrors.users = getAdminErrorMessage(usersPayload.reason, "Users could not be refreshed.");
      failedSections.push("users");
    }
    if (auditPayload.status === "rejected") {
      nextSectionErrors.audit = getAdminErrorMessage(auditPayload.reason, "Audit events could not be refreshed.");
      failedSections.push("audit");
    }
    if (healthPayload.status === "rejected") {
      nextSectionErrors.health = getAdminErrorMessage(healthPayload.reason, "Health summary could not be refreshed.");
      failedSections.push("health");
    }
    if (errorsPayload.status === "rejected") {
      nextSectionErrors.errors = getAdminErrorMessage(errorsPayload.reason, "Error records could not be refreshed.");
      failedSections.push("errors");
    }

    startTransition(() => {
      if (usersPayload.status === "fulfilled") {
        setAdminUsers(usersPayload.value);
      }
      if (auditPayload.status === "fulfilled") {
        setAdminAudit(auditPayload.value);
      }
      if (healthPayload.status === "fulfilled") {
        setAdminHealth(healthPayload.value);
      }
      if (errorsPayload.status === "fulfilled") {
        setAdminErrors(errorsPayload.value);
      }
      setAdminSectionErrors(nextSectionErrors);
      setAdminPartialRefreshWarning(buildAdminFailureSummary(failedSections));
    });
  }

  function scrollToAdminSection(section: AdminSection) {
    const targets: Record<AdminSection, HTMLElement | null> = {
      users: adminUsersSectionRef.current,
      audit: adminAuditSectionRef.current,
      errors: adminErrorsSectionRef.current,
    };
    if (pendingAdminSectionTimeoutRef.current !== null) {
      window.clearTimeout(pendingAdminSectionTimeoutRef.current);
    }
    pendingAdminSectionRef.current = section;
    pendingAdminSectionTimeoutRef.current = window.setTimeout(() => {
      pendingAdminSectionRef.current = null;
      pendingAdminSectionTimeoutRef.current = null;
    }, 1200);
    setActiveAdminSection(section);
    targets[section]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggleHealthDetail(serviceName: string) {
    setExpandedHealthDetails((current) => ({
      ...current,
      [serviceName]: !current[serviceName],
    }));
  }

  async function handleAdminAction(action: () => Promise<unknown>) {
    try {
      setIsBusy(true);
      setPasswordResetResult(null);
      setError(null);
      await action();
      await refreshAdminPanel();
      setError(null);
      setAdminSectionErrors((current) => ({ ...current, users: undefined }));
    } catch (actionError) {
      if (isAuthApiError(actionError)) {
        onAuthRecovery(actionError);
      } else {
        setAdminSectionErrors((current) => ({
          ...current,
          users: getAdminErrorMessage(actionError, "Admin action failed."),
        }));
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handlePasswordReset(userId: string) {
    try {
      setIsBusy(true);
      setPasswordResetResult(null);
      setError(null);
      const result = await api.resetPassword(userId);
      setPasswordResetResult(result);
      await refreshAdminPanel();
      setError(null);
      setAdminSectionErrors((current) => ({ ...current, users: undefined }));
    } catch (actionError) {
      if (isAuthApiError(actionError)) {
        onAuthRecovery(actionError);
      } else {
        setAdminSectionErrors((current) => ({
          ...current,
          users: getAdminErrorMessage(actionError, "Password reset failed."),
        }));
      }
    } finally {
      setIsBusy(false);
    }
  }

  return {
    adminUsers,
    adminAudit,
    adminErrors,
    adminHealth,
    adminPartialRefreshWarning,
    adminSectionErrors,
    passwordResetResult,
    activeAdminSection,
    expandedHealthDetails,
    adminUsersSectionRef,
    adminAuditSectionRef,
    adminErrorsSectionRef,
    setPasswordResetResult,
    refreshAdminPanel,
    scrollToAdminSection,
    toggleHealthDetail,
    handleAdminAction,
    handlePasswordReset,
  };
}
