/**
 * What the sign-in and sign-up pages share: the card they
 * sit in, who signed in, the numbered "what happens next" and signing in
 * again. The app's own components and the landing page's type scale; they
 * work without a session.
 */
import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { onlySignInChoice, SignInMark, useSignIn, useSignInProviders } from "@/app/sign-in";
import { cn } from "@/lib/utils";
import { signInAgainChoice, type SignInView } from "../../../shared/signup";

/** The page: an eyebrow, a title and a lead over a card. */
export function SignUpFrame({ eyebrow, title, lead, children }: { eyebrow: string; title: ReactNode; lead?: ReactNode; children: ReactNode }) {
  return (
    <section className="mx-auto w-full min-w-0 max-w-xl py-10 sm:py-20">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-cyan-600 dark:text-cyan-400">{eyebrow}</p>
      <h1 className="mt-3 text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{title}</h1>
      {lead ? <p className="mt-4 text-base leading-relaxed text-muted-foreground">{lead}</p> : null}
      <div className="mt-8 space-y-6 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-8">{children}</div>
    </section>
  );
}

/** A spinner while a page reads what it shows; `className` where the page places what it shows itself. */
export function SignUpLoading({ label, className }: { label: string; className?: string }) {
  return (
    <section className={cn("flex flex-1 items-center justify-center py-24", className)} aria-busy="true" aria-label={label}>
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </section>
  );
}

/** Who signed in: their picture (else initials), name and what identifies them. */
export function PersonSummary({ name, image, details }: { name: string; image: string | null; details: ReactNode[] }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
  return (
    <div className="flex min-w-0 items-center gap-4">
      <Avatar className="size-12 border border-border">
        {image ? <AvatarImage src={image} alt="" /> : null}
        <AvatarFallback className="text-sm font-medium">{initials || "?"}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="break-words font-medium">{name}</p>
        {details.map((detail, index) => (
          <p key={index} className="break-words text-sm text-muted-foreground">
            {detail}
          </p>
        ))}
      </div>
    </div>
  );
}

/** A numbered list: what happens next. */
export function NextSteps({ title = "What happens next", steps }: { title?: string; steps: ReactNode[] }) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      <ol className="space-y-3">
        {steps.map((step, index) => (
          <li key={index} className="flex min-w-0 gap-3 text-sm leading-relaxed text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">
            <span
              aria-hidden
              className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300"
            >
              {index + 1}
            </span>
            <span className="min-w-0">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Signing in again, which returns to `/`: the way `signIn` signed in (the
 * way they signed in in this browser) while it is offered, else as the
 * installation's sign-in does: its only way, or the /signin chooser. */
export function SignInAgain({
  label,
  signIn,
  variant = "default",
  className,
}: {
  label?: string;
  signIn?: SignInView | null;
  variant?: "default" | "outline";
  className?: string;
}) {
  const providers = useSignInProviders();
  const choice = signIn ? signInAgainChoice(signIn) : onlySignInChoice(providers.data);
  const { signIn: start, pending, error } = useSignIn("/");
  return (
    <div className="space-y-2">
      <Button type="button" variant={variant} onClick={() => start(choice)} disabled={pending} className={cn("min-h-11 gap-2 md:min-h-9", className)}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SignInMark mark={choice?.mark} />}
        {label ?? (choice ? `Sign in with ${choice.label}` : "Sign in")}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
