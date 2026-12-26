import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { Table } from "@/components/ui/table";
import type { StaffFileRow, StaffRecord } from "@/lib/db/hr/staff";
import { formatIban, formatPhone } from "@/lib/format";
import { leftText } from "@/lib/hr/expiry";
import { FILE_LABEL, FILES_OF, type FilesOf, GENDER, type StaffFileKind } from "@/lib/hr/labels";

// A staff record read-only: on the profile (H3), and on Add (H4) for a person Raiz knows already.

/** A link to one file, where the page may open it. */
type FileLink = (kind: StaffFileKind | "photo", label: string) => ReactNode;

export const PersonView = ({ m, file }: { m: StaffRecord; file?: FileLink }) => (
  <DescriptionList
    columns={2}
    items={[
      { label: "Full name", value: m.fullName },
      { label: "Date of birth", value: <DateText value={m.dob} /> },
      { label: "Gender", value: m.gender && GENDER[m.gender] },
      { label: "Nationality", value: m.nationality },
      { label: "Mobile", value: m.mobile && formatPhone(m.mobile) },
      { label: "Email", value: m.email },
      { label: "Emergency contact number", value: m.emergencyMobile && formatPhone(m.emergencyMobile) },
      { label: "Photo", value: m.photoPath && (file?.("photo", "Open photo") ?? "Added") },
    ]}
  />
);

export const BankView = ({ m }: { m: StaffRecord }) => (
  <>
    <DescriptionList
      columns={2}
      items={[
        { label: "Bank", value: m.bank },
        { label: "IBAN", value: m.iban && formatIban(m.iban) },
      ]}
    />
    <p className="mt-3 text-sm text-muted-foreground">Needed for the bank&apos;s salary file.</p>
  </>
);

const FILES_TEXT: Record<FilesOf, [label: string, testId: string, note: string]> = {
  person: ["Their documents", "documents", "One Emirates ID is one person, in both institutions."],
  employment: ["Documents of this employment", "work-documents", "Issued for this employer, so a move needs new ones."],
};
export function FilesView({
  files,
  part,
  day,
  file,
}: {
  files: StaffFileRow[];
  part: FilesOf;
  day: string;
  file?: FileLink;
}) {
  const [label, testId, note] = FILES_TEXT[part];
  return (
    <>
      <Table
        label={label}
        testId={testId}
        rows={FILES_OF[part].map((kind) => ({ kind, f: files.find((x) => x.kind === kind) }))}
        rowId={(d) => d.kind}
        empty={null}
        columns={[
          { key: "kind", header: "Document", cell: (d) => FILE_LABEL[d.kind] },
          ...(part === "person"
            ? [
                {
                  key: "number",
                  header: "Number",
                  phone: "line" as const,
                  cell: (d: { f?: StaffFileRow }) => d.f?.number,
                },
              ]
            : []),
          {
            key: "expires",
            header: "Expires",
            cell: ({ kind, f }) => {
              if (kind === "spouse_emirates_id") return !f && "If applicable";
              const left = f?.expiresOn && leftText(day, f.expiresOn);
              return (
                f?.expiresOn && (
                  <span className="inline-flex flex-wrap items-center gap-x-3">
                    <DateText value={f.expiresOn} />
                    {left && <Badge role={left.role}>{left.text}</Badge>}
                  </span>
                )
              );
            },
          },
          {
            key: "open",
            header: "File",
            cell: ({ kind, f }) => f?.path && (file?.(kind, `Open ${FILE_LABEL[kind]}`) ?? "Added"),
          },
        ]}
      />
      <p className="mt-3 text-sm text-muted-foreground">{note}</p>
    </>
  );
}
