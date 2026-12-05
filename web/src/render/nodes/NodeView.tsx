import type { BodyNode, InputValue, InputValues, SpecEvaluator } from "../../spec";
import { BarChart } from "./BarChart";
import { Check } from "./Check";
import { Dots } from "./Dots";
import { Field, parseList, parseNumber } from "./Field";
import { Flow, type FlowItem } from "./Flow";
import { formatNumber } from "./format";
import { Grid } from "./Grid";
import { Heat } from "./Heat";
import { LineChart } from "./LineChart";
import { Note } from "./Note";
import { Say } from "./Say";
import { Segmented } from "./Segmented";
import { Slider } from "./Slider";
import { Solve } from "./Solve";
import { Stat } from "./Stat";
import { Switch } from "./Switch";

type Props = {
  node: BodyNode;
  values: InputValues;
  evaluator: SpecEvaluator;
  tint: string;
  scope: string;
  onChange: (key: string, value: InputValue) => void;
  open?: boolean;
  onToggle?: () => void;
  onMeasure?: (height: number) => void;
};

const nothing = () => {};

const numbers = (value: unknown): number[] | null =>
  Array.isArray(value) && value.every((item) => typeof item === "number") ? value : null;

export function NodeView({
  node,
  values,
  evaluator,
  tint,
  scope,
  onChange,
  open = false,
  onToggle = nothing,
  onMeasure = nothing,
}: Props) {
  const set = (value: InputValue) => onChange(node.id, value);
  switch (node.kind) {
    case "slider":
      return (
        <Slider
          node={node}
          value={Number(values[node.id] ?? node.default)}
          tint={tint}
          onChange={set}
        />
      );
    case "number": {
      const value = Number(values[node.id] ?? node.default);
      return (
        <Field
          label={node.label}
          unit={node.unit}
          text={formatNumber(value, Number.isInteger(value) ? 0 : undefined)}
          parse={(text) => {
            const parsed = parseNumber(text);
            if (parsed !== null) set(parsed);
            return parsed !== null;
          }}
        />
      );
    }
    case "list": {
      const value = numbers(values[node.id]) ?? node.default;
      return (
        <Field
          label={node.label}
          text={value.join(", ")}
          parse={(text) => {
            const parsed = parseList(text);
            if (parsed) set(parsed);
            return parsed !== null;
          }}
        />
      );
    }
    case "select": {
      const current = values[node.id];
      const value =
        typeof current === "string" || typeof current === "number" ? current : node.default;
      return <Segmented node={node} scope={scope} value={value} onChange={set} />;
    }
    case "toggle":
      return (
        <Switch
          node={node}
          value={Boolean(values[node.id] ?? node.default)}
          tint={tint}
          onChange={set}
        />
      );
    case "stat": {
      const result = evaluator.get(node.id);
      const value = result.ok && typeof result.value === "number" ? result.value : null;
      return (
        <Stat
          node={node}
          value={value}
          evaluator={evaluator}
          open={open}
          onToggle={onToggle}
          onMeasure={onMeasure}
          {...(result.ok ? {} : { error: result.error })}
        />
      );
    }
    case "bar": {
      const result = evaluator.get(node.id);
      const data = result.ok ? numbers(result.value) : null;
      if (!data) return <Unavailable label={node.label} />;
      const labels = evaluator.labels(node.id);
      const names =
        labels?.ok && Array.isArray(labels.value) && labels.value.length === data.length
          ? labels.value.map(String)
          : data.map((_, i) => String(i + 1));
      return <BarChart node={node} labels={names} values={data} tint={tint} />;
    }
    case "line": {
      const plot = evaluator.plot(node);
      if (!plot) return <Unavailable label={node.label} />;
      return <LineChart node={node} plot={plot} tint={tint} onScrub={onChange} />;
    }
    case "note":
      return <Note node={node} />;
    case "check":
      return <Check node={node} sides={evaluator.sides(node)} />;
    case "solve": {
      const result = evaluator.get(node.id);
      const value = result.ok && typeof result.value === "number" ? result.value : null;
      const current = values[node.input];
      return (
        <Solve
          node={node}
          value={value}
          current={typeof current === "number" ? current : null}
          onUse={(next) => onChange(node.input, next)}
        />
      );
    }
    case "flow": {
      const items: FlowItem[] = [];
      for (const id of node.items) {
        const target = evaluator.node(id);
        const result = evaluator.get(id);
        if (!target || !result.ok || typeof result.value !== "number") {
          return <Unavailable label={node.label} />;
        }
        items.push({
          id,
          label: "label" in target ? target.label : id,
          value: result.value,
          ...("unit" in target && target.unit ? { unit: target.unit } : {}),
          ...("digits" in target && target.digits !== undefined ? { digits: target.digits } : {}),
        });
      }
      return <Flow node={node} items={items} tint={tint} />;
    }
    case "grid": {
      const value = numbers(values[node.id]) ?? node.default;
      return <Grid node={node} value={value} onChange={set} />;
    }
    case "heat": {
      const result = evaluator.get(node.id);
      const data = result.ok ? numbers(result.value) : null;
      if (!data?.every(Number.isFinite)) return <Unavailable label={node.label} />;
      return <Heat node={node} values={data} tint={tint} />;
    }
    case "say":
      return <Say node={node} evaluator={evaluator} />;
    case "dots": {
      const result = evaluator.get(node.id);
      if (!result.ok || typeof result.value !== "number") return <Unavailable label={node.label} />;
      return <Dots node={node} value={result.value} tint={tint} />;
    }
    case "let":
    case "preset":
    case "suggest":
      return null;
  }
}

function Unavailable({ label }: { label: string }) {
  return (
    <div className="flex h-full flex-col gap-2">
      <span className="text-footnote text-label-secondary">{label}</span>
      <div className="grid flex-1 place-items-center rounded-inner bg-fill-track text-footnote text-label-tertiary">
        Not available for these values
      </div>
    </div>
  );
}
