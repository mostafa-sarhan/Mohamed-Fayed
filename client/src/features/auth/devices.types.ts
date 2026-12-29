/** A device in the refusal's list, or in the signed-in device list. */
export type DeviceSummary = {
  /** The session's id — what the server acts on. */
  id: string;
  label: string;
  lastSeenAt: string;
  /**
   * The server's guess that this one is this browser, left behind: same
   * label, untouched for a day. Optional, because the signed-in device list
   * does not ask the question — there is nothing to choose between there.
   */
  suggested?: boolean;
};

export type DeviceEntry = DeviceSummary & {
  createdAt: string;
  /** True for the browser asking. */
  current: boolean;
};

/** What the sign-in pages hand to the device page through router state. */
export type DeviceLimitState = {
  devices: DeviceSummary[];
  /** Already checked as a safe relative path. */
  next: string;
};
