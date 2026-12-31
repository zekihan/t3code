import * as SecureStore from "expo-secure-store";

import {
  readCachedMeshMachines,
  serializeMeshMachines,
  type CachedMeshMachines,
  type MeshMachine,
} from "./meshMachines";

const MESH_MACHINES_KEY = "t3mesh.machines";
const listeners = new Set<(machines: readonly MeshMachine[]) => void>();

/** The last list the hub returned, so the screen has something to show before the hub answers. */
export async function loadCachedMeshMachines(): Promise<CachedMeshMachines | null> {
  try {
    return readCachedMeshMachines(await SecureStore.getItemAsync(MESH_MACHINES_KEY));
  } catch {
    return null;
  }
}

export function watchCachedMeshMachines(
  onChange: (machines: readonly MeshMachine[] | null) => void,
) {
  let pending = true;
  const receive = (machines: readonly MeshMachine[]) => {
    pending = false;
    onChange(machines);
  };
  listeners.add(receive);
  void loadCachedMeshMachines().then((cached) => {
    if (pending) onChange(cached?.machines ?? null);
  });
  return () => {
    pending = false;
    listeners.delete(receive);
  };
}

export async function saveCachedMeshMachines(
  machines: readonly MeshMachine[],
  checkedAt: number,
): Promise<void> {
  try {
    await SecureStore.setItemAsync(MESH_MACHINES_KEY, serializeMeshMachines(machines, checkedAt));
  } catch {
    // The cache only speeds up the next open.
    return;
  }
  for (const listener of listeners) listener(machines);
}
