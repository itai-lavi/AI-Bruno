import { afterEach, expect, it, vi } from "vitest";
import { searchWeb } from "../lib/ai/search";
import { runTool } from "../lib/ai/tools";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("uses the requested city's clock and rejects invalid zones", () => {
  const time = JSON.parse(
    runTool("get_current_time", '{"timezone":"Asia/Tokyo"}', "UTC"),
  );
  expect(time.timezone).toBe("Asia/Tokyo");
  expect(time.dateTime).toBeTruthy();
  expect(
    JSON.parse(runTool("get_current_time", '{"timezone":"Mars"}', "UTC")).error,
  ).toBeTruthy();
});
it("accepts weather sources even without inline citations and sends only the query", async () => {
  vi.stubEnv("OPENAI_API_KEY", "dummy");
  vi.stubEnv("BRUNO_FAMILY", "private context");
  const request = vi.fn(async (_url: string, _opts: RequestInit) =>
    Response.json({
      status: "completed",
      output: [
        {
          type: "web_search_call",
          status: "completed",
          action: { sources: [{ url: "https://weather.example/test" }] },
        },
        { type: "message", content: [{ type: "output_text", text: "Clear" }] },
      ],
    }),
  );
  vi.stubGlobal("fetch", request);
  const result = await searchWeb(
    '{"query":"weather","other":"private context"}',
    new AbortController().signal,
  );
  expect(JSON.parse(result)).toEqual({
    answer: "Clear",
    sources: ["weather.example"],
  });
  expect(request.mock.calls[0][1].body).not.toContain("private context");
});
it("rejects ungrounded answers and skips canceled searches", async () => {
  vi.stubEnv("OPENAI_API_KEY", "dummy");
  const request = vi.fn(async () =>
    Response.json({
      status: "completed",
      output: [
        { type: "message", content: [{ type: "output_text", text: "Guess" }] },
      ],
    }),
  );
  vi.stubGlobal("fetch", request);
  for (const signal of [new AbortController().signal, AbortSignal.abort()]) {
    expect(
      JSON.parse(await searchWeb('{"query":"news"}', signal)).error,
    ).toBeTruthy();
  }
  expect(request).toHaveBeenCalledTimes(1);
});
