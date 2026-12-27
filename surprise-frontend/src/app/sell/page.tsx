import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const ensureStatic = "navigation";
export const metadata: Metadata = { title: "Sell on Sureprise", description: "Open a shop on Sureprise and sell your surprises and gifts." };

const STEPS = [
  { title: "Apply", text: "Tell us about your business and upload your BIR Certificate of Registration. You need a confirmed Sureprise account." },
  { title: "We review it", text: "We read every application and email you our answer. If something is missing, you can correct it and apply again." },
  { title: "Your shop opens", text: "Once you are approved, your shop gets its own page. Add your products with photos, prices and stock, and buyers can find them." },
];

export default function SellPage() {
  return (
    <div className="page-container max-w-4xl py-14">
      <h1 className="text-4xl font-bold">Sell on Sureprise</h1>
      <p className="mt-4 max-w-2xl text-lg">Do you make or sell gifts and surprises? Open a shop here and reach people who are looking for one.</p>
      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {STEPS.map((step, i) => (
          <li key={step.title}>
            <Card className="h-full p-6">
              <h2 className="font-bold">
                {i + 1}. {step.title}
              </h2>
              <p className="mt-2 text-sm">{step.text}</p>
            </Card>
          </li>
        ))}
      </ol>
      <Button variant="brand" size="lg" className="mt-10" asChild>
        <Link href="/seller">Apply to sell</Link>
      </Button>
    </div>
  );
}
