"use client";
import { useEffect } from "react";

export interface FlashMsg {
  type: "success" | "error";
  text: string;
}

export default function Flash({ msg, onClose }: { msg: FlashMsg; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [msg, onClose]);

  return (
    <div className={`flash ${msg.type}`}>
      <span>{msg.text}</span>
      <button onClick={onClose} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );
}
