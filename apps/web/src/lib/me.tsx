'use client';

import { type MeResponse } from '@club/shared';
import { createContext, type ReactNode, useContext } from 'react';

const MeContext = createContext<MeResponse | null>(null);

export function MeProvider({ value, children }: { value: MeResponse; children: ReactNode }) {
  return <MeContext.Provider value={value}>{children}</MeContext.Provider>;
}

/** The signed-in user and club settings; available inside the app shell. */
export function useMe(): MeResponse {
  const me = useContext(MeContext);
  if (!me) throw new Error('useMe outside of the app shell');
  return me;
}
