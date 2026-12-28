import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import type { DefaultEfforts, ModelCatalog } from "../../../shared/model-catalog";
import { ModelCatalogEditor, catalogForSave, editorCatalogOf, type EditorCatalog } from "./ModelCatalogEditor";
import { defaultCatalog } from "./AiProviderFormParts";
import { ResponsiveSheet, TOUCH_BUTTON } from "@/app/settings/settings-ui";

export interface BedrockConnectionConfig {
  id: string;
  name: string;
  region?: string;
  modelCatalog?: ModelCatalog;
  /** The default effort chosen for each of its models. */
  defaultEfforts?: DefaultEfforts;
  /** Its stored models can't be read; the editor starts empty. */
  modelCatalogUnreadable?: boolean;
}

export interface BedrockSavePayload {
  name: string;
  awsAccessKey?: string;
  awsSecretKey?: string;
  awsSessionToken?: string;
  awsRegion: string;
  validate: boolean;
  modelCatalog: ModelCatalog;
  /** The default effort chosen for each model, saved with the models: none chosen clears them. */
  defaultEfforts: DefaultEfforts;
}

interface BedrockConfigFormProps {
  connection?: BedrockConnectionConfig;
  onSave: (payload: BedrockSavePayload, connectionId?: string) => Promise<{ success: boolean; error?: string; connectionId?: string }>;
  isSaving: boolean;
  onTestModel: (params: {
    connectionId?: string;
    awsAccessKey?: string;
    awsSecretKey?: string;
    awsSessionToken?: string;
    awsRegion: string;
    modelId: string;
    prompt: string;
  }) => Promise<{ success: boolean; error?: string; output?: string }>;
  onClose: () => void;
  /** Shown instead of Cancel while creating, for example to choose another provider type. */
  onBack?: () => void;
}

const AWS_REGIONS = [
  { value: "us-east-1", label: "US East (N. Virginia)" },
  { value: "us-east-2", label: "US East (Ohio)" },
  { value: "us-west-2", label: "US West (Oregon)" },
  { value: "eu-west-1", label: "Europe (Ireland)" },
  { value: "eu-west-2", label: "Europe (London)" },
  { value: "eu-central-1", label: "Europe (Frankfurt)" },
  { value: "ap-northeast-1", label: "Asia Pacific (Tokyo)" },
  { value: "ap-southeast-1", label: "Asia Pacific (Singapore)" },
  { value: "ap-southeast-2", label: "Asia Pacific (Sydney)" },
];

/** The models the form starts with: a saved connection's (none when they can't be read) with the default efforts
 * chosen for them, else the defaults. */
function editableCatalog(connection: BedrockConnectionConfig | undefined): EditorCatalog {
  return connection ? editorCatalogOf(connection.modelCatalog, connection.defaultEfforts) : editorCatalogOf(defaultCatalog("bedrock"));
}

/** The form in its sheet: its error and its buttons stay at the bottom, below the part that scrolls. */
export function BedrockConfigForm({ connection, onSave, isSaving, onTestModel, onClose, onBack }: BedrockConfigFormProps) {
  const fieldId = useId();
  const [name, setName] = useState(connection?.name ?? "");
  const [accessKey, setAccessKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [region, setRegion] = useState(connection?.region ?? "us-east-1");
  const [catalog, setCatalog] = useState<EditorCatalog>(() => editableCatalog(connection));
  const [saveError, setSaveError] = useState<string | null>(null);
  // The models' problems show once a save found some, and follow the edits from then on.
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    setName(connection?.name ?? "");
    setAccessKey("");
    setSecretKey("");
    setSessionToken("");
    setRegion(connection?.region ?? "us-east-1");
    setCatalog(editableCatalog(connection));
    setSaveError(null);
    setChecked(false);
    // The form starts over only for another connection or new saved values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection?.id, connection?.modelCatalog, connection?.defaultEfforts, connection?.name, connection?.region]);

  const needsCredentials = !connection;
  const hasCredentials = accessKey.trim().length > 0 && secretKey.trim().length > 0;
  const credentialsValid = needsCredentials ? hasCredentials : true;
  const validation = useMemo(() => catalogForSave(catalog, "bedrock"), [catalog]);
  const problems = checked && "problems" in validation ? validation.problems : undefined;

  const canSave = useMemo(() => {
    return name.trim().length > 0 && region.trim().length > 0 && catalog.models.length > 0 && credentialsValid && !isSaving;
  }, [catalog.models.length, credentialsValid, isSaving, name, region]);

  const handleSave = async () => {
    if (!canSave) return;

    setSaveError(null);
    if ("problems" in validation) {
      setChecked(true);
      setSaveError(validation.problems.length === 1 ? validation.problems[0]! : `${validation.problems.length} things to fix are listed under the models.`);
      return;
    }

    const payload: BedrockSavePayload = {
      name: name.trim(),
      awsAccessKey: accessKey.trim() || undefined,
      awsSecretKey: secretKey.trim() || undefined,
      awsSessionToken: sessionToken.trim() || undefined,
      awsRegion: region,
      validate: true,
      modelCatalog: validation.catalog,
      defaultEfforts: validation.defaultEfforts,
    };

    const result = await onSave(payload, connection?.id);
    if (!result.success) {
      setSaveError(result.error ?? "Failed to save Bedrock connection");
      return;
    }

    setSaveError(null);
    if (!connection) {
      setName("");
      setAccessKey("");
      setSecretKey("");
      setSessionToken("");
      setRegion("us-east-1");
      setCatalog(editableCatalog(undefined));
      setChecked(false);
    }
  };

  const back = connection ? null : onBack;
  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      fullScreen
      dismissible={!isSaving}
      title={connection ? `Edit ${connection.name}` : "Add AWS Bedrock connection"}
      description="AWS Bedrock. Saving checks the connection with a model request."
      error={saveError}
      footer={
        <>
          <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={back ?? onClose} disabled={isSaving}>
            {back ? "Back" : "Cancel"}
          </Button>
          <Button type="button" className={TOUCH_BUTTON} onClick={handleSave} disabled={!canSave}>
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {connection ? "Update Connection" : "Create Connection"}
          </Button>
        </>
      }
    >
      <div className="min-w-0 space-y-4">
        <div className="space-y-1">
          <Label htmlFor={`${fieldId}-name`} className="text-xs">Connection Name</Label>
          <Input id={`${fieldId}-name`} placeholder="e.g., Prod Bedrock" value={name} onChange={(event) => setName(event.target.value)} />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${fieldId}-region`} className="text-xs">AWS Region</Label>
          <Select value={region} onValueChange={setRegion}>
            <SelectTrigger id={`${fieldId}-region`} className="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AWS_REGIONS.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-access-key`} className="text-xs">
              Access Key ID {connection ? <span className="text-muted-foreground">(optional for update)</span> : null}
            </Label>
            <Input id={`${fieldId}-access-key`} placeholder="AKIA..." value={accessKey} onChange={(event) => setAccessKey(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-secret-key`} className="text-xs">
              Secret Access Key {connection ? <span className="text-muted-foreground">(optional for update)</span> : null}
            </Label>
            <Input
              id={`${fieldId}-secret-key`}
              type="password"
              placeholder="Secret access key..."
              value={secretKey}
              onChange={(event) => setSecretKey(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-session-token`} className="text-xs">
              Session Token <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id={`${fieldId}-session-token`}
              type="password"
              placeholder="Session token..."
              value={sessionToken}
              onChange={(event) => setSessionToken(event.target.value)}
            />
          </div>
        </div>

        <ModelCatalogEditor
          catalog={catalog}
          onChange={setCatalog}
          kind="bedrock"
          connectionName={name.trim()}
          modelIdPlaceholder="us.anthropic.claude-sonnet-4-6"
          modelIdHint="An inference profile ID: us., eu. or apac. for your region's geography, or global., then the model."
          testHint="Test model sends this prompt to the model with the credentials above; run it before saving."
          disableTesting={
            (!connection && (!accessKey.trim() || !secretKey.trim())) || !region.trim()
          }
          onTestModel={({ modelId, prompt }) =>
            onTestModel({
              connectionId: connection?.id,
              awsAccessKey: accessKey.trim() || undefined,
              awsSecretKey: secretKey.trim() || undefined,
              awsSessionToken: sessionToken.trim() || undefined,
              awsRegion: region,
              modelId,
              prompt,
            })
          }
          problems={problems}
          unreadable={connection?.modelCatalogUnreadable}
        />

        {!credentialsValid ? (
          <p className="text-xs text-amber-600 dark:text-amber-400">Access key and secret key are required for new Bedrock connections.</p>
        ) : null}
      </div>
    </ResponsiveSheet>
  );
}
