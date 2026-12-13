
"use client";

import { useState, type FormEvent } from "react";
import type { EventSearchParams } from "@/lib/events/client";
import { EVENT_TYPES, type EventType } from "@/lib/events/constants";
import type { SerializedEventCategory } from "@/lib/events/serialize";
import type { EventSortField, SortDirection } from "@/lib/events/validation";

export interface EventSearchBarProps {
  categories?: SerializedEventCategory[];
  onSearch: (filters: EventSearchParams) => void;
  onReset: () => void;
  isLoading?: boolean;
}

const INPUT_CLASS =
  "w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15";

const LABEL_CLASS =
  "text-xs font-medium uppercase tracking-wider text-muted";

export function EventSearchBar({
  categories = [],
  onSearch,
  onReset,
  isLoading = false,
}: EventSearchBarProps) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [eventType, setEventType] = useState<EventType | "ALL">("ALL");
  const [venue, setVenue] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sortBy, setSortBy] = useState<EventSortField>("startDate");
  const [sortOrder, setSortOrder] = useState<SortDirection>("asc");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);

    if (minPrice.trim()) {
      const min = Number(minPrice.trim());
      if (!Number.isFinite(min) || min < 0) {
        setValidationError("Minimum price must be 0 or greater.");
        setShowFilters(true);
        return;
      }
    }

    if (maxPrice.trim()) {
      const max = Number(maxPrice.trim());
      if (!Number.isFinite(max) || max < 0) {
        setValidationError("Maximum price must be 0 or greater.");
        setShowFilters(true);
        return;
      }
    }

    if (
      minPrice.trim() &&
      maxPrice.trim() &&
      Number(minPrice.trim()) > Number(maxPrice.trim())
    ) {
      setValidationError(
        "Maximum price must be greater than or equal to minimum price.",
      );
      setShowFilters(true);
      return;
    }

    if (startDate && endDate) {
      const parsedStart = new Date(startDate);
      const parsedEnd = new Date(endDate);

      if (parsedEnd.getTime() < parsedStart.getTime()) {
        setValidationError("End date must not be earlier than start date.");
        setShowFilters(true);
        return;
      }
    }

    onSearch({
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(category.trim() ? { category: category.trim() } : {}),
      ...(eventType !== "ALL" ? { eventType } : {}),
      ...(venue.trim() ? { venue: venue.trim() } : {}),
      ...(startDate ? { startDate: new Date(startDate).toISOString() } : {}),
      ...(endDate ? { endDate: new Date(endDate).toISOString() } : {}),
      ...(minPrice.trim() ? { minPrice: minPrice.trim() } : {}),
      ...(maxPrice.trim() ? { maxPrice: maxPrice.trim() } : {}),
      sortBy,
      sortOrder,
    });
  }

  function handleResetClick() {
    setName("");
    setCategory("");
    setEventType("ALL");
    setVenue("");
    setStartDate("");
    setEndDate("");
    setMinPrice("");
    setMaxPrice("");
    setSortBy("startDate");
    setSortOrder("asc");
    setValidationError(null);
    setShowFilters(false);
    onReset();
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label="Search events"
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
    >
      {/* Primary search row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="search-event-name" className="sr-only">
            Event Name
          </label>
          <input
            id="search-event-name"
            name="name"
            type="text"
            placeholder="Search events..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div className="relative min-w-0 flex-1">
          <label htmlFor="search-event-venue" className="sr-only">
            Venue / City
          </label>
          <input
            id="search-event-venue"
            name="venue"
            type="text"
            placeholder="Search location..."
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <button
          type="button"
          onClick={() => setShowFilters((prev) => !prev)}
          aria-expanded={showFilters}
          aria-controls="event-advanced-filters"
          className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
            showFilters
              ? "border-primary bg-primary/5 text-primary"
              : "border-border bg-surface text-foreground hover:bg-surface-muted"
          }`}
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M4 7h16M7 12h10m-7 5h4" />
          </svg>
          Filters
          <svg
            className={`h-4 w-4 transition-transform ${
              showFilters ? "rotate-180" : ""
            }`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <button
          type="submit"
          disabled={isLoading}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? "Searching..." : "Search"}
        </button>
      </div>

      {/* Advanced filters */}
      {showFilters && (
        <div
          id="event-advanced-filters"
          className="mt-5 border-t border-border pt-5"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="search-event-category" className={LABEL_CLASS}>
                Category
              </label>
              <select
                id="search-event-category"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="search-event-type" className={LABEL_CLASS}>
                Event Type
              </label>
              <select
                id="search-event-type"
                name="eventType"
                value={eventType}
                onChange={(e) =>
                  setEventType(e.target.value as EventType | "ALL")
                }
                className={INPUT_CLASS}
              >
                <option value="ALL">All Types</option>
                {EVENT_TYPES.map((typeOption) => (
                  <option key={typeOption} value={typeOption}>
                    {typeOption}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="search-min-price" className={LABEL_CLASS}>
                Min Price (₹)
              </label>
              <input
                id="search-min-price"
                name="minPrice"
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="search-max-price" className={LABEL_CLASS}>
                Max Price (₹)
              </label>
              <input
                id="search-max-price"
                name="maxPrice"
                type="number"
                min="0"
                step="0.01"
                placeholder="Any"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="search-start-date" className={LABEL_CLASS}>
                From Date
              </label>
              <input
                id="search-start-date"
                name="startDate"
                type="datetime-local"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="search-end-date" className={LABEL_CLASS}>
                To Date
              </label>
              <input
                id="search-end-date"
                name="endDate"
                type="datetime-local"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="search-sort-by" className={LABEL_CLASS}>
                Sort By
              </label>
              <select
                id="search-sort-by"
                name="sortBy"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as EventSortField)
                }
                className={INPUT_CLASS}
              >
                <option value="startDate">Start Date</option>
                <option value="endDate">End Date</option>
                <option value="amount">Price</option>
                <option value="title">Title</option>
                <option value="createdAt">Created Date</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="search-sort-order" className={LABEL_CLASS}>
                Order
              </label>
              <select
                id="search-sort-order"
                name="sortOrder"
                value={sortOrder}
                onChange={(e) =>
                  setSortOrder(e.target.value as SortDirection)
                }
                className={INPUT_CLASS}
              >
                <option value="asc">Ascending</option>
                <option value="desc">Descending</option>
              </select>
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {validationError}
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={handleResetClick}
              disabled={isLoading}
              className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              Reset Filters
            </button>
          </div>
        </div>
      )}

      {!showFilters && validationError && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          {validationError}
        </div>
      )}
    </form>
  );
}
