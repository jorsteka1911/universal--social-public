import { createGoogleTokenProvider, createOutboxWorker } from "./route.mjs";

Deno.serve(createOutboxWorker({
  enabled: Deno.env.get("GYSTE_NATIVE_DISPATCH_ENABLED") === "true",
  cronMode: Deno.env.get("GYSTE_NATIVE_CRON_MODE") ?? "secret",
  cronSecret: Deno.env.get("GYSTE_NATIVE_CRON_SECRET"),
  supabaseUrl: Deno.env.get("SUPABASE_URL"),
  serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  projectId: Deno.env.get("GYSTE_FIREBASE_PROJECT_ID"),
  getAccessToken: createGoogleTokenProvider({
    email: Deno.env.get("GYSTE_FIREBASE_CLIENT_EMAIL"),
    privateKeyPem: Deno.env.get("GYSTE_FIREBASE_PRIVATE_KEY"),
  }),
}));
