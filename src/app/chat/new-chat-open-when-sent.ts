/**
 * New Chat's **Open chat when sent**: whether New Chat opens a chat it sent once
 * its message is sent (or saved as the chat's draft), or stays for the next chat, as it does by default. This browser
 * remembers the choice, and a New Chat open in another tab follows it.
 */
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "r5d:new-chat:open-when-sent";
const listeners = new Set<() => void>();

function readStored(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

let openWhenSent = readStored();

function emit() {
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    // null: another tab cleared this browser's storage.
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    openWhenSent = readStored();
    emit();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => openWhenSent;
const serverSnapshot = () => false;

export function useOpenChatWhenSent(): boolean {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

export function setOpenChatWhenSent(open: boolean) {
  openWhenSent = open;
  try {
    localStorage.setItem(STORAGE_KEY, open ? "true" : "false");
  } catch {
    // Storage full or disabled: the choice holds in this page until it reloads.
  }
  emit();
}
