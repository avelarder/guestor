import { z } from "zod";

export const WIZARD_STEPS = ["wifi", "rules", "essentials"] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

export function isWizardStep(value: unknown): value is WizardStep {
  return (
    typeof value === "string" &&
    (WIZARD_STEPS as readonly string[]).includes(value)
  );
}

export const wizardStateSchema = z.object({
  v: z.literal(1),
  done: z.array(z.enum(WIZARD_STEPS)),
  rulesAcknowledgedAt: z.string().optional(),
  skippedAt: z.string().optional(),
  completedAt: z.string().optional(),
});

export type WizardState = z.infer<typeof wizardStateSchema>;

export function emptyWizardState(): WizardState {
  return { v: 1, done: [] };
}

// Anything that does not parse is treated as a fresh wizard (issue #17).
export function parseWizardState(json: unknown): WizardState {
  const parsed = wizardStateSchema.safeParse(json);
  return parsed.success ? parsed.data : emptyWizardState();
}
