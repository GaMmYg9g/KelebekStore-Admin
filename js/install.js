
"use strict";

if ("serviceWorker" in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;

  navigator.serviceWorker.addEventListener(
    "controllerchange",
    () => {
      if (!hadController) {
        hadController = true;
        return;
      }

      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    }
  );

  window.addEventListener("load", async () => {
    try {
      const registration =
        await navigator.serviceWorker.register("./sw.js", {
          updateViaCache: "none"
        });

      // Comprobar actualizaciones al abrir el administrador.
      await registration.update();

      // Volver a comprobar cuando el usuario regrese.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          registration.update().catch(console.error);
        }
      });

      // Comprobación periódica mientras está abierto.
      window.setInterval(() => {
        registration.update().catch(console.error);
      }, 60 * 60 * 1000);

      console.log("KelebekStore Admin: PWA preparada.");
    } catch (error) {
      console.error("Error al actualizar la PWA:", error);
    }
  });
}
