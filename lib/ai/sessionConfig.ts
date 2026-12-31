import { instructions } from "./personality";
import { tools } from "./tools";
import { settings } from "../settings";

export function sessionConfig(env: NodeJS.ProcessEnv = process.env) {
  const { name, personality, style, voice, family } = settings(env);
  return {
    type: "realtime",
    model: "gpt-realtime-2.1",
    instructions: instructions(name, personality, style, family),
    audio: {
      input: {
        turn_detection: {
          type: "server_vad",
          create_response: true,
          interrupt_response: false,
        },
      },
      output: { voice },
    },
    tools,
    tool_choice: "auto",
  };
}
