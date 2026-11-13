"use client";

import { useState } from "react";
import { LockSection } from "@/components/LockSection";

/** Demo of the lock switch with fictional data; removed or kept as a living example once real sections exist. */
export default function LockDemoPage() {
  const [name, setName] = useState("Aisha Example");
  return (
    <main className="max-w-md">
      <LockSection
        title="Student details"
        view={<p data-testid="demo-view">{name}</p>}
        fields={<input name="name" defaultValue={name} className="rounded border px-3 py-2" />}
        onSave={async (data) => {
          setName(String(data.get("name") ?? ""));
          return { ok: true };
        }}
      />
    </main>
  );
}
