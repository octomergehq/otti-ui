/**
 * The phone apps' push devices and notifications, and what the desktop app notifies of: the shapes the apps, the web's
 * Settings and the server share.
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

/** What the desktop app asks the server for (`GET /api/desktop/notices`): the same, and what the user has to do (`todo`), which
 * the phones hear of as a question. */
export const DESKTOP_NOTICE_KINDS = [...PUSH_KINDS, "todo"] as const;
export type DesktopNoticeKind = (typeof DESKTOP_NOTICE_KINDS)[number];
export const desktopNoticeSchema = z.object({
  /** The same whenever the notice is told again. */
  id: z.string(),
  kind: z.enum(DESKTOP_NOTICE_KINDS),
  sessionId: z.string(),
  /** The chat's name. */
  title: z.string(),
  /** The question, what there is to do ("To do: …"), the agent's message, the start of its last reply, or why the chat
   * stopped: plain text, of several lines at times. */
  body: z.string(),
  /** The agent's message, which its chat shows in full when it is opened with it (`?notification=`). */
  notificationId: z.string().optional(),
  /** The to-do it tells of, which its chat shows unfolded when it is opened with it. */
  todoId: z.string().optional(),
});
export type DesktopNotice = z.infer<typeof desktopNoticeSchema>;

/** A device's switches. `enabled` is the one over all of them: off, the device is told nothing of the user's chats, and the
 * others keep what they say. `insteadOfEmail`: while the device takes a kind, that kind's emails are not sent. */
export const pushDeviceSettingsSchema = z
  .object({
    enabled: z.boolean(),
    questions: z.boolean(),
    finished: z.boolean(),
    messages: z.boolean(),
    attention: z.boolean(),
    insteadOfEmail: z.boolean(),
  })
  .strict();
export type PushDeviceSettings = z.infer<typeof pushDeviceSettingsSchema>;

export const PUSH_DEVICE_DEFAULT_SETTINGS: PushDeviceSettings = Object.freeze({
  enabled: true,
  questions: true,
  finished: true,
  messages: true,
  attention: true,
  insteadOfEmail: true,
});

/** Persisted settings are untrusted: what doesn't parse falls back to the defaults, field by field. */
export function readPushDeviceSettings(value: unknown): PushDeviceSettings {
  const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const settings = { ...PUSH_DEVICE_DEFAULT_SETTINGS };
  for (const key of ["enabled", "questions", "finished", "messages", "attention", "insteadOfEmail"] as const) if (typeof record[key] === "boolean") settings[key] = record[key];
  return settings;
}

/** Whether a device with these settings takes pushes of `kind`. */
export function pushSettingsTake(settings: PushDeviceSettings, kind: PushKind): boolean {
  if (!settings.enabled) return false;
  if (kind === "question") return settings.questions;
  if (kind === "finished") return settings.finished;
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
