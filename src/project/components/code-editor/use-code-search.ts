import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { compileCodeSearch, CodeSearchQueryError, type CodeSearchOptions, type CodeSearchQuery, type CodeSearchResponse } from "../../../../shared/code-search";
import type { CodeSource } from "../branch-code-loader";
import { searchCode } from "./code-file";

/** What the Search view's fields hold. */
export type CodeSearchFields = CodeSearchQuery;
export type CodeSearchStatus = "idle" | "searching" | "done" | "error";

type Kept = {
  fields: CodeSearchFields;
  details: boolean;
  result: CodeSearchResponse | null;
  /** The query `result` answers: the matches the editor marks. */
  resultFor: CodeSearchQuery | null;
};

/** Searches as people type, once they pause this long (VS Code's `search.searchOnTypeDebouncePeriod`). */
const DEBOUNCE_MS = 300;
const EMPTY: Kept = {
  fields: { query: "", isRegex: false, matchCase: false, wholeWord: false, include: "", exclude: "" },
  details: false,
  result: null,
  resultFor: null,
};

/** Each source's search for as long as the tab lives: closing the panel, another chat and back find it again. */
const kept = new Map<string, Kept>();

/**
 * The code viewer's Search: its fields, and the search they ask for, run on the server as
 * people type (after a pause), again on Enter and Refresh. A query the browser can't search for (an invalid regular
 * expression) says why without asking the server. The last answer stays on screen while the next one runs.
 */
export function useCodeSearch({ sourceKey, source, fetchImpl, enabled }: { sourceKey: string; source: CodeSource; fetchImpl: typeof fetch; enabled: boolean }) {
  const [state, setState] = useState<Kept>(() => kept.get(sourceKey) ?? EMPTY);
  const [status, setStatus] = useState<CodeSearchStatus>(() => (kept.get(sourceKey)?.result ? "done" : "idle"));
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const keyRef = useRef(sourceKey);

  // Another source: its own search.
  useEffect(() => {
    if (keyRef.current === sourceKey) return;
    keyRef.current = sourceKey;
    const restored = kept.get(sourceKey) ?? EMPTY;
    setState(restored);
    setStatus(restored.result ? "done" : "idle");
    setError(null);
  }, [sourceKey]);

  useEffect(() => {
    kept.set(sourceKey, state);
  }, [sourceKey, state]);

  const { fields } = state;
  const request = useMemo<CodeSearchQuery>(
    () => ({ query: fields.query, isRegex: fields.isRegex, matchCase: fields.matchCase, wholeWord: fields.wholeWord, include: fields.include.trim(), exclude: fields.exclude.trim() }),
    [fields.exclude, fields.include, fields.isRegex, fields.matchCase, fields.query, fields.wholeWord],
  );
  const requestKey = JSON.stringify(request);
  const answeredKey = state.resultFor ? JSON.stringify(state.resultFor) : null;

  // The search the fields ask for, after a pause; Enter and Refresh (`nonce`) ask again at once.
  const nonceRef = useRef(nonce);
  useEffect(() => {
    if (!enabled) return;
    if (!request.query) {
      setStatus("idle");
      setError(null);
      setState((current) => (current.result || current.resultFor ? { ...current, result: null, resultFor: null } : current));
      return;
    }
    try {
      compileCodeSearch(request);
    } catch (cause) {
      setStatus("error");
      setError(cause instanceof CodeSearchQueryError ? cause.message : "This search can't run.");
      return;
    }
    const again = nonceRef.current !== nonce;
    nonceRef.current = nonce;
    // The answer already on screen is this query's (a restored search): nothing to ask, unless asked again.
    if (!again && answeredKey === requestKey) {
      setStatus("done");
      setError(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        setStatus("searching");
        searchCode(fetchImpl, source, request, controller.signal).then(
          (result) => {
            if (controller.signal.aborted) return;
            setState((current) => ({ ...current, result, resultFor: request }));
            setStatus("done");
            setError(null);
          },
          (cause: unknown) => {
            if (controller.signal.aborted) return;
            setStatus("error");
            setError(cause instanceof Error && cause.message ? cause.message : "The search failed.");
          },
        );
      },
      again ? 0 : DEBOUNCE_MS,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // `answeredKey` is read as it is when the fields change; it changing alone asks nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fetchImpl, nonce, requestKey, source]);

  const setFields = useCallback((change: Partial<CodeSearchFields>) => setState((current) => ({ ...current, fields: { ...current.fields, ...change } })), []);
  const toggle = useCallback((option: keyof CodeSearchOptions) => setState((current) => ({ ...current, fields: { ...current.fields, [option]: !current.fields[option] } })), []);
  const setDetails = useCallback((details: boolean) => setState((current) => ({ ...current, details })), []);
  const rerun = useCallback(() => setNonce((value) => value + 1), []);
  const clear = useCallback(() => setState((current) => ({ ...current, fields: { ...current.fields, query: "" }, result: null, resultFor: null })), []);

  return {
    fields,
    details: state.details,
    result: state.result,
    /** The query the shown result answers, while the fields still ask for it: the matches the editor marks. */
    highlight: state.result && state.result.matchCount > 0 && state.resultFor && answeredKey === requestKey ? state.resultFor : null,
    status,
    error,
    setFields,
    toggle,
    setDetails,
    rerun,
    clear,
  };
}

export type CodeSearch = ReturnType<typeof useCodeSearch>;
