import { createCloudflareHandler } from "./core.mjs";
// All shipped builds fail closed. There is no verified Cloudflare Realtime
// billing ceiling for this account, and zero-cost is mandatory. Do not turn
// this into a secret/env toggle. Any future admission needs code review.
const PROVIDER_CONFIRMED_HARD_CAP = false;
Deno.serve(createCloudflareHandler({
  getEnv: (name: string) => Deno.env.get(name),
  hasProviderConfirmedHardCap: PROVIDER_CONFIRMED_HARD_CAP,
}));
