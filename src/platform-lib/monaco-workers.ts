import type * as Monaco from "monaco-editor";
import { version } from "monaco-editor/package.json";

type MonacoWorkerEnvironment = {
  getWorker?: (moduleId: string, label: string) => Worker;
  getWorkerUrl?: (moduleId: string, label: string) => string;
};

export function monacoWorkerUrl(label: string): string {
  const worker = label === "json" ? "json" : ["css", "scss", "less"].includes(label) ? "css"
    : ["html", "handlebars", "razor"].includes(label) ? "html"
    : ["typescript", "javascript"].includes(label) ? "ts" : "editor";
  return `/monaco/${version}/workers/${worker}.js`;
}

/** Monaco's AMD bundle replaces MonacoEnvironment when it loads. React's
 * beforeMount runs afterward, before either editor creates its first worker.
 *
 * Product editors are read-only views of files without their project's
 * configuration or dependencies, where TypeScript diagnostics would be mostly
 * spurious (such as unresolved imports). Validation is also wasted worker time,
 * and Monaco leaves its request unhandled when a model is disposed first, as
 * when a preview closes at once. */
export function configureMonacoWorkers(monaco?: typeof Monaco): void {
  const global = globalThis as typeof globalThis & { MonacoEnvironment?: MonacoWorkerEnvironment };
  global.MonacoEnvironment = {
    ...global.MonacoEnvironment,
    getWorker(_moduleId, label) {
      return new Worker(monacoWorkerUrl(label), { type: "module", name: label });
    },
    getWorkerUrl(_moduleId, label) { return monacoWorkerUrl(label); },
  };
  const languages = monaco?.typescript;
  for (const defaults of languages ? [languages.typescriptDefaults, languages.javascriptDefaults] : []) {
    const options = defaults.getDiagnosticsOptions();
    // Changing options revalidates every model, so only change them once.
    if (!(options.noSemanticValidation && options.noSyntaxValidation && options.noSuggestionDiagnostics))
      defaults.setDiagnosticsOptions({ ...options, noSemanticValidation: true, noSyntaxValidation: true, noSuggestionDiagnostics: true });
  }
}
