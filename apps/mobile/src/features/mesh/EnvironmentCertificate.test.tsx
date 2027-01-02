import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  status: null as { state: string; notAfter: number | null } | null,
  localNetwork: "not-required",
}));

vi.mock("@effect/atom-react", () => ({ useAtomValue: () => undefined }));
vi.mock("effect/reactivity/AsyncResult", () => ({
  getOrElse: (_result: unknown, fallback: () => unknown) => fallback(),
}));
vi.mock("../../connection/catalog", () => ({
  environmentCatalog: { stateAtom: () => null },
}));
vi.mock("react-native", () => ({ View: () => null }));
vi.mock("../../components/ui/ListRowLayout", () => ({ ListRowLayout: () => null }));
vi.mock("./ClientCertificateSelectAgain", () => ({ ClientCertificateSelectAgain: () => null }));
vi.mock("./useClientCertificateStatus", () => ({
  useClientCertificateStatus: () => ({ alias: "phone", status: mocks.status }),
}));
vi.mock("./useLocalNetworkAccess", () => ({
  useLocalNetworkAccess: () => ({ state: mocks.localNetwork }),
}));

import { useEnvironmentReachProblem } from "./EnvironmentCertificate";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: ReturnType<typeof useEnvironmentReachProblem>;
function Probe(props: { readonly url: string; readonly enabled: boolean }) {
  const value = useEnvironmentReachProblem(EnvironmentId.make("machine"), props.url, props.enabled);
  useLayoutEffect(() => {
    latest = value;
  });
  return null;
}

function read(url: string, enabled = true) {
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Probe url={url} enabled={enabled} />));
  act(() => root.unmount());
  return latest;
}

beforeEach(() => {
  mocks.status = null;
  mocks.localNetwork = "not-required";
});

it("asks for the certificate again only while the environment is used", () => {
  mocks.status = { state: "missing", notAfter: null };
  const url = "https://t3.z-arch.mesh.noqer.com";
  expect(read(url).certificateProblem).toBe(
    "The saved certificate is no longer available. Select it again.",
  );
  expect(read(url, false).certificateProblem).toBeNull();
  mocks.status = { state: "valid", notAfter: null };
  expect(read(url).certificateProblem).toBeNull();
});

it("names the missing local network permission behind a timeout on a local address", () => {
  mocks.localNetwork = "denied";
  expect(read("http://192.168.1.10:3773").explain("Bağlanılamıyor", "Connection timed out")).toBe(
    "Local network access denied. Allow it in Settings.",
  );
  expect(read("https://example.com").explain("Can't connect", "Connection timed out")).toBe(
    "Can't connect",
  );
});
