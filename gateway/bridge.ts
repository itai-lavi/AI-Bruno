import type { Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import WebSocket, { WebSocketServer } from "ws";
import { sessionConfig } from "../lib/ai/sessionConfig";
import { searchWeb } from "../lib/ai/search";
import { runTool } from "../lib/ai/tools";
import { VoiceLevel } from "./voice-level";

export function attachBridge(server: Server, path: string, token: string) {
  if (!/^[a-f0-9]{64}$/.test(token) || !process.env.OPENAI_API_KEY)
    throw Error("Check gateway credentials");
  const auth = Buffer.from("Bearer " + token);
  const devices = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  server.on("upgrade", (req, socket, head) => {
    const supplied = Buffer.from(req.headers.authorization || "");
    if (
      req.url?.split("?")[0] !== path ||
      req.headers.origin ||
      supplied.length !== auth.length ||
      !timingSafeEqual(auth, supplied) ||
      devices.clients.size
    ) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    devices.handleUpgrade(req, socket, head, (client) =>
      devices.emit("connection", client),
    );
  });

  // Bound cost if background noise repeatedly triggers the local detector.
  let starts: number[] = [];
  devices.on("connection", (device: WebSocket) => {
    const microphone = new VoiceLevel("microphone");
    const speaker = new VoiceLevel("speaker");
    let api: WebSocket | undefined;
    let phase:
      "standby" | "connecting" | "listening" | "answering" | "playing" =
      "standby";
    const send = (data: object) => api?.send(JSON.stringify(data));
    const lifetime = new AbortController();
    let searched = false;
    let searches = 0;
    const stop = () => {
      lifetime.abort();
      clearTimeout(timer);
      clearTimeout(limit);
      api?.terminate();
      api = undefined;
      device.terminate();
    };
    let timer = setTimeout(stop, 10000);
    const limit = setTimeout(stop, 180000);
    const timeout = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(stop, ms);
    };
    function listen() {
      console.log("Listening");
      searched = false;
      phase = "listening";
      device.send("listen");
      timeout(10000);
    }
    function wake() {
      const now = Date.now();
      starts = starts.filter((t) => now - t < 60000);
      if (starts.length >= 4) return stop();
      starts.push(now);
      console.log("Opening conversation");
      phase = "connecting";
      const config = sessionConfig();
      api = new WebSocket(
        "wss://api.openai.com/v1/realtime?model=" + config.model,
        {
          headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY },
          handshakeTimeout: 8000,
        },
      );
      api
        .on("close", (code) => {
          console.log("Realtime closed", code);
          stop();
        })
        .on("error", () => {
          console.warn("Realtime transport error");
          stop();
        });
      api.on("open", () => send({ type: "session.update", session: config }));
      api.on("message", async (raw) => {
        const event = JSON.parse(raw.toString());
        switch (event.type) {
          case "session.updated":
            if (phase === "connecting") listen();
            break;
          case "input_audio_buffer.speech_started":
            if (phase === "listening") timeout(30000);
            break;
          case "input_audio_buffer.speech_stopped":
            console.log("Speech ended");
            phase = "answering";
            device.send("pause");
            timeout(30000);
            break;
          case "response.output_audio.delta": {
            const pcm = speaker.process(Buffer.from(event.delta, "base64"));
            if (device.bufferedAmount > 1024 * 1024) return stop();
            for (let i = 0; i < pcm.length; i += 1920)
              device.send(pcm.subarray(i, i + 1920));
            break;
          }
          case "response.done": {
            if (event.response.status !== "completed") {
              console.warn(
                "Reply failed",
                event.response.status,
                event.response.status_details?.reason,
                event.response.status_details?.error?.code,
              );
              return stop();
            }
            const calls = event.response.output.filter(
              (item: { type: string }) => item.type === "function_call",
            );
            for (const call of calls) {
              let output: string;
              if (call.name === "search_web") {
                if (searched || searches >= 6) {
                  output = JSON.stringify({
                    error: "Search limit reached. Do not retry.",
                  });
                } else {
                  searched = true;
                  searches++;
                  device.send("search");
                  timeout(30000);
                  output = await searchWeb(call.arguments, lifetime.signal);
                  if (lifetime.signal.aborted) return;
                }
              } else
                output = runTool(
                  call.name,
                  call.arguments,
                  process.env.BRUNO_TIMEZONE || "UTC",
                );
              send({
                type: "conversation.item.create",
                item: {
                  type: "function_call_output",
                  call_id: call.call_id,
                  output,
                },
              });
            }
            if (calls.length)
              send({
                type: "response.create",
                response: { tool_choice: "none" },
              });
            else {
              console.log("Reply sent");
              phase = "playing";
              device.send("end");
              timeout(45000);
            }
            break;
          }
          case "error":
            console.warn("Realtime error", event.error?.code);
            device.send("error", stop);
            break;
        }
      });
    }
    device
      .on("close", (code) => {
        console.log("Disconnected", phase, code);
        stop();
      })
      .on("error", () => {
        console.warn("Device transport error");
        stop();
      });
    device.on("message", (raw, binary) => {
      if (binary) {
        if (phase === "listening" && api?.readyState === WebSocket.OPEN) {
          if (api.bufferedAmount > 96000) return stop();
          const pcm = Buffer.from(raw as Buffer);
          if (pcm.length % 2) return stop();
          send({
            type: "input_audio_buffer.append",
            audio: microphone.process(pcm).toString("base64"),
          });
        }
      } else if (raw.toString() === "wake" && phase === "standby") wake();
      else if (raw.toString() === "played" && phase === "playing") listen();
    });
    console.log("Device authenticated");
    device.send("ready");
  });
}
