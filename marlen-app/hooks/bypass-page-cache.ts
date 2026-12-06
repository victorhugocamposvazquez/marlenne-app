/** La siguiente lectura de esta pantalla va a la red, no a la copia guardada. */
export function bypassPageCache(pathname: string) {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return Promise.resolve();
  return new Promise<void>(resolve => {
    const channel = new MessageChannel();
    const done = () => resolve();
    const timer = window.setTimeout(done, 250);
    channel.port1.onmessage = () => {
      window.clearTimeout(timer);
      done();
    };
    try {
      worker.postMessage({ type: 'BYPASS_NEXT', pathname }, [channel.port2]);
    } catch {
      window.clearTimeout(timer);
      done();
    }
  });
}
