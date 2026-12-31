import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { hostName } from "../gateway/host.mjs";

const host = hostName(process.argv[2]);
const folder = "firmware/BrunoWake/";
function bytes(name, data) {
  const lines = [];
  for (let i = 0; i < data.length; i += 24)
    lines.push(data.subarray(i, i + 24).join(","));
  return (
    "alignas(16) static const unsigned char " +
    name +
    "[] = {\n" +
    lines.join(",\n") +
    "\n};\n"
  );
}
const options = process.argv.slice(3);
const custom = options.includes("--custom");
const portraits = options.filter((arg) => arg !== "--custom");
if (portraits.length > 1) throw Error("Expected at most one portrait");
const name = custom
  ? JSON.parse(readFileSync(".bruno-local/custom/name.json", "utf8"))
  : "Bruno";
if (typeof name !== "string" || !/^[A-Za-z][A-Za-z -]{0,11}$/.test(name))
  throw Error("Invalid pet display name");
const model = readFileSync(
  custom
    ? ".bruno-local/custom/wake.tflite"
    : "wakeword/model/hey_bruno.tflite",
);
if (model.toString("ascii", 4, 8) !== "TFL3")
  throw Error("Invalid TFLite model");
let display =
  "static constexpr char gatewayHost[] = " + JSON.stringify(host) + ";\n";
display += 'static constexpr char petLabel[] = "' + name.toUpperCase() + '";\n';
display += 'static constexpr char wakeLabel[] = "Say Hey ' + name + '";\n';
display += 'static constexpr char replyLabel[] = "' + name + ' speaking";\n';
display += execFileSync(process.execPath, ["firmware/cloud-cert.mjs"], {
  encoding: "utf8",
});
if (portraits[0]) {
  const jpg = readFileSync(portraits[0]);
  if (jpg.length > 128 * 1024 || jpg[0] !== 255 || jpg[1] !== 216)
    throw Error("Use a 135x180 baseline JPEG up to 128 KiB");
  display += "#define HAS_PORTRAIT\n" + bytes("brunoPortrait", jpg);
}
writeFileSync(folder + "model.h", bytes("modelData", model));
writeFileSync(folder + "display_data.h", display, { mode: 0o600 });
console.log("Generated headers for BrunoWake.ino");
