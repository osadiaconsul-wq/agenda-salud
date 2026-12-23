// src/hooks/useSubmitLock.js
import { useCallback, useRef, useState } from "react";

export function useSubmitLock() {
  const lockRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const runLocked = useCallback(async (fn) => {
    if (lockRef.current) return { skipped: true };
    lockRef.current = true;
    setIsSubmitting(true);
    try {
      const value = await fn();
      return { skipped: false, value };
    } finally {
      lockRef.current = false;
      setIsSubmitting(false);
    }
  }, []);

  return { isSubmitting, runLocked };
}