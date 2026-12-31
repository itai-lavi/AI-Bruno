export const tools = [
  {
    type: "function",
    name: "get_current_time",
    description:
      "Get the current date and time. Supply an IANA timezone for a specific city, e.g. Asia/Tokyo. Omit for the configured timezone.",
    parameters: {
      type: "object",
      properties: { timezone: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "search_web",
    description:
      "Look up current information, weather, surf, news, safety guidance or uncertain facts. Use a short standalone public search question. Never include secrets, family details, or exact home addresses.",
    parameters: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "calculate",
    description:
      "Calculate an arithmetic expression with numbers, parentheses and + - * /.",
    parameters: {
      type: "object",
      properties: { expression: { type: "string" } },
      required: ["expression"],
      additionalProperties: false,
    },
  },
];
export function calculate(expression: string): number {
  if (expression.length > 200 || !/^[\d.\s()+*/-]+$/.test(expression))
    throw Error("Invalid expression");
  const tokens = expression.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+*/-]/g) || [];
  let i = 0;
  function factor(): number {
    const t = tokens[i++];
    if (t === "-") return -factor();
    if (t === "+") return factor();
    if (t === "(") {
      const n = expr();
      if (tokens[i++] !== ")") throw Error("Missing parenthesis");
      return n;
    }
    if (!t || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(t))
      throw Error("Expected number");
    return Number(t);
  }
  function term(): number {
    let n = factor();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const op = tokens[i++],
        r = factor();
      n = op === "*" ? n * r : n / r;
    }
    return n;
  }
  function expr(): number {
    let n = term();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const op = tokens[i++],
        r = term();
      n = op === "+" ? n + r : n - r;
    }
    return n;
  }
  const result = expr();
  if (i !== tokens.length || !Number.isFinite(result))
    throw Error("Invalid result");
  return result;
}
export function runTool(name: string, args: string, timezone: string): string {
  try {
    const data = JSON.parse(args);
    if (name === "calculate" && typeof data.expression === "string")
      return JSON.stringify({ result: calculate(data.expression) });
    if (name === "get_current_time") {
      if (typeof data.timezone === "string" && data.timezone.trim())
        timezone = data.timezone.trim();
      return JSON.stringify({
        dateTime: new Intl.DateTimeFormat("en-US", {
          timeZone: timezone,
          dateStyle: "full",
          timeStyle: "long",
        }).format(new Date()),
        timezone,
      });
    }
    return JSON.stringify({ error: "Unknown tool" });
  } catch {
    return JSON.stringify({ error: "Could not complete this request" });
  }
}
