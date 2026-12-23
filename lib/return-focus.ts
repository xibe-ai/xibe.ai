"use client";

import { useEffect } from "react";

/**
 * While `open`, remembers what had focus and gives it back on close, so a
 * dialog opened from the keyboard leaves you where you were. Call it before
 * any effect that moves focus into the dialog.
 */
export function useReturnFocus(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const was = document.activeElement as HTMLElement | null;
    return () => {
      if (was && was !== document.body && was.isConnected) was.focus({ preventScroll: true });
    };
  }, [open]);
}
