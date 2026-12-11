import { NextResponse } from "next/server";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import {
  validateCreateCategoryInput,
  validateListCategoriesQuery,
} from "@/lib/events/category-validation";
import {
  extractMongooseValidationErrors,
  isDuplicateKeyError,
} from "@/lib/events/errors";
import {
  type SerializableEventCategory,
  serializeEventCategory,
} from "@/lib/events/serialize";
import { escapeRegExp } from "@/lib/events/validation";
import { EventCategory } from "@/models/event-category";

/**
 * GET /api/event-categories
 * Retrieves event categories sorted alphabetically by name, with optional isActive filter.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const validation = validateListCategoriesQuery(searchParams);

  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const filter: Record<string, unknown> = {};
  if (validation.data.isActive !== undefined) {
    filter.isActive = validation.data.isActive;
  }

  try {
    await connectToDatabase();
    const categories = await EventCategory.find(filter)
      .sort({ name: 1 })
      .lean();

    return NextResponse.json(
      {
        categories: (categories as SerializableEventCategory[]).map(
          serializeEventCategory,
        ),
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve event categories at this time." },
      { status: 500 },
    );
  }
}

/**
 * POST /api/event-categories
 * Admin-only endpoint to create a new event category.
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    await requireAdmin();
  } catch (error: unknown) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    return NextResponse.json(
      { error: "Unable to verify authorization at this time." },
      { status: 500 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const validation = validateCreateCategoryInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const { name, description, isActive } = validation.data;

  try {
    await connectToDatabase();

    const duplicateCategory = await EventCategory.findOne({
      name: { $regex: `^${escapeRegExp(name)}$`, $options: "i" },
    });

    if (duplicateCategory) {
      return NextResponse.json(
        { error: "An event category with this name already exists." },
        { status: 409 },
      );
    }

    const createdCategory = await EventCategory.create({
      name,
      ...(description !== undefined ? { description } : {}),
      isActive,
    });

    return NextResponse.json(
      {
        category: serializeEventCategory(createdCategory),
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "An event category with this name already exists." },
        { status: 409 },
      );
    }

    const validationErrors = extractMongooseValidationErrors(error);
    if (validationErrors) {
      return NextResponse.json(
        { error: "Validation failed.", errors: validationErrors },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Unable to create event category at this time." },
      { status: 500 },
    );
  }
}
