import { useCallback, useEffect } from "react";
import { api, queryClient } from "@/api/client";
import type { RememberedMessageDelivery } from "../../../contract";

// The composer's Queue or Steer for a message to a busy agent is the account's (its settings' `messageDelivery`):
// the same in every browser, on every device and in every tab, and Queue until it chooses. Stop and send is never
// remembered: it is the one message's choice (prompt.tsx).

const SETTINGS_QUERY_KEY = ["getSettings"] as const;

type SettingsData = { status: number; payload: { messageDelivery?: RememberedMessageDelivery } };

/** Saves on their way: the settings are read again once the last one is answered, so none shows an older choice. */
let pendingSaves = 0;

/**
 * The account's remembered choice. A tab reads the settings again each time it comes back: React Query refetches
 * when the page becomes visible again (another tab was in front), and a window that stayed visible behind another
 * one refetches when it gets focus. So it offers a choice made in another tab or on another device when you return.
 */
export function useRememberedDelivery(): RememberedMessageDelivery {
  const settingsQuery = api.getSettings.useQuery({ queryKey: [...SETTINGS_QUERY_KEY], queryData: {}, refetchOnWindowFocus: "always" });
  useEffect(() => {
    const refetch = () => {
      // A save's own read follows it; a read on its way is not started again.
      if (pendingSaves === 0) void queryClient.refetchQueries({ queryKey: SETTINGS_QUERY_KEY, type: "active" }, { cancelRefetch: false });
    };
    window.addEventListener("focus", refetch);
    return () => window.removeEventListener("focus", refetch);
  }, []);
  return settingsQuery.data?.status === 200 ? settingsQuery.data.payload.messageDelivery : "queue";
}

/**
 * Remember a choice for the account: shown at once in this tab, then saved. Resolves once the saved settings are
 * read back; rejects when the save fails, after reading the settings again, which still hold the previous choice.
 */
export function useRememberDelivery(): (delivery: RememberedMessageDelivery) => Promise<void> {
  const { mutateAsync } = api.updateSettings.useMutation();
  return useCallback(
    async (delivery: RememberedMessageDelivery) => {
      pendingSaves += 1;
      try {
        // A read already on its way would bring the previous choice back.
        await queryClient.cancelQueries({ queryKey: SETTINGS_QUERY_KEY });
        queryClient.setQueryData<SettingsData>(SETTINGS_QUERY_KEY, (data) =>
          data?.status === 200 ? { ...data, payload: { ...data.payload, messageDelivery: delivery } } : data,
        );
        await mutateAsync({ body: { messageDelivery: delivery } });
      } finally {
        pendingSaves -= 1;
        if (pendingSaves === 0) await queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY });
      }
    },
    [mutateAsync],
  );
}
