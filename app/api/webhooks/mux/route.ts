import { Mux } from "@mux/ts";
import { connection } from "next/server";

import { env } from "@/lib/env";
import {
  inngest,
  muxEventId,
  muxVideoAssetErroredEvent,
  muxVideoAssetReadyEvent,
} from "@/lib/inngest/client";
import { logger } from "@/lib/telemetry";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HANDLED_TYPES = {
  "video.asset.ready": muxVideoAssetReadyEvent,
  "video.asset.errored": muxVideoAssetErroredEvent,
} as const;

// Signature-verified Mux webhook. It only forwards to Inngest — the
// pipeline (modules/media/jobs.ts) is the only writer to media_assets.
export async function POST(request: Request) {
  await connection();
  const secret = env.MUX_WEBHOOK_SECRET;
  if (!secret) {
    logger.error("MUX_WEBHOOK_SECRET is not set");
    return new Response("webhook not configured", { status: 503 });
  }

  const body = await request.text();
  // A verification-only client: webhookSecret is enough, no Mux API tokens.
  const mux = new Mux({ webhookSecret: secret });
  let event;
  try {
    event = await mux.webhooks.unwrap(body, request.headers, secret);
  } catch {
    return new Response("invalid signature", { status: 401 });
  }

  const eventType = HANDLED_TYPES[event.type as keyof typeof HANDLED_TYPES];
  if (!eventType) {
    return new Response("ignored", { status: 200 });
  }

  // event.type was checked above, so data is a WebhookAsset.
  const asset = event.data as {
    id: string;
    passthrough?: string;
    upload_id?: string;
  };
  const [propertyId, sectionId, mediaId] = (asset.passthrough ?? "").split(":");
  if (
    !propertyId ||
    !sectionId ||
    !mediaId ||
    !UUID_RE.test(propertyId) ||
    !UUID_RE.test(sectionId) ||
    !UUID_RE.test(mediaId)
  ) {
    logger.warn("mux webhook passthrough did not parse", {
      type: event.type,
      muxEventId: event.id,
    });
    return new Response("ignored", { status: 200 });
  }

  try {
    await inngest.send(
      eventType.create(
        {
          mediaId,
          propertyId,
          sectionId,
          muxAssetId: asset.id,
          muxUploadId: asset.upload_id ?? "",
        },
        { id: muxEventId(event.id) },
      ),
    );
  } catch (error) {
    logger.error("mux webhook forward to Inngest failed", {
      type: event.type,
      muxEventId: event.id,
      error,
    });
    // 500 so Mux retries the delivery.
    return new Response("forward failed", { status: 500 });
  }

  return new Response("ok", { status: 200 });
}
