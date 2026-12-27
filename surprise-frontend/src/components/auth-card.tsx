import { Suspense, type ReactNode } from "react";
import { Card } from "./ui/card";

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="page-container flex max-w-md flex-col justify-center py-16">
      <Card className="space-y-6 p-8">
        <h1 className="text-center text-2xl font-bold">{title}</h1>
        {/* The forms read the address bar in the browser, so the pages themselves stay static. */}
        <Suspense fallback={<div className="h-64" />}>{children}</Suspense>
      </Card>
    </div>
  );
}
