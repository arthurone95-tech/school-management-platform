"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "./button";
import { useRouter } from "next/navigation";

type DialogAction = "confirm" | "cancel";

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  confirmLabel = "OK",
  cancelLabel = "Cancel",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
}) {
  const [show, setShow] = useState(open);
  const router = useRouter();

  useEffect(() => {
    setShow(open);
  }, [open]);

  if (!show) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
    >
      <div
        className="relative bg-white rounded-lg shadow-xl w-full max-w-md mx-4 transform overflow-hidden"
      >
        <div className="bg-white/90 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-medium">{title}</h3>
            <button
              onClick={onClose}
              className="p-1 rounded-md hover:bg-gray-100"
              aria-label="Close"
            >
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          {description && (
            <p className="text-sm text-muted-foreground mb-6">{description}</p>
          )}
          {children}
          <div className="flex justify-end space-x-2 mt-6">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded border border-gray-300 text-sm hover:bg-gray-50"
            >
              {cancelLabel}
            </button>
            <button
              onClick={() => {
                onClose();
                // Could trigger a callback here
              }}
              className="px-4 py-2 rounded border bg-primary-600 text-white hover:bg-primary-700"
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}