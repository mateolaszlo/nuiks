import type { FormEvent, RefObject } from "react";

import type { AuthProfile } from "../auth/keycloak";

export function AppTopBar(props: {
  profile: AuthProfile;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onSearch: (event: FormEvent<HTMLFormElement>) => void;
  onLogout: () => void;
  isBusy: boolean;
  title: string;
  secondaryActionLabel?: string;
  secondaryActionActive?: boolean;
  onSecondaryAction?: () => void;
  profileMenuOpen: boolean;
  onProfileMenuToggle: () => void;
  profileMenuButtonRef: RefObject<HTMLButtonElement | null>;
  profileMenuRef: RefObject<HTMLDivElement | null>;
}) {
  const {
    profile,
    searchQuery,
    onSearchQueryChange,
    onSearch,
    onLogout,
    isBusy,
    title,
    secondaryActionLabel,
    secondaryActionActive = false,
    onSecondaryAction,
    profileMenuOpen,
    onProfileMenuToggle,
    profileMenuButtonRef,
    profileMenuRef,
  } = props;

  return (
    <header className="topbar">
      <div className="topbar-title">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <span className="brand-mark-blue" />
            <span className="brand-mark-green" />
            <span className="brand-mark-yellow" />
          </div>
          <div>
            <p className="eyebrow">StudyVault</p>
            <strong>{title}</strong>
          </div>
        </div>
      </div>
      <form className="topbar-search" onSubmit={onSearch}>
        <label className="sr-only" htmlFor="global-search">
          Search files and folders
        </label>
        <input
          id="global-search"
          type="search"
          placeholder="Search files and folders"
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
        />
        <button className="secondary-button" type="submit" disabled={isBusy}>
          Search
        </button>
      </form>
      <div className="topbar-actions">
        {secondaryActionLabel && onSecondaryAction ? (
          <button
            className={secondaryActionActive ? "secondary-button topbar-toggle-active" : "secondary-button"}
            type="button"
            onClick={onSecondaryAction}
            disabled={isBusy}
            aria-pressed={secondaryActionActive}
          >
            {secondaryActionLabel}
          </button>
        ) : null}
        <div className="profile-menu-shell">
          <button
            ref={profileMenuButtonRef as RefObject<HTMLButtonElement>}
            className="profile-chip profile-chip-button"
            type="button"
            aria-haspopup="menu"
            aria-expanded={profileMenuOpen}
            aria-label={`Open profile menu for ${profile.displayName}`}
            onClick={onProfileMenuToggle}
          >
            <span className="profile-avatar" aria-hidden="true">
              {profile.avatarLabel}
            </span>
            <span>{profile.displayName}</span>
          </button>
          {profileMenuOpen ? (
            <div ref={profileMenuRef as RefObject<HTMLDivElement>} className="profile-menu" role="menu" aria-label="Profile Menu">
              <div className="profile-menu-identity">
                <strong>{profile.displayName}</strong>
                <span>{profile.email ?? "No email"}</span>
              </div>
              <div className="profile-menu-actions">
                <a href={profile.manageAccountUrl} role="menuitem" className="profile-menu-link">
                  Manage Account
                </a>
                <button className="profile-menu-button" type="button" role="menuitem" onClick={onLogout}>
                  Logout
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
