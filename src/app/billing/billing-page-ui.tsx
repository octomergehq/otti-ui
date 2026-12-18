/**
 * The frame of the billing pages outside Settings (`/plans`,
 * `/billing/return`): a title, one sentence, the page's actions, the page's
 * content; signed out, the ways to sign in, returning to the page.
 */
import { type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { SignInButtons } from "@/app/sign-in";

export function BillingPageFrame({
  title,
  lead,
  actions,
  children,
  narrow = false,
}: {
  title: ReactNode;
  lead?: ReactNode;
  /** Under the lead, such as /plans' way into the setup checklist. */
  actions?: ReactNode;
  children?: ReactNode;
  narrow?: boolean;
}) {
  return (
    <section className={narrow ? "mx-auto w-full max-w-xl pb-16 pt-2 sm:pt-6" : "mx-auto w-full max-w-4xl pb-16 pt-2 sm:pt-6"}>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {lead ? <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{lead}</p> : null}
        {actions ? <div className="flex flex-wrap gap-2 pt-2">{actions}</div> : null}
      </header>
      {children ? <div className="mt-6 min-w-0">{children}</div> : null}
    </section>
  );
}

export function BillingPageLoading({ label }: { label: string }) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status">
      <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Signed out: the ways to sign in, coming back to `returnTo`. */
export function BillingSignIn({ title, lead, returnTo }: { title: string; lead: string; returnTo: string }) {
  return (
    <section className="flex flex-1 items-start justify-center py-6 sm:py-16">
      <div className="w-full max-w-[400px] rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <h1 className="text-balance text-2xl font-semibold leading-8 tracking-tight">{title}</h1>
        <p className="mt-1.5 text-muted-foreground">{lead}</p>
        <SignInButtons returnTo={returnTo} className="mt-6 gap-2.5" />
      </div>
    </section>
  );
}
