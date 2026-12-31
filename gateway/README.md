# Deploy the voice gateway

Run `npm ci`, `npm run token` and `npm run stage` at the repository root first. Staging bundles the Node server into a separate directory. Deploy only from that directory. Keep the generated token file on the computer for USB pairing.

## 1. Create a project

Pick a unique project name in place of `your-project`. Use your own Vercel account and select the intended team or personal scope consistently.

```sh
cd .bruno-local/vercel
npx vercel@latest login
npx vercel@latest project create your-project
npx vercel@latest link --project your-project --yes
```

Use the **Other** framework preset, Node.js 24 and [Fluid compute for WebSockets](https://vercel.com/docs/functions/websockets). The production endpoint must accept connections without an interactive Vercel login. The gateway enforces its own bearer token. Leave preview protection enabled.

## 2. Configure Production

Open the project's **Settings → Environment Variables**. Add the first two values as sensitive Production variables. Copy the token with a local text editor. Do not paste it in a terminal command, commit it or share it.

| Variable | Value |
| --- | --- |
| OPENAI_API_KEY | Your OpenAI project key |
| BRUNO_DEVICE_TOKEN | Exact 64 hex characters from `.bruno-local/token` in the repository root |
| BRUNO_NAME | Optional, defaults to Bruno |
| BRUNO_VOICE | Optional Realtime voice, defaults to cedar |
| BRUNO_PERSONALITY | Optional replacement for the default character traits |
| BRUNO_STYLE | Optional speaking style, e.g. “Gentle and playful” |
| BRUNO_FAMILY | Optional facts such as “My favorite toy is a green ball.” These go to OpenAI and may be spoken aloud. |
| BRUNO_TIMEZONE | IANA timezone such as Europe/London, defaults to UTC |

## 3. Deploy and verify

From the linked staging directory, run the following. Use your own stable production domain from Vercel's Domains page, without a scheme, path or trailing slash. Verify ownership before sending the token.

```sh
npx vercel@latest deploy --prod
cd ../..
npm run check -- your-project.vercel.app
```

The check expects a 403 for anonymous access and a `ready` message for the device. It does not start a billable voice session or validate OpenAI billing. A browser visit to `/api/collar` only checks HTTP availability. Next, [prepare the StickS3](../firmware/README.md).

## Operations

- After gateway code changes, rerun `npm run stage` from the root and deploy again from `.bruno-local/vercel`. Environment changes also require a new deployment. Keeping the production hostname and token avoids reflashing or re-pairing.
- One device can connect at a time per function instance. Each instance limits starts to four per minute. Each connection has a three-minute ceiling. These limits do not enforce a global spending cap across instances.
- If the device or token is lost, move the old token file out of the project, generate a fresh token, update Vercel, redeploy and pair again. Remove or protect older deployments that still accept the old token. Revoke exposed API keys at the provider.

## Live lookups

The gateway uses the same OpenAI key for Realtime and the Responses API with [web search](https://developers.openai.com/api/docs/guides/tools-web-search/). The project needs access to both and to the model specified in [search.ts](../lib/ai/search.ts). World clocks and arithmetic run on the gateway. No extra service account is required.

Web lookup incurs additional usage charges. The gateway allows one search request per turn and six per conversation, with a 15-second timeout per request. It sends a model-generated text query with storage disabled, without attaching the family prompt or audio to that search request. Avoid speaking confidential details in questions. Search results can be inaccurate. The assistant cannot see or inspect food, medications or other objects. For urgent situations contact the relevant emergency service directly.
