"use client";

import { ReactNode } from "react";
import { useSession } from "../session/session-context";

export function DropZone({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const session = useSession();
  const { library } = session;
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        library.setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        library.setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        library.setDragOver(false);
        void session.addPickedFiles(Array.from(e.dataTransfer.files ?? []));
      }}
      className={className}
    >
      {children}
    </div>
  );
}
