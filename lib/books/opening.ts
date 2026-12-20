/**
 * What a row of the opening list can be: its side (1 what the school has, -1 what it owes) and whom it names: an outsider,
 * typed, or a person, picked from the directors and the staff (DR-64).
 */
export const OPENING_KINDS = {
  bills: { label: "Unpaid bill", side: -1, who: "outside" },
  deposits_paid: { label: "Deposit paid", side: 1, who: "outside" },
  deposits_held: { label: "Deposit held", side: -1, who: "outside" },
  customers: { label: "Owed by a customer", side: 1, who: "outside" },
  people_owe: { label: "Owed by a person", side: 1, who: "person" },
  owe_people: { label: "Owed to a person", side: -1, who: "person" },
  salaries_to_pay: { label: "Salaries to pay", side: -1, who: false },
  card_waiting: { label: "Card money on its way", side: 1, who: false },
  nomod_waiting: { label: "Nomod money on its way", side: 1, who: false },
  cheque_waiting: { label: "Cheque on its way", side: 1, who: false },
} as const;
export type OpeningKind = keyof typeof OPENING_KINDS;
