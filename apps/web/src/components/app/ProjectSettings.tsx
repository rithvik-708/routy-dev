"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteProjectAction, renameProjectAction } from "@/app/(app)/_actions/project";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { inputClass, labelClass } from "@/components/ui/fields";

export function RenameProjectForm({ projectId, name, canEdit }: { projectId: string; name: string; canEdit: boolean }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid max-w-md gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await renameProjectAction({ projectId, name: value });
          if (r.ok) toast.success("Project renamed.");
          else setError(r.error);
        });
      }}
    >
      <label className="grid gap-1.5">
        <span className={labelClass}>Project name</span>
        <input className={inputClass} value={value} maxLength={60} required disabled={!canEdit} onChange={(e) => setValue(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {canEdit && (
        <div>
          <Button type="submit" size="sm" disabled={pending || value.trim() === "" || value.trim() === name}>
            {pending ? "Saving…" : "Rename"}
          </Button>
        </div>
      )}
    </form>
  );
}

/** Owner only (2.5.8): type the slug to confirm. */
export function DeleteProjectButton({ projectId, slug }: { projectId: string; slug: string }) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog onOpenChange={() => (setTyped(""), setError(null))}>
      <DialogTrigger asChild>
        <Button size="sm" className="w-fit border-danger/50 text-danger hover:border-danger">
          Delete project
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Delete this project?"
        description="Its keys stop working within a minute, its provider keys are disabled, and its usage history is deleted within an hour. This can't be undone."
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const r = await deleteProjectAction({ projectId, confirmSlug: typed });
              // On success the action redirects to /projects.
              if (r && !r.ok) setError(r.error);
            });
          }}
        >
          <label className="grid gap-1.5">
            <span className={labelClass}>
              Type <code className="font-mono">{slug}</code> to confirm
            </span>
            <input className={`${inputClass} font-mono`} value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          </label>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button size="sm" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" size="sm" className="border-danger/50 text-danger hover:border-danger" disabled={pending || typed.trim() !== slug}>
              {pending ? "Deleting…" : "Delete project"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
