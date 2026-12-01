# PC1 Expo Metro: sincronización permanente

## Asignación fija

- **8088 — MAIN:** `C:\Users\Usuario\Documents\Codex\2026-09-29\hol\work\goapp\artifacts\go-app-mobile`.
- **8089 — GO Espacios:** `C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\artifacts\go-app-mobile`.
- **Anuncio de red:** `100.105.48.111` (Tailscale PC1).

No iniciar ambos puertos desde el mismo checkout. 8088 representa exclusivamente la rama local `main` alineada con `origin/main`; 8089 representa la rama aislada `codex/go-spaces-guided-capture-20261201`, que debe contener el último `origin/main` como ancestro y mantener sus commits propios.

## Comprobación o arranque

Desde PowerShell, sin cambiar la política de ejecución:

```powershell
& 'C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\development\sync-start-pc1-metros.ps1' -CheckOnly
```

Para sincronizar y arrancar ambos servicios:

```powershell
& 'C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\development\sync-start-pc1-metros.ps1'
```

El script se detiene si encuentra cambios locales en cualquiera de los checkouts, ramas inesperadas, un MAIN no fast-forwardable, un proceso que no pertenece a estos dos proyectos, falta de dependencias o un bundle sin los marcadores de código esperados. No guarda credenciales ni hace push. Actualiza el checkout local de MAIN mediante fast-forward si está limpio, integra MAIN en la rama aislada de Espacios mediante merge si hace falta, inicia Metro con caché limpia y comprueba el manifiesto y bundle iOS real.

Para conservar cambios locales: no los escondas ni los descartes para arrancar. Guárdalos o commitéalos según el flujo de esa rama y vuelve a ejecutar el chequeo.

La visibilidad de ADMIN y GO Espacios en el Landing sigue dependiendo de una sesión ADMIN autorizada, de `adminAccess.allowed` y de que el Landing esté en vista ADMIN. El bundle verifica que el código está servido; solo el iPhone puede verificar la sesión efectiva.

## Acceso desde iPhone

- `exp://100.105.48.111:8088` — MAIN.
- `exp://100.105.48.111:8089` — GO Espacios.

El script no toca los puertos de PC2, Tailscale, pilotos ni servicios remotos.
