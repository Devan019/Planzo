"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  createEvent,
  EventApiError,
  fetchEventCategories,
  updateEvent,
} from "@/lib/events/client";
import {
  DEFAULT_CURRENCY,
  EVENT_STATUSES,
  EVENT_TYPES,
  EVENT_VISIBILITIES,
  type EventStatus,
  type EventType,
  type EventVisibility,
} from "@/lib/events/constants";
import type {
  SerializedEvent,
  SerializedEventCategory,
} from "@/lib/events/serialize";
import {
  validateCreateEventInput,
  validateUpdateEventInput,
} from "@/lib/events/validation";

export interface EventFormModalProps {
  mode: "create" | "edit";
  initialEvent?: SerializedEvent | null;
  categories?: SerializedEventCategory[];
  onSuccess: (event: SerializedEvent, mode: "create" | "edit") => void;
  onCancel: () => void;
}

const INPUT_CLASS =
  "rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15";

const MAX_UPLOAD_BYTES = 1_500_000;

function toDatetimeLocalValue(isoOrDate?: string): string {
  if (!isoOrDate) return "";
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return "";

  const pad = (n: number) => String(n).padStart(2, "0");
  const year = parsed.getFullYear();
  const month = pad(parsed.getMonth() + 1);
  const day = pad(parsed.getDate());
  const hours = pad(parsed.getHours());
  const minutes = pad(parsed.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function EventFormModal({
  mode,
  initialEvent,
  categories: providedCategories,
  onSuccess,
  onCancel,
}: EventFormModalProps) {
  const isEdit = mode === "edit" && Boolean(initialEvent);

  const [categories, setCategories] = useState<SerializedEventCategory[]>(
    providedCategories ?? [],
  );
  const [categoriesLoading, setCategoriesLoading] = useState(
    !providedCategories,
  );
  const [categoriesError, setCategoriesError] = useState<string | null>(null);

  const [categoryId, setCategoryId] = useState(initialEvent?.categoryId ?? "");
  const [title, setTitle] = useState(initialEvent?.title ?? "");
  const [description, setDescription] = useState(
    initialEvent?.description ?? "",
  );
  const [eventType, setEventType] = useState<EventType>(
    (initialEvent?.eventType as EventType) ?? "OFFLINE",
  );
  const [visibility, setVisibility] = useState<EventVisibility>(
    (initialEvent?.visibility as EventVisibility) ?? "PUBLIC",
  );
  const [totalSpots, setTotalSpots] = useState(
    initialEvent ? String(initialEvent.totalSpots) : "",
  );
  const [amount, setAmount] = useState(
    initialEvent ? String(initialEvent.amount) : "0",
  );
  const currency = DEFAULT_CURRENCY;
  const [status, setStatus] = useState<EventStatus>(
    (initialEvent?.status as EventStatus) ?? "DRAFT",
  );
  const [startDate, setStartDate] = useState(
    toDatetimeLocalValue(initialEvent?.startDate),
  );
  const [endDate, setEndDate] = useState(
    toDatetimeLocalValue(initialEvent?.endDate),
  );
  const [registrationStartDate, setRegistrationStartDate] = useState(
    toDatetimeLocalValue(initialEvent?.registrationStartDate),
  );
  const [registrationEndDate, setRegistrationEndDate] = useState(
    toDatetimeLocalValue(initialEvent?.registrationEndDate),
  );

  const [venueName, setVenueName] = useState(initialEvent?.venueName ?? "");
  const [venueAddress, setVenueAddress] = useState(
    initialEvent?.venueAddress ?? "",
  );
  const [city, setCity] = useState(initialEvent?.city ?? "");
  const [state, setState] = useState(initialEvent?.state ?? "");
  const [country, setCountry] = useState(initialEvent?.country ?? "");
  const [postalCode, setPostalCode] = useState(initialEvent?.postalCode ?? "");
  const [onlineMeetingUrl, setOnlineMeetingUrl] = useState(
    initialEvent?.onlineMeetingUrl ?? "",
  );
  const [bannerImage, setBannerImage] = useState(
    initialEvent?.bannerImage ?? "",
  );
  const [termsAndConditions, setTermsAndConditions] = useState(
    initialEvent?.termsAndConditions ?? "",
  );
  const [cancellationPolicy, setCancellationPolicy] = useState(
    initialEvent?.cancellationPolicy ?? "",
  );

  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (providedCategories) {
      return;
    }

    let isCancelled = false;
    async function loadCategories() {
      try {
        const res = await fetchEventCategories({ isActive: true });
        if (isCancelled) return;
        const list = [...res.categories];
        if (
          initialEvent?.category &&
          !list.some((cat) => cat.id === initialEvent.category?.id)
        ) {
          list.push({
            id: initialEvent.category.id,
            name: `${initialEvent.category.name} (Inactive)`,
            isActive: initialEvent.category.isActive,
          });
        }
        setCategories(list);
        setCategoriesError(null);
        if (!categoryId && list.length > 0 && !isEdit) {
          setCategoryId(list[0].id);
        }
      } catch (err: unknown) {
        if (isCancelled) return;
        setCategoriesError(
          err instanceof EventApiError
            ? err.message
            : "Unable to load categories.",
        );
      } finally {
        if (!isCancelled) {
          setCategoriesLoading(false);
        }
      }
    }

    void loadCategories();
    return () => {
      isCancelled = true;
    };
  }, [providedCategories, initialEvent, isEdit, categoryId]);

  const showVenueFields = eventType === "OFFLINE" || eventType === "HYBRID";
  const showOnlineMeetingUrl = eventType === "ONLINE" || eventType === "HYBRID";

  function handleBannerFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setFieldErrors((prev) => ({
        ...prev,
        bannerImage: "Please select a valid image file (PNG, JPG, WebP, GIF).",
      }));
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        bannerImage: "Banner image file must not exceed 1.5 MB.",
      }));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setBannerImage(reader.result);
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next.bannerImage;
          return next;
        });
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsedTotalSpots =
      totalSpots.trim() === "" ? undefined : Number(totalSpots.trim());
    const parsedAmount =
      amount.trim() === "" ? undefined : Number(amount.trim());
    const parsedStartDate = startDate
      ? new Date(startDate).toISOString()
      : undefined;
    const parsedEndDate = endDate ? new Date(endDate).toISOString() : undefined;
    const parsedRegStartDate = registrationStartDate
      ? new Date(registrationStartDate).toISOString()
      : undefined;
    const parsedRegEndDate = registrationEndDate
      ? new Date(registrationEndDate).toISOString()
      : undefined;

    if (!isEdit) {
      const validation = validateCreateEventInput({
        categoryId,
        title,
        description,
        eventCode: "AUTO-GENERATED",
        eventType,
        visibility,
        totalSpots: parsedTotalSpots,
        amount: parsedAmount,
        currency,
        startDate: parsedStartDate,
        endDate: parsedEndDate,
        registrationStartDate: parsedRegStartDate,
        registrationEndDate: parsedRegEndDate,
        venueName: showVenueFields ? venueName : undefined,
        venueAddress: showVenueFields ? venueAddress : undefined,
        city: showVenueFields ? city : undefined,
        state: showVenueFields ? state : undefined,
        country: showVenueFields ? country : undefined,
        postalCode: showVenueFields ? postalCode : undefined,
        onlineMeetingUrl: showOnlineMeetingUrl ? onlineMeetingUrl : undefined,
        bannerImage: bannerImage.trim() || undefined,
        termsAndConditions: termsAndConditions.trim() || undefined,
        cancellationPolicy: cancellationPolicy.trim() || undefined,
      });

      if (!validation.success) {
        setFieldErrors(validation.errors);
        setFormError(
          Object.values(validation.errors)[0] ??
            "Please fix the highlighted errors.",
        );
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await createEvent({
          categoryId: validation.data.categoryId,
          title: validation.data.title,
          description: validation.data.description,
          eventType: validation.data.eventType,
          visibility: validation.data.visibility,
          totalSpots: validation.data.totalSpots,
          amount: validation.data.amount,
          currency: validation.data.currency,
          startDate: validation.data.startDate.toISOString(),
          endDate: validation.data.endDate.toISOString(),
          registrationStartDate:
            validation.data.registrationStartDate.toISOString(),
          registrationEndDate:
            validation.data.registrationEndDate.toISOString(),
          ...(validation.data.venueName
            ? { venueName: validation.data.venueName }
            : {}),
          ...(validation.data.venueAddress
            ? { venueAddress: validation.data.venueAddress }
            : {}),
          ...(validation.data.city ? { city: validation.data.city } : {}),
          ...(validation.data.state ? { state: validation.data.state } : {}),
          ...(validation.data.country
            ? { country: validation.data.country }
            : {}),
          ...(validation.data.postalCode
            ? { postalCode: validation.data.postalCode }
            : {}),
          ...(validation.data.onlineMeetingUrl
            ? { onlineMeetingUrl: validation.data.onlineMeetingUrl }
            : {}),
          ...(validation.data.bannerImage
            ? { bannerImage: validation.data.bannerImage }
            : {}),
          ...(validation.data.termsAndConditions
            ? { termsAndConditions: validation.data.termsAndConditions }
            : {}),
          ...(validation.data.cancellationPolicy
            ? { cancellationPolicy: validation.data.cancellationPolicy }
            : {}),
        });
        onSuccess(result.event, "create");
      } catch (error: unknown) {
        if (error instanceof EventApiError) {
          setFormError(error.message);
          setFieldErrors(error.fieldErrors);
        } else {
          setFormError("Network error while creating event. Please try again.");
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!initialEvent) return;

    const validation = validateUpdateEventInput({
      categoryId,
      title,
      description,
      eventType,
      visibility,
      totalSpots: parsedTotalSpots,
      amount: parsedAmount,
      currency,
      status,
      startDate: parsedStartDate,
      endDate: parsedEndDate,
      registrationStartDate: parsedRegStartDate,
      registrationEndDate: parsedRegEndDate,
      venueName: showVenueFields ? venueName : "",
      venueAddress: showVenueFields ? venueAddress : "",
      city: showVenueFields ? city : "",
      state: showVenueFields ? state : "",
      country: showVenueFields ? country : "",
      postalCode: showVenueFields ? postalCode : "",
      onlineMeetingUrl: showOnlineMeetingUrl ? onlineMeetingUrl : "",
      bannerImage,
      termsAndConditions,
      cancellationPolicy,
    });

    if (!validation.success) {
      setFieldErrors(validation.errors);
      setFormError(
        Object.values(validation.errors)[0] ??
          "Please fix the highlighted errors.",
      );
      return;
    }

    const editErrors: Record<string, string> = {};
    if (showVenueFields) {
      if (!venueName.trim())
        editErrors.venueName = `Venue name is required for ${eventType} events.`;
      if (!venueAddress.trim())
        editErrors.venueAddress = `Venue address is required for ${eventType} events.`;
      if (!city.trim())
        editErrors.city = `City is required for ${eventType} events.`;
      if (!state.trim())
        editErrors.state = `State is required for ${eventType} events.`;
      if (!country.trim())
        editErrors.country = `Country is required for ${eventType} events.`;
      if (!postalCode.trim())
        editErrors.postalCode = `Postal code is required for ${eventType} events.`;
    }
    if (eventType === "ONLINE" && !onlineMeetingUrl.trim()) {
      editErrors.onlineMeetingUrl =
        "Online meeting URL is required for ONLINE events.";
    }
    if (Object.keys(editErrors).length > 0) {
      setFieldErrors(editErrors);
      setFormError(Object.values(editErrors)[0]);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await updateEvent(initialEvent.id, {
        categoryId: validation.data.categoryId,
        title: validation.data.title,
        description: validation.data.description,
        eventType: validation.data.eventType,
        visibility: validation.data.visibility,
        totalSpots: validation.data.totalSpots,
        amount: validation.data.amount,
        currency: validation.data.currency,
        status: validation.data.status,
        ...(validation.data.startDate
          ? { startDate: validation.data.startDate.toISOString() }
          : {}),
        ...(validation.data.endDate
          ? { endDate: validation.data.endDate.toISOString() }
          : {}),
        ...(validation.data.registrationStartDate
          ? {
              registrationStartDate:
                validation.data.registrationStartDate.toISOString(),
            }
          : {}),
        ...(validation.data.registrationEndDate
          ? {
              registrationEndDate:
                validation.data.registrationEndDate.toISOString(),
            }
          : {}),
        venueName: validation.data.venueName,
        venueAddress: validation.data.venueAddress,
        city: validation.data.city,
        state: validation.data.state,
        country: validation.data.country,
        postalCode: validation.data.postalCode,
        onlineMeetingUrl: validation.data.onlineMeetingUrl,
        bannerImage: validation.data.bannerImage,
        termsAndConditions: validation.data.termsAndConditions,
        cancellationPolicy: validation.data.cancellationPolicy,
      });
      onSuccess(result.event, "edit");
    } catch (error: unknown) {
      if (error instanceof EventApiError) {
        setFormError(error.message);
        setFieldErrors(error.fieldErrors);
      } else {
        setFormError("Network error while updating event. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[2px]"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-xl sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="event-modal-title"
                className="font-serif text-2xl font-medium tracking-tight text-foreground"
              >
                {isEdit ? "Edit Event" : "Create Event"}
              </h2>
              {isEdit && initialEvent ? (
                <span className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 font-mono text-xs font-medium text-muted">
                  {initialEvent.eventCode}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-muted">
              {isEdit
                ? "Update event details, schedule, venue or online link, and publication settings."
                : "New events are created in DRAFT status with a backend-generated event code."}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close modal"
            className="rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
          >
            Close
          </button>
        </div>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="mt-6 flex flex-col gap-5"
        >
          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {formError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label
                htmlFor="event-title"
                className="text-sm font-medium text-foreground"
              >
                Title
              </label>
              <input
                id="event-title"
                name="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.title ? (
                <p className="text-xs text-danger">{fieldErrors.title}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-category"
                className="text-sm font-medium text-foreground"
              >
                Category
              </label>
              <select
                id="event-category"
                name="categoryId"
                disabled={categoriesLoading}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">
                  {categoriesLoading
                    ? "Loading categories..."
                    : "Select a category"}
                </option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              {categoriesError ? (
                <p className="text-xs text-danger">{categoriesError}</p>
              ) : null}
              {fieldErrors.categoryId ? (
                <p className="text-xs text-danger">{fieldErrors.categoryId}</p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="event-type"
                  className="text-sm font-medium text-foreground"
                >
                  Event Type
                </label>
                <select
                  id="event-type"
                  name="eventType"
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as EventType)}
                  className={INPUT_CLASS}
                >
                  {EVENT_TYPES.map((typeOption) => (
                    <option key={typeOption} value={typeOption}>
                      {typeOption}
                    </option>
                  ))}
                </select>
                {fieldErrors.eventType ? (
                  <p className="text-xs text-danger">{fieldErrors.eventType}</p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="event-visibility"
                  className="text-sm font-medium text-foreground"
                >
                  Visibility
                </label>
                <select
                  id="event-visibility"
                  name="visibility"
                  value={visibility}
                  onChange={(e) =>
                    setVisibility(e.target.value as EventVisibility)
                  }
                  className={INPUT_CLASS}
                >
                  {EVENT_VISIBILITIES.map((vis) => (
                    <option key={vis} value={vis}>
                      {vis}
                    </option>
                  ))}
                </select>
                {fieldErrors.visibility ? (
                  <p className="text-xs text-danger">
                    {fieldErrors.visibility}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="event-description"
              className="text-sm font-medium text-foreground"
            >
              Description
            </label>
            <textarea
              id="event-description"
              name="description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={INPUT_CLASS}
            />
            {fieldErrors.description ? (
              <p className="text-xs text-danger">{fieldErrors.description}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-total-spots"
                className="text-sm font-medium text-foreground"
              >
                Total Spots
              </label>
              <input
                id="event-total-spots"
                name="totalSpots"
                type="number"
                min="1"
                step="1"
                value={totalSpots}
                onChange={(e) => setTotalSpots(e.target.value)}
                className={INPUT_CLASS}
              />
              {isEdit && initialEvent ? (
                <p className="text-xs text-muted">
                  Currently {initialEvent.availableSpots} of{" "}
                  {initialEvent.totalSpots} spots available.
                </p>
              ) : null}
              {fieldErrors.totalSpots ? (
                <p className="text-xs text-danger">{fieldErrors.totalSpots}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-amount"
                className="text-sm font-medium text-foreground"
              >
                Ticket Price (INR ₹)
              </label>
              <input
                id="event-amount"
                name="amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.amount ? (
                <p className="text-xs text-danger">{fieldErrors.amount}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-currency"
                className="text-sm font-medium text-foreground"
              >
                Currency
              </label>
              <select
                id="event-currency"
                name="currency"
                value={DEFAULT_CURRENCY}
                disabled
                aria-readonly="true"
                className={`${INPUT_CLASS} cursor-not-allowed bg-surface-muted/70 text-muted`}
              >
                <option value={DEFAULT_CURRENCY}>INR (₹) — Indian Rupee</option>
              </select>
              {fieldErrors.currency ? (
                <p className="text-xs text-danger">{fieldErrors.currency}</p>
              ) : null}
            </div>
          </div>

          {isEdit ? (
            <div className="flex flex-col gap-1.5 sm:max-w-xs">
              <label
                htmlFor="event-status"
                className="text-sm font-medium text-foreground"
              >
                Status
              </label>
              <select
                id="event-status"
                name="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as EventStatus)}
                className={INPUT_CLASS}
              >
                {EVENT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              {fieldErrors.status ? (
                <p className="text-xs text-danger">{fieldErrors.status}</p>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-start-date"
                className="text-sm font-medium text-foreground"
              >
                Start Date
              </label>
              <input
                id="event-start-date"
                name="startDate"
                type="datetime-local"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.startDate ? (
                <p className="text-xs text-danger">{fieldErrors.startDate}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-end-date"
                className="text-sm font-medium text-foreground"
              >
                End Date
              </label>
              <input
                id="event-end-date"
                name="endDate"
                type="datetime-local"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.endDate ? (
                <p className="text-xs text-danger">{fieldErrors.endDate}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-reg-start-date"
                className="text-sm font-medium text-foreground"
              >
                Registration Start Date
              </label>
              <input
                id="event-reg-start-date"
                name="registrationStartDate"
                type="datetime-local"
                value={registrationStartDate}
                onChange={(e) => setRegistrationStartDate(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.registrationStartDate ? (
                <p className="text-xs text-danger">
                  {fieldErrors.registrationStartDate}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-reg-end-date"
                className="text-sm font-medium text-foreground"
              >
                Registration End Date
              </label>
              <input
                id="event-reg-end-date"
                name="registrationEndDate"
                type="datetime-local"
                value={registrationEndDate}
                onChange={(e) => setRegistrationEndDate(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.registrationEndDate ? (
                <p className="text-xs text-danger">
                  {fieldErrors.registrationEndDate}
                </p>
              ) : null}
            </div>
          </div>

          {showVenueFields ? (
            <fieldset className="rounded-xl border border-border bg-surface-muted/40 p-4">
              <legend className="px-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                Venue Details ({eventType})
              </legend>
              <div className="mt-2 grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label
                    htmlFor="event-venue-name"
                    className="text-sm font-medium text-foreground"
                  >
                    Venue Name
                  </label>
                  <input
                    id="event-venue-name"
                    name="venueName"
                    type="text"
                    value={venueName}
                    onChange={(e) => setVenueName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.venueName ? (
                    <p className="text-xs text-danger">
                      {fieldErrors.venueName}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label
                    htmlFor="event-venue-address"
                    className="text-sm font-medium text-foreground"
                  >
                    Venue Address
                  </label>
                  <input
                    id="event-venue-address"
                    name="venueAddress"
                    type="text"
                    value={venueAddress}
                    onChange={(e) => setVenueAddress(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.venueAddress ? (
                    <p className="text-xs text-danger">
                      {fieldErrors.venueAddress}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="event-city"
                    className="text-sm font-medium text-foreground"
                  >
                    City
                  </label>
                  <input
                    id="event-city"
                    name="city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.city ? (
                    <p className="text-xs text-danger">{fieldErrors.city}</p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="event-state"
                    className="text-sm font-medium text-foreground"
                  >
                    State
                  </label>
                  <input
                    id="event-state"
                    name="state"
                    type="text"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.state ? (
                    <p className="text-xs text-danger">{fieldErrors.state}</p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="event-country"
                    className="text-sm font-medium text-foreground"
                  >
                    Country
                  </label>
                  <input
                    id="event-country"
                    name="country"
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.country ? (
                    <p className="text-xs text-danger">{fieldErrors.country}</p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="event-postal-code"
                    className="text-sm font-medium text-foreground"
                  >
                    Postal Code
                  </label>
                  <input
                    id="event-postal-code"
                    name="postalCode"
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.postalCode ? (
                    <p className="text-xs text-danger">
                      {fieldErrors.postalCode}
                    </p>
                  ) : null}
                </div>
              </div>
            </fieldset>
          ) : null}

          {showOnlineMeetingUrl ? (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-online-meeting-url"
                className="text-sm font-medium text-foreground"
              >
                Online Meeting URL
                {eventType === "HYBRID" ? " (Optional)" : ""}
              </label>
              <input
                id="event-online-meeting-url"
                name="onlineMeetingUrl"
                type="url"
                placeholder="https://meet.example.com/event-room"
                value={onlineMeetingUrl}
                onChange={(e) => setOnlineMeetingUrl(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.onlineMeetingUrl ? (
                <p className="text-xs text-danger">
                  {fieldErrors.onlineMeetingUrl}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-muted/40 p-4">
            <label
              htmlFor="event-banner-image"
              className="text-sm font-medium text-foreground"
            >
              Banner Image URL or Upload (Optional)
            </label>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                id="event-banner-image"
                name="bannerImage"
                type="text"
                placeholder="https://example.com/banner.jpg"
                value={bannerImage}
                onChange={(e) => setBannerImage(e.target.value)}
                className={`${INPUT_CLASS} min-w-0 flex-1`}
              />
              <label className="cursor-pointer rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted">
                Upload Image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleBannerFileChange}
                  className="sr-only"
                />
              </label>
              {bannerImage ? (
                <button
                  type="button"
                  onClick={() => setBannerImage("")}
                  className="rounded-xl border border-border bg-surface px-3 py-2.5 text-xs font-medium text-muted hover:text-danger"
                >
                  Clear
                </button>
              ) : null}
            </div>
            {fieldErrors.bannerImage ? (
              <p className="text-xs text-danger">{fieldErrors.bannerImage}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-terms"
                className="text-sm font-medium text-foreground"
              >
                Terms & Conditions (Optional)
              </label>
              <textarea
                id="event-terms"
                name="termsAndConditions"
                rows={3}
                value={termsAndConditions}
                onChange={(e) => setTermsAndConditions(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.termsAndConditions ? (
                <p className="text-xs text-danger">
                  {fieldErrors.termsAndConditions}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-cancellation-policy"
                className="text-sm font-medium text-foreground"
              >
                Cancellation Policy (Optional)
              </label>
              <textarea
                id="event-cancellation-policy"
                name="cancellationPolicy"
                rows={3}
                value={cancellationPolicy}
                onChange={(e) => setCancellationPolicy(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.cancellationPolicy ? (
                <p className="text-xs text-danger">
                  {fieldErrors.cancellationPolicy}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting
                ? isEdit
                  ? "Saving changes..."
                  : "Creating event..."
                : isEdit
                  ? "Save Changes"
                  : "Create Event"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
