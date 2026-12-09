"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * While it is shown the page asks for its data again every few seconds: for a state that changes with no click (a mail
 * that goes out after the page has answered). The page stops showing it once the state is known.
 */
export function Recheck() {
  const router = useRouter();
  useEffect(() => {
    let left = 10; // about half a minute; a mail slower than that shows when the page is next opened
    const t = setInterval(() => (left-- > 0 ? router.refresh() : clearInterval(t)), 3000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
