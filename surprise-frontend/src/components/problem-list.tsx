import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { REASON_LABEL, type ProblemReason } from "@/lib/problem";

type Problem = { id: string; reason: ProblemReason; message: string; createdAt: Date; resolvedAt: Date | null; resolution: string | null };

export function ProblemList({ problems }: { problems: Problem[] }) {
  if (problems.length === 0) return null;
  return (
    <ul className="space-y-3 text-sm">
      {problems.map((problem) => (
        <li key={problem.id} className={problem.resolvedAt ? "rounded-md border p-3" : "rounded-md bg-amber-50 p-3 text-amber-950"}>
          <p className="font-medium">
            {REASON_LABEL[problem.reason]} <span className="font-normal">({formatDate(problem.createdAt)})</span>
          </p>
          <p className="mt-1 whitespace-pre-line break-words">{problem.message}</p>
          <p className="mt-2">
            {problem.resolvedAt ? (
              <>
                <strong className="font-medium">Sureprise:</strong> {problem.resolution}
              </>
            ) : (
              "Sureprise is looking into this."
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

type Refund = { id: string; productsCentavos: number; deliveryCentavos: number; message: string; status: string; createdAt: Date };

const REFUND_STATUS: Record<string, string> = {
  sending: "Being made",
  manual: "Being made",
  pending: "On its way",
  succeeded: "Done",
  failed: "Failed",
};

export function RefundList({ refunds }: { refunds: Refund[] }) {
  if (refunds.length === 0) return null;
  return (
    <ul className="space-y-3 text-sm">
      {refunds.map((refund) => (
        <li key={refund.id} className="rounded-md border p-3">
          <p className="flex flex-wrap justify-between gap-x-4 font-medium">
            <span>Refund of {formatPeso(refund.productsCentavos + refund.deliveryCentavos)}</span>
            <span>{REFUND_STATUS[refund.status]}</span>
          </p>
          <p className="mt-1 whitespace-pre-line break-words">{refund.message}</p>
        </li>
      ))}
    </ul>
  );
}
