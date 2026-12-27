// Loads .env files the same way Next.js does. Import this before anything that reads the environment.
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
