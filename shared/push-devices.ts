/**
 * The phone apps' push devices and notifications: the shapes the apps, the web's Settings and
 * the server share.
 */
import { z } from "zod";

export const PUSH_PLATFORMS = ["ios", "android"] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** Where an iPhone build's pushes go: `production` for TestFlight and App Store builds, `sandbox` for development
 * builds. Android has one, `production`. */
export const PUSH_ENVIRONMENTS = ["production", "sandbox"] as const;
export type PushEnvironment = (typeof PUSH_ENVIRONMENTS)[number];

/** What the phone allows the app, as the app last read it: `provisional` is the iPhone's quiet delivery. */
export const PUSH_PERMISSIONS = ["granted", "provisional", "denied", "notDetermined"] as const;
export type PushPermission = (typeof PUSH_PERMISSIONS)[number];

/** What a push tells: an agent asks something, a task finished, an agent's message, a chat that stopped. */
export const PUSH_KINDS = ["question", "finished", "message", "attention"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

/** Which finished tasks a device is told about: every top-level chat of the user's (`mine`), only chats with Notify me
 * on completion (`asked`), or none. */
export const PUSH_FINISHED_MODES = ["mine", "asked", "never"] as const;
export type PushFinishedMode = (typeof PUSH_FINISHED_MODES)[number];

/** A device's switches. `insteadOfEmail`: while the device takes a kind, that kind's emails are not sent. */
export const pushDeviceSettingsSchema = z
  .object({
    questions: z.boolean(),
    finished: z.enum(PUSH_FINISHED_MODES),
    messages: z.boolean(),
    attention: z.boolean(),
    insteadOfEmail: z.boolean(),
  })
  .strict();
export type PushDeviceSettings = z.infer<typeof pushDeviceSettingsSchema>;

export const PUSH_DEVICE_DEFAULT_SETTINGS: PushDeviceSettings = Object.freeze({
  questions: true,
  finished: "mine",
  messages: true,
  attention: true,
  insteadOfEmail: true,
});

/** Persisted settings are untrusted: what doesn't parse falls back to the defaults, field by field. */
export function readPushDeviceSettings(value: unknown): PushDeviceSettings {
  const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const settings = { ...PUSH_DEVICE_DEFAULT_SETTINGS };
  for (const key of ["questions", "messages", "attention", "insteadOfEmail"] as const) if (typeof record[key] === "boolean") settings[key] = record[key];
  if ((PUSH_FINISHED_MODES as readonly unknown[]).includes(record.finished)) settings.finished = record.finished as PushFinishedMode;
  return settings;
}

/** Whether a device with these settings takes pushes of `kind`: for `finished`, of any chat (`mine` or `asked`). */
export function pushSettingsTake(settings: PushDeviceSettings, kind: PushKind): boolean {
  if (kind === "question") return settings.questions;
  if (kind === "finished") return settings.finished !== "never";
  if (kind === "message") return settings.messages;
  return settings.attention;
}

/** A device token: APNs' hex, FCM's registration token. */
const TOKEN = /^[A-Za-z0-9:_\-.]{8,4096}$/;
/** An iPhone bundle ID or an Android application ID. */
const APP_ID = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/;

/** `PUT /api/push/device`: the app's registration, sent at every start and whenever its token, permission or
 * switches change. `settings` changes only the switches it names; a new device starts with the defaults. */
export const pushDeviceRegistrationSchema = z
  .object({
    platform: z.enum(PUSH_PLATFORMS),
    token: z.string().regex(TOKEN),
    environment: z.enum(PUSH_ENVIRONMENTS).default("production"),
    appId: z.string().max(155).regex(APP_ID),
    appVersion: z.string().trim().min(1).max(40).optional(),
    deviceName: z.string().trim().min(1).max(80),
    permission: z.enum(PUSH_PERMISSIONS),
    settings: pushDeviceSettingsSchema.partial().optional(),
  })
  .strict();
export type PushDeviceRegistration = z.infer<typeof pushDeviceRegistrationSchema>;

/** Why a device gets no pushes now, if it doesn't: the installation sends none (`push_off`) or none to its app or
 * environment (`app_not_configured`), the phone doesn't allow them (`permission`), or APNs or FCM refused its token
 * (`token_invalid`) until the app registers again. */
export const PUSH_DEVICE_SILENCES = ["push_off", "app_not_configured", "permission", "token_invalid"] as const;
export type PushDeviceSilence = (typeof PUSH_DEVICE_SILENCES)[number];

export const pushDeviceSchema = z.object({
  id: z.string(),
  platform: z.enum(PUSH_PLATFORMS),
  deviceName: z.string(),
  appId: z.string(),
  appVersion: z.string().nullable(),
  environment: z.enum(PUSH_ENVIRONMENTS),
  permission: z.enum(PUSH_PERMISSIONS),
  settings: pushDeviceSettingsSchema,
  /** Null when it gets pushes now. */
  silence: z.enum(PUSH_DEVICE_SILENCES).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastSentAt: z.string().nullable(),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;

/** What the app reads of its own device (`GET`/`PUT /api/push/device`). */
export const pushDeviceResponseSchema = z.object({
  device: pushDeviceSchema.nullable(),
  /** Whether this installation sends pushes at all. */
  push: z.object({ available: z.boolean() }),
});
