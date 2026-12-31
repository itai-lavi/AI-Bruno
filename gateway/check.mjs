import { readFileSync } from "node:fs";
import WebSocket from "ws";
import { hostName } from "./host.mjs";

const host = hostName(process.argv[2]);
const token = readFileSync(".bruno-local/token", "utf8").trim();
if (!/^[a-f0-9]{64}$/.test(token))
  throw Error("Expected a generated device token");
function probe(authorized) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket("wss://" + host + "/api/collar", {
      headers: authorized ? { Authorization: "Bearer " + token } : {},
      handshakeTimeout: 10000,
    });
    const timeout = setTimeout(() => socket.terminate(), 15000);
    socket.on("close", () => {
      clearTimeout(timeout);
      reject(Error("Closed before ready"));
    });
    socket.on("error", reject);
    socket.on("unexpected-response", (_, response) => {
      response.resume();
      clearTimeout(timeout);
      if (!authorized && response.statusCode === 403) resolve();
      else reject(Error("Unexpected HTTP status " + response.statusCode));
      socket.terminate();
    });
    socket.on("message", (data) => {
      if (authorized && data.toString() === "ready") resolve();
      else reject(Error("Unexpected gateway response"));
      socket.close();
    });
  });
}
await probe(false);
await probe(true);
console.log(
  "Gateway rejected anonymous access and accepted your device. No voice session started.",
);
