"use client";

import { forwardRef, HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type TextareaType = "text" | "search" | "tel" | "url";

export interface TextareaProps
  extends HTMLAttributes<HTMLTextAreaElement> {
  placeholder?: string;
  className?: string;
  rows?: number;
}

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaProps & { asChild?: boolean }
>(({ placeholder = "", className, rows = 4, ...props }, ref) => {
  return (
    <textarea
      placeholder={placeholder}
      className={cn(
        "flex h-24 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm transition-colors resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50 disabled:cursor-not-placeholder",
        className,
      )}
      rows={rows}
      ref={ref}
      {...props}
    />
  );
});

Textarea.displayName = "Textarea";