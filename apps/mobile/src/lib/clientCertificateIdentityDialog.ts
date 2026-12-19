import { msg, getMessages } from "gt-react-native";

import * as Dialog from "../components/ui/Dialog";
import { type MessageResolver } from "../i18n/messages";

function identityChoiceMessage(origin: string, reason: string, m: MessageResolver): string {
  if (reason === "missing")
    return m(
      msg`${{ origin }} needs a client certificate: the saved one is no longer available. Choose it again?`,
    );
  if (reason === "expired")
    return m(
      msg`${{ origin }} needs a client certificate: the saved one is expired. Choose it again?`,
    );
  if (reason === "invalid")
    return m(
      msg`${{ origin }} needs a client certificate: the saved one is invalid. Choose it again?`,
    );
  return m(
    msg`${{ origin }} needs a client certificate: the saved one is ${{ reason }}. Choose it again?`,
  );
}

/**
 * An alert, not a confirm: the Android dialog host reports a replaced alert through `onDismiss`,
 * while a replaced confirm is dropped without an answer and would leave the prompt waiting forever.
 */
export async function confirmIdentityChoice(origin: string, reason: string): Promise<boolean> {
  const m = await getMessages();
  return new Promise((resolve) => {
    Dialog.alert(
      m(msg("Client certificate needed")),
      identityChoiceMessage(origin, reason, m),
      [
        { text: m(msg("Not now")), style: "cancel", onPress: () => resolve(false) },
        {
          text: m(msg({ context: "button, opens the certificate picker" })`Choose`),
          onPress: () => resolve(true),
        },
      ],
      { onDismiss: () => resolve(false) },
    );
  });
}
