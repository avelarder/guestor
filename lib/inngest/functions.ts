import {
  indexKnowledgeItem,
  indexMedia,
  reconcileIndex,
} from "@/modules/ai/jobs";
import {
  cleanupIncoming,
  processMedia,
  sweepStuckMedia,
} from "@/modules/media/jobs";

export const functions = [
  processMedia,
  sweepStuckMedia,
  cleanupIncoming,
  indexKnowledgeItem,
  indexMedia,
  reconcileIndex,
];
