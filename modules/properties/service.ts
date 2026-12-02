import { insertProperty, updateProperty } from "./repo";
import { generateSlug, type PropertyInput } from "./schema";

const SLUG_MAX_ATTEMPTS = 3;

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export class SlugTakenError extends Error {
  constructor() {
    super("slug is already taken");
    this.name = "SlugTakenError";
  }
}

export type CreateResult = { id: string };

export async function createProperty(
  ownerId: string,
  input: PropertyInput,
): Promise<CreateResult> {
  const userSlug = input.slug;

  for (let attempt = 0; attempt < SLUG_MAX_ATTEMPTS; attempt++) {
    const slug = userSlug ?? generateSlug(input.name);
    try {
      return await insertProperty(ownerId, { ...input, slug });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      if (userSlug !== null || attempt === SLUG_MAX_ATTEMPTS - 1) {
        throw new SlugTakenError();
      }
    }
  }
  throw new SlugTakenError();
}

export async function editProperty(
  id: string,
  input: PropertyInput & { slug: string },
): Promise<void> {
  try {
    const updated = await updateProperty(id, input);
    if (!updated) throw new PropertyNotFoundError();
  } catch (error) {
    if (isUniqueViolation(error)) throw new SlugTakenError();
    throw error;
  }
}

export class PropertyNotFoundError extends Error {
  constructor() {
    super("property not found");
    this.name = "PropertyNotFoundError";
  }
}
