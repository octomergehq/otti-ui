/**
 * Reusable row selection with Shift+click / Shift+Space range selection,
 * Select-all / indeterminate state, and automatic pruning when rows leave the
 * visible table (filtered out, archived, or deleted).
 *
 * Range semantics:
 * - A normal toggle sets `anchor` and remembers whether that action checked or
 *   unchecked the row (`anchorChecked`).
 * - A Shift toggle applies `anchorChecked` to every selectable row between
 *   `anchor` and the clicked row (inclusive) in the current displayed order, so
 *   both range-selecting AND range-deselecting work naturally.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type SelectionState = {
  keys: ReadonlySet<string>;
  anchor: string | null;
  anchorChecked: boolean;
};

const EMPTY_SET: ReadonlySet<string> = new Set();

export type UseTableSelectionOptions = {
  /** Set to false while placeholder data is shown so rows aren't prematurely pruned. */
  pruneEnabled?: boolean;
  /** Controlled selection keys. When provided, `onChange` receives every update. */
  controlledKeys?: ReadonlySet<string>;
  onChange?: (keys: ReadonlySet<string>) => void;
};

export type TableSelection = {
  keys: ReadonlySet<string>;
  selectedCount: number;
  allSelected: boolean;
  someSelected: boolean;
  isSelected: (key: string) => boolean;
  toggle: (key: string, range?: boolean) => void;
  toggleAll: () => void;
  selectKeys: (next: Iterable<string>) => void;
  removeKeys: (keysToRemove: Iterable<string>) => void;
  clear: () => void;
};

export function useTableSelection(
  selectableKeys: readonly string[],
  options: UseTableSelectionOptions = {},
): TableSelection {
  const { pruneEnabled = true, controlledKeys, onChange } = options;
  const isControlled = controlledKeys !== undefined;

  const [internal, setInternal] = useState<SelectionState>({
    keys: EMPTY_SET,
    anchor: null,
    anchorChecked: true,
  });
  const anchorRef = useRef<{ anchor: string | null; anchorChecked: boolean }>({
    anchor: null,
    anchorChecked: true,
  });

  const keys = isControlled ? controlledKeys : internal.keys;
  const keysRef = useRef(keys);
  keysRef.current = keys;

  const orderRef = useRef(selectableKeys);
  orderRef.current = selectableKeys;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const selectableSet = useMemo(() => new Set(selectableKeys), [selectableKeys]);

  // Prune keys that left the currently visible selectable list once data has settled.
  useEffect(() => {
    if (!pruneEnabled) return;
    if (isControlled) {
      const current = keysRef.current;
      let changed = false;
      const kept = new Set<string>();
      for (const key of current) {
        if (selectableSet.has(key)) kept.add(key);
        else changed = true;
      }
      if (anchorRef.current.anchor && !selectableSet.has(anchorRef.current.anchor)) {
        anchorRef.current = { anchor: null, anchorChecked: true };
      }
      if (changed) onChangeRef.current?.(kept);
      return;
    }
    setInternal((current) => {
      let changed = false;
      const kept = new Set<string>();
      for (const key of current.keys) {
        if (selectableSet.has(key)) kept.add(key);
        else changed = true;
      }
      const anchorValid = current.anchor !== null && selectableSet.has(current.anchor);
      if (!changed && (current.anchor === null || anchorValid)) return current;
      const next = {
        keys: kept,
        anchor: anchorValid ? current.anchor : null,
        anchorChecked: anchorValid ? current.anchorChecked : true,
      };
      anchorRef.current = { anchor: next.anchor, anchorChecked: next.anchorChecked };
      return next;
    });
  }, [pruneEnabled, isControlled, selectableSet]);

  const commit = useCallback(
    (updater: (current: SelectionState) => SelectionState) => {
      if (isControlled) {
        const current: SelectionState = {
          keys: keysRef.current,
          anchor: anchorRef.current.anchor,
          anchorChecked: anchorRef.current.anchorChecked,
        };
        const next = updater(current);
        anchorRef.current = { anchor: next.anchor, anchorChecked: next.anchorChecked };
        if (next.keys !== current.keys) onChangeRef.current?.(next.keys);
        return;
      }
      setInternal((current) => {
        const next = updater(current);
        anchorRef.current = { anchor: next.anchor, anchorChecked: next.anchorChecked };
        if (next.keys !== current.keys) onChangeRef.current?.(next.keys);
        return next;
      });
    },
    [isControlled],
  );

  const toggle = useCallback(
    (key: string, range = false) => {
      commit((current) => {
        const order = orderRef.current;
        const to = order.indexOf(key);
        if (to === -1) return current;
        const nextKeys = new Set(current.keys);
        const from = range && current.anchor ? order.indexOf(current.anchor) : -1;
        if (from !== -1) {
          const slice = order.slice(Math.min(from, to), Math.max(from, to) + 1);
          for (const other of slice) {
            if (current.anchorChecked) nextKeys.add(other);
            else nextKeys.delete(other);
          }
          return { keys: nextKeys, anchor: key, anchorChecked: current.anchorChecked };
        }
        const nextChecked = !nextKeys.has(key);
        if (nextChecked) nextKeys.add(key);
        else nextKeys.delete(key);
        return { keys: nextKeys, anchor: key, anchorChecked: nextChecked };
      });
    },
    [commit],
  );

  const selectedCount = useMemo(() => {
    let count = 0;
    for (const key of selectableKeys) if (keys.has(key)) count++;
    return count;
  }, [selectableKeys, keys]);

  const allSelected = selectableKeys.length > 0 && selectedCount === selectableKeys.length;
  const someSelected = selectedCount > 0 && !allSelected;

  const toggleAll = useCallback(() => {
    commit((current) => {
      const order = orderRef.current;
      const every = order.length > 0 && order.every((key) => current.keys.has(key));
      return {
        keys: every ? EMPTY_SET : new Set(order),
        anchor: null,
        anchorChecked: !every,
      };
    });
  }, [commit]);

  const selectKeys = useCallback(
    (next: Iterable<string>) => {
      commit(() => ({
        keys: new Set(next),
        anchor: null,
        anchorChecked: true,
      }));
    },
    [commit],
  );

  const removeKeys = useCallback(
    (keysToRemove: Iterable<string>) => {
      commit((current) => {
        const drop = new Set(keysToRemove);
        let changed = false;
        const nextKeys = new Set<string>();
        for (const key of current.keys) {
          if (drop.has(key)) changed = true;
          else nextKeys.add(key);
        }
        if (!changed) return current;
        return {
          keys: nextKeys,
          anchor: current.anchor && !drop.has(current.anchor) ? current.anchor : null,
          anchorChecked: current.anchorChecked,
        };
      });
    },
    [commit],
  );

  const clear = useCallback(() => {
    commit((current) =>
      current.keys.size === 0 && current.anchor === null
        ? current
        : { keys: EMPTY_SET, anchor: null, anchorChecked: true },
    );
  }, [commit]);

  const isSelected = useCallback((key: string) => keys.has(key), [keys]);

  return {
    keys,
    selectedCount,
    allSelected,
    someSelected,
    isSelected,
    toggle,
    toggleAll,
    selectKeys,
    removeKeys,
    clear,
  };
}
