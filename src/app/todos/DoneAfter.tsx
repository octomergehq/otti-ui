/** After how many quiet days a chat goes to Done by itself, on the page where the sidebar is made (SidebarPage.tsx). */
import { useId } from "react";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { DONE_DAYS } from "../../../shared/user-todos";

const NEVER = "never";
const words = (days: number) => `After ${days} quiet ${days === 1 ? "day" : "days"}`;

export function DoneAfter({ days = null }: { days: number | null | undefined }) {
  const id = useId();
  const update = api.updateSettings.useMutation();
  const chosen = update.isPending ? (update.variables.body?.doneAfterDays ?? null) : days;
  // One set elsewhere is offered as well.
  const offered = [...new Set([...DONE_DAYS, ...(chosen === null ? [] : [chosen])])].sort((left, right) => left - right);
  const change = (value: string) =>
    update.mutate(
      { body: { doneAfterDays: value === NEVER ? null : Number(value) } },
      {
        onError: (cause) => toast.error("Could not save the change", apiErrorMessage(cause, "Please try again.")),
        onSettled: () => {
          for (const queryKey of [["getSettings"], ["getRecentChats"], ["getProjectChats"]]) void queryClient.invalidateQueries({ queryKey });
        },
      },
    );
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border bg-card px-4 py-3">
      <Label htmlFor={id} title="A chat stays while it has something for you to do, or a draft">
        Move quiet chats to Done
      </Label>
      <Select value={chosen === null ? NEVER : String(chosen)} disabled={update.isPending} onValueChange={change}>
        <SelectTrigger id={id} className="w-full min-w-0 sm:w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NEVER}>Never</SelectItem>
          {offered.map((option) => (
            <SelectItem key={option} value={String(option)}>
              {words(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
