import { ReactiveValue } from "@/lib/reactive-value";
import { useCallback, useSyncExternalStore } from "react";

export function useReactive<T>(source: ReactiveValue<T>): T {
  const subscribe = useCallback(
    (onChange: () => void) => source.subscribe(onChange),
    [source],
  );
  const read = () => source.value;
  return useSyncExternalStore(subscribe, read, read);
}
