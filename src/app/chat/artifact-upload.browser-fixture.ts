import { expect } from "bun:test";

/** In-memory chunk protocol for composer fixtures; native storage is tested separately. */
export function artifactUploadFixture(onComplete: (sessionId: string, filename: string, bytes: Buffer) => void) {
  const transfers = new Map<string, { filename: string; size: number; bytes: Buffer; completed: boolean }>();
  return {
    reset: () => transfers.clear(),
    handle(sessionId: string, body: Record<string, any>): Response {
      const key = `${sessionId}:${body.transferId}`;
      if (body.op === "begin" && !transfers.has(key)) {
        transfers.set(key, { filename: body.filename, size: body.size, bytes: Buffer.alloc(0), completed: false });
      }
      const transfer = transfers.get(key);
      expect(transfer).toBeDefined();
      if (!transfer) throw new Error("Unknown fixture transfer");
      if (body.op === "write") {
        const bytes = Buffer.from(body.base64, "base64");
        expect(bytes.length).toBeLessThanOrEqual(512 * 1024);
        expect(new Bun.CryptoHasher("sha256").update(bytes).digest("hex")).toBe(body.sha256);
        expect(body.offset).toBe(transfer.bytes.length);
        transfer.bytes = Buffer.concat([transfer.bytes, bytes]);
      }
      if (body.op === "finish") {
        expect(transfer.bytes.length).toBe(transfer.size);
        if (!transfer.completed) onComplete(sessionId, transfer.filename, transfer.bytes);
        transfer.completed = true;
      }
      return Response.json({
        transferId: body.transferId,
        nextOffset: transfer.bytes.length,
        state: transfer.completed ? "completed" : "pending",
        ...(transfer.completed ? { uploaded: [{ filename: transfer.filename }] } : {}),
      }, { status: body.op === "finish" ? 201 : 200 });
    },
  };
}
