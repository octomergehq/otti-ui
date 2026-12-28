import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { api, client, queryClient } from "@/api/client";
import {
  moveSidebarId,
  reorderSidebarIds,
  sortSidebarItems,
  updateSidebarManualPositions,
  type SidebarManualPositions,
} from "../../../shared/sidebar-ordering";

const OrderingContext = createContext<{
  positions: SidebarManualPositions;
  disabled: boolean;
  save: (positions: SidebarManualPositions) => void;
}>({ positions: {}, disabled: true, save: () => {} });

export function SidebarOrderingProvider({ children }: { children: ReactNode }) {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const mutation = api.updateSettings.useMutation();
  const [local, setLocal] = useState<SidebarManualPositions | null>(null);
  const [error, setError] = useState(false);
  // Guard a second input before React has rendered the pending mutation.
  const saving = useRef(false);
  const save = (positions: SidebarManualPositions) => {
    if (saving.current || !settings.isSuccess) return;
    saving.current = true;
    setLocal(positions);
    setError(false);
    mutation.mutate(
      { body: { sidebarManualPositions: positions } },
      {
        onSuccess: (response) => queryClient.setQueryData(["getSettings"], response),
        onError: () => setError(true),
        onSettled: async () => {
          await queryClient.invalidateQueries({ queryKey: ["getSettings"] });
          setLocal(null);
          saving.current = false;
        },
      },
    );
  };
  return (
    <OrderingContext.Provider
      value={{
        positions: local ?? settings.data?.payload.sidebarManualPositions ?? {},
        disabled: !settings.isSuccess || mutation.isPending,
        save,
      }}
    >
      {error && (
        <div role="alert" className="fixed bottom-4 left-4 z-[60] rounded border bg-background p-3 text-sm">
          Could not save sidebar order. Please try again.
        </div>
      )}
      {children}
    </OrderingContext.Provider>
  );
}

export type SidebarReorderControls = {
  disabled: boolean;
  manual: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onReset: () => void;
};

// Scope keys keep the saved positions of each order independent.
export const sidebarOrderScope = (...parts: string[]) => JSON.stringify(parts);
/** The scope of the projects in a folder of the list, or at its top (null): each has an order of its own. */
export const projectOrderScope = (folderId: string | null) => (folderId ? sidebarOrderScope("projects", folderId) : sidebarOrderScope("projects"));

type OrderHandlers = Pick<SidebarReorderControls, "onMoveUp" | "onMoveDown" | "onReset">;

/** Items that are ordered among themselves: the pins, or the projects of one folder. */
export type OrderedGroup<T> = { scope: string; items: readonly T[] };

/**
 * Each group's items in their order (`itemsOf`, by its scope), and each item's controls. An item's controls are the same
 * object until what they say of it changes, and their handlers read the order when they run, so a list can memoize its
 * rows on them. `place` puts an item before or after another of its group: a drag's drop (list-drag.ts), also right after
 * the item came to that group.
 */
export function useSidebarOrders<T>(groups: readonly OrderedGroup<T>[], getId: (item: T) => string, getActivity: (item: T) => string | number | null | undefined) {
  const { positions, disabled, save } = useContext(OrderingContext);
  const ordered = new Map(groups.map(({ scope, items }) => [scope, sortSidebarItems(items, positions[scope], getId, getActivity)]));
  const idsOf = new Map([...ordered].map(([scope, items]) => [scope, items.map(getId)]));
  const scopeOf = new Map([...idsOf].flatMap(([scope, ids]) => ids.map((id) => [id, scope] as const)));
  const latest = useRef({ idsOf, scopeOf, positions, disabled, save });
  latest.current = { idsOf, scopeOf, positions, disabled, save };
  const handlers = useRef(new Map<string, OrderHandlers>());
  const cached = useRef(new Map<string, { signature: string; controls: SidebarReorderControls }>());
  const reorder = useRef((moved: string, scope: string | undefined, next: (ids: readonly string[]) => string[]) => {
    const { idsOf, positions, disabled, save } = latest.current;
    if (disabled || scope === undefined) return;
    const known = idsOf.get(scope) ?? [];
    const ids = known.includes(moved) ? known : [...known, moved];
    const after = next(ids);
    if (ids.some((value, index) => value !== after[index])) return save({ ...positions, [scope]: updateSidebarManualPositions(positions[scope], ids, after, moved) });
    // New here and dropped last, where it already stands: it keeps that place, whatever its activity.
    if (known !== ids) save({ ...positions, [scope]: [...(positions[scope] ?? []).filter((position) => position.id !== moved), { id: moved, index: ids.length - 1 }] });
  });
  const handlersOf = (id: string): OrderHandlers => {
    const existing = handlers.current.get(id);
    if (existing) return existing;
    const move = (direction: "up" | "down") => () => reorder.current(id, latest.current.scopeOf.get(id), (ids) => moveSidebarId(ids, id, direction));
    const made: OrderHandlers = {
      onMoveUp: move("up"),
      onMoveDown: move("down"),
      onReset: () => {
        const { scopeOf, positions, disabled, save } = latest.current;
        const scope = scopeOf.get(id);
        if (!disabled && scope !== undefined) save({ ...positions, [scope]: (positions[scope] ?? []).filter((position) => position.id !== id) });
      },
    };
    handlers.current.set(id, made);
    return made;
  };
  const controls = (id: string): SidebarReorderControls => {
    const scope = scopeOf.get(id);
    const ids = scope === undefined ? [] : idsOf.get(scope)!;
    const index = ids.indexOf(id);
    const state = {
      disabled,
      manual: scope !== undefined && !!positions[scope]?.some((position) => position.id === id),
      canMoveUp: !disabled && index > 0,
      canMoveDown: !disabled && index >= 0 && index < ids.length - 1,
    };
    const signature = `${state.disabled}|${state.manual}|${state.canMoveUp}|${state.canMoveDown}`;
    const previous = cached.current.get(id);
    if (previous?.signature === signature) return previous.controls;
    const made = { ...state, ...handlersOf(id) };
    cached.current.set(id, { signature, controls: made });
    return made;
  };
  const place = useRef((id: string, scope: string, target: { id: string; position: "before" | "after" }) => reorder.current(id, scope, (ids) => reorderSidebarIds(ids, id, target)));
  return { itemsOf: (scope: string): readonly T[] => ordered.get(scope) ?? [], controls, place: place.current };
}

/** `useSidebarOrders` of one group. */
export function useSidebarOrder<T>(scope: string, items: readonly T[], getId: (item: T) => string, getActivity: (item: T) => string | number | null | undefined) {
  const { itemsOf, controls, place } = useSidebarOrders([{ scope, items }], getId, getActivity);
  return { items: itemsOf(scope), controls, place };
}

/**
 * Gives an item's saved place in a scope to another item: a team project's group (`repo:<repository key>`) to the
 * project the user added for its repository, which takes the group's place in the list. Nothing changes when the
 * item has no saved place. Outside the sidebar, so through the settings themselves.
 */
export async function carrySidebarPosition(scope: string, fromId: string, toId: string): Promise<void> {
  const positions = (await client.getSettings({})).payload.sidebarManualPositions ?? {};
  const saved = positions[scope];
  if (!saved?.some((position) => position.id === fromId)) return;
  const carried = saved.filter((position) => position.id !== toId).map((position) => (position.id === fromId ? { id: toId, index: position.index } : position));
  queryClient.setQueryData(["getSettings"], await client.updateSettings({ body: { sidebarManualPositions: { ...positions, [scope]: carried } } }));
}
