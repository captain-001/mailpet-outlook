/**
 * Turning an email body into paragraphs the user can inspect and edit.
 *
 * Two rules matter more than cleverness:
 *   1. quoted history and signatures are excluded by default — they are not the
 *      user's task, and sending them wastes context and invites wrong evidence;
 *   2. any exclusion is visible in the UI, never silent.
 */
import type { Paragraph } from "../../api/_lib/shared/contract.ts";

export type ExclusionReason = "quote" | "signature";

export interface ParsedParagraph {
  paragraph: Paragraph;
  exclusion: ExclusionReason | null;
}

const QUOTE_MARKERS: RegExp[] = [
  /^-{2,}\s*(原始邮件|original message)\s*-{2,}$/i,
  /^(发件人|from)\s*[:：]/i,
  /^(发送时间|sent)\s*[:：]/i,
  /^在.+写道\s*[:：]?$/,
  /^on\s.+wrote\s*:$/i,
  /^-{2,}\s*forwarded message\s*-{2,}$/i,
];

const SIGNATURE_MARKERS: RegExp[] = [/^--\s*$/, /^—\s*$/, /^_{5,}$/];

function isQuoteStart(line: string): boolean {
  return line.startsWith(">") || QUOTE_MARKERS.some((re) => re.test(line.trim()));
}

function isSignatureStart(line: string, index: number, total: number): boolean {
  if (SIGNATURE_MARKERS.some((re) => re.test(line.trim()))) return true;
  // A sign-off near the end of the mail ("此致 / 祝好 / Best regards") starts the signature.
  if (index >= total - 4 && /^(此致|祝好|顺颂|敬礼|best regards|kind regards|regards|thanks|cheers)[,，!！。]*$/i.test(line.trim())) {
    return true;
  }
  return false;
}

/**
 * Split into blocks separated by blank lines. Paragraph ids are assigned in
 * reading order (P1, P2, …) over included text only, so ids sent to the model
 * always exist in what the model actually received.
 */
export function parseMailBody(bodyText: string): { paragraphs: ParsedParagraph[]; excluded: ParsedParagraph[] } {
  const text = bodyText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = text.split("\n");
  const blocks: Array<{ lines: string[]; exclusion: ExclusionReason | null }> = [];
  let current: string[] = [];
  let exclusion: ExclusionReason | null = null;

  const flush = () => {
    const kept = current.map((line) => line.replace(/\s+$/, "")).filter((line) => line.trim().length > 0);
    if (kept.length > 0) blocks.push({ lines: kept, exclusion });
    current = [];
  };

  lines.forEach((line, index) => {
    if (exclusion !== "quote" && isQuoteStart(line)) {
      flush();
      exclusion = "quote";
    } else if (exclusion !== "quote" && exclusion !== "signature" && isSignatureStart(line, index, lines.length)) {
      flush();
      exclusion = "signature";
    }

    if (line.trim() === "") {
      flush();
      return;
    }
    current.push(line);
  });
  flush();

  const paragraphs: ParsedParagraph[] = [];
  const excluded: ParsedParagraph[] = [];
  for (const block of blocks) {
    const body = block.lines.join("\n").trim();
    if (!body) continue;
    const entry: ParsedParagraph = { paragraph: { id: "", text: body }, exclusion: block.exclusion };
    if (block.exclusion) {
      entry.paragraph.id = `X${excluded.length + 1}`;
      excluded.push(entry);
    } else {
      entry.paragraph.id = `P${paragraphs.length + 1}`;
      paragraphs.push(entry);
    }
  }
  return { paragraphs, excluded };
}

/** Keep only blocks that fit the contract limits, so a huge mail cannot 413 by surprise. */
export function clampParagraphs(paragraphs: ParsedParagraph[], maxParagraphs: number, maxCodePoints: number): ParsedParagraph[] {
  const result: ParsedParagraph[] = [];
  let codePoints = 0;
  const renumber: ParsedParagraph[] = [];
  for (const entry of paragraphs) {
    const length = [...entry.paragraph.text].length;
    if (renumber.length >= maxParagraphs || codePoints + length > maxCodePoints) break;
    codePoints += length;
    renumber.push(entry);
  }
  renumber.forEach((entry, index) => {
    result.push({ ...entry, paragraph: { ...entry.paragraph, id: `P${index + 1}` } });
  });
  return result;
}
