import type { ReactElement } from "react";
import { Button } from "./button.tsx";

export function ErrorScreen(): ReactElement {
  return (
    <main className="grid min-h-full place-items-center bg-canvas p-safe-4">
      <div
        role="alert"
        className="grid max-w-80 justify-items-start gap-3 rounded-lg border border-border bg-surface p-4 shadow-md"
      >
        <h1 className="font-semibold text-lg">The studio stopped working</h1>
        <p className="text-fg-2">
          An error kept the page from being drawn. Reload to open your last saved design.
        </p>
        <Button onClick={() => location.reload()}>Reload</Button>
      </div>
    </main>
  );
}
