"use client";

/** The ☐ in a list's header: ticks or clears every enabled row box that belongs to the form `form`. */
export function SelectAll({ form, label }: { form: string; label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      onChange={(e) => {
        for (const box of document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${form}"]`))
          if (!box.disabled) box.checked = e.currentTarget.checked;
      }}
    />
  );
}
