import { useRef } from "react";

export function useStableKeys(length: number, prefix: string): readonly string[] {
  const counterRef = useRef(0);
  const keysRef = useRef<string[]>([]);

  while (keysRef.current.length < length) {
    counterRef.current += 1;
    keysRef.current.push(`${prefix}-${counterRef.current}`);
  }

  if (keysRef.current.length > length) {
    keysRef.current.length = length;
  }

  return keysRef.current;
}
