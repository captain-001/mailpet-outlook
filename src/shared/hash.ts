/**
 * Hashing helpers. `selectionHash` is the client's promise of exactly which text
 * was sent, and the server recomputes it, so a tampered or stale selection can
 * never be answered with results that belong to different text.
 *
 * Serialization is fixed and versioned by the contract: no extra whitespace,
 * UTF-8 JSON array of [paragraphId, text] pairs in preview order.
 */
import type { Paragraph } from "./contract.ts";

export function canonicalSelection(paragraphs: Paragraph[]): string {
  return JSON.stringify(paragraphs.map((p) => [p.id, p.text]));
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(digest);
}

export function selectionHash(paragraphs: Paragraph[]): Promise<string> {
  return sha256Hex(canonicalSelection(paragraphs));
}

/** Stable digest of the whole plain-text body; the server only echoes it back. */
export function bodyVersion(bodyText: string): Promise<string> {
  return sha256Hex(bodyText.replace(/\r\n/g, "\n"));
}
