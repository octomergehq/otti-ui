import type { ComponentType, ReactNode } from "react";
import {
  AlignLeft,
  Atom,
  Code2,
  Coffee,
  Container,
  Database,
  File,
  Film,
  Hexagon,
  Image,
  Info,
  Music,
  Package,
  Scale,
  Settings,
  Shapes,
  SquareTerminal,
  Table,
  Type,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Files' icons in the code view, after VS Code's default theme (Seti): a glyph per
 * kind of file in that theme's colors, which the light theme takes a shade darker where they would wash out on white.
 * A file is known by its name alone.
 */
const COLOR = {
  blue: "text-[#3e8db3] dark:text-[#519aba]",
  yellow: "text-[#a39a12] dark:text-[#cbcb41]",
  orange: "text-[#d9692a] dark:text-[#e37933]",
  purple: "text-[#9067b8] dark:text-[#a074c4]",
  red: "text-[#c23a40] dark:text-[#cc3e44]",
  pink: "text-[#de3f75] dark:text-[#f55385]",
  green: "text-[#5f9230] dark:text-[#8dc149]",
  grey: "text-[#6d8086]",
} as const;
type Color = keyof typeof COLOR;

type Glyph = { text: string } | { Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }> } | { svg: ReactNode; viewBox: string };
type FileIconSpec = { glyph: Glyph; color: Color };

const text = (value: string, color: Color): FileIconSpec => ({ glyph: { text: value }, color });
const icon = (Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>, color: Color): FileIconSpec => ({ glyph: { Icon }, color });

/** Markdown's mark: an M and an arrow in a frame. */
const MARKDOWN: FileIconSpec = {
  glyph: {
    viewBox: "0 0 208 128",
    svg: (
      <>
        <rect width="198" height="118" x="5" y="5" ry="10" fill="none" stroke="currentColor" strokeWidth="12" />
        <path fill="currentColor" d="M30 98V30h20l20 25 20-25h20v68H90V59L70 84 50 59v39zm125 0-30-33h20V30h20v35h20z" />
      </>
    ),
  },
  color: "blue",
};
/** Git's mark (Simple Icons, CC0). */
const GIT: FileIconSpec = {
  glyph: {
    viewBox: "0 0 24 24",
    svg: (
      <path
        fill="currentColor"
        d="M23.546 10.93 13.067.452a1.55 1.55 0 0 0-2.188 0L8.708 2.627l2.76 2.76a1.838 1.838 0 0 1 2.327 2.341l2.658 2.66a1.838 1.838 0 1 1-1.103 1.033l-2.48-2.48v6.525a1.84 1.84 0 1 1-1.51-.054V8.835a1.84 1.84 0 0 1-.998-2.41L7.636 3.7.45 10.881a1.55 1.55 0 0 0 0 2.189l10.48 10.477a1.55 1.55 0 0 0 2.186 0l10.43-10.43a1.55 1.55 0 0 0 0-2.187"
      />
    ),
  },
  color: "grey",
};
/** JSON's braces, drawn: as text they run together at this size. */
const braces = (color: Color): FileIconSpec => ({
  glyph: {
    viewBox: "0 0 16 16",
    svg: (
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5.75 2.75c-1.25 0-1.75.6-1.75 1.75v2c0 .95-.5 1.5-1.5 1.5 1 0 1.5.55 1.5 1.5v2c0 1.15.5 1.75 1.75 1.75M10.25 2.75c1.25 0 1.75.6 1.75 1.75v2c0 .95.5 1.5 1.5 1.5-1 0-1.5.55-1.5 1.5v2c0 1.15-.5 1.75-1.75 1.75"
      />
    ),
  },
  color,
});
/** TypeScript's configuration: its mark, a filled square. */
const TS_CONFIG: FileIconSpec = {
  glyph: {
    viewBox: "0 0 16 16",
    svg: (
      <>
        <rect width="14" height="14" x="1" y="1" rx="2" fill="currentColor" />
        <text x="8.3" y="11.4" textAnchor="middle" fontSize="7.2" fontWeight="800" fontFamily="ui-sans-serif, system-ui, sans-serif" fill="white">
          TS
        </text>
      </>
    ),
  },
  color: "blue",
};

const BY_NAME: Record<string, FileIconSpec> = {
  "readme.md": icon(Info, "blue"),
  "readme": icon(Info, "blue"),
  "readme.txt": icon(Info, "blue"),
  "license": icon(Scale, "yellow"),
  "license.md": icon(Scale, "yellow"),
  "license.txt": icon(Scale, "yellow"),
  "licence": icon(Scale, "yellow"),
  ".gitignore": GIT,
  ".gitattributes": GIT,
  ".gitmodules": GIT,
  ".gitkeep": GIT,
  ".dockerignore": icon(Container, "grey"),
  "dockerfile": icon(Container, "blue"),
  "containerfile": icon(Container, "blue"),
  "makefile": icon(Wrench, "orange"),
  ".env": icon(Settings, "yellow"),
  "bun.lockb": icon(AlignLeft, "grey"),
  "bun.lock": icon(AlignLeft, "grey"),
  "package-lock.json": icon(AlignLeft, "grey"),
  "yarn.lock": icon(AlignLeft, "grey"),
  "pnpm-lock.yaml": icon(AlignLeft, "grey"),
  ".editorconfig": icon(Settings, "grey"),
  ".npmrc": icon(Settings, "red"),
};

const BY_EXTENSION: Record<string, FileIconSpec> = {
  ts: text("TS", "blue"),
  mts: text("TS", "blue"),
  cts: text("TS", "blue"),
  tsx: icon(Atom, "blue"),
  jsx: icon(Atom, "blue"),
  js: text("JS", "yellow"),
  mjs: text("JS", "yellow"),
  cjs: text("JS", "yellow"),
  json: braces("yellow"),
  jsonc: braces("yellow"),
  json5: braces("yellow"),
  css: text("#", "blue"),
  less: text("#", "blue"),
  scss: text("#", "pink"),
  sass: text("#", "pink"),
  html: icon(Code2, "orange"),
  htm: icon(Code2, "orange"),
  xml: icon(Code2, "orange"),
  vue: text("V", "green"),
  svelte: text("S", "orange"),
  astro: text("A", "orange"),
  md: MARKDOWN,
  mdx: MARKDOWN,
  markdown: MARKDOWN,
  yml: icon(Settings, "purple"),
  yaml: icon(Settings, "purple"),
  toml: icon(Settings, "grey"),
  ini: icon(Settings, "grey"),
  conf: icon(Settings, "grey"),
  cfg: icon(Settings, "grey"),
  env: icon(Settings, "yellow"),
  py: text("PY", "blue"),
  pyi: text("PY", "blue"),
  go: text("GO", "blue"),
  rs: text("RS", "orange"),
  rb: text("RB", "red"),
  java: icon(Coffee, "red"),
  kt: text("KT", "orange"),
  kts: text("KT", "orange"),
  swift: text("SW", "orange"),
  c: text("C", "blue"),
  h: text("C", "purple"),
  cc: text("C+", "blue"),
  cpp: text("C+", "blue"),
  hpp: text("C+", "purple"),
  cs: text("C#", "green"),
  php: text("PHP", "purple"),
  lua: text("LU", "blue"),
  dart: text("DT", "blue"),
  ex: text("EX", "purple"),
  exs: text("EX", "purple"),
  sh: icon(SquareTerminal, "green"),
  bash: icon(SquareTerminal, "green"),
  zsh: icon(SquareTerminal, "green"),
  fish: icon(SquareTerminal, "green"),
  ps1: icon(SquareTerminal, "blue"),
  sql: icon(Database, "pink"),
  db: icon(Database, "pink"),
  sqlite: icon(Database, "pink"),
  graphql: text("GQ", "pink"),
  gql: text("GQ", "pink"),
  proto: text("PB", "grey"),
  csv: icon(Table, "green"),
  tsv: icon(Table, "green"),
  svg: icon(Shapes, "purple"),
  png: icon(Image, "purple"),
  jpg: icon(Image, "purple"),
  jpeg: icon(Image, "purple"),
  gif: icon(Image, "purple"),
  webp: icon(Image, "purple"),
  avif: icon(Image, "purple"),
  bmp: icon(Image, "purple"),
  ico: icon(Image, "purple"),
  mp4: icon(Film, "pink"),
  mov: icon(Film, "pink"),
  webm: icon(Film, "pink"),
  mp3: icon(Music, "pink"),
  wav: icon(Music, "pink"),
  ogg: icon(Music, "pink"),
  flac: icon(Music, "pink"),
  pdf: icon(File, "red"),
  zip: icon(Package, "yellow"),
  tar: icon(Package, "yellow"),
  gz: icon(Package, "yellow"),
  tgz: icon(Package, "yellow"),
  woff: icon(Type, "red"),
  woff2: icon(Type, "red"),
  ttf: icon(Type, "red"),
  otf: icon(Type, "red"),
  txt: icon(AlignLeft, "grey"),
  log: icon(AlignLeft, "grey"),
  lock: icon(AlignLeft, "grey"),
  lockb: icon(AlignLeft, "grey"),
};

const DEFAULT: FileIconSpec = icon(File, "grey");

/** The icon a file's name gives it. */
export function fileIconSpec(fileName: string): FileIconSpec {
  const name = fileName.toLowerCase();
  const known = BY_NAME[name];
  if (known) return known;
  if (/^tsconfig(\..+)?\.json$/.test(name) || /^jsconfig(\..+)?\.json$/.test(name)) return TS_CONFIG;
  if (/^\.eslintrc/.test(name) || /^eslint\.config\./.test(name)) return icon(Hexagon, "purple");
  if (/^\.prettierrc/.test(name) || /^prettier\.config\./.test(name)) return braces("yellow");
  if (/^docker-compose.*\.ya?ml$/.test(name) || /\.dockerfile$/.test(name)) return icon(Container, "blue");
  if (/^\.env\./.test(name)) return icon(Settings, "yellow");
  if (/^readme\./.test(name)) return icon(Info, "blue");
  if (/\.d\.ts$/.test(name)) return text("TS", "blue");
  const dot = name.lastIndexOf(".");
  return (dot > 0 && BY_EXTENSION[name.slice(dot + 1)]) || DEFAULT;
}

/** A file's icon by its name, in a 16 px box (`className` sizes it otherwise). */
export function FileTypeIcon({ name, className }: { name: string; className?: string }) {
  const { glyph, color } = fileIconSpec(name);
  const box = cn("inline-flex size-4 shrink-0 items-center justify-center", COLOR[color], className);
  if ("text" in glyph)
    return (
      <span aria-hidden="true" className={cn(box, "font-sans font-extrabold leading-none tracking-[-0.06em]", glyph.text.length > 2 ? "text-[7.5px]" : glyph.text.length === 2 ? "text-[9.5px]" : "text-[13px]")}>
        {glyph.text}
      </span>
    );
  if ("Icon" in glyph)
    return (
      <span aria-hidden="true" className={box}>
        <glyph.Icon className="size-[15px]" aria-hidden />
      </span>
    );
  return (
    <span aria-hidden="true" className={box}>
      <svg viewBox={glyph.viewBox} className="size-[15px]">
        {glyph.svg}
      </svg>
    </span>
  );
}
