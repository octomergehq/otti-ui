/**
 * Create and edit an Anthropic, OpenAI or OpenAI-compatible connection:
 * one form for the three, parameterized by provider type, in a sheet that
 * takes the whole screen on phones.
 *
 * - Create: a name and a credential (an API key, or a base URL and headers),
 *   then the models: each by its ID with the efforts it accepts, a test
 *   for each, and for an endpoint the models it lists (Load models). Create
 *   checks the connection with a model request.
 * - Edit: the name, an optional new key (checked when saved) or the base URL
 *   and a header patch, and the models.
 * - Clone (OpenAI-compatible): a create form with the source's base URL,
 *   header names and models; the server copies the header values.
 * - Either with another scheme, host or port in the base URL: the saved header
 *   values don't go there, so they are entered again (saved-key-address.ts).
 *
 * The models are checked with the server's rules before a save
 * (`catalogForSave`), which lists what to fix, including an ID another of the
 * account's connections offers: model IDs are unique across them.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clearDialogErrors, toast } from "@/components/ui/toast";
import { ModelCatalogEditor, catalogForSave, editorCatalogOf, type EditorCatalog } from "@/app/components/ModelCatalogEditor";
import { defaultCatalog } from "@/app/components/AiProviderFormParts";
import { createProviderHeadersDraft, providerHeaderChanges, ProviderHeadersEditor, type ProviderHeadersDraft } from "@/app/components/ProviderHeadersEditor";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { MoreDetails, ResponsiveSheet, TOUCH_BUTTON } from "../settings-ui";
import { focusFirstField, providerLabel, type ApiFormProvider, type ConnectionOf, type SavedConnection } from "./connections";
import { useLoadModels, useModelTest, useTakenModelIds } from "./provider-api";
import { CONNECTION_ADDRESS_MAX_LENGTH, CONNECTION_NAME_MAX_LENGTH } from "../../../../shared/model-catalog";
import { addressOrigin, savedKeyStaysWith } from "../../../../shared/saved-key-address";

export type ApiFormTarget =
  | { mode: "create"; provider: ApiFormProvider; source?: ConnectionOf<"openai_compatible"> }
  | { mode: "edit"; provider: "anthropic_api_key" | "openai_api_key"; connection: ConnectionOf<"anthropic_api_key"> | ConnectionOf<"openai_api_key"> }
  | { mode: "edit"; provider: "openai_compatible"; connection: ConnectionOf<"openai_compatible"> };

type FormSpec = {
  modelIdPlaceholder: string;
  /** An API key credential, or null for a base URL and headers. */
  keyPlaceholder: string | null;
};

const FORMS: Record<ApiFormProvider, FormSpec> = {
  anthropic_api_key: { modelIdPlaceholder: "claude-sonnet-5-6", keyPlaceholder: "sk-ant-..." },
  openai_api_key: { modelIdPlaceholder: "gpt-6.2-sol", keyPlaceholder: "sk-proj-..." },
  openai_compatible: { modelIdPlaceholder: "moonshotai.kimi-k2.5", keyPlaceholder: null },
};

/** The models the form starts with: the saved connection's or the clone source's (none when they can't be read), with
 * the default efforts chosen for them, else the type's defaults. */
function initialCatalog(target: ApiFormTarget): EditorCatalog {
  if (target.mode === "edit") return editorCatalogOf(target.connection.modelCatalog, target.connection.defaultEfforts);
  if (target.source) return editorCatalogOf(target.source.modelCatalog, target.source.defaultEfforts);
  return editorCatalogOf(defaultCatalog(target.provider));
}

export function ApiConnectionSheet({
  target,
  onClose,
  onBack,
  onSaved,
}: {
  target: ApiFormTarget;
  onClose: () => void;
  /** Back from the first step of a create, to choose another type. */
  onBack?: () => void;
  /** After a create or save succeeded: close, refresh and tell the user. */
  onSaved: (saved: SavedConnection) => void;
}) {
  const provider = target.provider;
  const spec = FORMS[provider];
  const label = providerLabel(provider);
  const editing = target.mode === "edit" ? target.connection : null;
  const source = target.mode === "create" ? target.source : undefined;
  const endpoint = spec.keyPlaceholder === null;
  const fieldId = useId();

  const [name, setName] = useState(() => (editing ? editing.name : source ? `${source.name} (copy)` : ""));
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(() =>
    target.mode === "edit" && target.provider === "openai_compatible" ? (target.connection.baseUrl ?? "") : (source?.baseUrl ?? ""),
  );
  const [headers, setHeaders] = useState<ProviderHeadersDraft>(() =>
    createProviderHeadersDraft(target.mode === "edit" && target.provider === "openai_compatible" ? target.connection.headerNames : source?.headerNames),
  );
  const [catalog, setCatalog] = useState<EditorCatalog>(() => initialCatalog(target));
  // The models' problems show once a save found some, and follow the edits from then on.
  const [checked, setChecked] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [saving, setSaving] = useState(false);
  const { test, isPending: testing } = useModelTest();
  const { load } = useLoadModels();
  const unreadable = Boolean(editing?.modelCatalogUnreadable ?? source?.modelCatalogUnreadable);
  // The IDs the account's other connections offer: this one's own models aside when editing.
  const taken = useTakenModelIds(editing?.id);

  const createAnthropic = api.createAnthropicApiKeyConnection.useMutation();
  const createOpenAi = api.createOpenAiApiKeyConnection.useMutation();
  const createCompatible = api.createOpenAiCompatibleConnection.useMutation();
  const updateAnthropic = api.updateAnthropicApiKeyConnection.useMutation();
  const updateOpenAi = api.updateOpenAiApiKeyConnection.useMutation();
  const updateCompatible = api.updateOpenAiCompatibleConnection.useMutation();

  // On a phone Back is the form's own: to the first step, then to the choice of a type.
  useBackCloses(!!onBack, () => {
    if (!saving) onBack?.();
  });
  useBackCloses(step === 2, () => {
    if (!saving) setStep(1);
  });

  // A new step shows its first field, as the sheet does when it opens.
  const stepRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    focusFirstField(stepRef.current);
  }, [step]);

  // What the saved header values stay with, once the base URL is another origin's.
  const savedUrl = target.mode === "edit" && target.provider === "openai_compatible" ? target.connection.baseUrl : source?.baseUrl;
  const staysWith = savedUrl && addressOrigin(baseUrl) ? savedKeyStaysWith(savedUrl, baseUrl) : null;
  const headerResult = endpoint ? providerHeaderChanges(headers, staysWith) : {};
  const credentialReady = endpoint ? !!baseUrl.trim() && !headerResult.error : !!apiKey.trim();
  const trimmedName = name.trim();
  const validation = useMemo(() => catalogForSave(catalog, provider, taken), [catalog, provider, taken]);
  const problems = checked && "problems" in validation ? validation.problems : undefined;

  const runTest = async ({ modelId, prompt }: { modelId: string; prompt: string }) => {
    if (endpoint) {
      return test({
        provider,
        modelId,
        prompt,
        connectionId: editing?.id,
        baseUrl: baseUrl.trim() || undefined,
        headerChanges: headerResult.headerChanges,
        sourceConnectionId: source?.id,
      });
    }
    return test({ provider, modelId, prompt, connectionId: editing?.id, apiKey: apiKey.trim() || undefined });
  };

  // Load models reads the endpoint with the form's base URL and header changes,
  // over the saved connection's (or the clone source's) settings.
  const loadModels = () =>
    load({
      ...(editing ? { connectionId: editing.id } : {}),
      ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
      ...(source ? { sourceConnectionId: source.id } : {}),
      ...(headerResult.headerChanges ? { headerChanges: headerResult.headerChanges } : {}),
    });
  const loadModelsBlocked = !endpoint ? null : headerResult.error ? headerResult.error : !editing && !baseUrl.trim() ? "Enter the base URL to load its models." : null;

  const save = async () => {
    clearDialogErrors();
    if ("problems" in validation) {
      setChecked(true);
      toast.error("Check the models", validation.problems.length === 1 ? validation.problems[0] : `${validation.problems.length} things to fix are listed under the models.`);
      return;
    }
    const modelCatalog = validation.catalog;
    // The default effort chosen for each model, saved with the models: none chosen clears them.
    const defaultEfforts = validation.defaultEfforts;
    const key = apiKey.trim();
    const url = baseUrl.trim();
    setSaving(true);
    try {
      if (!editing) {
        let connectionId: string;
        if (provider === "anthropic_api_key") {
          connectionId = (await createAnthropic.mutateAsync({ body: { name: trimmedName, apiKey: key, modelCatalog, defaultEfforts, validate: true } })).payload.connectionId;
        } else if (provider === "openai_api_key") {
          connectionId = (await createOpenAi.mutateAsync({ body: { name: trimmedName, apiKey: key, modelCatalog, defaultEfforts, validate: true } })).payload.connectionId;
        } else {
          connectionId = (
            await createCompatible.mutateAsync({
              body: {
                name: trimmedName,
                baseUrl: url,
                headerChanges: headerResult.headerChanges,
                sourceConnectionId: source?.id,
                modelCatalog,
                defaultEfforts,
                validate: true,
              },
            })
          ).payload.connectionId;
        }
        onSaved({ provider, connectionId, name: trimmedName, created: true });
        return;
      }
      const params = { connectionId: editing.id };
      if (provider === "anthropic_api_key") {
        await updateAnthropic.mutateAsync({ params, body: { name: trimmedName, apiKey: key || undefined, modelCatalog, defaultEfforts, validate: key ? true : undefined } });
      } else if (provider === "openai_api_key") {
        await updateOpenAi.mutateAsync({ params, body: { name: trimmedName, apiKey: key || undefined, modelCatalog, defaultEfforts, validate: key ? true : undefined } });
      } else {
        await updateCompatible.mutateAsync({
          params,
          body: { name: trimmedName, baseUrl: url || undefined, headerChanges: headerResult.headerChanges, modelCatalog, defaultEfforts },
        });
      }
      onSaved({ provider, connectionId: editing.id, name: trimmedName, created: false });
    } catch (error) {
      toast.error(
        editing ? `Could not save ${editing.name}` : `Could not add the ${label} connection`,
        apiErrorMessage(error, editing ? `Failed to update ${label} connection` : `Failed to create ${label} connection`),
      );
    } finally {
      setSaving(false);
    }
  };

  // A saved connection keeps a name: say so next to the field once it is emptied.
  // A new one's Next stays disabled until it has one.
  const nameMissing = !!editing && !trimmedName;
  const nameField = (
    <div className="space-y-1.5">
      <Label htmlFor={`${fieldId}-name`}>Name</Label>
      <Input
        id={`${fieldId}-name`}
        placeholder="Connection name"
        autoComplete="off"
        maxLength={CONNECTION_NAME_MAX_LENGTH}
        value={name}
        aria-invalid={nameMissing || undefined}
        aria-describedby={nameMissing ? `${fieldId}-name-error` : undefined}
        onChange={(event) => setName(event.target.value)}
      />
      {nameMissing ? (
        <p id={`${fieldId}-name-error`} className="text-xs text-destructive">
          Enter a name.
        </p>
      ) : null}
    </div>
  );

  const credentialFields = endpoint ? (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${fieldId}-url`}>Base URL</Label>
        <Input
          id={`${fieldId}-url`}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          maxLength={CONNECTION_ADDRESS_MAX_LENGTH}
          placeholder="https://api.example.com/v1"
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
        />
      </div>
      {source && staysWith === null ? <p className="text-xs text-muted-foreground">The server copies the saved header values; they stay hidden unless you choose Reveal.</p> : null}
      <ProviderHeadersEditor key={editing?.id ?? source?.id ?? "new"} connectionId={editing?.id ?? source?.id} draft={headers} onChange={setHeaders} staysWith={staysWith} />
    </>
  ) : (
    <div className="space-y-1.5">
      <Label htmlFor={`${fieldId}-key`}>{editing ? "New API key" : "API key"}</Label>
      <Input
        id={`${fieldId}-key`}
        type="password"
        autoComplete="new-password"
        spellCheck={false}
        placeholder={editing ? "Leave empty to keep the saved key" : (spec.keyPlaceholder ?? undefined)}
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
      />
      {editing ? <p className="text-xs text-muted-foreground">A new key is checked with a model request when you save.</p> : null}
    </div>
  );

  const catalogEditor = (creating: boolean) => (
    <ModelCatalogEditor
      catalog={catalog}
      onChange={setCatalog}
      kind={provider}
      connectionName={trimmedName}
      modelIdPlaceholder={spec.modelIdPlaceholder}
      disableTesting={(creating && !(endpoint ? baseUrl.trim() : apiKey.trim())) || !!headerResult.error || testing}
      testHint={
        creating
          ? endpoint
            ? "Test model sends this prompt through your endpoint; run it before creating the connection."
            : "Test model sends this prompt with the key above; run it before creating the connection."
          : endpoint
            ? "Test model uses the saved settings with any unsaved endpoint or header changes."
            : "Test model uses the saved key, or the new one entered above."
      }
      onTestModel={runTest}
      {...(endpoint ? { onLoadModels: loadModels, loadModelsBlocked, loadModelsReasonShown: !!headerResult.error } : {})}
      problems={problems}
      unreadable={unreadable}
      taken={taken}
    />
  );

  if (editing) {
    const canSave = !!trimmedName && !headerResult.error && !saving;
    return (
      <ResponsiveSheet
        open
        onOpenChange={(open) => !open && onClose()}
        fullScreen
        dismissible={!saving}
        title={`Edit ${editing.name}`}
        description={label}
        footer={
          <>
            <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" className={TOUCH_BUTTON} disabled={!canSave} onClick={save}>
              {saving ? <Loader2 className="animate-spin" /> : null}
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <div className="min-w-0 space-y-4">
          {nameField}
          {credentialFields}
          {catalogEditor(false)}
          {endpoint ? <p className="text-xs text-muted-foreground">Save does not run a model request; test a model to check your changes before saving.</p> : null}
        </div>
      </ResponsiveSheet>
    );
  }

  const stepReady = step === 1 ? !!trimmedName && credentialReady : !!trimmedName && credentialReady && catalog.models.length > 0;
  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      fullScreen
      dismissible={!saving}
      title={source ? `Clone ${source.name}` : `Add ${label} connection`}
      description={`Step ${step} of 2: ${step === 1 ? (endpoint ? "name and endpoint" : "name and API key") : "models"}`}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_BUTTON}
            disabled={saving}
            onClick={() => (step > 1 ? setStep(1) : onBack ? onBack() : onClose())}
          >
            {step === 1 && !onBack ? "Cancel" : "Back"}
          </Button>
          {step === 1 ? (
            <Button type="button" className={TOUCH_BUTTON} disabled={!stepReady} onClick={() => setStep(2)}>
              Next
            </Button>
          ) : (
            <Button type="button" className={TOUCH_BUTTON} disabled={!stepReady || saving} onClick={save}>
              {saving ? <Loader2 className="animate-spin" /> : null}
              {saving ? "Checking…" : "Create"}
            </Button>
          )}
        </>
      }
    >
      <div ref={stepRef} className="min-w-0 space-y-4">
        {step === 1 ? (
          <>
            {nameField}
            {credentialFields}
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {endpoint
                ? "Add the models this endpoint offers, or load the ones it lists, and tick the efforts each accepts."
                : "These are the usual models; edit, remove or add models and the efforts each accepts."}
            </p>
            {catalogEditor(true)}
            <MoreDetails summary="What Create does">
              <p>Create sends one short request to the first model and saves the connection only if that request succeeds.</p>
            </MoreDetails>
          </>
        )}
      </div>
    </ResponsiveSheet>
  );
}
