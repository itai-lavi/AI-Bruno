import { createServer } from "node:http";
import { attachBridge } from "./bridge";

// Vercel terminates TLS and dispatches the WebSocket upgrade to this server.
const server = createServer((_, res) => {
  res.writeHead(200, {
    "Content-Type": "text/plain",
    "Cache-Control": "no-store",
  });
  res.end("Bruno gateway online\n");
});
attachBridge(server, "/api/collar", process.env.BRUNO_DEVICE_TOKEN || "");
export default server;
