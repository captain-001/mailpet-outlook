import { createDemoHost } from "./demo.ts";
import { tryCreateOfficeHost } from "./office.ts";
import type { MailHost } from "./types.ts";

export type { MailHost, MailSnapshot, DemoMailSummary } from "./types.ts";
export { locale, timeZone } from "./types.ts";

/**
 * Inside Outlook we use the real mail; anywhere else (local dev, the public
 * demo URL, a plain browser tab) we fall back to a labelled demo inbox so the
 * exact same build can be reviewed without a tenant.
 */
export async function createHost(): Promise<MailHost> {
  // `?demo=1` is the escape hatch for screenshots and for sharing the pane
  // inside another product's iframe without Outlook.
  try {
    if (new URLSearchParams(window.location.search).get("demo") === "1") return createDemoHost();
  } catch {
    /* location unavailable — fall through */
  }
  const office = await tryCreateOfficeHost();
  if (office) return office;
  return createDemoHost();
}
