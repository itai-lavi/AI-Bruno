import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import { it, expect, vi, afterEach } from "vitest";
import { attachBridge } from "../gateway/bridge";

afterEach(() => {
  vi.unstubAllEnvs();
});
it("fails closed for missing credentials", () => {
  vi.stubEnv("OPENAI_API_KEY", "");
  expect(() =>
    attachBridge(
      createServer(),
      "/api/collar",
      randomBytes(32).toString("hex"),
    ),
  ).toThrow();
  vi.stubEnv("OPENAI_API_KEY", "dummy");
  expect(() => attachBridge(createServer(), "/api/collar", "")).toThrow();
});
it("rejects anonymous and incorrect credentials before accepting a device", async () => {
  vi.stubEnv("OPENAI_API_KEY", "dummy");
  const server = createServer();
  const token = randomBytes(32).toString("hex");
  attachBridge(server, "/api/collar", token);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url =
    "ws://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/collar";
  const sockets: WebSocket[] = [];
  try {
    for (const credential of ["", randomBytes(32).toString("hex"), token]) {
      const device = new WebSocket(url, {
        headers: credential ? { Authorization: "Bearer " + credential } : {},
      });
      sockets.push(device);
      if (credential !== token)
        await expect(once(device, "open")).rejects.toThrow("403");
      else expect((await once(device, "message"))[0].toString()).toBe("ready");
    }
  } finally {
    for (const socket of sockets) socket.terminate();
    server.close();
  }
});
