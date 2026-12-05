import { useState } from "react";
import type { GridNode } from "../../spec";
import { parseNumber } from "./Field";
import { formatNumber } from "./format";

type Props = { node: GridNode; value: number[]; onChange: (value: number[]) => void };

function Cell({
  value,
  label,
  onCommit,
}: {
  value: number;
  label: string;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      className="tabular h-8 w-full min-w-0 rounded-control bg-fill-track px-2.5 text-right text-footnote text-label outline-none focus:bg-surface focus:shadow-[0_0_0_1px_var(--color-fill)]"
      value={draft ?? formatNumber(value, Number.isInteger(value) ? 0 : undefined)}
      onChange={(event) => {
        setDraft(event.target.value);
        const parsed = parseNumber(event.target.value);
        if (parsed !== null) onCommit(parsed);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export function Grid({ node, value, onChange }: Props) {
  const columns = `minmax(0,1fr) repeat(${node.cols.length}, minmax(0,1fr))`;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-footnote text-label-secondary">{node.label}</span>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: columns }}>
        <span />
        {node.cols.map((col) => (
          <span key={`col-${col}`} className="truncate text-right text-caption text-label-tertiary">
            {col}
          </span>
        ))}
        {node.rows.map((row, r) => (
          <div key={`row-${row}`} className="contents">
            <span className="self-center truncate text-caption text-label-tertiary">{row}</span>
            {node.cols.map((col, c) => {
              const index = r * node.cols.length + c;
              return (
                <Cell
                  key={`cell-${col}`}
                  label={`${row}, ${col}`}
                  value={value[index] ?? 0}
                  onCommit={(next) => onChange(value.map((v, i) => (i === index ? next : v)))}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
