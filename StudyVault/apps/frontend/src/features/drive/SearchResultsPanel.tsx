import { formatBytes } from "../../app/appUtils";
import type { DriveItem } from "../../api/types";
import { ItemKindBadge } from "../../components/ItemKindBadge";

export function SearchResultsPanel(props: {
  searchModeActive: boolean;
  searchResults: DriveItem[];
  isBusy: boolean;
  onCloseSearch: () => void;
  onOpenFolder: (item: DriveItem) => Promise<void>;
  onDownload: (itemId: string, filename: string) => Promise<void>;
}) {
  const { searchModeActive, searchResults, isBusy, onCloseSearch, onOpenFolder, onDownload } = props;
  if (!searchModeActive) {
    return null;
  }

  return (
    <section className="surface content-surface">
      <div className="section-header">
        <div>
          <p className="eyebrow">Search</p>
          <h2>Search Results</h2>
        </div>
        <div className="section-header-actions">
          <span className="section-meta">
            {searchResults.length} match{searchResults.length === 1 ? "" : "es"}
          </span>
          <button className="secondary-button" type="button" onClick={onCloseSearch}>
            Close Search
          </button>
        </div>
      </div>
      <div className="table-list">
        {searchResults.length === 0 ? (
          <div className="empty-state">
            <strong>No matching files or folders yet.</strong>
            <p>Try a broader name or tag.</p>
          </div>
        ) : null}
        {searchResults.map((item) => (
          <div className="table-row table-row-search" key={item.item_id}>
            <div className="table-main">
              <div className="table-title-row">
                <ItemKindBadge kind={item.kind} />
                <strong title={item.name}>{item.name}</strong>
              </div>
              {item.kind === "folder" ? (
                <p className="muted">Folder available in My Drive.</p>
              ) : (
                <p className="muted">
                  {item.mime_type || "Unknown type"} • {formatBytes(item.size)} • {item.tags.join(", ") || "No tags"}
                </p>
              )}
            </div>
            <div className="table-actions">
              {item.kind === "folder" ? (
                <button className="secondary-button" type="button" onClick={() => void onOpenFolder(item)} disabled={isBusy}>
                  Open
                </button>
              ) : (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => void onDownload(item.item_id, item.name)}
                  disabled={isBusy}
                >
                  Download
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
