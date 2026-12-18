import type { JSONRPCMessage, Transport } from "@modelcontextprotocol/client";
import { JSONRPCMessageSchema } from "@modelcontextprotocol/core";

/**
 * The host end of a view's postMessage channel. Unlike the SDK's
 * `PostMessageTransport`, it accepts messages only from the sandbox frame's
 * window *and* the sandbox origin, and posts only to the sandbox origin, so a
 * view that navigated its frame elsewhere neither receives nor injects
 * messages. Every accepted message is still untrusted view input.
 */
export function acceptSandboxMessage(
  event: Pick<MessageEvent, "source" | "origin" | "data">,
  frameWindow: Window | null,
  origin: string,
): JSONRPCMessage | null {
  if (!frameWindow || event.source !== frameWindow || event.origin !== origin) return null;
  const parsed = JSONRPCMessageSchema.safeParse(event.data);
  return parsed.success ? (parsed.data as JSONRPCMessage) : null;
}

export class SandboxFrameTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: <T extends JSONRPCMessage>(message: T) => void;
  private started = false;
  private closed = false;

  constructor(
    private readonly frame: HTMLIFrameElement,
    private readonly origin: string,
  ) {}

  private readonly listener = (event: MessageEvent) => {
    const message = acceptSandboxMessage(event, this.frame.contentWindow, this.origin);
    if (message) this.onmessage?.(message);
  };

  async start(): Promise<void> {
    if (this.started) throw new Error("Transport already started");
    this.started = true;
    window.addEventListener("message", this.listener);
  }

  async send(message: JSONRPCMessage): Promise<void> {
    const target = this.frame.contentWindow;
    if (this.closed || !target) throw new Error("The view is no longer available");
    target.postMessage(message, this.origin);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener("message", this.listener);
    this.onclose?.();
  }
}
