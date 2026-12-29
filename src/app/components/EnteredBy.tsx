/**
 * Who entered the value of a secret or variable that isn't the account's own person's, and when: a member of the team
 * whose it is, who gave it in one of its chats or on its Workers page, or a teammate with prompt access who gave it in a
 * chat shared with them. The row's second line, under its description.
 */
import { formatDateTime, formatRelativeTime } from "@/app/settings/settings-ui";
import type { AccountEnvironmentMetadata } from "../../../shared/account-settings";

export function EnteredBy({ enteredBy, enteredAt }: Partial<Pick<AccountEnvironmentMetadata, "enteredBy" | "enteredAt">>) {
  if (!enteredBy) return null;
  return (
    <span className="block truncate" title={enteredAt ? formatDateTime(enteredAt) : undefined}>
      Entered by {enteredBy.name} {formatRelativeTime(enteredAt)}
    </span>
  );
}
