/** One action per control until its returned promise settles. */
export function runGoPressAction(
  flight: { current: boolean },
  action: () => void | Promise<unknown>,
  onPending: (pending: boolean) => void,
  onError: (error: unknown) => void,
): boolean {
  if (flight.current) return false;
  try {
    const result = action();
    if (result && typeof (result as Promise<unknown>).then === "function") {
      flight.current = true;
      onPending(true);
      void Promise.resolve(result).catch(onError).finally(() => {
        flight.current = false;
        onPending(false);
      });
    }
  } catch (error) {
    onError(error);
  }
  return true;
}
