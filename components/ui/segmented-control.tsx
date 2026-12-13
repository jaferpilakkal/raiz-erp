/**
 * Native radios drawn as one joined control, for 2 to 5 choices. The radios are real (arrow keys, form submit); the
 * drawn label shows the checked one, and the focus ring follows the keyboard. Pass `value` and `onChange` from a client
 * component to control it, or `defaultValue` to leave it to the form.
 */
export function SegmentedControl({
  name,
  legend,
  options,
  value,
  defaultValue,
  onChange,
  required,
}: {
  name: string;
  legend: string;
  options: { value: string; label: string }[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Marks the group as one the form needs an answer for (`aria-required` on the group). */
  required?: boolean;
}) {
  if (options.length < 2 || options.length > 5) throw new Error("SegmentedControl takes 2 to 5 choices");
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0" aria-required={required || undefined}>
      <legend className="sr-only">{legend}</legend>
      {/* stacked below sm, so five choices never wrap into a broken row on a phone */}
      <div className="flex flex-col overflow-hidden rounded-md border border-input sm:inline-flex sm:flex-row">
        {options.map((o) => (
          <label
            key={o.value}
            className="relative flex min-h-8 cursor-pointer items-center border-t border-input px-3 first:border-t-0 sm:border-t-0 sm:border-l text-sm font-semibold whitespace-nowrap sm:first:border-l-0 has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:z-10 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-primary"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              className="sr-only"
              {...(value !== undefined
                ? { checked: value === o.value, onChange: () => onChange?.(o.value) }
                : { defaultChecked: defaultValue === o.value, onChange: onChange && (() => onChange(o.value)) })}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
