"use client";

import { createContext, useContext } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { CupView } from "@/lib/chain/cup-client";

export interface CupStatus {
  cup: CupView | null;
  error: string | null;
}

interface CupStatusContextValue extends CupStatus {
  setCupStatus: Dispatch<SetStateAction<CupStatus>>;
}

export const CupStatusContext = createContext<CupStatusContextValue>({
  cup: null,
  error: null,
  setCupStatus: () => undefined,
});

export function useCupStatus() {
  return useContext(CupStatusContext);
}
