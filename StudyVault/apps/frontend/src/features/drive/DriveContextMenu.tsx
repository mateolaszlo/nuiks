import type { ContextMenuState } from "../../app/appTypes";

export function DriveContextMenu(props: {
  contextMenu: ContextMenuState | null;
  onOpenFolder: (itemId: string) => void;
  onDownload: (itemId: string) => void;
  onShowDetails: (itemId: string) => void;
  onRename: (itemId: string) => void;
  onMove: (itemId: string) => void;
  onTrash: (itemId: string) => void;
  onClose: () => void;
}) {
  const { contextMenu, onOpenFolder, onDownload, onShowDetails, onRename, onMove, onTrash, onClose } = props;
  if (!contextMenu) {
    return null;
  }

  const { item, x, y } = contextMenu;
  const left = Math.min(x, window.innerWidth - 220);
  const top = Math.min(y, window.innerHeight - 220);

  return (
    <div className="context-menu" style={{ left, top }} onPointerDown={(event) => event.stopPropagation()}>
      {item.kind === "folder" ? (
        <button className="context-menu-item" type="button" onClick={() => onOpenFolder(item.item_id)}>
          Open
        </button>
      ) : (
        <button className="context-menu-item" type="button" onClick={() => onDownload(item.item_id)}>
          Download
        </button>
      )}
      <button className="context-menu-item" type="button" onClick={() => onShowDetails(item.item_id)}>
        Info
      </button>
      <button className="context-menu-item" type="button" onClick={() => onRename(item.item_id)}>
        Rename
      </button>
      <button className="context-menu-item" type="button" onClick={() => onMove(item.item_id)}>
        Move to…
      </button>
      <button
        className="context-menu-item context-menu-item-danger"
        type="button"
        onClick={() => {
          onClose();
          onTrash(item.item_id);
        }}
      >
        Move to Trash
      </button>
    </div>
  );
}
