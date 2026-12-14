import { type ReactElement, useEffect, useId, useRef, useState } from "react";
import { imageSourceFromFile, imageSourceFromUrl } from "../image.ts";
import { Ic } from "./controls.tsx";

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
    <div className="fld authoring-draft" aria-busy={busy}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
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
      <button
        type="button"
        className="go ghost sm"
        disabled={busy || !draft.trim()}
        aria-label={`Load ${label}`}
        onClick={() => {
          void load();
        }}
      >
        {busy ? "Loading" : "Load"}
      </button>
      {error ? (
        <p
          id={`${id}-error`}
          className="hint authoring-error"
          style={{ gridColumn: "1 / -1" }}
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ImageSourceField({
  label,
  value,
  onChange,
  max = 1024,
  revision,
}: {
  label: string;
  value: string;
  onChange: (src: string) => void;
  max?: number;
  revision?: string;
}): ReactElement {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  const pending = useRef(false);
  const latest = useRef({ value, revision, onChange, epoch: 0 });
  const epoch =
    latest.current.epoch +
    (latest.current.value !== value || latest.current.revision !== revision ? 1 : 0);
  latest.current = { value, revision, onChange, epoch };

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    void value;
    void revision;
    setError("");
  }, [value, revision]);

  const accept = async (read: () => Promise<string>): Promise<void> => {
    if (pending.current) {
      throw new Error("Wait for the current image to finish loading.");
    }

    const target = latest.current.epoch;
    pending.current = true;
    setBusy(true);
    setError("");

    try {
      const source = await read();
      if (!active.current) {
        return;
      }

      if (latest.current.epoch !== target) {
        throw new Error(
          "This image or document changed while the image loaded. Load it again for the current target.",
        );
      }

      latest.current.onChange(source);
    } finally {
      pending.current = false;
      if (active.current) {
        setBusy(false);
      }
    }
  };

  return (
    <div className="fld" aria-busy={busy}>
      <label htmlFor={id}>{label}</label>
      <div className="imgpick">
        {/^(?:data:image\/|https?:\/\/)/i.test(value) ? <img src={value} alt="" /> : null}
        <button
          type="button"
          className="go ghost sm"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <Ic name="upload" size={12} />{" "}
          {busy ? "Loading image" : value ? "Replace image" : "Choose image"}
        </button>
        {value ? (
          <button
            type="button"
            className="go ghost sm"
            disabled={busy}
            aria-label={`Remove ${label}`}
            onClick={() => {
              setError("");
              onChange("");
            }}
          >
            <Ic name="x" size={12} /> Remove
          </button>
        ) : null}
      </div>
      <input
        id={id}
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={`${label} file`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            void accept(() => imageSourceFromFile(file, max)).catch((cause) => {
              if (active.current) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "Could not load this image. Choose another file.",
                );
              }
            });
          }
        }}
      />
      <UrlImport
        key={epoch}
        label={`${label} URL`}
        onImport={(source) => accept(() => imageSourceFromUrl(source, max))}
      />
      {error ? (
        <p className="hint authoring-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
