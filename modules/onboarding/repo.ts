import type { Json } from "@/lib/supabase/database.types";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { listGuestKnowledgeItems } from "@/modules/knowledge/repo";
import type { KnowledgeItem } from "@/modules/knowledge/types";
import {
  getGuestProperty,
  type GuestProperty,
} from "@/modules/properties/repo";

import { parseWizardState, type WizardState, type WizardStep } from "./schema";
import { applicableSteps } from "./service";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getWizardState(sessionId: string): Promise<WizardState> {
  if (!UUID_PATTERN.test(sessionId)) return parseWizardState(null);
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("guest_sessions")
    .select("wizard_state")
    .eq("id", sessionId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return parseWizardState(data?.wizard_state ?? null);
}

// wizard_state is only ever written here, scoped to the session id that the
// server action verified through getGuestSession (issue #17).
export async function saveWizardState(
  sessionId: string,
  state: WizardState,
): Promise<void> {
  const supabase = createServiceRoleClient();
  const { error } = await supabase
    .from("guest_sessions")
    .update({ wizard_state: state as unknown as NonNullable<Json> })
    .eq("id", sessionId)
    .is("deleted_at", null);
  if (error) throw error;
}

export type WizardContext = {
  property: GuestProperty;
  items: KnowledgeItem[];
  steps: WizardStep[];
};

// Recomputes the applicable steps from live data so server actions can
// never complete a step that does not apply to this property.
export async function loadWizardContext(
  propertyId: string,
): Promise<WizardContext | null> {
  const [property, items] = await Promise.all([
    getGuestProperty(propertyId),
    listGuestKnowledgeItems(propertyId, { stayVerified: true }),
  ]);
  if (!property) return null;
  const steps = applicableSteps({
    hasWifi: Boolean(property.wifiSsid),
    hasRules: items.some((item) => item.type === "rule"),
  });
  return { property, items, steps };
}
