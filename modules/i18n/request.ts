import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";

import { getDefaultLocaleBySlug } from "./repo";
import { LOCALE_COOKIE } from "./schema";
import { resolveLocale } from "./service";

export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const slug = headerStore.get("x-property-slug");

  const locale = await resolveLocale({
    cookie: cookieStore.get(LOCALE_COOKIE)?.value,
    acceptLanguage: headerStore.get("accept-language"),
    getPropertyDefault: slug ? () => getDefaultLocaleBySlug(slug) : undefined,
  });

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
