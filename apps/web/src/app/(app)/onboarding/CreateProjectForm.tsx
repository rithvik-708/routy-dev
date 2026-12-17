"use client";

import { useActionState, useState } from "react";
import { type ActionResult, createProjectAction } from "@/app/(app)/_actions/project";
import { Button } from "@/components/ui/Button";
import { helpClass, inputClass, labelClass } from "@/components/ui/fields";
import { slugify } from "@/lib/slug";

/** Step 1 (2.5.1): name the project; the slug is derived, editable under "Advanced". */
export function CreateProjectForm() {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(createProjectAction, null);
  const [name, setName] = useState("my-app");
  const [slug, setSlug] = useState("");
  const error = state && !state.ok ? state.error : null;

  return (
    <form action={action} className="grid max-w-md gap-4">
      <label className="grid gap-1.5">
        <span className={labelClass}>Project name</span>
        <input name="name" className={inputClass} value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} />
      </label>
      <details className="group">
        <summary className="cursor-pointer text-sm text-muted hover:text-paper">Advanced</summary>
        <label className="mt-3 grid gap-1.5">
          <span className={labelClass}>Slug</span>
          <input
            name="slug"
            className={`${inputClass} font-mono`}
            value={slug}
            maxLength={40}
            placeholder={slugify(name)}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
          />
          <span className={helpClass}>Lowercase letters, digits and dashes. It can&apos;t be changed later. Leave blank for {slugify(name)}.</span>
        </label>
      </details>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" variant="primary" size="sm" disabled={pending || name.trim() === ""}>
          {pending ? "Creating…" : "Create project"}
        </Button>
      </div>
    </form>
  );
}
