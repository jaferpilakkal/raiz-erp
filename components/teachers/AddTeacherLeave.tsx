import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { TeacherLeaveFields } from "@/components/teachers/TeacherLeaveFields";
import { addTeacherLeaveAction } from "@/lib/actions/teachers";
import { teacherChoices } from "@/lib/db/teachers/leave";

/** The "Add leave" window of T4, which T3 opens too. */
export async function AddTeacherLeave({
  institutionId,
  day,
  chosen,
  closeHref,
}: {
  institutionId: string;
  day: string;
  /** The person already chosen, from their profile. */
  chosen?: string;
  closeHref: string;
}) {
  const teachers = await teacherChoices(institutionId, day);
  return (
    <Dialog title="Add leave" closeHref={closeHref} closeButton={false}>
      <DialogForm action={addTeacherLeaveAction.bind(null, institutionId)} submit="Save leave" closeHref={closeHref}>
        <TeacherLeaveFields teachers={teachers} chosen={chosen} today={day} />
      </DialogForm>
    </Dialog>
  );
}
