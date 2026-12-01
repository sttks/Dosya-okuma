import { useEffect } from "react";

export function Toast({ text, onGone }: { text: string; onGone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onGone, 4000);
    return () => window.clearTimeout(t);
  }, [text, onGone]);
  return <div className="toast" role="status">{text}</div>;
}
