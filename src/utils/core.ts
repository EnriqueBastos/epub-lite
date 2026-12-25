export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

export function defer<T = void>(): Deferred<T> {
  const deferred = {} as Deferred<T>;
  deferred.promise = new Promise<T>((resolve, reject) => Object.assign(deferred, { resolve, reject }));
  return deferred;
}

/** A finite number, or a string holding one. */
export const isNumber = (value: unknown): boolean => !Number.isNaN(parseFloat(value as string)) && isFinite(value as number);

export const isFloat = (value: unknown): boolean =>
  isNumber(value) && (Number(value) % 1 !== 0 || (typeof value === "string" && value.includes(".")));

let count = 0;
/** Unique within the page. */
export const uniqueId = (prefix: string): string => `${prefix}${Date.now().toString(36)}-${count++}`;
