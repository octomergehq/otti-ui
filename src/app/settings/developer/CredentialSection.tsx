/**
 * One list of r5dctl credentials on the CLI & API page: authorized
 * devices or API keys, sorted by last use, each with what it allows and what
 * uses it, a Change access and Revoke menu, and Revoke unused for the
 * entries nothing used in `STALE_AFTER_DAYS` days (counted from creation for
 * one never used).
 */
import { useMemo, useState, type ReactNode } from "react";
import { Loader2, ShieldMinus, Trash2 } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  CompactList,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingState,
  RowMenu,
  SettingsSection,
  TOUCH_BUTTON,
  type ConfirmOptions,
  type DocsTarget,
} from "../settings-ui";
import { CredentialUsageBadge, CredentialUsageSummary, isUnusedCredential, sortByLastUse, STALE_AFTER_DAYS, type UsedCredential } from "./credential-usage";
import { accessSearchText, CredentialAccessBadges, CredentialUses, type CredentialAccessFields } from "./credential-access";

const UNUSED_NAMES_SHOWN = 8;

export type CredentialNoun = { one: string; many: string };

const count = (value: number, noun: CredentialNoun) => `${value} ${value === 1 ? noun.one : noun.many}`;

export function CredentialSection<T extends UsedCredential & CredentialAccessFields>({
  title,
  description,
  docs,
  actions,
  items,
  loading,
  error,
  onRetry,
  noun,
  createdVerb,
  consequence,
  nameOf,
  detailOf,
  badgesOf,
  searchText,
  empty,
  confirmRevoke,
  revoke,
  onChangeAccess,
  refetch,
  confirm,
}: {
  title: string;
  description: ReactNode;
  /** The manual page or heading that explains these credentials further. */
  docs?: DocsTarget;
  /** More actions beside Revoke unused, such as Create API key. */
  actions?: ReactNode;
  items: readonly T[] | undefined;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  noun: CredentialNoun;
  /** "authorized" or "created". */
  createdVerb: string;
  /** What revoking does, as one sentence, such as "Scripts that use them stop working immediately." */
  consequence: string;
  nameOf: (item: T) => string;
  /** Text that tells same-named entries apart, on its own line above the usage summary. */
  detailOf?: (item: T) => ReactNode;
  badgesOf?: (item: T) => ReactNode;
  searchText: (item: T) => string;
  empty: ReactNode;
  confirmRevoke: (item: T) => ConfirmOptions;
  revoke: (item: T) => Promise<unknown>;
  /** Opens Change access for an entry, which takes some of its access away. */
  onChangeAccess?: (item: T) => void;
  refetch: () => Promise<unknown>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}) {
  const [revoking, setRevoking] = useState<ReadonlySet<string>>(() => new Set());
  const now = Date.now();
  const sorted = useMemo(() => (items ? sortByLastUse(items) : []), [items]);
  const unused = sorted.filter((item) => isUnusedCredential(item, now));
  const bulkBusy = revoking.size > 0;

  const mark = (ids: string[], busy: boolean) =>
    setRevoking((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (busy) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const revokeOne = async (item: T) => {
    if (revoking.has(item.id)) return;
    if (!(await confirm(confirmRevoke(item)))) return;
    mark([item.id], true);
    try {
      await revoke(item);
      toast(`Revoked ${nameOf(item)}`);
    } catch (cause) {
      toast.error(`Could not revoke ${nameOf(item)}`, apiErrorMessage(cause, "Please try again."));
    } finally {
      await refetch().catch(() => undefined);
      mark([item.id], false);
    }
  };

  const revokeUnused = async () => {
    const targets = unused;
    if (!targets.length || bulkBusy) return;
    const shown = targets.slice(0, UNUSED_NAMES_SHOWN);
    const confirmed = await confirm({
      title: `Revoke ${count(targets.length, noun)}?`,
      description: (
        <>
          <p>
            {targets.length === 1 ? `Nothing used this ${noun.one}` : `Nothing used these ${count(targets.length, noun)}`} in the last {STALE_AFTER_DAYS}{" "}
            days:
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            {shown.map((item) => (
              <li key={item.id} className="break-words">
                {nameOf(item)}
                {detailOf ? <span className="text-muted-foreground"> · {detailOf(item)}</span> : null}
              </li>
            ))}
            {targets.length > shown.length ? <li>and {targets.length - shown.length} more</li> : null}
          </ul>
          <p>
            {consequence} This cannot be undone.
          </p>
        </>
      ),
      confirmLabel: `Revoke ${count(targets.length, noun)}`,
      destructive: true,
    });
    if (!confirmed) return;
    const ids = targets.map((item) => item.id);
    mark(ids, true);
    const results = await Promise.allSettled(targets.map((item) => revoke(item)));
    await refetch().catch(() => undefined);
    mark(ids, false);
    const failures = results.flatMap((result) => (result.status === "rejected" ? [result.reason as unknown] : []));
    const revoked = targets.length - failures.length;
    if (!failures.length) {
      toast(`Revoked ${count(revoked, noun)}`);
    } else {
      toast.error(
        revoked ? `Revoked ${revoked} of ${count(targets.length, noun)}` : `Could not revoke the unused ${noun.many}`,
        `${count(failures.length, noun)} could not be revoked: ${apiErrorMessage(failures[0], "please try again")}`,
      );
    }
  };

  return (
    <SettingsSection
      title={title}
      description={description}
      docs={docs}
      actions={
        unused.length || actions ? (
          <>
            {unused.length ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={TOUCH_BUTTON}
                disabled={bulkBusy}
                title={`Revoke the ${noun.many} nothing used in the last ${STALE_AFTER_DAYS} days`}
                onClick={() => void revokeUnused()}
              >
                {bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Revoke unused ({unused.length})
              </Button>
            ) : null}
            {actions}
          </>
        ) : undefined
      }
    >
      {loading && !items ? (
        <LoadingState label={`Loading ${noun.many}…`} />
      ) : error && !items ? (
        <ErrorState message={error} onRetry={onRetry} />
      ) : (
        <CompactList
          items={sorted}
          label={title}
          getKey={(item) => item.id}
          search={{ placeholder: `Search ${noun.many}`, text: (item) => `${searchText(item)} ${accessSearchText(item)}` }}
          empty={<EmptyState>{empty}</EmptyState>}
          renderItem={(item) => {
            const busy = revoking.has(item.id);
            const name = nameOf(item);
            return (
              <ListRow
                title={name}
                badges={
                  <>
                    <CredentialAccessBadges scopes={item.scopes} workerLabel={item.workerLabel} />
                    {badgesOf?.(item)}
                    <CredentialUsageBadge item={item} createdVerb={createdVerb} now={now} />
                  </>
                }
                subtitle={
                  <>
                    {/* Separate lines: a long ID must not truncate the last use on a phone. */}
                    {detailOf ? <span className="block truncate">{detailOf(item)}</span> : null}
                    <CredentialUses uses={item.usedBy} scopes={item.scopes} />
                    <span className="block truncate">
                      <CredentialUsageSummary item={item} createdVerb={createdVerb} now={now} />
                    </span>
                  </>
                }
                trailing={busy ? <Loader2 role="status" aria-label={`Revoking ${name}`} className="size-4 animate-spin text-muted-foreground" /> : undefined}
                menu={
                  <RowMenu
                    label={`Actions for ${name}`}
                    items={[
                      ...(onChangeAccess ? [{ label: "Change access…", icon: ShieldMinus, disabled: busy, onSelect: () => onChangeAccess(item) }] : []),
                      { label: "Revoke", icon: Trash2, destructive: true, disabled: busy, separated: !!onChangeAccess, onSelect: () => void revokeOne(item) },
                    ]}
                  />
                }
              />
            );
          }}
        />
      )}
    </SettingsSection>
  );
}
