import { useCallback, useEffect, useRef, useState } from "react";
import { deleteDevice, getDevices } from "./devices.api";
import type { DeviceEntry } from "./devices.types";

type State = {
  devices: DeviceEntry[];
  loading: boolean;
  /** Which device is being signed out, so only its own pill goes quiet. */
  removing: string | null;
  /**
   * What went wrong, kept as the error itself rather than as the sentence it
   * turns into. The list works the wording out when it draws it, from the
   * language being read, so a message already on screen changes language with
   * the page rather than being stuck in the one it was born in.
   */
  failure: unknown;
};

const EMPTY: State = { devices: [], loading: true, removing: null, failure: null };

/**
 * The signed-in device list, and signing one of them out.
 *
 * Reloads from the server after a removal rather than editing the list in
 * place: the server is the one that knows what is still active, and a list
 * that disagrees with it would be worse than a moment's wait.
 */
export function useDevices() {
  const [state, setState] = useState<State>(EMPTY);

  // Stops a reply that arrives after the page has gone from writing state.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (): Promise<void> => {
    try {
      const devices = await getDevices();
      if (mounted.current) {
        setState((previous) => ({ ...previous, devices, loading: false }));
      }
    } catch (error) {
      if (mounted.current) {
        setState((previous) => ({ ...previous, loading: false, failure: error }));
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = useCallback(
    async (id: string): Promise<void> => {
      setState((previous) => ({ ...previous, removing: id, failure: null }));
      try {
        await deleteDevice(id);
        await load();
      } catch (error) {
        if (mounted.current) {
          setState((previous) => ({ ...previous, failure: error }));
        }
      } finally {
        if (mounted.current) setState((previous) => ({ ...previous, removing: null }));
      }
    },
    [load],
  );

  return { ...state, remove };
}
