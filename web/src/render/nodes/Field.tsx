import { useId, useState } from "react";

type Props = {
  label: string;
  text: string;
  unit?: string | undefined;
  parse: (draft: string) => boolean;
};

export function Field({ label, text, unit, parse }: Props) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex h-full items-center justify-between gap-4 text-footnote">
      <label htmlFor={id} className="truncate text-label-secondary">
        {label}
      </label>
      <span className="flex h-8 w-28 shrink-0 items-center rounded-control bg-fill-track px-2.5 focus-within:bg-surface focus-within:shadow-[0_0_0_1px_var(--color-fill)]">
        <input
          id={id}
          inputMode="decimal"
          className="tabular min-w-0 flex-1 bg-transparent text-right text-label outline-none"
          value={draft ?? text}
          onChange={(event) => {
            setDraft(event.target.value);
            parse(event.target.value);
          }}
          onBlur={() => setDraft(null)}
        />
        {unit ? <span className="ml-1 text-label-tertiary">{unit}</span> : null}
      </span>
    </div>
  );
}

export function parseNumber(text: string): number | null {
  const cleaned = text.replaceAll(",", "").replaceAll("_", "").trim();
  if (cleaned === "") return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function parseList(text: string): number[] | null {
  const parts = text.split(",").map((part) => part.trim());
  if (parts.some((part) => part === "")) return null;
  const values = parts.map(Number);
  return values.every(Number.isFinite) ? values : null;
}
