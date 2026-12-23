// src/hooks/useMobileLock.js
import { useEffect } from "react";

export function useMobileLock(active) {
  useEffect(() => {
    if (!active) return;

    // 1) Bloquear scroll/gestos laterales del body en móvil
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    const prevTouchAction = document.body.style.touchAction;

    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    document.body.style.touchAction = "pan-y";

    // 2) Anclar historial para interceptar el gesto/botón "Atrás"
    const pushLockState = () => {
      try {
        window.history.pushState({ mobileLocked: true }, "", window.location.href);
      } catch {
        // Ignorar si el navegador restringe pushState
      }
    };

    pushLockState();

    const handlePopState = () => {
      pushLockState();
    };

    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("beforeunload", handleBeforeUnload);

    // 3) Si corre en Capacitor (Android), interceptar el botón hardware/gesto Back
    let capListener = null;
    const capApp = window?.Capacitor?.Plugins?.App;
    if (capApp && typeof capApp.addListener === "function") {
      Promise.resolve(
        capApp.addListener("backButton", () => {
          // No hacer nada mientras el bloqueo esté activo
        })
      ).then((handle) => {
        capListener = handle;
      });
    }

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
      document.body.style.touchAction = prevTouchAction;
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (capListener && typeof capListener.remove === "function") {
        capListener.remove();
      }
    };
  }, [active]);
}