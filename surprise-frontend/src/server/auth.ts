import "server-only";
import { betterAuth, type SecondaryStorage } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { after } from "next/server";
import { db } from "@/db";
import { accounts, sessions, users, verifications } from "@/db/schema";
import { env } from "@/lib/env";
import { sendEmail } from "./email";
import { increment, redis, withRedis } from "./redis";

const prefix = (key: string) => `auth:${key}`;

// Sessions are read from Redis first and from Postgres when Redis has no answer, so a Redis outage
// slows sign-ins down but signs nobody out.
const secondaryStorage: SecondaryStorage = {
  get: (key) => withRedis((client) => client.get(prefix(key)), null),
  getAndDelete: (key) => withRedis((client) => client.getdel(prefix(key)), null),
  increment: (key, ttlSeconds) => increment(prefix(key), ttlSeconds),
  set: (key, value, ttlSeconds) =>
    withRedis<unknown>(
      (client) => (ttlSeconds ? client.set(prefix(key), value, "EX", ttlSeconds) : client.set(prefix(key), value)),
      null,
    ),
  delete: async (key) => {
    await withRedis((client) => client.del(prefix(key)), 0);
  },
};

export const auth = betterAuth({
  appName: "Sureprise",
  baseURL: env().APP_URL,
  secret: env().BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    transaction: true,
    schema: { user: users, session: sessions, account: accounts, verification: verifications },
  }),
  secondaryStorage: redis ? secondaryStorage : undefined,
  session: {
    storeSessionInDatabase: true,
    // Signed copy of the session in the cookie: most page views need no session lookup at all.
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  verification: { storeInDatabase: true },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    // Also makes sign-up answer identically whether or not the email already has an account.
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: ({ user, url }) =>
      sendEmail({
        to: user.email,
        subject: "Reset your Sureprise password",
        text: `Hi ${user.name},\n\nChoose a new password here:\n${url}\n\nThe link works for one hour. If you did not ask for this, ignore this email.`,
      }),
    onExistingUserSignUp: ({ user }) =>
      sendEmail({
        to: user.email,
        subject: "You already have a Sureprise account",
        text: `Hi ${user.name},\n\nSomeone tried to register with this email, but you already have an account.\nLog in: ${env().APP_URL}/login\nForgot your password? ${env().APP_URL}/forgot-password\n\nIf this was not you, ignore this email.`,
      }),
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: ({ user, url }) =>
      sendEmail({
        to: user.email,
        subject: "Confirm your email for Sureprise",
        text: `Hi ${user.name},\n\nConfirm your email to finish creating your account:\n${url}\n\nThe link works for one hour.`,
      }),
  },
  rateLimit: {
    enabled: true,
    storage: redis ? "secondary-storage" : "memory",
    window: 60,
    max: 100,
    // Per IP. Mobile carriers put many customers behind one address, so these stay moderate.
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
    },
  },
  advanced: {
    // Sends email after responding, so response time does not reveal whether an account exists.
    backgroundTasks: { handler: (task) => after(() => task) },
  },
});
