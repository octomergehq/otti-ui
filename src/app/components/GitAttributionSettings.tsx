/** Settings → Git → Attribution: whether agents credit the installation's Git
 * co-author, unless a project's settings choose otherwise.
 * Without one, nothing to offer: it renders nothing. */
import { api, queryClient } from "@/api/client";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { ErrorState, MoreDetails, SettingsCard, SettingsSection, TOUCH_SWITCH } from "@/app/settings/settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";

export function GitAttributionSettings() {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const update = api.updateSettings.useMutation();
  const coAuthor = settings.data?.payload.installation?.gitCoAuthor ?? null;
  if (settings.data && !coAuthor) return null;

  return (
    <SettingsSection
      title="Attribution"
      description={coAuthor ? `Whether your commits credit ${coAuthor.name} as a co-author, in every project that doesn't choose for itself.` : undefined}
      docs={{ page: "platform/shell-environment", anchor: "git-identity-and-attribution" }}
    >
      <SettingsCard className="space-y-2">
        <div className="flex min-h-11 items-center justify-between gap-4">
          <Label htmlFor="r5d-co-author">{coAuthor ? `Include ${coAuthor.name} as a co-author` : "Co-author credit"}</Label>
          <Switch
            id="r5d-co-author"
            aria-describedby="r5d-co-author-description"
            className={TOUCH_SWITCH}
            checked={settings.data?.payload.r5dCoAuthorEnabled ?? false}
            disabled={!settings.data || update.isPending}
            onCheckedChange={(enabled) => {
              update.mutate(
                { body: { r5dCoAuthorEnabled: enabled } },
                {
                  onSuccess: () => {
                    toast(enabled ? "Co-author attribution enabled" : "Co-author attribution disabled", {
                      description: "Applies to the next agent request, and on connected workers after their next settings refresh.",
                    });
                    void queryClient.invalidateQueries({ queryKey: ["getSettings"] });
                  },
                  onError: () => toast.error("Could not save Git attribution", "Please try again."),
                },
              );
            }}
          />
        </div>
        <MoreDetails summary="About the co-author trailer">
          <p id="r5d-co-author-description">
            Off by default. When enabled, agents are instructed to credit this installation's co-author on new commits, and the {PRODUCT_NAME} commit action adds
            the same trailer. Your existing commits and other co-authors are preserved. A project can turn it on or off for itself in its settings, under Git
            identity.
          </p>
          {coAuthor ? (
            <code className="block break-all text-xs text-foreground">
              Co-authored-by: {coAuthor.name} &lt;{coAuthor.email}&gt;
            </code>
          ) : null}
          <p className="text-xs">
            Changes apply to the next agent request and, on connected workers, after their next settings refresh. Commands already running keep
            their instructions. This setting does not enable commit signing or a Verified badge.
          </p>
        </MoreDetails>
      </SettingsCard>
      {settings.isError ? <ErrorState message="Could not load Git attribution settings." onRetry={() => void settings.refetch()} /> : null}
    </SettingsSection>
  );
}
