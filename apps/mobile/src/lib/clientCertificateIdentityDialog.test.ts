import { beforeEach, expect, it, vi } from "vite-plus/test";

const alert = vi.hoisted(() => vi.fn());
vi.mock("../components/ui/Dialog", () => ({ alert }));

import { confirmIdentityChoice } from "./clientCertificateIdentityDialog";

type AlertArgs = [
  string,
  string,
  { text: string; onPress: () => void }[],
  { onDismiss: () => void },
];

beforeEach(() => alert.mockReset());

// The dialog resolves its copy in the current language first, so it opens a tick later.
async function shown(call = 0) {
  await vi.waitFor(() => expect(alert.mock.calls.length).toBeGreaterThan(call));
  return alert.mock.calls[call] as AlertArgs;
}

it("names the origin and why the saved certificate is unusable", async () => {
  void confirmIdentityChoice("https://t3.example/", "missing");
  expect((await shown())[1]).toBe(
    "https://t3.example/ needs a client certificate: the saved one is no longer available. Choose it again?",
  );
  void confirmIdentityChoice("https://t3.example/", "expired");
  expect((await shown(1))[1]).toContain("the saved one is expired");
});

it("resolves true on Choose and false on Not now", async () => {
  const choose = confirmIdentityChoice("https://t3.example/", "missing");
  (await shown())[2].find((button) => button.text === "Choose")?.onPress();
  await expect(choose).resolves.toBe(true);
  alert.mockReset();
  const decline = confirmIdentityChoice("https://t3.example/", "missing");
  (await shown())[2].find((button) => button.text === "Not now")?.onPress();
  await expect(decline).resolves.toBe(false);
});

it("resolves false when another dialog replaces it, so the prompt is not stuck waiting", async () => {
  const replaced = confirmIdentityChoice("https://t3.example/", "missing");
  (await shown())[3].onDismiss();
  await expect(replaced).resolves.toBe(false);
});
