import { getTranslations } from "next-intl/server";

import { WifiPassword } from "@/modules/guest/ui/wifi-password";

import { buildWifiQrPayload, renderWifiQrSvg } from "../wifi-qr";

// Shared Wi-Fi card (issue #17): SSID, a scannable Wi-Fi QR rendered
// server-side as SVG, the show/copy password controls (or the no-password
// text), the "browser can't join" note and the printed-QR reminder. Used by
// the wizard's wifi step and the /{slug}/wifi page.
export async function WifiDetails({
  ssid,
  password,
}: {
  ssid: string;
  password: string | null;
}) {
  const t = await getTranslations("onboarding");
  const tGuest = await getTranslations("guestLanding");
  const svg = await renderWifiQrSvg(buildWifiQrPayload(ssid, password));

  return (
    <div className="bg-card ring-border flex flex-col gap-4 rounded-2xl p-4 ring-1">
      <div>
        <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          {t("ssidLabel")}
        </p>
        <p className="font-mono text-base">{ssid}</p>
      </div>

      <div
        role="img"
        aria-label={t("qrAlt", { ssid })}
        className="w-56 max-w-full self-center rounded-xl bg-white p-3 [&>svg]:h-auto [&>svg]:w-full"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <p className="text-muted-foreground text-sm">{t("qrHint")}</p>

      <div>
        <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          {t("passwordLabel")}
        </p>
        {password ? (
          <WifiPassword
            password={password}
            labels={{
              show: tGuest("show"),
              hide: tGuest("hide"),
              copy: tGuest("copy"),
              copied: tGuest("copied"),
              copyFailed: tGuest("copyFailed"),
            }}
          />
        ) : (
          <p className="text-muted-foreground text-sm">{t("noPassword")}</p>
        )}
      </div>

      <p className="text-muted-foreground text-sm">{t("browserNote")}</p>
      <p className="text-muted-foreground text-sm">{t("printedQrNote")}</p>
    </div>
  );
}
