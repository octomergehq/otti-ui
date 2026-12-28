import React, { useState } from "react";
import { type Message } from "./chat-state";
import { ChatUI } from "./chat-ui";
import { SignInButtons } from "@/app/sign-in";
import { signInReturn } from "@/app/sign-in-return";
import { useDocumentTitle } from "@/app/document-title";
import {
  clearDraftFiles,
  clearNewProjectDraft,
  loadNewProjectDraft,
  readDraftFiles,
  saveNewProjectDraft,
  writeDraftFile,
} from "./draft-storage";
import { type StoredDraftFileMeta } from "./pending-files";

export async function storeOnboardingData(data: {
  prompt: string;
  files: Array<{ file: File; filename: string; type: "image" | "text" | "binary"; mimeType: string; textContent?: string }>;
}): Promise<void> {
  try {
    const storedFiles: StoredDraftFileMeta[] = [];
    for (const fileData of data.files) {
      const draftId = crypto.randomUUID();
      const persisted = await writeDraftFile({ kind: "new-project" }, draftId, fileData.file);
      if (!persisted) continue;

      storedFiles.push({
        draftId,
        originalName: fileData.file.name,
        filename: fileData.filename,
        type: fileData.type,
        mimeType: fileData.mimeType,
        lastModified: fileData.file.lastModified,
      });
    }

    saveNewProjectDraft({
      prompt: data.prompt,
      pendingFiles: storedFiles,
      resumeAfterAuth: true,
    });
  } catch (e) {
    console.error("Failed to store onboarding data:", e);
  }
}

// Get onboarding data from OPFS
export async function getOnboardingData(): Promise<{
  prompt: string;
  files: Array<{ file: File; filename: string; type: "image" | "text" | "binary"; mimeType: string; textContent?: string }>;
} | null> {
  try {
    const draft = loadNewProjectDraft();
    if (draft?.resumeAfterAuth) {
      const restored = await readDraftFiles({ kind: "new-project" }, draft.pendingFiles);
      return {
        prompt: draft.prompt,
        files: restored.files.map((file) => ({
          file: file.file,
          filename: file.filename,
          type: file.type,
          mimeType: file.mimeType,
          textContent: file.textContent,
        })),
      };
    }

    return null;
  } catch (e) {
    console.error("Failed to get onboarding data:", e);
    return null;
  }
}

// Clear onboarding data from browser storage
export async function clearOnboardingData(): Promise<void> {
  try {
    await clearDraftFiles({ kind: "new-project" });
    clearNewProjectDraft();
  } catch (e) {
    if ((e as Error).name !== "NotFoundError") {
      console.error("Failed to clear onboarding data:", e);
    }
  }
}

export function Onboarding({ prompt, onSuccess }: { prompt: string; onSuccess: (prompt: string) => void }) {
  // The signed-out gate of every page that needs a sign-in: it names the tab over the page around it.
  useDocumentTitle("Sign in");
  const [stream, setStream] = useState("");
  const [showSignIn, setShowSignIn] = React.useState(false);

  const [messageToStream, setMessageToStream] = useState<{ message: string; onDone: () => void }>(() => ({
    message: ["Let's get started.", "", "Sign in to continue."].join("\n"),
    onDone: () => {
      setShowSignIn(true);
    },
  }));

  const [messages, setMessages] = React.useState<Message[]>(() => {
    return [
      {
        id: "1",
        type: "message",
        role: "user",
        content: prompt,
        timestamp: "2025-01-01T00:00:00.000Z",
        meta: { mode: "agent" },
      },
    ];
  });
  const addMessage = React.useCallback(
    (type: "user" | "assistant", content: string) => {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          type: "message",
          role: type,
          content,
          timestamp: new Date().toISOString(),
          meta: { mode: "agent" },
        },
      ]);
    },
    [setMessages],
  );
  React.useEffect(() => {
    if (messageToStream.message.length === 0) return;
    let i = 0;
    const interval = setInterval(() => {
      if (i < messageToStream.message.length) {
        setStream(messageToStream.message.slice(0, i + 1));
        i++;
      } else {
        clearInterval(interval);
        addMessage("assistant", messageToStream.message);
        messageToStream.onDone();
        setMessageToStream({ message: "", onDone: () => {} });
        setStream("");
      }
    }, 10);
    return () => clearInterval(interval);
  }, [messageToStream, addMessage]);

  // The prompt waits in browser storage while the person signs in; the app
  // resumes it after sign-in (router.tsx stores it before showing this).
  const keepPrompt = async () => {
    const existingData = await getOnboardingData();
    if (!existingData) await storeOnboardingData({ prompt, files: [] });
  };

  return (
    <div className="flex flex-col h-full pb-24 max-w-2xl mx-auto w-full">
      <ChatUI
        messageGroups={[
          {
            startTime: "2025-01-01T00:00:00.000Z",
            messages,
            nodeId: "onboarding",
            mode: "agent",
          },
        ]}
        streamingText={stream}
        streamingToolCalls={[]}
        streaming={null}
        isConnecting={false}
        handleSubmitEnvValues={async () => {}}
        agentRunning={false}
        status={{ status: "idle" }}
        showConversationDividers={false}
      />

      {/* A button per way to sign in: Continue with Google, Apple or GitHub. */}
      {showSignIn && <SignInButtons returnTo={signInReturn()} before={keepPrompt} className="max-w-[480px] gap-2 px-4" />}
    </div>
  );
}
