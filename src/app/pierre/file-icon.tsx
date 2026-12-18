/**
 * A file's icon as Pierre's trees draw it (@pierre/trees' icons, `TREE_ICONS`), for the places that name a file beside
 * a tree: the Code panel's toolbar, Go to file and Search show each file with the icon its explorer row has.
 *
 * - Which icon a file gets is Pierre's own lookup (`createFileTreeIconResolver`), by the file's name, with the trees'
 *   options. The artwork is Pierre's sprite sheet (`getBuiltInSpriteSheet`), put in the page once and drawn by
 *   reference (`<use>`), as the tree draws it in its shadow root.
 * - The colours are the tree's stylesheet's: each icon's token has one (`--trees-file-icon-color-<token>`, a
 *   `light-dark()` pair of Pierre's palette, `--trees-icon-<hue>`). That stylesheet isn't an export of its own, but
 *   the tree's server rendering (`preloadFileTree`, which is) carries it: the colours are read from there once, and
 *   stay Pierre's when Pierre is updated. `light-dark()` follows the app's colour mode, which the document's
 *   `color-scheme` holds (src/platform-lib/theme.ts). An icon without a colour of its own (a font's) is the muted
 *   foreground, as the tree draws it.
 *
 * Pierre's artwork is Pierre VS Code Icons (MIT, The Pierre Computer Company), bundled by @pierre/trees (Apache-2.0);
 * the package carries both notices (LICENSE.md, NOTICE.md).
 */
import { useInsertionEffect } from "react";
import { createFileTreeIconResolver, FILE_TREE_STYLE_ATTRIBUTE, getBuiltInSpriteSheet, preloadFileTree } from "@pierre/trees";
import { cn } from "@/lib/utils";
import { TREE_ICONS } from "./pierre-theme";

const { resolveIcon } = createFileTreeIconResolver(TREE_ICONS);

/** The element holding Pierre's sprite sheet in the page. */
const SPRITE_ID = "pierre-file-icons";
/** A token's colour in the tree's stylesheet: this, then the token (`typescript`). */
const TOKEN_COLOR = "--trees-file-icon-color-";
/** What an icon without a colour of its own is drawn in: the tree's muted foreground (pierre-theme.ts). */
const NO_COLOR = "var(--muted-foreground)";

/**
 * Puts Pierre's sprite sheet in the page, once: out of the layout, but rendered (a `<use>` of a symbol in a subtree
 * that isn't displayed loses its gradients). The sheet's ids other than its symbols' (a gradient's `a`), and the
 * references to them, get a prefix, so that they can't meet the page's.
 */
function installSpriteSheet() {
  if (typeof document === "undefined" || document.getElementById(SPRITE_ID)) return;
  const holder = document.createElement("div");
  holder.id = SPRITE_ID;
  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  holder.innerHTML = getBuiltInSpriteSheet(TREE_ICONS.set)
    .replace(/(\s)id="(?!file-tree-)([^"]+)"/g, `$1id="${SPRITE_ID}-$2"`)
    .replace(/url\(#(?!file-tree-)([^)]+)\)/g, `url(#${SPRITE_ID}-$1)`)
    .replace(/href="#(?!file-tree-)([^"]+)"/g, `href="#${SPRITE_ID}-$1"`);
  document.body.append(holder);
}

/**
 * `value` with each `var(--name, fallback)` in it replaced by what `declared` gives the name, else by its fallback, as
 * the browser would; null where neither gives a value.
 */
function substitute(value: string, declared: ReadonlyMap<string, string>, depth = 0): string | null {
  if (depth > 12) return null;
  let result = "";
  let at = 0;
  for (let start = value.indexOf("var(", at); start !== -1; start = value.indexOf("var(", at)) {
    // The call's own closing parenthesis, past those of the calls in it.
    let end = start + 4;
    for (let open = 1; end < value.length && open > 0; end++) open += value[end] === "(" ? 1 : value[end] === ")" ? -1 : 0;
    const inner = value.slice(start + 4, end - 1);
    const comma = inner.indexOf(",");
    const own = declared.get((comma === -1 ? inner : inner.slice(0, comma)).trim());
    const replacement =
      (own === undefined ? null : substitute(own, declared, depth + 1)) ?? (comma === -1 ? null : substitute(inner.slice(comma + 1).trim(), declared, depth + 1));
    if (replacement === null) return null;
    result += value.slice(at, start) + replacement;
    at = end;
  }
  return result + value.slice(at);
}

let tokenColors: ReadonlyMap<string, string> | null = null;

/** Each icon token's colour in Pierre's tree (`typescript`: `light-dark(#1a85d4, #69b1ff)`), read once. */
function iconColors(): ReadonlyMap<string, string> {
  if (tokenColors) return tokenColors;
  const declared = new Map<string, string>();
  try {
    const { shadowHtml } = preloadFileTree({ paths: [], icons: TREE_ICONS });
    const stylesheet = new RegExp(`<style ${FILE_TREE_STYLE_ATTRIBUTE}[^>]*>([\\s\\S]*?)</style>`).exec(shadowHtml)?.[1] ?? "";
    // Its custom properties, each as it is first declared (on the tree's host).
    for (const [, name, value] of stylesheet.matchAll(/(--trees-[\w-]+)\s*:\s*([^;{}]+);/g)) if (!declared.has(name!)) declared.set(name!, value!.trim());
  } catch (error) {
    // Pierre's icons stay, without their colours.
    console.error("Pierre's file icon colours could not be read", error);
  }
  const colors = new Map<string, string>();
  for (const [name, value] of declared) {
    if (!name.startsWith(TOKEN_COLOR)) continue;
    const color = substitute(value, declared);
    // `currentColor` is the row's own colour in the tree: the muted foreground there too.
    if (color && !/^currentcolor$/i.test(color)) colors.set(name.slice(TOKEN_COLOR.length), color);
  }
  tokenColors = colors;
  return colors;
}

/** A file's icon by its name or path, as Pierre's tree has it: 16 px square unless `className` sizes it. */
export function FileTypeIcon({ name, className }: { name: string; className?: string }) {
  useInsertionEffect(installSpriteSheet, []);
  const icon = resolveIcon("file-tree-icon-file", name);
  const color = (icon.token !== undefined && iconColors().get(icon.token)) || NO_COLOR;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={icon.viewBox ?? "0 0 16 16"}
      fill="currentColor"
      data-icon-token={icon.token}
      className={cn("size-4 shrink-0", className)}
      style={{ color }}
    >
      <use href={`#${icon.name}`} />
    </svg>
  );
}
