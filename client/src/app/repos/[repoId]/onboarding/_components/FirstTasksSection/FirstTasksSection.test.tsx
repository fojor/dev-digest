import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import onboarding from "../../../../../../../messages/en/onboarding.json";
import { FirstTasksSection } from "./FirstTasksSection";

describe("FirstTasksSection", () => {
  it("shows exactly the four fixed sentences in order", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ onboarding }}>
        <FirstTasksSection />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Run the project locally using the steps in How to run locally.",
      "Run the project's tests and check that they pass.",
      "Read the first three files of the Guided reading path.",
      "Make a small change on a new branch and open a pull request.",
    ]);
  });
});
