import { expect, test } from "vitest";
import { VoiceLevel } from "../gateway/voice-level";

function samples(amplitude: number) {
  const b = Buffer.alloc(4800);
  for (let i = 0; i < b.length; i += 2)
    b.writeInt16LE(i % 4 ? amplitude : -amplitude, i);
  return b;
}
for (const direction of ["speaker", "microphone"] as const) {
  test(direction + " boosts quiet speech and limits transients", () => {
    const level = new VoiceLevel(direction);
    expect(level.process(samples(0))).toEqual(samples(0));
    const quiet = level.process(samples(1000));
    expect(quiet.readInt16LE(4798)).toBeGreaterThan(
      direction === "speaker" ? 7500 : 3700,
    );
    const loud = samples(32767);
    loud.writeInt16LE(-32768, 0);
    const output = level.process(loud);
    expect(output.length).toBe(4800);
    for (let i = 0; i < output.length; i += 2)
      expect(Math.abs(output.readInt16LE(i))).toBeLessThanOrEqual(
        direction === "speaker" ? 32000 : 30000,
      );
    expect(level.process(samples(0))).toEqual(samples(0));
  });
}
test("low microphone noise stays at unity", () => {
  expect(new VoiceLevel("microphone").process(samples(100))).toEqual(
    samples(100),
  );
});
