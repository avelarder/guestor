"use server";

import { redirect } from "next/navigation";

import { getGuestSession } from "@/lib/auth";

import { getWizardState, loadWizardContext, saveWizardState } from "./repo";
import { isWizardStep } from "./schema";
import { markSkipped, markStepDone, nextStep } from "./service";

export async function completeWizardStep(
  slug: string,
  step: string,
): Promise<void> {
  const session = await getGuestSession(slug);
  if (!session) redirect(`/${slug}`);

  const context = await loadWizardContext(session.propertyId);
  // Recompute the applicable steps server-side: a step that is unknown or
  // does not apply to this property is rejected, not recorded.
  if (!context || !isWizardStep(step) || !context.steps.includes(step)) {
    redirect(`/${slug}/welcome`);
  }

  const state = await getWizardState(session.sessionId);
  const next = markStepDone(state, step, context.steps);
  await saveWizardState(session.sessionId, next);

  const following = nextStep(context.steps, step);
  redirect(following ? `/${slug}/welcome/${following}` : `/${slug}`);
}

export async function skipWizard(slug: string): Promise<void> {
  const session = await getGuestSession(slug);
  if (!session) redirect(`/${slug}`);

  const state = await getWizardState(session.sessionId);
  await saveWizardState(session.sessionId, markSkipped(state));
  redirect(`/${slug}`);
}
