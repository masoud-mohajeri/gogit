// @vitest-environment jsdom
import { test, expect } from "vitest";
import { render } from "@testing-library/react";
import { Graph } from "./Graph";
test("merge paths share the row center and mark HEAD", () => {
  const row = {
    Hash: "a",
    Time: 0,
    Subject: "merge",
    Author: "",
    Parents: ["b", "c"],
    Column: 0,
    Color: 1,
    Edges: [0, 1].map((To) => ({ From: 0, To, Incoming: false, Color: To })),
  };
  const { container } = render(<Graph row={row} head />);
  expect(container.querySelectorAll("path")).toHaveLength(2);
  expect(container.querySelectorAll("circle")).toHaveLength(2);
  expect(container.querySelectorAll("path")[1].getAttribute("d")).toMatch(
    /^M20 17 .*36 34$/,
  );
});
