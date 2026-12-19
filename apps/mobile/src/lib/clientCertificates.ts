import { msg, getMessages } from "gt-react-native";

import type {
  ClientCertificateIdentityProblem,
  ClientCertificateStatus,
  ClientCertificateSubscription,
  ClientCertificateTransferInput,
} from "./clientCertificates.types";

// Client certificates are Android-only (clientCertificates.android.ts). Elsewhere every
// destination keeps its existing transport.
const unsupported = async (): Promise<never> => {
  const m = await getMessages();
  throw new Error(m(msg("Client certificates are only supported on Android.")));
};

export const clientCertificatesAvailable = false;
export const selectedClientCertificate = (_url: string): string | null => null;
export const onClientCertificateChange = (
  _listener: () => void,
): ClientCertificateSubscription => ({
  remove() {},
});
export const clientCertificateStatus = (_url: string): Promise<ClientCertificateStatus | null> =>
  Promise.resolve(null);
export const onClientCertificateIdentityProblem = (
  _listener: (problem: ClientCertificateIdentityProblem) => void,
): ClientCertificateSubscription => ({
  remove() {},
});
export const chooseClientCertificate = (_url: string): Promise<string | null> => unsupported();
export const removeClientCertificate = (_url: string): Promise<void> => unsupported();
export const assignMeshClientCertificate = (_url: string, _alias: string): Promise<boolean> =>
  unsupported();
export const releaseMeshClientCertificate = (_url: string): Promise<boolean> => unsupported();
export const meshClientCertificateOrigins = (): readonly string[] => [];
export const transferWithClientCertificate = async (
  _input: ClientCertificateTransferInput,
): Promise<{ status: number } | null> => null;
