import * as React from "react";
import { cn } from "cn";

// The native file input, its button drawn like a secondary Button; the browser prints the chosen file's name beside it.
function FileInput({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <input
      type="file"
      data-slot="file-input"
      className={cn(
        "text-sm text-muted-foreground file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-lg file:border file:border-input file:bg-card file:px-4 file:font-semibold file:text-foreground hover:file:border-primary hover:file:text-primary",
        className,
      )}
      {...props}
    />
  );
}

export { FileInput };
