import type { KnowledgeType } from "../types";

export function typeLabelKey(type: KnowledgeType): `types.${KnowledgeType}` {
  return `types.${type}`;
}
