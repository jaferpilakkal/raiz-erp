/**
 * Native radios drawn as one joined control, for 2 to 6 choices. The radios are real (arrow keys, form submit); the
 * drawn label shows the checked one, and the focus ring follows the keyboard. On a phone each is a soft shape of its
 * own, as wide as a thumb, and nothing joins them. Pass `value` and `onChange` from a client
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
  if (options.length < 2 || options.length > 6) throw new Error("SegmentedControl takes 2 to 6 choices");
  const short = options.reduce((n, o) => n + o.label.length + 4, 0) <= 40;
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0" aria-required={required || undefined}>
      <legend className="sr-only">{legend}</legend>
      {/* on a phone short choices share its width; longer ones stand two to a row and wrap in it */}
      <div
        className={`max-md:grid max-md:gap-2 ${short ? "max-md:auto-cols-fr max-md:grid-flow-col" : "max-md:grid-cols-2"} md:inline-flex md:overflow-hidden md:rounded-md md:border md:border-input`}
      >
        {options.map((o) => (
          <label
            key={o.value}
            className={`relative flex min-h-11 flex-1 cursor-pointer items-center border-input px-3 text-sm font-semibold max-md:justify-center max-md:rounded-lg max-md:bg-(--soft) max-md:active:opacity-70 md:min-h-8 md:border-l md:first:border-l-0 ${short ? "justify-center whitespace-nowrap" : "max-md:py-2 max-md:text-center max-md:text-balance md:whitespace-nowrap"} has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:z-10 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-primary`}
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
