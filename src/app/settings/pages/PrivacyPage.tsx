/**
 * Settings → Privacy, where the installation
 * records the funnel's analytics: **Help improve r5d**, the account's
 * objection to its usage records. On by default;
 * turning it off deletes what was recorded for the account and records no
 * more of its steps and use.
 */
import { api, queryClient } from "@/api/client";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { EmptyState, ErrorState, LoadingState, MoreDetails, SettingsCard, SettingsPage, SettingsSection, TOUCH_SWITCH } from "../settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";

export function PrivacyPage() {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const update = api.updateSettings.useMutation();
  const analytics = settings.data?.status === 200 ? settings.data.payload.usageAnalytics : null;

  const save = (share: boolean) =>
    update.mutate(
      { body: { shareUsageAnalytics: share } },
      {
        onSuccess: () => {
          toast(share ? `Help improve ${PRODUCT_NAME} is on` : `Help improve ${PRODUCT_NAME} is off`, {
            description: share ? `${PRODUCT_NAME} records your account's setup steps and use from now on.` : `What ${PRODUCT_NAME} recorded about your account's setup and use is deleted.`,
          });
          void queryClient.invalidateQueries({ queryKey: ["getSettings"] });
        },
        onError: () => toast.error(`Could not save Help improve ${PRODUCT_NAME}`, "Please try again."),
      },
    );

  return (
    <SettingsPage title="Privacy" description={`What ${PRODUCT_NAME} records about how you use it.`}>
      <SettingsSection
        title="Usage analytics"
        description={`${PRODUCT_NAME} records which setup steps you take, whether you subscribe and how much you use ${PRODUCT_NAME} (for example agent runs a day), to see where people get stuck and improve it. Never your chats, code, prompts or secrets.`}
      >
        {settings.isError ? (
          <ErrorState message="Could not load your privacy settings." onRetry={() => void settings.refetch()} />
        ) : !analytics ? (
          <LoadingState label="Loading privacy settings…" />
        ) : !analytics.offered ? (
          <EmptyState>This installation records no usage analytics.</EmptyState>
        ) : (
          <SettingsCard className="space-y-2">
            <div className="flex min-h-11 items-center justify-between gap-4">
              <Label htmlFor="help-improve-r5d">Help improve {PRODUCT_NAME}</Label>
              <Switch
                id="help-improve-r5d"
                aria-describedby="help-improve-r5d-description"
                className={TOUCH_SWITCH}
                checked={analytics.share}
                disabled={update.isPending}
                onCheckedChange={save}
              />
            </div>
            <MoreDetails summary="About these records">
              <p id="help-improve-r5d-description">
                On by default. {PRODUCT_NAME} records them on its servers from the requests your browser sends anyway, without cookies, scripts or anything stored
                in your browser, and keeps them for 25 months or until your account is deleted. Turning this off deletes them and stops new ones. The
                record of the sign-in that created your account stays, without your account: when it happened, how you signed in, the steps it took and
                how it ended, where it came from, and your country and type of device and browser. Your later sign-ins are still recorded, without your
                account.
              </p>
              <p>
                The{" "}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-4">
                  Privacy Policy
                  <span className="sr-only"> (in a new tab)</span>
                </a>{" "}
                says more.
              </p>
            </MoreDetails>
          </SettingsCard>
        )}
      </SettingsSection>
    </SettingsPage>
  );
}
