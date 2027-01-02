import { permanentRedirect } from "next/navigation";

/** Where Pending settlement was until January 2027: a kept link still leads to it, with what it asked for. */
export default async function OnItsWayPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const q = new URLSearchParams(await searchParams).toString();
  permanentRedirect(`/accounts/pending${q && `?${q}`}`);
}
