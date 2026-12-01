"use client";

import { useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({ trigger, title, description, children, className = "", triggerClassName = "" }: {
  trigger: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  triggerClassName?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = `dialog-title-${useId().replace(/:/g, "")}`;
  const descriptionId = `${titleId}-description`;

  return <>
    <button type="button" className={`dialog-trigger ${triggerClassName}`} aria-haspopup="dialog" onClick={() => dialogRef.current?.showModal()}>{trigger}</button>
    <dialog ref={dialogRef} className={`action-dialog ${className}`} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} onClick={(event) => {
      if (event.target === dialogRef.current) dialogRef.current?.close();
    }}>
      <div className="action-dialog-header"><div><h2 id={titleId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}</div><button type="button" className="action-dialog-close" aria-label="Close dialog" onClick={() => dialogRef.current?.close()}><X size={17}/></button></div>
      <div className="action-dialog-content">{children}</div>
    </dialog>
  </>;
}
