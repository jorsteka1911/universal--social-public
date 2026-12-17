import { createEnrollmentHandler } from "./route.mjs";

Deno.serve(createEnrollmentHandler({
  enabled: Deno.env.get("GYSTE_NATIVE_ENROLL_ENABLED") === "true",
  supabaseUrl: Deno.env.get("SUPABASE_URL"),
  publicKey: Deno.env.get("SUPABASE_ANON_KEY"),
  serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
}));
