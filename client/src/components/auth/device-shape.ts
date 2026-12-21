/**
 * Which glyph a device label gets.
 *
 * Matched on the label the server already built ("Safari on iPhone") rather
 * than on a user agent: the parsing was done once, on the server, and doing it
 * again here would be two sets of rules to keep in step.
 */
const HANDHELD = [/\biPhone\b/i, /\bAndroid\b/i, /\biPad\b/i];

export function isHandheld(label: string): boolean {
  return HANDHELD.some((pattern) => pattern.test(label));
}
