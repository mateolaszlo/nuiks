import type { DriveItem } from "../api/types";

export function ItemKindBadge({ kind }: { kind: DriveItem["kind"] }) {
  return <span className={`item-kind-badge item-kind-${kind}`}>{kind}</span>;
}
