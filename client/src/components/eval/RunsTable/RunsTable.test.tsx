import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { makeRun, renderIntl } from "../test-utils";
import { RunsTable } from "./RunsTable";

afterEach(cleanup);

const newest = makeRun({ id: "r3", started_at: "2026-05-29T09:14:00.000Z", config_version: 7 });
const middle = makeRun({
  id: "r2",
  started_at: "2026-05-24T09:14:00.000Z",
  config_version: 6,
  metrics: null,
  cost_usd: null,
  status: "failed",
  error: "interrupted",
});
const oldest = makeRun({ id: "r1", started_at: "2026-05-19T09:14:00.000Z", config_version: 6 });
const single = makeRun({ id: "rs", scope: "single_case", case_name: "SQL injection", started_at: "2026-05-30T08:00:00.000Z" });

const compareBtn = () => screen.getByRole("button", { name: "Compare" });

describe("RunsTable", () => {
  it("renders every column per run, with dashes for missing metrics and a partial cost (AC-34)", () => {
    renderIntl(<RunsTable runs={[newest, middle]} onCompare={vi.fn()} />);
    const rows = screen.getAllByRole("row");
    // header + 2 runs, newest first as given
    expect(rows).toHaveLength(3);
    const first = within(rows[1]!);
    expect(first.getByText("Completed")).toBeInTheDocument();
    expect(first.getByText("2026-05-29 09:14")).toBeInTheDocument();
    expect(first.getByText("1m 12s")).toBeInTheDocument();
    expect(first.getByText("gpt-4.1")).toBeInTheDocument();
    expect(first.getByText("v7")).toBeInTheDocument();
    expect(first.getByText("ds-aaaaaa (20)")).toBeInTheDocument();
    expect(first.getByText("82%")).toBeInTheDocument();
    expect(first.getByText("90%")).toBeInTheDocument();
    expect(first.getByText("95%")).toBeInTheDocument();
    expect(first.getByText("17/20")).toBeInTheDocument();
    expect(first.getByText("≥ $0.230")).toBeInTheDocument();

    const second = within(rows[2]!);
    expect(second.getByText("Failed")).toBeInTheDocument();
    expect(second.getAllByText("—").length).toBeGreaterThanOrEqual(5);
  });

  it("labels single-case runs and gives them no checkbox (AC-52)", () => {
    renderIntl(<RunsTable runs={[single, newest]} onCompare={vi.fn()} />);
    expect(screen.getByText("single case · SQL injection")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  });

  it("enables Compare only for exactly two completed full runs and passes older → newer (AC-39, AC-44)", () => {
    const onCompare = vi.fn();
    renderIntl(<RunsTable runs={[newest, middle, oldest]} onCompare={onCompare} />);
    const boxes = screen.getAllByRole("checkbox");
    expect(compareBtn()).toBeDisabled();

    fireEvent.click(boxes[0]!);
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    expect(compareBtn()).toBeDisabled();

    fireEvent.click(boxes[1]!); // failed run
    expect(compareBtn()).toBeDisabled();

    fireEvent.click(boxes[1]!);
    fireEvent.click(boxes[2]!);
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    expect(compareBtn()).toBeEnabled();
    fireEvent.click(compareBtn());
    expect(onCompare).toHaveBeenCalledWith("r1", "r3");

    fireEvent.click(boxes[1]!); // three selected
    expect(compareBtn()).toBeDisabled();
  });

  it("disables Compare for runs of different owners", () => {
    const other = makeRun({ id: "x", owner_id: "agent-2" });
    renderIntl(<RunsTable runs={[newest, other]} onCompare={vi.fn()} />);
    screen.getAllByRole("checkbox").forEach((b) => fireEvent.click(b));
    expect(compareBtn()).toBeDisabled();
  });

  it("marks a version with * when the same version has different fingerprints", () => {
    const edited = makeRun({
      id: "e",
      config: { ...(newest.config as object), fingerprint: "fp-other" } as typeof newest.config,
    });
    renderIntl(<RunsTable runs={[edited, newest]} onCompare={vi.fn()} />);
    expect(screen.getAllByText("v7*")).toHaveLength(2);
  });

  it("shows an empty message without runs", () => {
    renderIntl(<RunsTable runs={[]} onCompare={vi.fn()} />);
    expect(screen.getByText("No eval runs in this period.")).toBeInTheDocument();
    // the section heading stays visible (screen 03)
    expect(screen.getByRole("heading", { name: "Recent runs" })).toBeInTheDocument();
  });
});
