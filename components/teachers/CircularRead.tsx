"use client";

import { useEffect } from "react";
import { readCircularAction } from "@/lib/actions/circulars";

/** Marks an opened circular as read: an action once it is on screen, never a write during the page's render. */
export function CircularRead({ id }: { id: string }) {
  useEffect(() => {
    void readCircularAction(id);
  }, [id]);
  return null;
}
