// The parts of R5 and R6: the Add bus window and the fields behind each record's switch.
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { localPhone, PhoneInput } from "@/components/PhoneInput";
import { SmallFile } from "@/components/teachers/SmallFile";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { addBusAction } from "@/lib/actions/transport";
import type { BusRecord, CrewRole } from "@/lib/db/transport/buses";

type Institution = { id: string; name: string };

const UsedBy = ({ all, chosen }: { all: Institution[]; chosen: string[] }) => (
  <fieldset className="grid gap-2 text-sm">
    <legend className="mb-1 font-semibold">Used by</legend>
    {all.map((i) => (
      <Checkbox key={i.id} name="institutionIds" value={i.id} label={i.name} defaultChecked={chosen.includes(i.id)} />
    ))}
    <p className="text-xs text-muted-foreground">One institution, or both.</p>
  </fieldset>
);

const Words = ({ name, label, value, max }: { name: string; label: string; value?: string; max: number }) => (
  <Field label={label} required>
    <Input name={name} maxLength={max} defaultValue={value} required />
  </Field>
);

const Seats = ({ value }: { value?: number }) => (
  <Field label="Seats" required hint="For each trip of the bus.">
    <Input name="seats" type="number" min={1} max={100} defaultValue={value} required />
  </Field>
);

const Mobile = ({ id, name, value }: { id: string; name: string; value?: string }) => (
  <Field label="Mobile" htmlFor={id} required>
    <PhoneInput id={id} name={name} defaultValue={localPhone(value)} required />
  </Field>
);

export const NewBus = ({ all, chosen, closeHref }: { all: Institution[]; chosen: string; closeHref: string }) => (
  <Dialog title="Add bus" closeHref={closeHref} closeButton={false}>
    <DialogForm action={addBusAction} submit="Save bus" closeHref={closeHref}>
      <UsedBy all={all} chosen={[chosen]} />
      <Words name="number" label="Number" max={40} />
      <Words name="plate" label="Plate" max={30} />
      <Seats />
      <Words name="driverName" label="Driver" max={120} />
      <Mobile id="driver-mobile" name="driverMobile" />
      <Words name="supervisorName" label="Supervisor" max={120} />
      <Mobile id="supervisor-mobile" name="supervisorMobile" />
      <p className="text-xs text-muted-foreground">
        The licence, Emirates ID, Mulkiyah, photos and trip times are added on the bus’s page. They can come later.
      </p>
    </DialogForm>
  </Dialog>
);

const PHOTO = ".jpg,.jpeg,.png";
const PAPER = `.pdf,${PHOTO}`;
const Attach = ({ name, label, now, accept }: { name: string; label: string; now?: string | null; accept: string }) => (
  <Field
    label={label}
    hint={`${now ? `Now ${now}. A new file replaces it. ` : ""}${accept === PHOTO ? "JPG or PNG" : "PDF, JPG or PNG"}, under 2 MB.`}
  >
    <SmallFile name={name} accept={accept} shrink />
  </Field>
);

export const CrewFields = ({
  role,
  crew,
  seen,
}: {
  role: CrewRole;
  crew: NonNullable<BusRecord["driver"]["now"]>["crew"];
  seen: string;
}) => (
  <>
    <input type="hidden" name="seen" value={seen} />
    {/* the day is asked only of a new one */}
    <div className="grid gap-4 has-[input[value=correct]:checked]:[&_[data-from]]:hidden">
      <fieldset className="grid gap-2">
        <legend className="sr-only">Correction or new {role}</legend>
        <Radio label="Correct the details" name="change" value="correct" defaultChecked />
        <Radio label={`A new ${role} from a day`} name="change" value="new" />
        <p className="text-xs text-muted-foreground">A correction is for the same person: the papers stay theirs.</p>
      </fieldset>
      <div data-from>
        <Field label="From" hint="A new one starts with no papers. The one before stays under Earlier.">
          <DateField name="from" />
        </Field>
      </div>
      <Words name="name" label="Name" value={crew.fullName} max={120} />
      <Mobile id={`${role}-mobile`} name="mobile" value={crew.mobile} />
      {role === "driver" ? (
        <>
          <Attach name="licence" label="Licence" now={crew.licenceName} accept={PAPER} />
          <Attach name="emiratesId" label="Emirates ID" now={crew.emiratesIdName} accept={PAPER} />
        </>
      ) : (
        <Attach name="photo" label="Photo" now={crew.photoName} accept={PHOTO} />
      )}
    </div>
  </>
);

export const BusFields = ({ b, all, seen }: { b: BusRecord; all: Institution[]; seen: string }) => (
  <>
    <input type="hidden" name="seen" value={seen} />
    <Words name="number" label="Number" value={b.number} max={40} />
    <Words name="plate" label="Plate" value={b.plate} max={30} />
    <Seats value={b.seats} />
    <UsedBy all={all} chosen={b.institutions.map((i) => i.id)} />
    <Attach name="mulkiyah" label="Mulkiyah" now={b.mulkiyahName} accept={PAPER} />
    <Attach name="photo1" label="First photo" now={b.photo1Name} accept={PHOTO} />
    <Attach name="photo2" label="Second photo" now={b.photo2Name} accept={PHOTO} />
  </>
);

/** "06:15:00" as the time field takes it. */
const hm = (t: string | null) => t?.slice(0, 5) ?? "";

export const TripFields = ({ b, seen }: { b: BusRecord; seen: string }) => (
  <>
    <input type="hidden" name="seen" value={seen} />
    {(
      [
        ["Morning", "morningFrom", b.morningFrom, "morningTo", b.morningTo],
        ["Afternoon", "afternoonFrom", b.afternoonFrom, "afternoonTo", b.afternoonTo],
      ] as const
    ).map(([trip, fromName, from, toName, to]) => (
      <fieldset key={trip} className="grid grid-cols-2 gap-4">
        <legend className="mb-1 text-sm font-semibold">{trip}</legend>
        <Field label="From">
          <Input type="time" name={fromName} defaultValue={hm(from)} />
        </Field>
        <Field label="To">
          <Input type="time" name={toName} defaultValue={hm(to)} />
        </Field>
      </fieldset>
    ))}
  </>
);
