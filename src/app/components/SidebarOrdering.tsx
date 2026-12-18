import { createContext, useContext, useRef, useState, type DragEvent, type ReactNode } from "react";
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
  isDragging: boolean;
  dropIndicator: "before" | "after" | null;
  disabled: boolean;
  manual: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onReset: () => void;
  onDragStart: (event: DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
};

// Each mounted list owns its drag state: a drag can never cross a pin, project,
// or branch boundary. Scope keys also keep the saved positions independent.
export const sidebarOrderScope = (...parts: string[]) => JSON.stringify(parts);

type OrderHandlers = Pick<SidebarReorderControls, "onMoveUp" | "onMoveDown" | "onReset" | "onDragStart" | "onDragEnd" | "onDragOver" | "onDrop">;

/**
 * The items in their order, and each item's controls. An item's controls are the same object until what they say of
 * it changes (its place, a drag over it), and their handlers read the order when they run, so a list can memoize its
 * rows on them.
 */
export function useSidebarOrder<T>(
  scope: string,
  source: readonly T[],
  getId: (item: T) => string,
  getActivity: (item: T) => string | number | null | undefined,
) {
  const { positions, disabled, save } = useContext(OrderingContext);
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; position: "before" | "after" } | null>(null);
  const items = sortSidebarItems(source, positions[scope], getId, getActivity);
  const ids = items.map(getId);
  const latest = useRef({ scope, ids, positions, disabled, dragged, save });
  latest.current = { scope, ids, positions, disabled, dragged, save };
  const handlers = useRef(new Map<string, OrderHandlers>());
  const cached = useRef(new Map<string, { signature: string; controls: SidebarReorderControls }>());
  const handlersOf = (id: string): OrderHandlers => {
    const existing = handlers.current.get(id);
    if (existing) return existing;
    const end = () => {
      setDragged(null);
      setTarget(null);
    };
    const reorder = (moved: string, next: string[]) => {
      const { scope, ids, positions, disabled, save } = latest.current;
      if (disabled || ids.every((value, index) => value === next[index])) return;
      save({ ...positions, [scope]: updateSidebarManualPositions(positions[scope], ids, next, moved) });
    };
    const made: OrderHandlers = {
      onMoveUp: () => reorder(id, moveSidebarId(latest.current.ids, id, "up")),
      onMoveDown: () => reorder(id, moveSidebarId(latest.current.ids, id, "down")),
      onReset: () => {
        const { scope, positions, disabled, save } = latest.current;
        if (!disabled) save({ ...positions, [scope]: (positions[scope] ?? []).filter((position) => position.id !== id) });
      },
      onDragStart: (event) => {
        event.stopPropagation();
        if (latest.current.disabled) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
        setDragged(id);
      },
      onDragEnd: end,
      onDragOver: (event) => {
        event.stopPropagation();
        const { disabled, dragged } = latest.current;
        if (disabled || !dragged || dragged === id) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rect = event.currentTarget.getBoundingClientRect();
        const position = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
        // Drag-over fires continuously: only a change of the drop place re-renders.
        setTarget((previous) => (previous?.id === id && previous.position === position ? previous : { id, position }));
      },
      onDrop: (event) => {
        event.stopPropagation();
        const { disabled, dragged, ids } = latest.current;
        if (dragged && dragged !== id && !disabled) {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          reorder(dragged, reorderSidebarIds(ids, dragged, { id, position: event.clientY < rect.top + rect.height / 2 ? "before" : "after" }));
        }
        end();
      },
    };
    handlers.current.set(id, made);
    return made;
  };
  const controls = (id: string): SidebarReorderControls => {
    const index = ids.indexOf(id);
    const state = {
      disabled,
      manual: !!positions[scope]?.some((position) => position.id === id),
      isDragging: dragged === id,
      dropIndicator: target?.id === id && dragged !== id ? target.position : null,
      canMoveUp: !disabled && index > 0,
      canMoveDown: !disabled && index >= 0 && index < ids.length - 1,
    };
    const signature = `${state.disabled}|${state.manual}|${state.isDragging}|${state.dropIndicator}|${state.canMoveUp}|${state.canMoveDown}`;
    const previous = cached.current.get(id);
    if (previous?.signature === signature) return previous.controls;
    const made = { ...state, ...handlersOf(id) };
    cached.current.set(id, { signature, controls: made });
    return made;
  };
  return { items, controls };
}

export function sidebarReorderClass(reorder?: SidebarReorderControls) {
  return [
    reorder?.isDragging && "opacity-50",
    reorder?.dropIndicator === "before" && "shadow-[0_-2px_0_0_var(--color-cyan-500)]",
    reorder?.dropIndicator === "after" && "shadow-[0_2px_0_0_var(--color-cyan-500)]",
  ]
    .filter(Boolean)
    .join(" ");
}

export function sidebarDragProps(reorder?: SidebarReorderControls) {
  return {
    draggable: !!reorder && !reorder.disabled,
    onDragStart: reorder?.onDragStart,
    onDragEnd: reorder?.onDragEnd,
    onDragOver: reorder?.onDragOver,
    onDrop: reorder?.onDrop,
  };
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
