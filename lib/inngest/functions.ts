import {
  cleanupIncoming,
  processMedia,
  sweepStuckMedia,
} from "@/modules/media/jobs";

export const functions = [processMedia, sweepStuckMedia, cleanupIncoming];
