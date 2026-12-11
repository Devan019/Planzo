"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  createEventCategory,
  deleteEventCategory,
  EventApiError,
  fetchEventCategories,
  updateEventCategory,
} from "@/lib/events/client";
import { validateCreateCategoryInput } from "@/lib/events/category-validation";
import type { SerializedEventCategory } from "@/lib/events/serialize";

const INPUT_CLASS =
  "rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15";

export function CategoryManagementPanel() {
  const [categories, setCategories] = useState<SerializedEventCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [editingCategory, setEditingCategory] =
    useState<SerializedEventCategory | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const [deletingCategory, setDeletingCategory] =
    useState<SerializedEventCategory | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isReferencedConflict, setIsReferencedConflict] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadCategories = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetchEventCategories({ isActive: "all" });
      setCategories(res.categories);
    } catch (error: unknown) {
      setLoadError(
        error instanceof EventApiError
          ? error.message
          : "Unable to load event categories.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function fetchInitialCategories() {
      try {
        const res = await fetchEventCategories({ isActive: "all" });
        if (isCancelled) return;
        setCategories(res.categories);
        setLoadError(null);
      } catch (error: unknown) {
        if (isCancelled) return;
        setLoadError(
          error instanceof EventApiError
            ? error.message
            : "Unable to load event categories.",
        );
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    void fetchInitialCategories();

    return () => {
      isCancelled = true;
    };
  }, []);

  async function handleCreateSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);
    setActionError(null);
    setSuccessMessage(null);

    const validation = validateCreateCategoryInput({
      name: newName,
      description: newDescription,
      isActive: true,
    });
    if (!validation.success) {
      setCreateError(
        Object.values(validation.errors)[0] ?? "Invalid category details.",
      );
      return;
    }

    setIsCreating(true);
    try {
      const res = await createEventCategory(validation.data);
      setNewName("");
      setNewDescription("");
      setSuccessMessage(
        `Category "${res.category.name}" created successfully.`,
      );
      await loadCategories();
    } catch (error: unknown) {
      setCreateError(
        error instanceof EventApiError
          ? error.message
          : "Unable to create event category.",
      );
    } finally {
      setIsCreating(false);
    }
  }

  function startEdit(category: SerializedEventCategory) {
    setEditingCategory(category);
    setEditName(category.name);
    setEditDescription(category.description ?? "");
    setEditError(null);
    setActionError(null);
    setSuccessMessage(null);
  }

  async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingCategory) return;

    setEditError(null);
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError("Category name is required.");
      return;
    }

    setIsUpdating(true);
    try {
      const res = await updateEventCategory(editingCategory.id, {
        name: trimmedName,
        description: editDescription.trim(),
      });
      setEditingCategory(null);
      setSuccessMessage(
        `Category "${res.category.name}" updated successfully.`,
      );
      await loadCategories();
    } catch (error: unknown) {
      setEditError(
        error instanceof EventApiError
          ? error.message
          : "Unable to update category.",
      );
    } finally {
      setIsUpdating(false);
    }
  }

  async function handleToggleActive(category: SerializedEventCategory) {
    setActionError(null);
    setSuccessMessage(null);
    try {
      const res = await updateEventCategory(category.id, {
        isActive: !category.isActive,
      });
      setSuccessMessage(
        `Category "${res.category.name}" ${res.category.isActive ? "activated" : "deactivated"}.`,
      );
      await loadCategories();
    } catch (error: unknown) {
      setActionError(
        error instanceof EventApiError
          ? error.message
          : "Unable to update category status.",
      );
    }
  }

  async function handleConfirmDelete() {
    if (!deletingCategory) return;
    setDeleteError(null);
    setIsReferencedConflict(false);
    setIsDeleting(true);

    try {
      await deleteEventCategory(deletingCategory.id);
      const removedName = deletingCategory.name;
      setDeletingCategory(null);
      setSuccessMessage(`Category "${removedName}" deleted successfully.`);
      await loadCategories();
    } catch (error: unknown) {
      if (error instanceof EventApiError) {
        setDeleteError(error.message);
        if (error.status === 409) {
          setIsReferencedConflict(true);
        }
      } else {
        setDeleteError("Unable to delete category.");
      }
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleDeactivateInstead() {
    if (!deletingCategory) return;
    setIsDeleting(true);
    try {
      const res = await updateEventCategory(deletingCategory.id, {
        isActive: false,
      });
      setDeletingCategory(null);
      setDeleteError(null);
      setIsReferencedConflict(false);
      setSuccessMessage(`Category "${res.category.name}" deactivated.`);
      await loadCategories();
    } catch (error: unknown) {
      setDeleteError(
        error instanceof EventApiError
          ? error.message
          : "Unable to deactivate category.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        noValidate
        onSubmit={handleCreateSubmit}
        aria-label="Create event category"
        className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_3px_rgba(41,37,36,0.04)] sm:p-6"
      >
        <h2 className="font-serif text-xl font-medium text-foreground">
          Add Event Category
        </h2>
        <p className="mt-1 text-sm text-muted">
          Create categories used to classify and filter events across Planzo.
        </p>

        {createError ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {createError}
          </div>
        ) : null}

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="new-category-name"
              className="text-xs font-medium uppercase tracking-wider text-muted"
            >
              Category Name
            </label>
            <input
              id="new-category-name"
              name="categoryName"
              type="text"
              placeholder="e.g., Technology"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label
              htmlFor="new-category-description"
              className="text-xs font-medium uppercase tracking-wider text-muted"
            >
              Description (Optional)
            </label>
            <div className="flex flex-wrap gap-2.5">
              <input
                id="new-category-description"
                name="categoryDescription"
                type="text"
                placeholder="Brief category description..."
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className={`${INPUT_CLASS} min-w-0 flex-1`}
              />
              <button
                type="submit"
                disabled={isCreating}
                className="rounded-xl bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isCreating ? "Creating..." : "Create Category"}
              </button>
            </div>
          </div>
        </div>
      </form>

      {successMessage ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {successMessage}
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          {actionError}
        </div>
      ) : null}

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading categories"
          className="grid gap-4 sm:grid-cols-2"
        >
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-32 animate-pulse rounded-2xl border border-border bg-surface-muted/70 p-5"
            />
          ))}
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-200 bg-danger-soft p-6 sm:flex-row sm:items-center"
        >
          <p className="text-sm text-danger">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadCategories()}
            className="rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-danger"
          >
            Retry
          </button>
        </div>
      ) : categories.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center">
          <h3 className="font-serif text-xl font-medium text-foreground">
            No event categories yet
          </h3>
          <p className="mt-2 text-sm text-muted">
            Add your first event category above before creating events.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {categories.map((category) => (
            <article
              key={category.id}
              data-testid={`category-card-${category.name}`}
              className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(41,37,36,0.04)]"
            >
              {editingCategory?.id === category.id ? (
                <form
                  noValidate
                  onSubmit={handleEditSubmit}
                  className="flex flex-col gap-3"
                >
                  {editError ? (
                    <p role="alert" className="text-xs text-danger">
                      {editError}
                    </p>
                  ) : null}
                  <input
                    aria-label={`Edit name for ${category.name}`}
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  <input
                    aria-label={`Edit description for ${category.name}`}
                    type="text"
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Optional description"
                    className={INPUT_CLASS}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingCategory(null)}
                      className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isUpdating}
                      className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      {isUpdating ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-serif text-lg font-medium text-foreground">
                        {category.name}
                      </h3>
                      <StatusBadge
                        label={category.isActive ? "ACTIVE" : "INACTIVE"}
                        variant={category.isActive ? "success" : "neutral"}
                      />
                    </div>
                    <p className="mt-1.5 text-sm text-muted">
                      {category.description || "No description provided."}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(category)}
                      className="rounded-xl border border-border bg-surface-muted px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface"
                    >
                      {category.isActive ? "Deactivate" : "Activate"}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(category)}
                      className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeletingCategory(category);
                        setDeleteError(null);
                        setIsReferencedConflict(false);
                      }}
                      className="rounded-xl border border-rose-200 bg-danger-soft px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-rose-100"
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      )}

      {deletingCategory ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-category-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl">
            <h2
              id="delete-category-title"
              className="font-serif text-xl font-medium text-foreground"
            >
              Delete Category
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Are you sure you want to delete category{" "}
              <span className="font-medium text-foreground">
                {deletingCategory.name}
              </span>
              ? Categories referenced by events cannot be deleted and must be
              deactivated instead.
            </p>

            {deleteError ? (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
              >
                {deleteError}
              </div>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingCategory(null)}
                disabled={isDeleting}
                className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-muted"
              >
                Cancel
              </button>
              {isReferencedConflict && deletingCategory.isActive ? (
                <button
                  type="button"
                  onClick={() => void handleDeactivateInstead()}
                  disabled={isDeleting}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover"
                >
                  Deactivate Instead
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={isDeleting}
                  className="rounded-xl bg-danger px-4 py-2 text-sm font-medium text-white hover:opacity-90"
                >
                  {isDeleting ? "Deleting..." : "Confirm Delete"}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
