import { useCallback, useEffect, useRef, useState } from "react";

export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

// Caché compartida entre vistas. Inicio, Próximos y la ficha piden los mismos
// endpoints, así que navegar entre ellas no repite llamadas. Pasado un minuto
// se vuelve a pedir, pero mientras tanto se sigue mostrando lo último.
const FRESH_MS = 60_000;
const cache = new Map<string, { data: unknown; at: number }>();
const inflight = new Map<string, Promise<unknown>>();

function request(url: string, force: boolean): Promise<unknown> {
  const hit = cache.get(url);
  if (!force && hit && Date.now() - hit.at < FRESH_MS) return Promise.resolve(hit.data);
  const running = inflight.get(url);
  if (running) return running;
  const promise = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json() as Promise<unknown>;
    })
    .then((data) => {
      cache.set(url, { data, at: Date.now() });
      return data;
    })
    .finally(() => inflight.delete(url));
  inflight.set(url, promise);
  return promise;
}

function cached<T>(url: string): T | null {
  return (cache.get(url)?.data as T | undefined) ?? null;
}

const message = (error: unknown) => (error instanceof Error ? error.message : "error");

export type Loadable<T> = { data: T | null; loading: boolean; error: string | null; reload: () => void };

type Slot<T> = { key: string; data: T | null; error: string | null };

function useRequest<T>(key: string | null, run: (force: boolean) => Promise<T>, initial: () => T | null): Loadable<T> {
  const slotKey = key ?? "";
  const [slot, setSlot] = useState<Slot<T>>(() => ({ key: slotKey, data: key === null ? null : initial(), error: null }));
  const [nonce, setNonce] = useState(0);
  const force = useRef(false);
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    if (key === null) return;
    let alive = true;
    const forced = force.current;
    force.current = false;
    runRef.current(forced).then(
      (data) => {
        if (alive) setSlot({ key, data, error: null });
      },
      (error: unknown) => {
        if (alive) setSlot({ key, data: null, error: message(error) });
      },
    );
    return () => {
      alive = false;
    };
  }, [key, nonce]);

  const reload = useCallback(() => {
    force.current = true;
    setSlot((current) => ({ ...current, error: null }));
    setNonce((n) => n + 1);
  }, []);

  const current = slot.key === slotKey ? slot : { key: slotKey, data: key === null ? null : initial(), error: null };
  return {
    data: current.data,
    error: current.error,
    loading: key !== null && current.data === null && current.error === null,
    reload,
  };
}

export function useJson<T>(path: string | null): Loadable<T> {
  const url = path === null ? null : `${apiBaseUrl}${path}`;
  return useRequest<T>(
    url,
    (force) => request(url ?? "", force) as Promise<T>,
    () => (url === null ? null : cached<T>(url)),
  );
}

/** Como `useJson`: `null` espera sin pedir nada (p. ej. hasta conocer las rutas). */
export function useJsonAll<T>(paths: readonly string[] | null): Loadable<T[]> {
  const urls = paths === null ? null : paths.map((path) => `${apiBaseUrl}${path}`);
  return useRequest<T[]>(
    urls === null ? null : urls.join("\n"),
    (force) => Promise.all((urls ?? []).map((url) => request(url, force))) as Promise<T[]>,
    () => {
      if (urls === null) return null;
      const hits = urls.map((url) => cached<T>(url));
      return hits.every((hit) => hit !== null) ? (hits as T[]) : null;
    },
  );
}
