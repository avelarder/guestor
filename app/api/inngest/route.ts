import { serve } from "inngest/next";

import { inngest } from "@/lib/inngest/client";
import { functions } from "@/lib/inngest/functions";

// Request signing (INNGEST_SIGNING_KEY) protects this route in production.
export const { GET, POST, PUT } = serve({ client: inngest, functions });
