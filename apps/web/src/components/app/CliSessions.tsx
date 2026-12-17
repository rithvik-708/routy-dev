"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { revokeCliSessionAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/Button";
import { formatDay, formatDayTime } from "@/lib/format";

export interface CliSessionRow {
  id: string;
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
}

/** /account → CLI sessions (2.5.9): live CLI tokens, with Revoke. */
export function CliSessions({ sessions }: { sessions: CliSessionRow[] }) {
  const [pending, start] = useTransition();
  if (sessions.length === 0) {
    return <p className="text-sm text-muted">No CLI sessions. `routy login` creates one.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-4 py-2.5 font-medium">Computer</th>
            <th className="px-4 py-2.5 font-medium">Created</th>
            <th className="px-4 py-2.5 font-medium">Last used</th>
            <th className="px-4 py-2.5 font-medium">Expires</th>
            <th className="px-4 py-2.5 font-medium">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id} className="border-b border-line last:border-0">
              <td className="px-4 py-3 font-medium">{s.clientName}</td>
              <td className="px-4 py-3 text-muted">{formatDay(s.createdAt)}</td>
              <td className="px-4 py-3 text-muted">{s.lastUsedAt ? formatDayTime(s.lastUsedAt) : "Never"}</td>
              <td className="px-4 py-3 text-muted">{formatDay(s.expiresAt)}</td>
              <td className="px-4 py-3 text-right">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-danger"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await revokeCliSessionAction(s.id);
                      if (r.ok) toast.success(`Signed out ${s.clientName}.`);
                      else toast.error(r.error);
                    })
                  }
                >
                  Revoke
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
