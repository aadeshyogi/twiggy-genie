import { argon2, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { centers, type ProfileInput } from "@twiggy/contracts";
export function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
function derive(message: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    argon2(
      "argon2id",
      {
        message,
        nonce: Buffer.from(salt, "hex"),
        memory: 19456,
        passes: 2,
        parallelism: 1,
        tagLength: 32,
      },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function hash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return [
    "argon2id-v1",
    salt,
    (await derive(password, salt)).toString("hex"),
  ].join("$");
}
export async function verify(password: string, stored?: string | null) {
  const [version, salt, key] = stored?.split("$") ?? [];
  const actual = await derive(password, salt ?? "00".repeat(16));
  return (
    version === "argon2id-v1" &&
    !!key &&
    timingSafeEqual(actual, Buffer.from(key, "hex"))
  );
}
export function issue(seconds: number) {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    row: {
      digest: digest(token),
      expiresAt: new Date(Date.now() + seconds * 1000),
    },
  };
}
export function location(
  input: Pick<ProfileInput, "city" | "address" | "lat" | "lng">,
) {
  const [lat, lng] = centers[input.city];
  return {
    city: input.city,
    address: input.address ?? null,
    lat: input.lat ?? lat,
    lng: input.lng ?? lng,
  };
}
export async function register(
  db: PrismaClient,
  input: ProfileInput,
  seconds: number,
  account?: { email: string; passwordHash: string },
) {
  const { diet, allergens, budget } = input;
  const { token, row } = issue(seconds);
  await db.user.create({
    data: {
      ...account,
      profile: { create: { diet, allergens, budget } },
      address: { create: location(input) },
      cart: { create: {} },
      sessions: { create: row },
    },
  });
  return token;
}
