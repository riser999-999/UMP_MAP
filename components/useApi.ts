import { useCallback, useEffect, useState } from "react";

const TIMEOUT_MS = 20_000;

/**
 * Lädt JSON und behält die alten Daten, während dieselbe Adresse neu geladen
 * wird. Fehlschläge beim Auffrischen lassen die vorhandenen Daten stehen.
 */
export function useApi<T>(url: string | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ url: string; data?: T } | null>(null);

  useEffect(() => {
    if (!url) return;
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<T>;
      })
      .then((data) => active && setResult({ url, data }))
      .catch(() => active && setResult((old) => (old?.url === url && old.data ? old : { url })))
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [url, version]);

  const reload = useCallback(() => {
    setResult((old) => (old?.data ? old : null));
    setVersion((v) => v + 1);
  }, []);

  const current = result?.url === url ? result : null;
  return { data: current?.data, failed: current !== null && current.data === undefined, reload };
}
