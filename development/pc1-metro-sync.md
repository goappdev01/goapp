# PC1 Expo Metro: sincronización permanente

## Asignación fija

- **8088 — MAIN:** `C:\Users\Usuario\Documents\Codex\2026-09-29\hol\work\goapp\artifacts\go-app-mobile`.
- **8089 — GO Espacios:** `C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\artifacts\go-app-mobile`.
- **Anuncio de red:** `100.105.48.111` (Tailscale PC1).

No iniciar ambos puertos desde el mismo checkout. 8088 representa exclusivamente la rama local `main` alineada con `origin/main`; 8089 representa la rama aislada `codex/go-spaces-guided-capture-20261201`, que debe contener el último `origin/main` como ancestro y mantener sus commits propios.

## Configuración y comprobación

El worktree aislado no tiene `.env.local`. El script lee de MAIN únicamente
`EXPO_PUBLIC_API_URL` y `EXPO_PUBLIC_GO_BRIDGE_URL`, valida sus destinos y los
inyecta solo en los procesos Metro hijo. No copia `.env.local`, no imprime sus
valores y restaura el entorno de PowerShell al terminar. El bundle iOS debe
contener las dos URL efectivas además de los marcadores de código de su checkout;
un manifiesto o HTTP 200 por sí solo no cuenta como sincronización.

`-OnlyPort 8089` sincroniza el worktree de Espacios con `origin/main` y reinicia
solo ese Metro, dejando el checkout y proceso 8088 intactos. El modo normal
sincroniza y verifica ambos puertos.

Desde PowerShell, sin cambiar la política de ejecución:

```powershell
& 'C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\development\sync-start-pc1-metros.ps1' -CheckOnly
```

Para sincronizar y arrancar únicamente GO Espacios, sin tocar el Metro 8088:

```powershell
& 'C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\development\sync-start-pc1-metros.ps1' -OnlyPort 8089
```

Para sincronizar y arrancar ambos servicios:

```powershell
& 'C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\development\sync-start-pc1-metros.ps1'
```

El script se detiene si encuentra cambios locales, ramas inesperadas, divergencia, un proceso ajeno, falta de dependencias o un bundle sin configuración/API/marcadores esperados. No guarda credenciales ni hace push. En modo normal actualiza el checkout local de MAIN mediante fast-forward e integra MAIN en la rama aislada de Espacios; en `-OnlyPort 8089` integra MAIN solo en esa rama y no reinicia ni adelanta el checkout/proceso 8088. Arranca Metro con caché limpia y comprueba el manifiesto y el bundle iOS completo.

Para conservar cambios locales: no los escondas ni los descartes para arrancar. Guárdalos o commitéalos según el flujo de esa rama y vuelve a ejecutar el chequeo.

La visibilidad de ADMIN y GO Espacios en el Landing sigue dependiendo de una sesión ADMIN autorizada, de `adminAccess.allowed` y de que el Landing esté en vista ADMIN. El bundle verifica que el código está servido; solo el iPhone puede verificar la sesión efectiva.

## Acceso desde iPhone

- `exp://100.105.48.111:8088` — MAIN.
- `exp://100.105.48.111:8089` — GO Espacios.

El script no toca los puertos de PC2, Tailscale, pilotos ni servicios remotos.
