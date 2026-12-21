import { getTranslations } from "next-intl/server";
import type { NextRequest } from "next/server";

import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { getOwnProperty, getOwnWifiPassword } from "@/modules/properties/repo";
import { qrKitFormatSchema } from "@/modules/qr-kit/schema";
import { buildQrKitContent, renderQrKitPdf } from "@/modules/qr-kit/service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const parsed = qrKitFormatSchema.safeParse(
    request.nextUrl.searchParams.get("format"),
  );
  if (!parsed.success) {
    return new Response("Invalid format", { status: 400 });
  }
  const format = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { id } = await params;
  const property = await getOwnProperty(id);
  if (!property) {
    return new Response("Not found", { status: 404 });
  }

  const password = property.wifiSsid ? await getOwnWifiPassword(id) : null;

  const t = await getTranslations({
    locale: property.defaultLocale,
    namespace: "qrKit",
  });

  const content = buildQrKitContent({
    appUrl: env.NEXT_PUBLIC_APP_URL,
    slug: property.slug,
    propertyName: property.name,
    ssid: property.wifiSsid,
    password,
    t,
  });
  const pdf = await renderQrKitPdf(content, format);

  return new Response(pdf as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${property.slug}-qr-kit-${format}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
