import { useSyncExternalStore } from "react";

type State = { importing: boolean; message: string | null };

let state: State = { importing: false, message: null };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function getImportState(): State {
  return state;
}

export function setImportState(next: Partial<State>) {
  state = { ...state, ...next };
  emit();
}

export function subscribeImportState(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function useImportState() {
  return useSyncExternalStore(subscribeImportState, getImportState, getImportState);
}