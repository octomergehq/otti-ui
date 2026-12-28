import { Button } from "@/components/ui/button";
import { Github } from "lucide-react";
import { PRODUCT_NAME } from "@/app/product-name";
import { inDesktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";

/**
 * The GitHub provider's connection: its repository grant, a form that leaves for GitHub's consent
 * through r5d's broker and comes back. Any GitHub account works, whichever way the account signs in. `returnTo` is
 * where the consent comes back to, a same-origin path, for a page whose path and query alone don't reopen it, such
 * as the checklist's Access step; without it, the page's path and query. `again`: the account has the grant,
 * and this connects another GitHub account in its place. Inside the desktop app, whose window has no browser session
 * (which the grant takes), it opens that page in the browser to connect there.
 */
export function GitHubConnect({ returnTo, again = false, quiet = false }: { returnTo?: string; again?: boolean; quiet?: boolean }) {
  const back = returnTo ?? (typeof location === "undefined" ? "/" : location.pathname + location.search);
  return (
    <form
      method="post"
      action="/api/auth/github/repositories/connect"
      className="space-y-2"
      onSubmit={
        inDesktop
          ? (event) => {
              event.preventDefault();
              void openInBrowser(back);
            }
          : undefined
      }
    >
      <input type="hidden" name="returnTo" value={back} />
      {again || quiet ? null : (
        <p className="text-sm text-muted-foreground">
          Allow this environment to read and write the repositories of the GitHub account you're signed in to on github.com. Any GitHub account
          works, whichever way you sign in to {PRODUCT_NAME}.
        </p>
      )}
      <Button type="submit" variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal text-left md:min-h-9">
        <Github className="mr-2 h-4 w-4" />
        {again ? "Connect another GitHub account" : "Connect GitHub repositories"}
      </Button>
      {inDesktop ? <p className="text-xs text-muted-foreground">Opens in your browser: connecting GitHub needs your browser session.</p> : null}
    </form>
  );
}
