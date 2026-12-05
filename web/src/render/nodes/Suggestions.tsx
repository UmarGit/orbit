import type { SuggestNode } from "../../spec";

type Props = { items: SuggestNode[]; disabled: boolean; onPick: (text: string) => void };

export function Suggestions({ items, disabled, onPick }: Props) {
  if (items.length === 0) return null;
  return (
    <fieldset className="flex min-w-0 flex-wrap gap-2" aria-label="Next steps">
      {items.slice(0, 3).map((item) => (
        <button
          key={item.id}
          type="button"
          disabled={disabled}
          onClick={() => onPick(item.text)}
          className="rounded-pill bg-fill-track px-3 py-1.5 text-footnote text-label-secondary transition-colors hover:bg-fill hover:text-label disabled:opacity-40"
        >
          {item.text}
        </button>
      ))}
    </fieldset>
  );
}
