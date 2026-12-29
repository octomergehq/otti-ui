/**
 * What the sign-in and sign-up pages share: the card they sit in, who signed
 * in, and signing in again. They work without a session.
 */
import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { onlySignInChoice, SignInMark, useSignIn, useSignInProviders } from "@/app/sign-in";
import { cn } from "@/lib/utils";
import { signInAgainChoice, type SignInView } from "../../../shared/signup";

/**
 * Where the card stands from a tablet up: in the middle of the first screen, a little above centre. The layout around
 * the page (RootLayout's first fold, src/routes/-pages.tsx) is one screen tall and keeps 8rem of it as padding, and
 * below `md` another 3rem for the top bar, which takes room there. On a phone, and in a window too low for it, the
 * card starts under the top bar. The screen is measured with the browser's bars showing (`svh`), so the card doesn't
 * move when a tablet's browser hides them on scroll.
 */
export const FIRST_SCREEN = "sm:min-h-[calc(100svh-11rem)] md:min-h-[calc(100svh-8rem)]";

/** The page: a card like the sign-in page's, with a title and a line under it. `under` stands small beneath the card. */
export function SignUpFrame({ title, lead, under, children }: { title: ReactNode; lead?: ReactNode; under?: ReactNode; children: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-1 flex-col items-center sm:justify-center", FIRST_SCREEN)}>
      <div className="w-full max-w-[400px] rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <h1 className="text-balance break-words text-center text-2xl font-semibold leading-8 tracking-tight">{title}</h1>
        {lead ? <p className="mt-2 text-pretty text-center text-sm text-muted-foreground">{lead}</p> : null}
        <div className="mt-6 space-y-5">{children}</div>
      </div>
      {under ? <div className="mt-4 w-full max-w-[400px] text-center text-sm text-muted-foreground">{under}</div> : null}
    </section>
  );
}

/** A spinner while a page reads what it shows, where its card comes. */
export function SignUpLoading({ label }: { label: string }) {
  return (
    <section className={cn("flex flex-1 items-center justify-center py-24", FIRST_SCREEN)} aria-busy="true" aria-label={label}>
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
    <div className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
      <Avatar className="size-9">
        {image ? <AvatarImage src={image} alt="" /> : null}
        <AvatarFallback className="text-sm font-medium">{initials || "?"}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 text-sm">
        <p className="break-words font-medium">{name}</p>
        {details.map((detail, index) => (
          <p key={index} className="break-words text-muted-foreground">
            {detail}
          </p>
        ))}
      </div>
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
      <Button type="button" variant={variant} onClick={() => start(choice)} disabled={pending} className={cn("h-11 w-full gap-2", className)}>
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
