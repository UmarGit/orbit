import { AnimatedNumber } from "../../motion";
import type { SayNode, SpecEvaluator } from "../../spec";
import { axisNumber, formatNumber } from "./format";

export function Say({ node, evaluator }: { node: SayNode; evaluator: SpecEvaluator }) {
  const format = (v: number) =>
    node.digits === undefined ? axisNumber(v) : formatNumber(v, node.digits);
  return (
    <p className="line-clamp-2 text-body text-label-secondary">
      {node.parts.map((part, i) => {
        const key = `${i}`;
        if ("text" in part) return <span key={key}>{part.text}</span>;
        const result = evaluator.value(part.expr);
        if (!result.ok) return <span key={key}>–</span>;
        if (typeof result.value !== "number") return <span key={key}>{String(result.value)}</span>;
        return (
          <AnimatedNumber
            key={key}
            value={result.value}
            format={format}
            className="tabular text-label"
          />
        );
      })}
    </p>
  );
}
