import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/page";

describe("HomePage", () => {
  it("renders the PLANZO hero wordmark and the three showcase feature sections", () => {
    render(<HomePage />);

    expect(
      screen.getByRole("heading", { name: /^PLANZO$/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Manage every event\. Effortlessly\./i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Your events\. Your AI assistant\./i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Discover\. Book\. Experience\./i }),
    ).toBeInTheDocument();
  });
});
