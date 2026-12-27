import type { Metadata } from "next";
import { AuthCard } from "@/components/auth-card";
import { RegisterForm } from "./register-form";

export const ensureStatic = "navigation";
export const metadata: Metadata = { title: "Register" };

export default function RegisterPage() {
  return (
    <AuthCard title="Register">
      <RegisterForm />
    </AuthCard>
  );
}
