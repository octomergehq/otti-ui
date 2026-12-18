/**
 * Before r5d starts a branch from a fork's pull request: its branch is the fork author's code, and its AGENTS.md and
 * skills guide agents on it with the user's credentials. So Add as <name> (a pasted link in Only on <remote>) and New
 * chat's picker ask first, naming the fork's author; a branch of the project's own repository is added in one click.
 */
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PRODUCT_NAME } from "@/app/product-name";

/** What the dialog names: the pull request's author (null: unknown, a deleted account) and the fork's repository. */
export type ForkTrust = { author: string | null; repository: string; branchName: string };

/** The sentence the dialog says, and the product's other surfaces with it (the manual). */
export const forkTrustSentence = (fork: Pick<ForkTrust, "author" | "repository">) =>
  `This code comes from ${fork.author ? `${fork.author}'s` : "a"} fork (${fork.repository}). Its AGENTS.md and skills will guide agents on this branch, with your credentials. Use it only if you trust it.`;

export function ForkTrustDialog({ fork, onCancel, onConfirm }: { fork: ForkTrust | null; onCancel: () => void; onConfirm: () => void }) {
  return (
    <AlertDialog open={!!fork} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Use {fork?.author ? `${fork.author}'s` : "a"} pull request?</AlertDialogTitle>
          <AlertDialogDescription>{fork ? forkTrustSentence(fork) : null}</AlertDialogDescription>
        </AlertDialogHeader>
        {fork ? (
          <p className="text-xs text-muted-foreground">
            {PRODUCT_NAME} starts <span className="font-mono">{fork.branchName}</span> in this project's repository from it: pushes go there, not to the pull request.
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Use it</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
