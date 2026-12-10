"use client";

import { forwardRef, HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type InputType =
  | "text"
  | "email"
  | "password"
  | "number"
  | "search"
  | "tel"
  | "url";

export interface InputProps
  extends HTMLAttributes<HTMLInputElement> {
  type?: InputType;
  placeholder?: string;
  className?: string;
}

export const Input = forwardRef<
  HTMLInputElement,
  InputProps & { asChild?: boolean }
>(({ type = "text", placeholder, className, ...props }, ref) => {
  return (
    <input
      type={type}
      placeholder={placeholder}
      className={cn(
        "flex h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50 disabled:cursor-not-placeholder",
        "peer",
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});

Input.displayName = "Input";