import type { DragEvent as ReactDragEvent } from "react";

export function NavButton(props: {
  active?: boolean;
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  onDragOver?: (event: ReactDragEvent<HTMLButtonElement>) => void;
  onDragLeave?: (event: ReactDragEvent<HTMLButtonElement>) => void;
  onDrop?: (event: ReactDragEvent<HTMLButtonElement>) => void;
  hideLabel?: boolean;
}) {
  const {
    active = false,
    icon,
    label,
    onClick,
    disabled = false,
    className = "",
    onDragOver,
    onDragLeave,
    onDrop,
    hideLabel = false,
  } = props;
  const classes = [active ? "nav-button nav-button-active" : "nav-button", className].filter(Boolean).join(" ");

  return (
    <button
      className={classes}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={hideLabel ? label : undefined}
      title={label}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <span className="nav-icon" aria-hidden="true">
        {icon}
      </span>
      {!hideLabel ? <span>{label}</span> : null}
    </button>
  );
}
