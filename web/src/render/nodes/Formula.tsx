import { useLayoutEffect, useRef } from "react";
import { type Expr, identifiersOf } from "../../expr";
import { AnimatedNumber } from "../../motion";
import type { SpecEvaluator } from "../../spec";
import { hasNames, type Lookup, type Part, printExpr } from "../math";
import { axisNumber } from "./format";

function PartView({ part }: { part: Part }) {
  if (part.kind === "text") return <span>{part.text}</span>;
  if (part.kind === "name") return <span className="text-label-secondary">{part.name}</span>;
  if (part.kind === "value") {
    return <AnimatedNumber value={part.value} format={axisNumber} className="text-label-primary" />;
  }
  return (
    <sup className="text-[0.7em]">
      <Parts parts={part.parts} />
    </sup>
  );
}

function Parts({ parts }: { parts: readonly Part[] }) {
  return parts.map((part, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional; the same position keeps its rolling number
    <PartView key={`${i}-${part.kind}`} part={part} />
  ));
}

type Line = { key: string; lead: string; parts: Part[] };

export function linesOf(expr: Expr, evaluator: SpecEvaluator): Line[] {
  const lookup: Lookup = (name) => {
    const result = evaluator.get(name);
    return result.ok ? result.value : undefined;
  };
  const lines: Line[] = [{ key: "written", lead: "=", parts: printExpr(expr) }];
  if (hasNames(expr)) lines.push({ key: "values", lead: "=", parts: printExpr(expr, lookup) });
  for (const name of identifiersOf(expr)) {
    const node = evaluator.node(name);
    if (node?.kind !== "let" || lines.length >= 4) continue;
    lines.push({ key: `let-${name}`, lead: `${name} =`, parts: printExpr(node.expr) });
  }
  return lines;
}

type Props = { expr: Expr; evaluator: SpecEvaluator; onMeasure: (height: number) => void };

export function Formula({ expr, evaluator, onMeasure }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const measure = useRef(onMeasure);
  measure.current = onMeasure;

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    measure.current(element.offsetHeight);
    const observer = new ResizeObserver(() => measure.current(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} className="flex flex-col gap-0.5 pt-2 text-footnote text-label-tertiary tabular">
      {linesOf(expr, evaluator).map((line) => (
        <p key={line.key} className="flex flex-wrap gap-x-1.5">
          <span className="shrink-0">{line.lead}</span>
          <span>
            <Parts parts={line.parts} />
          </span>
        </p>
      ))}
    </div>
  );
}
