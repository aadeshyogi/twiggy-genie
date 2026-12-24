import { z } from "zod";
export const config = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    APP_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .refine((s) => new URL(s).origin === s),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    GEMINI_API_KEY: z.string().trim().optional(),
    GEMINI_MODEL: z
      .string()
      .regex(/^gemini-[a-z0-9.-]+$/)
      .default("gemini-3.1-flash-lite"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    SESSION_SECONDS: z.coerce.number().int().min(60).max(604800).default(86400),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  })
  .refine(
    (c) => c.NODE_ENV !== "production" || c.APP_ORIGIN.startsWith("https://"),
  );
export type Config = z.infer<typeof config>;
