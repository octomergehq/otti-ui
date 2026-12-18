/** What the first model request that included an image did with it:
 * `attached` it; found it `identical` to an image
 * already in the model's context, so attached nothing new (a re-read); left
 * it out because it did not fit the conversation's media budget
 * (`overBudget`); or could not load it (`unavailable`, with the reason for the
 * owner). Absent when no model request has included it yet. */
export type SessionImageDelivery =
  | { status: "attached" | "identical" | "overBudget" }
  | { status: "unavailable"; reason?: string };

/** An image of a conversation's recorded history: read by a tool, returned
 * by an MCP server or attached by the user. A reference does not prove
 * that a model consumed it; `delivery` says what its model request decided. */
export type SessionImage = {
  id: string;
  /** Where the browser loads the image. With `stored`, the server's copy;
   * otherwise the file on the worker its record names, which only the owner
   * reads. Null when this reader has neither. */
  url: string | null;
  /** `url` serves the copy the server stored for the model: the bytes the
   * model received, fitted within its limits and possibly re-encoded, so they
   * do not hash to `sha256`. It stays available while the conversation
   * exists, and browsers cache it as immutable. */
  stored: boolean;
  /** Hex SHA-256 of the source bytes the reference recorded: views with the
   * same digest are the same image. */
  sha256: string;
  /** The owner's link to the worker file of a stored image, for "Open
   * original" when the stored copy is smaller than the original. */
  originalUrl?: string;
  file: string;
  source: "read" | "screenshot" | "mcp" | "attachment";
  createdAt: string;
  /** The original image's size, when recorded. */
  width?: number;
  height?: number;
  /** The type of the bytes at `url`. */
  mediaType?: string;
  /** The stored copy's size and type: what the model received. */
  delivered?: { width: number; height: number; mediaType: string };
  delivery?: SessionImageDelivery;
};

export type SessionImagesPage = {
  images: SessionImage[];
  /** May be present on an empty page when malformed references were skipped. */
  nextCursor: string | null;
};
