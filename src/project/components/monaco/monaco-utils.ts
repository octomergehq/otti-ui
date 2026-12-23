/**
 * Shared Monaco editor utilities for multi-context TypeScript editing
 */

import type * as Monaco from "monaco-editor";

export type MonacoType = typeof Monaco;

/** A phone's keyboard takes its room from the editor: the line being written in stays in view, `when` it should. */
export function keepCursorInView(editor: Monaco.editor.IStandaloneCodeEditor, monaco: MonacoType, when: () => boolean) {
  let height = editor.getLayoutInfo().height;
  editor.onDidLayoutChange((layout) => {
    const position = layout.height < height && when() && editor.hasTextFocus() ? editor.getPosition() : null;
    height = layout.height;
    if (position) editor.revealPositionInCenterIfOutsideViewport(position, monaco.editor.ScrollType.Immediate);
  });
}

// File interface for editor
export interface EditorFile {
  name: string;
  content: string;
  section: "frontend" | "shared" | "backend";
  readonly?: boolean;
  hidden?: boolean;
}

// Marker interface
export interface EditorMarker {
  fileName: string;
  section: "frontend" | "shared" | "backend";
  message: string;
  severity: "error" | "warning" | "info" | "hint";
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  source?: string;
}

// Monaco's typescript namespace helpers
export function getTypescriptDefaults(monaco: MonacoType) {
  return monaco.typescript.typescriptDefaults;
}

export function getJavascriptDefaults(monaco: MonacoType) {
  return monaco.typescript.javascriptDefaults;
}

export function getTypescriptEnums(monaco: MonacoType) {
  const ts = monaco.typescript;
  return {
    ScriptTarget: ts.ScriptTarget,
    ModuleKind: ts.ModuleKind,
    ModuleResolutionKind: ts.ModuleResolutionKind,
    JsxEmit: ts.JsxEmit,
  };
}

// Generate context-aware virtual file path for a file
export function getVirtualFilePath(file: EditorFile): string {
  return `file:///contexts/${file.section}/src/${file.name}`;
}

/** Monaco language IDs with their lowercase extensions. Everything else is plaintext. */
const LANGUAGE_EXTENSIONS: Array<[language: string, extensions: string[]]> = [
  ["typescript", ["ts", "tsx", "mts", "cts"]],
  ["javascript", ["js", "jsx", "mjs", "cjs"]],
  ["python", ["py", "pyw", "pyi"]],
  ["markdown", ["md", "mdx", "markdown"]],
  ["json", ["json", "jsonc"]],
  ["html", ["html", "htm", "xhtml"]],
  ["xml", ["xml", "svg", "xsd", "xsl", "xslt", "plist"]],
  ["css", ["css"]],
  ["scss", ["scss"]],
  ["less", ["less"]],
  ["ini", ["ini", "properties"]],
  ["yaml", ["yml", "yaml"]],
  ["sql", ["sql"]],
  ["shell", ["sh", "bash", "zsh"]],
  ["powershell", ["ps1", "psm1"]],
  ["bat", ["bat", "cmd"]],
  ["c", ["c", "h"]],
  ["cpp", ["cpp", "cc", "cxx", "hpp", "hh", "hxx"]],
  ["csharp", ["cs"]],
  ["fsharp", ["fs", "fsx"]],
  ["rust", ["rs"]],
  ["go", ["go"]],
  ["java", ["java"]],
  ["kotlin", ["kt", "kts"]],
  ["swift", ["swift"]],
  ["scala", ["scala", "sbt"]],
  ["ruby", ["rb"]],
  ["php", ["php"]],
  ["perl", ["pl", "pm"]],
  ["lua", ["lua"]],
  ["r", ["r"]],
  ["dart", ["dart"]],
  ["elixir", ["ex", "exs"]],
  ["clojure", ["clj", "cljs", "edn"]],
  ["julia", ["jl"]],
  ["graphql", ["graphql", "gql"]],
  ["proto", ["proto"]],
  ["hcl", ["tf", "tfvars", "hcl"]],
  ["dockerfile", ["dockerfile"]],
  ["restructuredtext", ["rst"]],
  ["vb", ["vb"]],
];
const LANGUAGE_BY_EXTENSION = new Map(
  LANGUAGE_EXTENSIONS.flatMap(([language, extensions]) => extensions.map((extension) => [extension, language] as const)),
);
/** Conventional names without a language extension. */
const LANGUAGE_BY_FILENAME = new Map([
  ["dockerfile", "dockerfile"],
  ["containerfile", "dockerfile"],
  ["gemfile", "ruby"],
  ["rakefile", "ruby"],
]);

// Get Monaco language ID for a file
export function getLanguageForFile(fileName?: string | null): string {
  if (typeof fileName !== "string" || fileName.length === 0) return "plaintext";

  const baseName = fileName.split("/").at(-1)!.toLowerCase();
  // A leading dot marks a hidden file (.env, .gitignore), not an extension.
  const dot = baseName.lastIndexOf(".");
  return LANGUAGE_BY_FILENAME.get(baseName) ?? (dot > 0 ? LANGUAGE_BY_EXTENSION.get(baseName.slice(dot + 1)) : undefined) ?? "plaintext";
}

// Convert Monaco severity to string
export function monacoSeverityToString(severity: Monaco.MarkerSeverity): "error" | "warning" | "info" | "hint" {
  switch (severity) {
    case 8:
      return "error";
    case 4:
      return "warning";
    case 2:
      return "info";
    case 1:
      return "hint";
    default:
      return "info";
  }
}

// Parse Monaco URI to extract file info
export function parseMonacoUri(uri: Monaco.Uri, files: EditorFile[]): { fileName: string; section: string } | null {
  const path = uri.path;
  // Match: /contexts/{section}/src/{filename}
  const match = path.match(/^\/contexts\/(\w+)\/src\/(.+)$/);
  if (match && match[1] && match[2]) {
    const section = match[1];
    const fileName = match[2];
    const file = files.find((f) => f.name === fileName && f.section === section);
    if (file) {
      return { fileName, section };
    }
  }
  return null;
}

// Configure TypeScript compiler options
export function configureTypeScript(monaco: MonacoType) {
  const tsDefaults = getTypescriptDefaults(monaco);
  const jsDefaults = getJavascriptDefaults(monaco);
  const enums = getTypescriptEnums(monaco);

  // Enable diagnostics
  tsDefaults.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
  });

  jsDefaults.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
  });

  // Configure TypeScript compiler
  tsDefaults.setCompilerOptions({
    target: enums.ScriptTarget.ESNext,
    module: enums.ModuleKind.ESNext,
    moduleResolution: enums.ModuleResolutionKind.NodeJs,
    allowNonTsExtensions: true,
    jsx: enums.JsxEmit.ReactJSX,
    noEmit: true,
    strict: true,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
  });

  // Configure CSS to recognize Tailwind v4's custom at-rules (@theme, @custom-variant, @apply, etc.)
  monaco.css.cssDefaults.setOptions({
    data: {
      dataProviders: {
        tailwindcss: {
          version: 1.1,
          atDirectives: [
            {
              name: "@theme",
              description: "Tailwind CSS v4 theme configuration",
            },
            {
              name: "@custom-variant",
              description: "Tailwind CSS v4 custom variant definition",
            },
            { name: "@apply", description: "Tailwind CSS utility application" },
            { name: "@layer", description: "Tailwind CSS layer definition" },
          ],
        },
      },
    },
  });
}

// Create/update Monaco models for all files
export function syncModelsWithFiles(monaco: MonacoType, files: EditorFile[]) {
  for (const file of files) {
    if (file.hidden) continue;

    const uri = monaco.Uri.parse(getVirtualFilePath(file));
    const language = getLanguageForFile(file.name);

    const model = monaco.editor.getModel(uri);
    if (model) {
      if (model.getValue() !== file.content) {
        model.setValue(file.content);
      }
    } else {
      monaco.editor.createModel(file.content, language, uri);
    }
  }
}
