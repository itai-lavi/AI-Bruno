import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

mkdirSync(".bruno-local", { recursive: true, mode: 0o700 });
try {
  writeFileSync(".bruno-local/token", randomBytes(32).toString("hex"), {
    flag: "wx",
    mode: 0o600,
  });
  console.log("Created .bruno-local/token. Keep this file private.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log("Keeping your existing .bruno-local/token.");
}
