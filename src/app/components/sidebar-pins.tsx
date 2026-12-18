import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { api, queryClient } from "@/api/client";
import { setSidebarSessionPins, togglePinnedItem, type SidebarPinnedItem } from "./projects-sidebar-ordering";

/**
 * The Projects view's pinned projects and chats, saved to the account
 * (`sidebarPinnedItems`). Provided above the sidebar and the chat's top bar,
 * whose chat menus both pin.
 */
export type SidebarPins = {
  pinnedItems: SidebarPinnedItem[];
  isProjectPinned: (projectId: string) => boolean;
  isSessionPinned: (sessionId: string) => boolean;
  toggleProjectPin: (projectId: string) => void;
  toggleSessionPin: (sessionId: string, projectId: string) => void;
  setSessionPins: (sessions: { sessionId: string; projectId: string }[], pinned: boolean) => void;
  /** Replace the whole list, for example without a deleted project's pins. */
  setPinnedItems: (items: SidebarPinnedItem[]) => void;
};

const SidebarPinsContext = createContext<SidebarPins | null>(null);

export function SidebarPinsProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const settingsQuery = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {}, enabled });
  const updateSettingsMutation = api.updateSettings.useMutation();
  // The list as last changed here, until every save has come back: rapid
  // toggles build on each other instead of on a stale response.
  const [localPinnedItems, setLocalPinnedItems] = useState<SidebarPinnedItem[] | null>(null);
  const pendingSaves = useRef(0);
  const pinnedItems = localPinnedItems ?? settingsQuery.data?.payload.sidebarPinnedItems ?? [];
  const pinnedItemsRef = useRef(pinnedItems);
  pinnedItemsRef.current = pinnedItems;

  const value = useMemo<SidebarPins>(() => {
    const persist = (nextItems: SidebarPinnedItem[]) => {
      pinnedItemsRef.current = nextItems;
      setLocalPinnedItems(nextItems);
      pendingSaves.current += 1;
      updateSettingsMutation.mutate(
        { body: { sidebarPinnedItems: nextItems } },
        {
          onSettled: async () => {
            await queryClient.invalidateQueries({ queryKey: ["getSettings"] });
            pendingSaves.current -= 1;
            // Other devices' changes show again once nothing here is pending.
            if (pendingSaves.current === 0) setLocalPinnedItems(null);
          },
        },
      );
    };
    return {
      pinnedItems,
      isProjectPinned: (projectId) => pinnedItems.some((item) => item.type === "project" && item.id === projectId),
      isSessionPinned: (sessionId) => pinnedItems.some((item) => item.type === "session" && item.id === sessionId),
      toggleProjectPin: (projectId) => persist(togglePinnedItem(pinnedItemsRef.current, { type: "project", id: projectId })),
      toggleSessionPin: (sessionId, projectId) => persist(togglePinnedItem(pinnedItemsRef.current, { type: "session", id: sessionId, projectId })),
      setSessionPins: (sessions, pinned) => persist(setSidebarSessionPins(pinnedItemsRef.current, sessions, pinned)),
      setPinnedItems: persist,
    };
    // The mutation object is stable enough: mutate keeps its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedItems]);

  return <SidebarPinsContext.Provider value={value}>{children}</SidebarPinsContext.Provider>;
}

/** Null outside the provider (signed out). */
export function useSidebarPins(): SidebarPins | null {
  return useContext(SidebarPinsContext);
}
