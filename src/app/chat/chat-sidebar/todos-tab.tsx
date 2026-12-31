/**
 * To-dos: what the user has to do in this chat, on a large desktop in place of the list over its message box
 * (src/app/todos/ChatTodos.tsx). It is in the strip while the chat has some, and the sidebar opens at it by itself while one is
 * due. A phone's modal has it too, opened from the line over the message box. There is room for their details here: they show
 * until somebody folds them.
 */
import { TodoList } from "@/app/todos/ChatTodos";
import { useChatTodos } from "@/app/todos/todos";
import { ChatSidebarBody, ChatSidebarHead } from "./chat-sidebar-head";

export function TodosTab({ sessionId }: { sessionId: string }) {
  const todos = useChatTodos(sessionId);
  return (
    <>
      <ChatSidebarHead title="To-dos" />
      <ChatSidebarBody>{todos ? <TodoList todos={todos} unfolded className="border-b border-border text-[13px] max-md:text-sm md:[&>li]:py-1.5 md:[&>li]:pr-2 md:[&>li]:pl-3 md:[&>li>:first-child]:mt-1 md:[&>li>:nth-child(3)]:mt-0.5 max-md:[&>li]:pl-1" /> : null}</ChatSidebarBody>
    </>
  );
}
