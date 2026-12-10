"use client";

import { forwardRef, HTMLAttributes, RefAttributes } from "react";
import { cn } from "@/lib/utils";

export type SelectValueType = string | number;

export interface SelectOption {
  value: SelectValueType;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends HTMLAttributes<HTMLSelectElement> {
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  multiple?: boolean;
  searchable?: boolean;
  onValueChange?: (value: SelectValueType | SelectValueType[] | null) => void;
}

export const Select = forwardRef<
  HTMLSelectElement,
  SelectProps & { asChild?: boolean }
>(({ options, placeholder, disabled, className, multiple, searchable, onValueChange, ...props }, ref) => {
  return (
    <select
      multiple={multiple}
      className={cn(
        "flex h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50 disabled:cursor-not-placeholder",
        searchable && "pr-8",
        className,
      )}
      disabled={disabled}
      ref={ref}
      {...props}
    >
      {options.map((option) => (
        <option
          key={option.value}
          value={option.value}
          disabled={option.disabled}
        >
          {option.label}
        </option>
      ))}
      {placeholder && (
        <option disabled>
          {placeholder}
        </option>
      )}
    </select>
  );
});

Select.displayName = "Select";
Select.SelectOption = SelectOption;