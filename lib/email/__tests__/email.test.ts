import nodemailer from "nodemailer";
import { afterEach, describe, expect, it } from "vitest";
import { emailKind } from "@/lib/db/schema";
import { emailOn, mailSettings, useTransport, withMailbox } from "../mailer";
import { message, mailWords, uniqueAddresses, type MailFacts } from "../messages";

const SMTP = {
  SMTP_HOST: "smtp.raiz.test",
  SMTP_PORT: undefined,
  SMTP_USER: "office@raiz.test",
  SMTP_PASSWORD: "fictional",
  MAIL_FROM: "office@raiz.test",
};

describe("mailSettings (plan M15 decision 1)", () => {
  it("email is off without a host, and without a sender", () => {
    expect(mailSettings({ ...SMTP, SMTP_HOST: undefined })).toBeNull();
    expect(mailSettings({ ...SMTP, MAIL_FROM: undefined })).toBeNull();
    expect(
      mailSettings({
        SMTP_HOST: undefined,
        SMTP_PORT: undefined,
        SMTP_USER: undefined,
        SMTP_PASSWORD: undefined,
        MAIL_FROM: undefined,
      }),
    ).toBeNull();
  });
  it("port 465 unless one is given; a user is not needed (the local mail catcher has none)", () => {
    expect(mailSettings(SMTP)).toMatchObject({ host: "smtp.raiz.test", port: 465, from: "office@raiz.test" });
    expect(mailSettings({ ...SMTP, SMTP_PORT: 587, SMTP_USER: undefined, SMTP_PASSWORD: undefined })).toMatchObject({
      port: 587,
      user: undefined,
    });
  });
});

describe("withMailbox", () => {
  afterEach(() => useTransport(null));

  it("hands nodemailer one message under the institution's name, on the school's mailbox", async () => {
    const json = nodemailer.createTransport({ jsonTransport: true });
    const taken: Record<string, unknown>[] = [];
    useTransport({
      sendMail: async (mail) => {
        const info = (await json.sendMail(mail)) as unknown as { message: string };
        taken.push(JSON.parse(info.message));
      },
    });
    expect(emailOn()).toBe(true);
    const error = await withMailbox((send) =>
      send({
        to: "parent@example.com",
        fromName: "Raiz Learning Centre",
        subject: "Receipt RLC-T1-2027-0001 · Aisha Example",
        text: "Thank you.",
        attachments: [{ filename: "receipt-RLC-T1-2027-0001.pdf", content: Buffer.from("%PDF-fictional") }],
      }),
    );
    expect(error).toBeNull();
    expect(taken).toHaveLength(1);
    expect(taken[0]).toMatchObject({
      from: { name: "Raiz Learning Centre", address: "office@raiz.test" },
      to: [{ address: "parent@example.com" }],
      subject: "Receipt RLC-T1-2027-0001 · Aisha Example",
      text: "Thank you.",
      attachments: [{ filename: "receipt-RLC-T1-2027-0001.pdf" }],
    });
    expect(JSON.stringify(taken[0]!.replyTo)).toContain("office@raiz.test");
  });

  it("a refused address comes back as the server's words, and the next mail still goes", async () => {
    const went: string[] = [];
    useTransport({
      sendMail: async (mail) => {
        const { to } = mail as { to: string };
        if (to.startsWith("bad")) throw new Error("550 mailbox unavailable");
        went.push(to);
      },
    });
    const mail = { fromName: "Raiz Global", subject: "S", text: "T" };
    const results = await withMailbox(async (send) => [
      await send({ ...mail, to: "bad@example.com" }),
      await send({ ...mail, to: "good@example.com" }),
    ]);
    expect(results).toEqual(["550 mailbox unavailable", null]);
    expect(went).toEqual(["good@example.com"]);
  });
});

describe("message (ADR-029: the mail says little)", () => {
  const facts: MailFacts = {
    student: "Aisha Example",
    institution: "Raiz Learning Centre",
    phone: "+97125550102",
    reference: "REF-7K2M",
    note: "Please bring the passport copy",
    className: "Grade 3 3-A",
    contact: "Imran Example",
    grade: "GRADE-2",
    years: "2027 to 2028",
    receiptNo: "RLC-T1-2027-0001",
    creditNoteNo: "RLC-CN-2027-0004",
    amount: 1200,
    lines: ["Term 1: AED 1,200"],
    term: 2,
    requestedBy: "Officer Example",
    month: "Oct 2027",
    from: "2027-10-28",
    until: "2027-10-29",
    asks: "start",
    months: "November to March",
    area: "Al Wathba",
    children: ["Dana", "Omar"],
  };
  /** What the subject names where it is not the student. */
  const ABOUT: Partial<Record<(typeof emailKind.enumValues)[number], string>> = {
    form_received: "REF-7K2M",
    salary_slip: "Oct 2027",
    staff_expiry: "Staff documents",
    family_invite: "Raiz login",
    family_password: "new password",
    family_answered: "change request",
    month_reminder: "Oct 2027 fees", // one mail for all the children, who are named in its lines
    rereg_open: "coming back",
    rereg_reminder: "coming back",
  };
  const text = (kind: (typeof emailKind.enumValues)[number]) => {
    const m = message(kind, facts);
    return `${m.subject}\n${m.text}`;
  };

  it.each(emailKind.enumValues)("%s names what it is about, is signed by the institution and has no link", (kind) => {
    const m = message(kind, facts);
    // the form's own mail is set off by whoever sends the public form: its reference, and nothing they typed
    if (ABOUT[kind]) expect(`${m.subject}${m.text}`).not.toContain("Aisha");
    expect(m.subject).toContain(ABOUT[kind] ?? "Aisha Example");
    expect(m.text.endsWith("\nRaiz Learning Centre\n+971 2 555 0102")).toBe(true);
    expect(message(kind, { ...facts, phone: null }).text.endsWith("\nRaiz Learning Centre")).toBe(true);
    expect(`${m.subject}${m.text}`).not.toMatch(/https?:|www\./);
    expect(`${m.subject}${m.text}`).not.toContain("undefined");
  });

  it("re-registration's two mails, word for word (Y3): the link only for a family with a login", () => {
    const asked = { ...facts, children: ["Aisha", "Bilal"], years: "2028 to 2029", until: "2028-02-10" };
    const link = "https://erp.example/family";
    const words = "Dear Imran Example,\nRe-registration for 2028 to 2029 is open until 10 Feb 2028. Please answer for Aisha and Bilal. It takes two minutes: you only change what is different."; // prettier-ignore
    const foot = "\n\nRaiz Learning Centre\n+971 2 555 0102";
    expect(message("rereg_open", { ...asked, link })).toEqual({
      subject: "Next school year: are Aisha and Bilal coming back?",
      text: `${words}\nAnswer here, after signing in:\n${link}${foot}`,
    });
    expect(message("rereg_reminder", { ...asked, children: ["Aisha"] })).toEqual({
      subject: "Reminder: is Aisha coming back next school year?",
      text: `${words.replace("Aisha and Bilal", "Aisha")}\nTo answer, please contact the school office.${foot}`,
    });
  });

  it("the leaving certificate's mail, word for word (Y10): it may go before the last day", () => {
    expect(message("leaving_certificate", { ...facts, from: "2028-03-31" })).toEqual({
      subject: "Leaving certificate · Aisha Example",
      text: "Dear Imran Example,\nThe leaving certificate of Aisha is attached. The last day at Raiz Learning Centre is 31 Mar 2028.\n\nRaiz Learning Centre\n+971 2 555 0102", // prettier-ignore
    });
  });

  it("the login's mails, word for word (P1): the invitation only with a link", () => {
    const link = "https://erp.example/family/choose-password?token=fictional";
    const invite = `You can follow the year, the fees and the bus in your Raiz login. Choose a password to start:\n${link}\nThe link works once, for 7 days.`; // prettier-ignore
    const admitted = "Dear Imran Example,\nAisha is admitted to Grade 2 for 2027 to 2028. The admission letter is attached."; // prettier-ignore
    const foot = "\n\nRaiz Learning Centre\n+971 2 555 0102";
    expect(message("approved", facts)).toEqual({ subject: "Aisha Example is admitted to Raiz Learning Centre", text: admitted + foot }); // prettier-ignore
    expect(message("approved", { ...facts, link }).text).toBe(`${admitted}\n${invite}${foot}`);
    expect(message("approved", { ...facts, contact: null }).text).not.toContain("Dear");
    expect(message("family_invite", { ...facts, link }).text).toBe(`Dear Imran Example,\n${invite}${foot}`);
    expect(message("family_password", { ...facts, link })).toEqual({
      subject: "Choose a new password for Raiz",
      text: `Dear Imran Example,\nSomeone asked for a new password for your Raiz login. Choose one here:\n${link}\nThe link works once, for one hour. If you did not ask for it, you can ignore this mail.${foot}`,
    });
  });

  it("the answer to what a family asked: what was done, by which institution, or why not", () => {
    const yes = message("family_answered", { ...facts, about: "contacts", approved: true, note: undefined });
    expect(yes.subject).toBe("Your change request is done");
    expect(yes.text).toContain("Raiz Learning Centre has answered your request and saved the change to your contact details."); // prettier-ignore
    const no = message("family_answered", { ...facts, about: "health", approved: false, note: "Bring the note" });
    expect(no.subject).toBe("Your change request was declined");
    expect(no.text).toContain(
      "declined your request to change the health details of Aisha Example.\nReason: Bring the note",
    );
  });

  it("says each family mail in a few words for its record", () => {
    expect(mailWords("receipt", { student: "Aisha", receiptNo: "R-1" })).toBe("Receipt R-1 for Aisha");
    expect(mailWords("refund", { student: "Aisha", creditNoteNo: "CN-1" })).toBe("Refund CN-1 for Aisha");
    expect(mailWords("family_invite", {})).toBe("Invitation to sign in");
    expect(mailWords("leave_answered", { student: "Aisha", outcome: "rejected" })).toBe("Leave request for Aisha rejected"); // prettier-ignore
    expect(mailWords("transport_answered", { student: "Bilal", outcome: "accepted" })).toBe("Transport request for Bilal accepted"); // prettier-ignore
    expect(mailWords("family_answered", { outcome: "declined" })).toBe("Change request declined");
    // a row that cannot tell
    expect(mailWords("family_answered", {})).toBe("Change request answered");
  });

  it("each kind carries only what it names", () => {
    expect(text("form_received")).toContain("REF-7K2M");
    expect(text("needs_info")).toContain("Please bring the passport copy");
    // a rejection gives no reason, whatever the facts hold
    expect(text("rejected")).not.toContain("passport");
    expect(text("rejected")).toContain("not accepted");
    expect(text("approved")).toContain("admission letter is attached");
    expect(text("allocated")).toContain("Grade 3 3-A");
    expect(text("receipt")).toContain("RLC-T1-2027-0001");
    expect(text("receipt")).not.toContain("AED");
    expect(text("refund")).toContain("RLC-CN-2027-0004");
    expect(text("cancelled")).toContain("RLC-CN-2027-0004");
    expect(text("fee_reminder")).toContain("AED 1,200 is due for Aisha Example");
    expect(text("fee_reminder")).toContain("Term 1: AED 1,200");
    expect(text("refund_requested")).toContain("Officer Example asked for a refund of AED 1,200");
    expect(text("refund_requested")).toContain("Term 2");
    expect(text("absence")).toContain("absent for today, 28 Oct 2027");
    expect(message("absence", { ...facts, half: true }).text).toContain("absent for half of today");
    expect(text("leave_answered")).toContain(
      "28 Oct 2027 to 29 Oct 2027, was rejected.\nReason: Please bring the passport copy",
    );
    const approved = message("leave_answered", { ...facts, note: undefined, until: facts.from, half: true, approved: true }); // prettier-ignore
    expect(approved.subject).toBe("Leave request approved · Aisha Example");
    expect(approved.text).toContain("half of 28 Oct 2027, was approved.\n\nRaiz");
    expect(text("transport_answered")).toContain("declined.\nReason: Please bring the passport copy");
    const yes = (asks: "start" | "stop" | "skip") => message("transport_answered", { ...facts, approved: true, asks }).text; // prettier-ignore
    expect(yes("start")).toContain("to start transport for Aisha Example was accepted.\nArea: Al Wathba. Months: November to March."); // prettier-ignore
    expect(yes("stop")).toContain("No transport in: November to March.");
    expect(yes("skip")).toContain("to skip months of transport for Aisha Example was accepted.\nMonths skipped");
    for (const kind of ["form_received", "approved", "allocated", "receipt", "absence"] as const)
      expect(text(kind)).not.toContain("passport");
  });
});

describe("uniqueAddresses (plan M15 decision 2)", () => {
  it("drops empty ones and sends the same address once, as first written", () => {
    expect(uniqueAddresses(["Father@Example.com", null, " ", "father@example.com ", "mother@example.com"])).toEqual([
      "Father@Example.com",
      "mother@example.com",
    ]);
    expect(uniqueAddresses([null, undefined, ""])).toEqual([]);
  });
});
