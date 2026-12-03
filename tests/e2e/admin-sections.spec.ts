import { expect, test } from "@playwright/test";

import { signInWithMagicLink, uniqueEmail } from "./helpers";

async function createProperty(page: import("@playwright/test").Page) {
  await page.goto("/admin/properties/new");
  await page.getByLabel(/^name/i).fill("Villa Secciones");
  await page.getByRole("button", { name: /create/i }).click();
  await expect(page).toHaveURL(/\/admin\/properties\/[0-9a-f-]{36}$/);
  return `${page.url()}/sections`;
}

function insideList(page: import("@playwright/test").Page) {
  return page.getByRole("list", { name: /inside/i });
}

function expectSectionNames(
  list: import("@playwright/test").Locator,
  names: RegExp[],
) {
  return expect(list.getByRole("listitem")).toHaveText(names);
}

test.describe("section management", () => {
  // Magic-link polling plus several navigations can exceed 30s on the
  // slower mobile-emulation project.
  test.setTimeout(120_000);

  test("create, reorder, edit and delete sections", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo);
    await signInWithMagicLink(page, email);

    const sectionsUrl = await createProperty(page);

    // The property edit page links to the sections page.
    await page
      .getByRole("link", { name: /^sections$/i })
      .first()
      .click();
    await expect(page).toHaveURL(sectionsUrl);

    // Empty groups show hints and per-kind add buttons.
    await expect(
      page.getByText(/no rooms or inside spaces yet/i),
    ).toBeVisible();
    await expect(page.getByText(/no outside spaces yet/i)).toBeVisible();

    // Create "Kitchen" (inside, cooking-pot icon). ?kind=inside preselects.
    await page.getByRole("link", { name: /add inside section/i }).click();
    await expect(page).toHaveURL(/sections\/new\?kind=inside$/);
    await expect(page.getByRole("radio", { name: /^inside$/i })).toBeChecked();
    await page.getByLabel(/^name/i).fill("Kitchen");
    await page.getByRole("radio", { name: /^kitchen$/i }).click();
    await page.getByRole("button", { name: /create section/i }).click();
    await expect(page).toHaveURL(sectionsUrl);
    await expect(insideList(page).getByText("Kitchen")).toBeVisible();

    // Create "Pool" (outside, waves icon).
    await page.getByRole("link", { name: /add outside section/i }).click();
    await expect(page.getByRole("radio", { name: /^outside$/i })).toBeChecked();
    await page.getByLabel(/^name/i).fill("Pool");
    await page.getByRole("radio", { name: /^pool$/i }).click();
    await page.getByRole("button", { name: /create section/i }).click();
    await expect(page).toHaveURL(sectionsUrl);
    await expect(
      page.getByRole("list", { name: /outside/i }).getByText("Pool"),
    ).toBeVisible();

    // A second inside section, then keyboard reorder: Space picks up,
    // ArrowDown moves, Space drops.
    await page.getByRole("link", { name: /add inside section/i }).click();
    await page.getByLabel(/^name/i).fill("Bedroom");
    await page.getByRole("button", { name: /create section/i }).click();
    await expect(page).toHaveURL(sectionsUrl);
    await expectSectionNames(insideList(page), [/Kitchen/, /Bedroom/]);

    const kitchenHandle = insideList(page).getByRole("button", {
      name: /reorder kitchen/i,
    });
    // Wait on the dnd-kit live-region announcements instead of fixed
    // sleeps: each key is only sent once the previous step registered, so
    // a slow dev server in CI can't swallow a key. The pickup is retried
    // because Space can land before the handle's listeners are attached.
    // dnd-kit replaces "Picked up" with "over position 1" right away, so
    // any announcement naming Kitchen means the drag has started.
    const liveRegion = page.locator('[id^="DndLiveRegion"]');
    await expect(async () => {
      const announced = await liveRegion
        .textContent({ timeout: 1_000 })
        .catch(() => "");
      if (!/kitchen/i.test(announced ?? "")) {
        await kitchenHandle.press("Space");
      }
      await expect(liveRegion).toContainText(/kitchen/i, { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await page.keyboard.press("ArrowDown");
    await expect(liveRegion).toContainText(/kitchen is over position 2/i);
    await page.keyboard.press("Space");
    await expect(liveRegion).toContainText(/kitchen dropped at position 2/i);
    // The drop saves right away; handles stay disabled while saving.
    await expect(kitchenHandle).toBeEnabled();
    await expectSectionNames(insideList(page), [/Bedroom/, /Kitchen/]);

    // The saved order survives a reload.
    await page.reload();
    await expectSectionNames(insideList(page), [/Bedroom/, /Kitchen/]);

    // Edit: changing Pool to inside moves it to the end of that group.
    await page
      .getByRole("list", { name: /outside/i })
      .getByRole("link", { name: /edit/i })
      .click();
    await expect(page).toHaveURL(/sections\/[0-9a-f-]{36}$/);
    await page.getByRole("radio", { name: /^inside$/i }).click();
    await page.getByRole("button", { name: /save section/i }).click();
    await expect(page.getByText(/saved/i)).toBeVisible();
    await page.goto(sectionsUrl);
    await expectSectionNames(insideList(page), [/Bedroom/, /Kitchen/, /Pool/]);
    await expect(page.getByText(/no outside spaces yet/i)).toBeVisible();

    // Validation: a whitespace-only name fails server-side.
    await page.getByRole("link", { name: /add inside section/i }).click();
    await page.getByLabel(/^name/i).fill("   ");
    await page.getByRole("button", { name: /create section/i }).click();
    await expect(page.locator("#name-error")).toBeVisible();

    // Delete Bedroom behind its confirm step.
    await page.goto(sectionsUrl);
    await insideList(page)
      .getByRole("listitem")
      .filter({ hasText: "Bedroom" })
      .getByRole("link", { name: /edit/i })
      .click();
    await page.getByRole("button", { name: /^delete section$/i }).click();
    await page.getByRole("button", { name: /yes, delete/i }).click();
    await expect(page).toHaveURL(sectionsUrl);
    await expect(insideList(page).getByText("Bedroom")).toHaveCount(0);
  });

  test("admin B gets 404 on admin A's sections URL", async ({
    page,
  }, testInfo) => {
    const emailA = uniqueEmail(testInfo);
    await signInWithMagicLink(page, emailA);
    const sectionsUrl = await createProperty(page);

    // Sign admin A out so admin B can request a magic link.
    await page.goto("/admin");
    await page.getByRole("button", { name: /sign out|cerrar sesión/i }).click();
    await expect(page).toHaveURL(/\/admin\/sign-in$/);

    const emailB = uniqueEmail(testInfo);
    await signInWithMagicLink(page, emailB);
    await page.goto(sectionsUrl);
    // notFound() streams inside <Suspense>, so the status can be 200;
    // assert the rendered not-found UI instead.
    await expect(
      page.getByText(/could not be found|404/i).first(),
    ).toBeVisible();
  });
});
