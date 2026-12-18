/**
 * `/settings`: the profile, then every Settings page grouped, each row
 * with its area's live state. On phones this is the whole of Settings until a
 * row opens its page.
 */
import { useDocumentTitle } from "@/app/document-title";
import { Link } from "@richie-router/react";
import { ChevronRight } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { authClient } from "@/platform-lib/auth-client";
import { SignInMark } from "@/app/sign-in";
import { cn } from "@/lib/utils";
import { useVisibleSettingsGroups, type SettingsPath } from "./settings-sections";
import { useSettingsStatus } from "./settings-status";
import { STATUS_TEXT_CLASSES } from "./settings-ui";

/** The account card: who is signed in, how this browser signed in (its
 * session's sign-in), and, for an account of r5d's broker, its
 * Settings → Sign-in methods, which the Account group lists too. */
function ProfileHeader() {
  const currentUserQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const session = authClient.useSession();
  const user = currentUserQuery.data?.status === 200 ? currentUserQuery.data.payload : null;
  if (!user) return null;
  const name = user.name?.trim() || "Your account";
  const signIn = session.data?.signIn ?? null;
  const methods = session.data?.signInMethods ?? null;
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt="" className="size-14 shrink-0 rounded-full bg-muted" />
        ) : (
          <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-muted text-xl font-semibold uppercase text-muted-foreground">
            {name.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{name}</p>
          <p className="truncate text-sm text-muted-foreground">
            {user.handle ? <span className="font-medium text-foreground/80">@{user.handle} · </span> : null}
            {user.email}
          </p>
          {signIn ? (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <SignInMark mark={signIn.method} className="size-3.5" />
              Signed in with {signIn.label}
            </p>
          ) : null}
        </div>
      </div>
      {methods ? (
        <Button asChild variant="outline" size="sm" className="min-h-11 self-start sm:min-h-8 sm:self-center">
          <Link to={APP_ROUTE_PATHS.settingsSignInMethods}>Sign-in methods</Link>
        </Button>
      ) : null}
    </div>
  );
}

export function SettingsIndexPage() {
  const status = useSettingsStatus({ poll: true });
  const groups = useVisibleSettingsGroups();
  useDocumentTitle("Settings");
  return (
    <div className="min-w-0 space-y-8 pb-16">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <ProfileHeader />
      <div className="grid gap-8 lg:grid-cols-2">
        {groups.map((group) => (
          <section key={group.id} aria-labelledby={`settings-group-${group.id}`} className="min-w-0 space-y-2">
            <h2 id={`settings-group-${group.id}`} className="px-1 text-sm font-medium text-muted-foreground">
              {group.title}
            </h2>
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {group.pages.map((page) => {
                const pageStatus = status[page.id];
                return (
                  <li key={page.id}>
                    <Link
                      to={page.path as SettingsPath}
                      className="flex min-h-16 min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                    >
                      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                        <page.icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{page.title}</span>
                        <span className={cn("block truncate text-xs", pageStatus ? STATUS_TEXT_CLASSES[pageStatus.tone] : "text-muted-foreground")}>
                          {pageStatus?.text ?? page.summary}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
