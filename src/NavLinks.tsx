import React from "react";
import { bindNavigation } from "./navigation";

export function NavLinks({ children }: { children: React.ReactNode }) {
  return (
    <div className="sectionStrip" ref={bindNavigation}>
      <button type="button" className="sectionStep" aria-label="Scroll navigation left" />
      <div className="sectionList">{children}</div>
      <button type="button" className="sectionStep" aria-label="Scroll navigation right" />
    </div>
  );
}
