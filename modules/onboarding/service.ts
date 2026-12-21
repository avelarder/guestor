import type { WizardState, WizardStep } from "./schema";

// Pure wizard logic (issue #17) — unit-tested without a database.

// Order is fixed: wifi → rules → essentials. Essentials always exists
// because the checkout time is always known.
export function applicableSteps({
  hasWifi,
  hasRules,
}: {
  hasWifi: boolean;
  hasRules: boolean;
}): WizardStep[] {
  const steps: WizardStep[] = [];
  if (hasWifi) steps.push("wifi");
  if (hasRules) steps.push("rules");
  steps.push("essentials");
  return steps;
}

// First step not yet done; when everything is done the wizard restarts at
// the first step (review mode).
export function firstPendingStep(
  steps: WizardStep[],
  state: WizardState,
): WizardStep {
  return (
    steps.find((step) => !state.done.includes(step)) ?? steps[0] ?? "essentials"
  );
}

export function nextStep(
  steps: WizardStep[],
  current: WizardStep,
): WizardStep | null {
  const index = steps.indexOf(current);
  if (index < 0 || index >= steps.length - 1) return null;
  return steps[index + 1] ?? null;
}

export function markStepDone(
  state: WizardState,
  step: WizardStep,
  steps: WizardStep[],
  now: Date = new Date(),
): WizardState {
  const done = state.done.includes(step) ? state.done : [...state.done, step];
  const next: WizardState = { ...state, v: 1, done };
  if (step === "rules" && !state.rulesAcknowledgedAt) {
    next.rulesAcknowledgedAt = now.toISOString();
  }
  if (steps.every((s) => done.includes(s)) && !state.completedAt) {
    next.completedAt = now.toISOString();
  }
  return next;
}

export function markSkipped(
  state: WizardState,
  now: Date = new Date(),
): WizardState {
  return { ...state, v: 1, skippedAt: state.skippedAt ?? now.toISOString() };
}
