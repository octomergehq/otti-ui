/**
 * The icons of a person's projects: letters or an emoji on a colour, which name a project where its name has no room (a
 * pinned chat, a list without project rows) and set it apart from the next one where it has.
 *
 * What the owner chose (shared/project-icon.ts) is theirs. The rest comes from what the project is, so it is the same on
 * every device and nothing stores it: its repository's letters, and a colour picked by its ID. Two projects with the same
 * letters could get the same colour that way: the one made later takes the next colour that none made before it has. An
 * emoji stands alone: only a colour its owner chose is behind it.
 */
import { ICON_COLORS, isEmoji, type IconColor, type ProjectIcon } from "../../../shared/project-icon";

/** An icon as it is drawn; without a colour, an emoji alone. The same icon is the same object, so that a row that keeps
 * its icon doesn't render again. */
export type Icon = { readonly text: string; readonly color: IconColor | null };

/** What an icon is worked out from. `name` is the repository's: a project is often called after its owner and its
 * repository (`acme-api` for `acme/api`), and then the repository's letters tell it apart from the owner's others. */
export type IconProject = { id: string; slug: string; name?: string | null; createdAt?: string; icon?: { color?: string; text?: string } | null };

/** White text reaches 4.5:1 on each, in both themes, and no two are close. */
export const ICON_COLOR_LOOKS: Record<IconColor, { label: string; hex: string }> = {
  teal: { label: "Teal", hex: "#0f766e" },
  violet: { label: "Violet", hex: "#6d28d9" },
  orange: { label: "Orange", hex: "#b45309" },
  blue: { label: "Blue", hex: "#1d4ed8" },
  pink: { label: "Pink", hex: "#be185d" },
  slate: { label: "Gray", hex: "#475569" },
  green: { label: "Green", hex: "#4d7c0f" },
  purple: { label: "Purple", hex: "#a21caf" },
  sky: { label: "Light blue", hex: "#0369a1" },
  red: { label: "Red", hex: "#b91c1c" },
};
const AUTOMATIC_COLORS = ICON_COLORS.filter((color) => color !== "red");

const drawn = new Map<string, Icon>();
const keyOf = (text: string, color: IconColor | null) => `${color} ${text}`;
function iconOf(text: string, color: IconColor | null): Icon {
  const key = keyOf(text, color);
  const known = drawn.get(key) ?? { text, color };
  drawn.set(key, known);
  return known;
}

/** The first letters of a name's first two words, or the first two letters of its only one. */
export function automaticIconText(project: Pick<IconProject, "slug" | "name">): string {
  const repository = project.name?.trim();
  const name = repository && project.slug !== repository && project.slug.endsWith(`-${repository}`) ? repository : project.slug;
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = words.length > 1 ? words.slice(0, 2).map((word) => [...word][0]!) : [...(words[0] ?? "?")].slice(0, 2);
  return letters.join("").toUpperCase();
}

/** The colour an ID picks: its place among the automatic ones. */
function colorPlace(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return hash % AUTOMATIC_COLORS.length;
}

/** The icon of a project that isn't the person's own (a team's), worked out by itself. */
export const automaticIcon = (project: Pick<IconProject, "id" | "slug" | "name">): Icon => iconOf(automaticIconText(project), AUTOMATIC_COLORS[colorPlace(project.id)]!);

/** The icons of a person's projects, archived ones included, so that one keeps its icon when it comes back. */
export function projectIcons(projects: readonly IconProject[]): ReadonlyMap<string, Icon> {
  const icons = new Map<string, Icon>();
  const taken = new Set<string>();
  const byAge = [...projects].sort((left, right) => (left.createdAt ?? "").localeCompare(right.createdAt ?? "") || (left.id < right.id ? -1 : 1));
  for (const project of byAge) {
    const text = project.icon?.text || automaticIconText(project);
    // A colour a newer server knows is automatic here.
    const chosen = ICON_COLORS.find((color) => color === project.icon?.color);
    if (!chosen && isEmoji(text)) {
      icons.set(project.id, iconOf(text, null));
      continue;
    }
    const place = colorPlace(project.id);
    const inTurn = AUTOMATIC_COLORS.map((_, step) => AUTOMATIC_COLORS[(place + step) % AUTOMATIC_COLORS.length]!);
    const color = chosen ?? inTurn.find((candidate) => !taken.has(keyOf(text, candidate))) ?? inTurn[0]!;
    taken.add(keyOf(text, color));
    icons.set(project.id, iconOf(text, color));
  }
  return icons;
}

export type { IconColor, ProjectIcon };
