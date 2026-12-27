import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="page-container flex min-h-96 flex-col items-center justify-center gap-6 text-center">
      <h1 className="text-2xl font-bold">We could not find that page</h1>
      <Button asChild>
        <Link href="/categories">Browse all products</Link>
      </Button>
    </div>
  );
}
