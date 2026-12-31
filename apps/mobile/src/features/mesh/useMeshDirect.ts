import { useEffect, useState } from "react";

import * as directApi from "./meshDirect";
import type { DirectChangedEvent, DirectStatus } from "./meshDirect.types";

export interface MeshDirectApi {
  readonly getStatus: (url: string) => Promise<DirectStatus | null>;
  readonly onChanged: (listener: (event: DirectChangedEvent) => void) => { remove(): void };
}

const nativeDirectApi: MeshDirectApi = {
  getStatus: directApi.getDirectStatus,
  onChanged: directApi.onDirectChanged,
};

/**
 * The direct-connection status of the environment at `origin`, kept current: read once, and
 * again whenever the native layer says that machine's path or its reason changed. Null until read,
 * on other platforms and for an origin that is not a mesh viewer host.
 */
export function useMeshDirect(
  origin: string,
  api: MeshDirectApi = nativeDirectApi,
): DirectStatus | null {
  const [snapshot, setSnapshot] = useState<{
    readonly origin: string;
    readonly status: DirectStatus;
  } | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the path is decided natively; the effect mirrors it and listens for changes
  useEffect(() => {
    let latest: Promise<DirectStatus | null> | undefined;
    const read = () => {
      const pending = api.getStatus(origin);
      latest = pending;
      void pending.then(
        (status) => {
          if (latest === pending) setSnapshot(status === null ? null : { origin, status });
        },
        () => undefined,
      );
    };
    const subscription = api.onChanged((event) => {
      if (event.origin === origin) read();
    });
    read();
    return () => {
      latest = undefined;
      subscription.remove();
    };
  }, [api, origin]);

  return snapshot?.origin === origin ? snapshot.status : null;
}
