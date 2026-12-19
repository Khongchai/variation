"use client";

import { createContext, ReactNode, useContext } from "react";
import { VariationSession } from "./variation-session";

const SessionContext = createContext<VariationSession | null>(null);

export function SessionProvider({
  session,
  children,
}: {
  session: VariationSession;
  children: ReactNode;
}) {
  return (
    <SessionContext.Provider value={session}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): VariationSession {
  const session = useContext(SessionContext);
  if (!session)
    throw new Error("useSession must be used inside SessionProvider");
  return session;
}
