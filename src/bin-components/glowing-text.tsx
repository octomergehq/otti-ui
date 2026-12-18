import { cn } from "../lib/utils";
import React from "react";

interface GlowingTextProps {
  text: string;
  className?: string;
}

export function GlowingText({ text, className }: GlowingTextProps) {
  return (
    <span
      className={cn(
        "inline-block bg-gradient-to-r from-neutral-500 via-neutral-900 to-neutral-500 dark:from-neutral-400 dark:via-white dark:to-neutral-400 bg-[length:200%_auto] animate-[shimmer_3s_linear_infinite] bg-clip-text text-transparent bg-fixed",
        className
      )}
      style={{
        backgroundClip: "text",
        WebkitBackgroundClip: "text",
      }}
    >
      {text}
    </span>
  );
}
