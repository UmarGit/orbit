import { motion } from "motion/react";
import { quickFade } from "../../motion";
import { parseSpec } from "../../spec";
import { useTools } from "../../store/tools";
import { Orb } from "../../ui/Orb";
import { greetingFor } from "../greeting";

export function Home() {
  const tools = useTools((state) => state.tools);
  const open = useTools((state) => state.open);

  return (
    <motion.main
      className="flex min-h-dvh flex-col items-center justify-center px-12 pb-36 text-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={quickFade}
    >
      <h1 className="text-display">{greetingFor(new Date().getHours())}.</h1>
      <p className="mt-1.5 text-lede text-label-secondary">Build any ML tool.</p>
      {tools.length > 0 ? (
        <nav aria-label="Your tools" className="mt-14">
          <ul className="flex max-w-2xl flex-wrap justify-center gap-x-5 gap-y-6">
            {tools.map((tool) => {
              const header = parseSpec(tool.source).header;
              if (!header) return null;
              return (
                <li key={tool.id}>
                  <button
                    type="button"
                    onClick={() => open(tool.id)}
                    className="group flex w-22 flex-col items-center gap-2 rounded-inner pt-1 outline-offset-4"
                  >
                    <Orb
                      tint={header.tint}
                      glyph={header.icon}
                      size={52}
                      className="transition-transform duration-300 ease-out group-hover:scale-105 group-active:scale-95"
                    />
                    <span className="line-clamp-2 text-caption text-label-secondary group-hover:text-label">
                      {header.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </motion.main>
  );
}
