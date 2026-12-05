import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, type ReactNode, useState } from "react";
import { quickFade } from "../motion";
import { Glyph } from "./Glyph";

type Props = {
  placeholder: string;
  label: string;
  disabled?: boolean;
  onSubmit: (text: string) => void;
  leading?: (typing: boolean) => ReactNode;
  className?: string;
};

export function Composer({
  placeholder,
  label,
  disabled = false,
  onSubmit,
  leading,
  className,
}: Props) {
  const [text, setText] = useState("");
  const typing = text.trim().length > 0;
  const ready = typing && !disabled;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    onSubmit(text.trim());
    setText("");
  };

  return (
    <form
      onSubmit={submit}
      className={`relative flex h-(--size-composer) items-center gap-2.5 rounded-pill bg-surface pr-2 ${
        leading ? "pl-3" : "pl-5"
      } shadow-float ${className ?? ""}`}
    >
      {leading?.(typing)}
      <input
        className="h-full min-w-0 flex-1 bg-transparent text-body text-label outline-none placeholder:text-label-tertiary disabled:cursor-default"
        placeholder={disabled ? "" : placeholder}
        aria-label={label}
        value={text}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="grid size-9 shrink-0 place-items-center">
        <AnimatePresence initial={false}>
          {ready ? (
            <motion.button
              key="send"
              type="submit"
              aria-label="Send"
              className="grid size-9 place-items-center rounded-pill bg-label text-surface"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={quickFade}
            >
              <Glyph name="arrowUp" size={16} />
            </motion.button>
          ) : null}
        </AnimatePresence>
      </div>
    </form>
  );
}
