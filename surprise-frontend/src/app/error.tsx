"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page-container flex min-h-96 flex-col items-center justify-center gap-6 text-center">
      <h1 className="text-2xl font-bold">Something went wrong on our side</h1>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
