import { createFileRoute } from "@richie-router/react";
import { NewChatPage } from "@/app/chat/new-chat";

export const Route = createFileRoute("/chat/new")({ component: NewChatPage });
