import { Button } from "../../components/ui";
import type { AiChatShellKind } from "../../lib/ai-chat/ai-chat-related";

export function ChatStatusPrimary({ shell, onRetry, connectionHref }: {
  shell: AiChatShellKind;
  onRetry: () => void;
  connectionHref: string;
}) {
  switch (shell) {
    case "error":
      return <Button variant="primary" type="button" onClick={onRetry}>Retry</Button>;
    case "auth_required":
      return <Button as="a" variant="primary" href="/signin">Sign in</Button>;
    case "setup":
      return <Button as="a" variant="primary" href={connectionHref}>Connect AI</Button>;
    case "loading":
    case "empty":
    case "ready":
      return null;
    default: {
      const exhaustive: never = shell;
      return exhaustive;
    }
  }
}
