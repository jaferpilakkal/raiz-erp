/** What a family may ask to change (P3; gap 7), as both sides say it. */
export const ABOUT = { contacts: "Contacts", health: "Health" } as const;
export type About = keyof typeof ABOUT;

/** "Aisha": how a list names a child of a family already named. */
export const firstName = (fullName: string) => fullName.split(" ")[0]!;

type Named = { studentId: string; name: string };
/** How a child is named beside the others of the family: the first name, or the whole one where another child shares it. */
export const childName = (child: Named, children: Named[]) =>
  children.some((o) => o.studentId !== child.studentId && firstName(o.name) === firstName(child.name))
    ? child.name
    : firstName(child.name);

/** "Aisha, Bilal and Zayd". */
export const andList = (names: string[]) =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** Gap 5: what a parent reads once the login has closed. */
export const CLOSED_LOGIN = "This login is closed: none of your children is at Raiz now and nothing is open to pay.";
