import { useLayoutEffect, useRef } from "react";
import { quickAccess } from "./quick";
export function QuickLogin({
  scope,
  field = "name",
}: {
  scope: string;
  field?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    quickAccess(box.current!, field, scope);
  }, [field, scope]);
  return <div ref={box} className="quick-access" />;
}
