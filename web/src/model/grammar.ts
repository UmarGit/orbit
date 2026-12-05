import source from "../../../shared/grammar/orbit.gbnf?raw";
import toolList from "../../../shared/grammar/tools.txt?raw";

export const toolIds: readonly string[] = toolList.trim().split("\n");

export const specGrammar = `root ::= spec-root\n${source}`;
export const patchGrammar = `root ::= patch-root\n${source}`;

const toolHeader = `tool-header ::= "app " tool-id " " string " icon=" icon " tint=" tint " size=" size
tool-id ::= ${toolIds.map((id) => `"${id}"`).join(" | ")}`;

export const toolGrammar = `root ::= tool-header "\\n" (body "\\n"){0,24}\n${toolHeader}\n${source}`;
