import { createTurnHandler } from "./core.mjs";
Deno.serve(createTurnHandler({ getEnv: (name: string) => Deno.env.get(name) }));
