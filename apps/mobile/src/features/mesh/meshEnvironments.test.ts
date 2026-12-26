import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { pairedEnvironmentsByMachine, unpairedMeshMachines } from "./meshEnvironments";

const machine = (name: string) => ({
  name,
  online: true,
  lastSeen: null,
  viewerOrigin: `https://t3.${name}.mesh.noqer.com`,
});
const environment = (id: string, displayUrl: string) => ({
  environmentId: id as EnvironmentId,
  displayUrl,
});

it("pairs a machine with the environment at its exact viewer origin", () => {
  const paired = pairedEnvironmentsByMachine(
    [machine("z-arch"), machine("z-mac")],
    [
      environment("e1", "https://t3.z-arch.mesh.noqer.com/"),
      environment("e2", "https://192.168.1.10:3773"),
      environment("e3", "https://t3.z-mac.mesh.noqer.com:8443"),
      environment("e4", "not a url"),
    ],
  );
  expect([...paired]).toEqual([["z-arch", "e1"]]);
});

it("lists cached machines without a paired viewer origin, including offline machines", () => {
  const offline = { ...machine("z-mac"), online: false };
  const machines = [machine("z-arch"), offline];
  const paired = environment("e1", "https://t3.z-arch.mesh.noqer.com/path");

  expect(unpairedMeshMachines(machines, [paired])).toEqual([offline]);
  expect(unpairedMeshMachines([machines[0]!], [paired])).toEqual([]);
  expect(unpairedMeshMachines(null, [paired])).toEqual([]);
});
