/** "AE07 0331 2345 6789 0123 456" as it is stored: no spaces, capitals. */
export const ibanDigits = (v: string) => v.replace(/[\s-]/g, "").toUpperCase();

/** ISO 13616: the country (A is 10, E is 14) and the check digits moved to the end, the whole number mod 97. */
export const ibanRest = (check: string, account: string) =>
  [...`${account}1014${check}`].reduce((rest, digit) => (rest * 10 + Number(digit)) % 97, 0);

/** A UAE IBAN whose check digits fit. */
export const isUaeIban = (iban: string) => /^AE\d{21}$/.test(iban) && ibanRest(iban.slice(2, 4), iban.slice(4)) === 1;

/** In groups of four, as a bank prints it. */
export const showIban = (iban: string) => iban.replace(/(.{4})(?=.)/g, "$1 ");
