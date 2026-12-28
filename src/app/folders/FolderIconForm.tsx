/** Change icon… of a folder: its color, and an emoji in the folder's place, each automatic until chosen. */
import { useState } from "react";
import { apiErrorMessage } from "@/api/api-error";
import { IconForm } from "@/app/components/IconForm";
import { ICON_COLORS, type IconColor } from "../../../shared/project-icon";
import { folderColor, folderEmoji, folderTree, type FolderIcon, type SidebarFolder } from "../../../shared/sidebar-folders";
import { FolderGlyph } from "./FolderGlyph";
import { updateFolder, useFolderTree } from "./folders";

export function FolderIconForm({ folder, onClose }: { folder: SidebarFolder; onClose: () => void }) {
  const { tree } = useFolderTree();
  const [color, setColor] = useState<IconColor | null>(() => ICON_COLORS.find((known) => known === folder.icon?.color) ?? null);
  const [text, setText] = useState(folder.icon?.emoji ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emoji = folderEmoji(text);
  const icon: FolderIcon | null = color || emoji ? { ...(color ? { color } : {}), ...(emoji ? { emoji } : {}) } : null;
  // Without a color of its own it has that of the folder it is in.
  const shown = folderColor(folderTree({ ...tree.state, folders: tree.state.folders.map((other) => (other.id === folder.id ? { ...other, icon } : other)) }), folder.id);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await updateFolder(folder.id, { icon });
      onClose();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not save the icon. Try again."));
      setSaving(false);
    }
  };

  return (
    <IconForm
      name={folder.name}
      preview={<FolderGlyph icon={icon} color={shown} size={40} />}
      color={color}
      onColor={setColor}
      field="Emoji"
      text={text}
      onText={setText}
      wrong={text.trim() && emoji === null ? "Use one emoji." : null}
      error={error}
      saving={saving}
      onSave={() => void save()}
      onCancel={onClose}
    />
  );
}
