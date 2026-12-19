import { msg, mSource } from "gt-react-native";

import { type MessageResolver } from "../../i18n/messages";
import type { MeshProblem } from "./useMeshMachines";

const HUB_HOST = "hub.mesh.noqer.com";

export function problemTitle(
  kind: "no-certificate" | "refused" | "unavailable",
  resolve: MessageResolver = mSource,
) {
  switch (kind) {
    case "no-certificate":
      return resolve(msg("Choose your mesh identity"));
    case "refused":
      return resolve(msg("The hub refused this certificate"));
    case "unavailable":
      return resolve(msg("Can't reach the hub"));
  }
}

export function problemDetail(problem: MeshProblem, resolve: MessageResolver = mSource) {
  switch (problem.kind) {
    case "no-certificate":
      return (
        problem.message ??
        resolve(
          msg`${{ host: HUB_HOST }} lists your machines for the client certificate installed on this phone. Select it to continue.`,
        )
      );
    case "refused":
      return resolve(
        msg`${{ host: HUB_HOST }} answered HTTP ${{ status: String(problem.status) }}: this certificate is not admitted. Select another one if you have it.`,
      );
    case "unavailable":
      return problem.message;
  }
}
