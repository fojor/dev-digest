import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import onboarding from "../../../../../../../messages/en/onboarding.json";
import { TourCard } from "./TourCard";

const renderCard = (failed = false) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ onboarding }}>
      <TourCard id="architecture" title="Architecture overview" icon="Boxes" failed={failed}>
        <p>card body</p>
      </TourCard>
    </NextIntlClientProvider>,
  );

describe("TourCard", () => {
  it("is open by default and the native header button toggles it (Enter and Space click a button)", () => {
    renderCard();
    const header = screen.getByRole("button", { name: /Architecture overview/ });
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("card body")).toBeVisible();

    fireEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("card body")).not.toBeVisible();

    fireEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("card body")).toBeVisible();
  });

  it("shows the failed message instead of the body for a failed section", () => {
    renderCard(true);
    expect(screen.getByText("This section could not be generated. Try Regenerate.")).toBeInTheDocument();
    expect(screen.queryByText("card body")).not.toBeInTheDocument();
  });
});
