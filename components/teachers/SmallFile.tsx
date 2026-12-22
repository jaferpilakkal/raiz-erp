"use client";

import { FileInput } from "@/components/ui/file-input";
import { shrinkChosen } from "@/lib/uploads/shrink";
import { MAX_PART_BYTES } from "@/lib/validators/documents";

/**
 * A file of 2 MB at most, said as it is chosen: one over the request's own limit never reaches the server's check.
 * `shrink` redraws a photo smaller first: Vercel takes 4.5 MB a request, and a bus's record sends three files.
 */
export const SmallFile = ({ shrink, ...props }: { name: string; accept: string; shrink?: boolean }) => (
  <FileInput
    {...props}
    onChange={async (e) => {
      const input = e.target;
      if (shrink) await shrinkChosen(input, 1600);
      const big = (input.files?.[0]?.size ?? 0) > MAX_PART_BYTES;
      input.setCustomValidity(big ? "The file is larger than 2 MB. Choose a smaller one." : "");
      input.reportValidity();
    }}
  />
);
