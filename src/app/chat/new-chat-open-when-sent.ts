/**
 * New Chat's **Open chat when sent**: whether New Chat opens a chat it sent once
 * its message is sent (or saved as the chat's draft), or stays for the next chat. Until it
 * is chosen in this browser, it is on for accounts created since it became the
 * default, and off for older ones, whose New Chat keeps working as it did. This
 * browser remembers the choice, and a New Chat open in another tab follows it.
 */
import { useSyncExternalStore } from "react";
import { api } from "@/api/client";

const STORAGE_KEY = "r5d:new-chat:open-when-sent";
/** Accounts created from here on start with it on. */
const ON_BY_DEFAULT_SINCE = Date.parse("2026-12-23T00:00:00Z");
const listeners = new Set<() => void>();

/** This browser's choice; null: none yet. */
function readStored(): boolean | null {
  try {
    const stored = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    return stored === "true" ? true : stored === "false" ? false : null;
  } catch {
    return null;
  }
}

let chosen = readStored();

function emit() {
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    // null: another tab cleared this browser's storage.
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    chosen = readStored();
    emit();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => chosen;
const serverSnapshot = () => null;

export function useOpenChatWhenSent(): boolean {
  const choice = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const user = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {}, notifyOnChangeProps: ["data"] });
  return choice ?? (user.data?.status === 200 && Date.parse(user.data.payload.createdAt) >= ON_BY_DEFAULT_SINCE);
}

export function setOpenChatWhenSent(open: boolean) {
  chosen = open;
  try {
    localStorage.setItem(STORAGE_KEY, open ? "true" : "false");
  } catch {
    // Storage full or disabled: the choice holds in this page until it reloads.
  }
  emit();
}
