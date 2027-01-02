import { useAtomValue } from "@effect/atom-react";
import { AVAILABLE_CONNECTION_STATE } from "@t3tools/client-runtime/connection";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useGT, useMessages } from "gt-react-native";
import { View } from "react-native";

import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { environmentCatalog } from "../../connection/catalog";
import { clientCertificateSelectionMessage } from "../../lib/clientCertificateExpiry";
import { ClientCertificateSelectAgain } from "./ClientCertificateSelectAgain";
import { explainConnectionError, hostOfAddress } from "./localNetworkLogic";
import { useClientCertificateStatus } from "./useClientCertificateStatus";
import { useLocalNetworkAccess } from "./useLocalNetworkAccess";

/** What the fork knows about why a saved environment cannot be reached. */
export function useEnvironmentReachProblem(
  environmentId: EnvironmentId,
  displayUrl: string,
  enabled: boolean,
) {
  const m = useMessages();
  const { attempt } = AsyncResult.getOrElse(
    useAtomValue(environmentCatalog.stateAtom(environmentId)),
    () => AVAILABLE_CONNECTION_STATE,
  );
  const { status } = useClientCertificateStatus(displayUrl, attempt);
  const localNetwork = useLocalNetworkAccess().state ?? "not-required";
  return {
    /** Set while the saved certificate cannot be presented; it replaces the connection error. */
    certificateProblem: enabled ? clientCertificateSelectionMessage(status, m) : null,
    /** Android 17 drops local traffic without the permission, which only looks like a timeout. */
    explain: (text: string, rawError: string | null): string =>
      explainConnectionError(text, hostOfAddress(displayUrl), localNetwork, m, rawError) ?? text,
  };
}

/** A saved certificate that cannot be presented, with the picker to select it again. */
export function CertificateProblemRow(props: {
  readonly problem: string;
  readonly url: string;
  readonly onSelected: () => void;
}) {
  const gt = useGT();
  return (
    <View>
      <ListRowLayout
        icon="exclamationmark.triangle"
        label={gt`Client certificate needed`}
        description={props.problem}
        descriptionTone="danger"
      />
      <ClientCertificateSelectAgain url={props.url} onSelected={props.onSelected} />
    </View>
  );
}
