import { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import { validateUpdateCategoryInput } from "@/lib/events/category-validation";
import {
  extractMongooseValidationErrors,
  isDuplicateKeyError,
} from "@/lib/events/errors";
import {
  type SerializableEventCategory,
  serializeEventCategory,
} from "@/lib/events/serialize";
import { escapeRegExp } from "@/lib/events/validation";
import { Event } from "@/models/event";
import { EventCategory } from "@/models/event-category";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function authorizeAdminRequest(): Promise<NextResponse | null> {
  try {
    await requireAdmin();
    return null;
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
}

async function parseValidCategoryId(
  context: RouteContext,
): Promise<{ id: string } | { response: NextResponse }> {
  const { id: rawId } = await context.params;
  const id = typeof rawId === "string" ? rawId.trim() : "";

  if (!id || !isValidObjectId(id)) {
    return {
      response: NextResponse.json(
        {
          error: "Validation failed.",
          errors: { id: "Invalid category ID format." },
        },
        { status: 400 },
      ),
    };
  }

  return { id };
}

/**
 * GET /api/event-categories/:id
 * Retrieves a single event category by ID.
 */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  const idResult = await parseValidCategoryId(context);
  if ("response" in idResult) {
    return idResult.response;
  }

  try {
    await connectToDatabase();

    const category = await EventCategory.findById(idResult.id).lean();
    if (!category) {
      return NextResponse.json(
        { error: "Event category not found." },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        category: serializeEventCategory(
          category as SerializableEventCategory,
        ),
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    const validationErrors = extractMongooseValidationErrors(error);
    if (validationErrors) {
      return NextResponse.json(
        { error: "Validation failed.", errors: validationErrors },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Unable to retrieve event category at this time." },
      { status: 500 },
    );
  }
}

/**
 * PUT /api/event-categories/:id
 * Admin-only endpoint to update or deactivate/reactivate an event category.
 */
export async function PUT(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  const authErrorResponse = await authorizeAdminRequest();
  if (authErrorResponse) {
    return authErrorResponse;
  }

  const idResult = await parseValidCategoryId(context);
  if ("response" in idResult) {
    return idResult.response;
  }
  const { id } = idResult;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const validation = validateUpdateCategoryInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const updates = validation.data;

  try {
    await connectToDatabase();

    const existingCategory = await EventCategory.findById(id);
    if (!existingCategory) {
      return NextResponse.json(
        { error: "Event category not found." },
        { status: 404 },
      );
    }

    if (updates.name !== undefined) {
      const duplicateCategory = await EventCategory.findOne({
        name: { $regex: `^${escapeRegExp(updates.name)}$`, $options: "i" },
        _id: { $ne: id },
      });

      if (duplicateCategory) {
        return NextResponse.json(
          { error: "An event category with this name already exists." },
          { status: 409 },
        );
      }

      existingCategory.name = updates.name;
    }

    if (updates.description !== undefined) {
      existingCategory.description = updates.description;
    }

    if (updates.isActive !== undefined) {
      existingCategory.isActive = updates.isActive;
    }

    const savedCategory = await existingCategory.save();

    return NextResponse.json(
      {
        category: serializeEventCategory(savedCategory),
      },
      { status: 200 },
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
      { error: "Unable to update event category at this time." },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/event-categories/:id
 * Admin-only endpoint to delete an unreferenced event category.
 * Prevents deletion when events reference the category and instructs deactivation instead.
 */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  const authErrorResponse = await authorizeAdminRequest();
  if (authErrorResponse) {
    return authErrorResponse;
  }

  const idResult = await parseValidCategoryId(context);
  if ("response" in idResult) {
    return idResult.response;
  }
  const { id } = idResult;

  try {
    await connectToDatabase();

    const existingCategory = await EventCategory.findById(id);
    if (!existingCategory) {
      return NextResponse.json(
        { error: "Event category not found." },
        { status: 404 },
      );
    }

    const referencedEventsCount = await Event.countDocuments({
      categoryId: id,
    });
    if (referencedEventsCount > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot delete category because it is referenced by existing events. Deactivate it instead.",
          referencedEventsCount,
        },
        { status: 409 },
      );
    }

    const deletedCategory = await EventCategory.findByIdAndDelete(id);
    if (!deletedCategory) {
      return NextResponse.json(
        { error: "Event category not found." },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        message: "Event category deleted successfully.",
        category: serializeEventCategory(deletedCategory),
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    const validationErrors = extractMongooseValidationErrors(error);
    if (validationErrors) {
      return NextResponse.json(
        { error: "Validation failed.", errors: validationErrors },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Unable to delete event category at this time." },
      { status: 500 },
    );
  }
}
