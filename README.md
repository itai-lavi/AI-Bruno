# Hey Bruno · M5Stack StickS3

Turn a StickS3 into a talking dog. Just Say **Hey Bruno**, ask a question when the display says **Talk now**, and hear the reply on the built-in speaker. The StickS3 only needs Wi-Fi after setup. Your computer can be off.

**StickS3** → authenticated WebSocket over TLS → **your Vercel gateway** → **OpenAI Realtime**

Wake detection runs on the device. On activation it buffers your first words while connecting, then sends audio to the gateway. It takes turns listening and speaking. After about ten seconds without speech in listening mode, it disconnects and returns to local wake detection. The assistant can calculate, check world clocks and search the web for current information such as weather, surf and news. Try “What time is it in Tokyo?” or “What’s the weather in New York City?”

## Have a different pet?

[Train your own wake word](wakeword/README.md) with a computer microphone or phone recordings. For example, to use **Hey Luna**, run these commands after installing the prerequisites in the guide.

```sh
npm ci
npm run train:setup
npm run record -- Luna
npm run train -- Luna --check
npm run train -- Luna
```

Then set `BRUNO_NAME` on your gateway and add `--custom` to the device command below. Your recordings and trained model stay local. The bundled detector is ready to use if you want to try **Hey Bruno** first.

## Build your own

You'll need an M5Stack StickS3, a USB data cable, password-protected 2.4 GHz Wi-Fi, Node.js 22.14+ (use Node 24 LTS), Python 3, Arduino IDE, a Vercel account, and an [OpenAI API key](https://platform.openai.com/api-keys) with Realtime access and billing. **OpenAI usage costs money**, including web searches and accidental activations. Check your hosting limits and set usage alerts.

1. Fork this repository, clone your copy and open a terminal in its root. Run these commands once.

   ```sh
   npm ci
   npm run token
   npm run stage
   ```

2. [Deploy your gateway](gateway/README.md) using **your** API key and the generated device token. Check its permanent production hostname. Replace the example below with your own hostname everywhere.

   ```sh
   npm run check -- your-project.vercel.app
   npm run device -- your-project.vercel.app
   ```

3. [Install the board libraries, flash and pair over USB](firmware/README.md). Wait for **Say Hey Bruno**. Try button A first, then test the wake word. Button B pauses or resumes detection in standby. Either button ends a conversation.

## Make it yours

| Change | Where |
| --- | --- |
| Name, voice, personality, family facts, timezone | [Vercel environment variables](gateway/README.md), then redeploy |
| Speaking rules and dog reactions | [Personality prompt](lib/ai/personality.ts) |
| Realtime model or tools | [Session setup](lib/ai/sessionConfig.ts) and [tools](lib/ai/tools.ts) |
| Screen art, volume or Wi-Fi | [Device guide](firmware/README.md) |
| Wake sensitivity or phrase | [Wake model](wakeword/README.md) |

Changing the assistant’s name alone keeps **Hey Bruno** as the wake phrase. Use the custom model option to change the detector and screen labels. The gateway uses OpenAI's Realtime protocol. Another provider would need a compatible adapter.

## Privacy and development

- Only enter the OpenAI key on Vercel. Keep the token, Wi-Fi password, personal facts, recordings, photos and flash backups out of Git. The [example settings](.env.example) contain no credentials.
- People nearby can activate the assistant and hear its replies. Get consent before use and never put secrets in the prompt. False wakes can transmit nearby speech.
- Review staged changes with `git diff --cached`. Avoid force-adding ignored files or sharing the working directory as a ZIP. Clone a clean copy for another device.
- Run `npm run typecheck` and `npm test` locally. Tests exercise audio processing, settings, tools and gateway authentication without an API key. The firmware compiles separately in Arduino IDE.
