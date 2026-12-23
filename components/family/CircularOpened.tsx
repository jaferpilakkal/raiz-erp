"use client";

import { useEffect } from "react";
import { readFamilyCircularAction } from "@/lib/actions/family";

/** Marks a circular as opened once it is on the screen, so that loading a page never writes. */
export function CircularOpened({ id }: { id: string }) {
  useEffect(() => {
    void readFamilyCircularAction(id);
  }, [id]);
  return null;
}
