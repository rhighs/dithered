import { type ReactElement, useEffect, useId, useRef, useState } from "react";
import { Button } from "./button.tsx";
import { Field } from "./field.tsx";

export function UrlImport({
  label,
  onImport,
}: {
  label: string;
  onImport: (source: string) => Promise<void>;
}): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  const pending = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const load = async (): Promise<void> => {
    const source = draft.trim();
    if (!source || pending.current) {
      return;
    }

    pending.current = true;
    setBusy(true);
    setError("");

    try {
      await onImport(source);
      if (active.current) {
        setDraft("");
      }
    } catch (cause) {
      if (active.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load this image. Check the URL or upload a file.",
        );
      }
    } finally {
      pending.current = false;
      if (active.current) {
        setBusy(false);
      }
    }
  };

  return (
    <Field id={id} label={label} layout="action" aria-busy={busy}>
      <input
        id={id}
        type="text"
        className="min-h-control-sm w-full min-w-0 rounded-sm border border-border bg-surface px-2 py-1.5 text-fg text-sm focus:border-accent focus:outline-hidden"
        inputMode="url"
        value={draft}
        placeholder="https://"
        disabled={busy}
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setError("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void load();
          }
        }}
      />
      <Button
        variant="ghost"
        size="sm"
        disabled={busy || !draft.trim()}
        aria-label={`Load ${label}`}
        onClick={() => {
          void load();
        }}
      >
        {busy ? "Loading" : "Load"}
      </Button>
      {error ? (
        <p id={`${id}-error`} className="col-span-full text-danger-fg text-xs" role="alert">
          {error}
        </p>
      ) : null}
    </Field>
  );
}
