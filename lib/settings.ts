import { DEFAULT_PERSONALITY } from "./ai/personality";

export function settings(env: NodeJS.ProcessEnv = process.env) {
  return {
    name: env.BRUNO_NAME?.trim() || "Bruno",
    personality: env.BRUNO_PERSONALITY?.trim() || DEFAULT_PERSONALITY,
    style: env.BRUNO_STYLE?.trim() || "Relaxed, casual, expressive and warm.",
    voice: env.BRUNO_VOICE?.trim() || "cedar",
    family: env.BRUNO_FAMILY?.trim() || undefined,
  };
}
