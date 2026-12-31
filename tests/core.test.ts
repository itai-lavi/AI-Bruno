import { expect, it } from "vitest";
import { calculate, runTool } from "../lib/ai/tools";
import { sessionConfig } from "../lib/ai/sessionConfig";

it("builds the dog voice with optional private context", () => {
  const config = sessionConfig({
    BRUNO_NAME: "Buddy",
    BRUNO_PERSONALITY: "Loves tennis balls.",
    BRUNO_FAMILY: "Sam takes you swimming.",
  });
  for (const text of [
    "Buddy",
    "fictional",
    "one short phrase",
    "sound alone",
    "answer accurately",
    "Loves tennis balls.",
    "Sam takes you swimming.",
  ])
    expect(config.instructions).toContain(text);
  expect(config.audio.output.voice).toBe("cedar");
  expect(sessionConfig({}).instructions).not.toContain("Your family, from");
});
it("calculates safely with precedence", () => {
  expect(calculate("25 * (16 + 2)")).toBe(450);
  expect(() => calculate("process.exit()")).toThrow();
  expect(() => calculate("1/0")).toThrow();
});
it("uses the configured timezone", () =>
  expect(
    JSON.parse(runTool("get_current_time", "{}", "Europe/London")).timezone,
  ).toBe("Europe/London"));
