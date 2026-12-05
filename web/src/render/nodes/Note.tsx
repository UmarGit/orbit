import type { NoteNode } from "../../spec";

export function Note({ node }: { node: NoteNode }) {
  return <p className="line-clamp-2 text-footnote text-label-tertiary">{node.text}</p>;
}
