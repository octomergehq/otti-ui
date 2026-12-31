/**
 * To-dos: what the user has to do in this chat, on a large desktop in place of the list over its message box
 * (src/app/todos/ChatTodos.tsx). It is in the strip while the chat has some, and the sidebar opens at it by itself while one is
 * due. There is room for their details here: they show until somebody folds them.
 */
import { TodoList } from "@/app/todos/ChatTodos";
import { useChatTodos } from "@/app/todos/todos";
import { ChatSidebarBody, ChatSidebarHead } from "./chat-sidebar-head";

export function TodosTab({ sessionId }: { sessionId: string }) {
  const todos = useChatTodos(sessionId);
  return (
    <>
      <ChatSidebarHead title="To-dos" />
      <ChatSidebarBody>{todos ? <TodoList todos={todos} unfolded className="border-b border-border text-[13px] [&>li]:py-1.5 [&>li]:pr-2 [&>li]:pl-3 [&>li>:first-child]:mt-1 [&>li>:nth-child(3)]:mt-0.5" /> : null}</ChatSidebarBody>
    </>
  );
}
