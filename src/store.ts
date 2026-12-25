import { FileSource } from "./file-source";
import type { Resources } from "./resources";
import { lookup } from "./utils/mime";
import { decodeText, parseBytes, request, typeOf, type RequestHeaders, type RequestMethod } from "./utils/request";

// The names localforage gave them, so what readers saved with epub.js is still there
const TABLE = "keyvaluepairs";
const keyOf = (url: string): string => encodeURIComponent(url);

function openDatabase(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(name);
    opening.onupgradeneeded = () => opening.result.createObjectStore(TABLE);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => resolve(opening.result);
  });
}

const blobOf = (url: string, data: ArrayBuffer, mimeType?: string): Blob => new Blob([data], { type: mimeType || lookup(url) });

function convert(url: string, data: ArrayBuffer, type?: string | null): any {
  const kind = type || typeOf(url);
  if (kind === "binary") return data;
  return kind === "blob" ? blobOf(url, data) : parseBytes(new Uint8Array(data), kind);
}

/** Keeps the files of a book in IndexedDB, to read it offline. Emits "online" and "offline". */
export class Store extends FileSource {
  online = typeof navigator === "undefined" || navigator.onLine !== false;
  private database?: Promise<IDBDatabase>;

  constructor(
    public name: string,
    public requester: RequestMethod = request,
    public resolver: (path: string) => string = (path) => path,
  ) {
    super();
    globalThis.addEventListener?.("online", this.status);
    globalThis.addEventListener?.("offline", this.status);
  }

  /** Saves every file of the book. The ones already saved are skipped unless `force` is set. */
  add(resources: Resources, force?: boolean): Promise<ArrayBuffer[]> {
    const urls = resources.resources.map(({ href }) => this.resolver(href));
    return Promise.all(urls.map((url) => (force ? this.save(url) : this.put(url))));
  }

  /** Saves one file, unless it already is. */
  async put(url: string, withCredentials?: boolean, headers?: RequestHeaders): Promise<ArrayBuffer> {
    return (await this.read(url)) ?? this.save(url, withCredentials, headers);
  }

  /** From the network, saving a copy; from the copies when there is no connection. */
  async request(url: string, type?: string | null, withCredentials?: boolean, headers?: RequestHeaders): Promise<any> {
    if (!this.online) return this.retrieve(url, type);
    let data: ArrayBuffer;
    try {
      data = await this.requester(url, "binary", withCredentials, headers);
    } catch (error) {
      // `online` only says that there is a network, not that it works
      return this.retrieve(url, type).catch(() => {
        throw error;
      });
    }
    // Reading does not depend on the copy: a full disk is not an error here
    this.saveMissing(url, data).catch(() => {});
    return convert(url, data, type);
  }

  /** Reads a saved file. */
  async retrieve(url: string, type?: string | null): Promise<any> {
    const data = await this.read(url);
    if (!data) throw new Error(`File not found in storage: ${url}`);
    return convert(url, data, type);
  }

  async getBlob(url: string, mimeType?: string): Promise<Blob> {
    const data = await this.read(url);
    return (data && blobOf(url, data, mimeType)) as Blob;
  }

  async getText(url: string): Promise<string> {
    const data = await this.read(url);
    return (data && decodeText(new Uint8Array(data))) as string;
  }

  override destroy(): void {
    super.destroy();
    globalThis.removeEventListener?.("online", this.status);
    globalThis.removeEventListener?.("offline", this.status);
    this.database?.then((database) => database.close(), () => {});
    this.database = undefined;
  }

  private status = (): void => {
    this.online = navigator.onLine;
    this.emit(this.online ? "online" : "offline", this);
  };

  private async save(url: string, withCredentials?: boolean, headers?: RequestHeaders): Promise<ArrayBuffer> {
    const data = await this.requester(url, "binary", withCredentials, headers);
    await this.write(url, data);
    return data;
  }

  private async saveMissing(url: string, data: ArrayBuffer): Promise<void> {
    const saved = await this.run("readonly", (table) => table.count(keyOf(url)));
    if (!saved) await this.write(url, data);
  }

  private read(url: string): Promise<ArrayBuffer | undefined> {
    return this.run("readonly", (table) => table.get(keyOf(url)));
  }

  private write(url: string, data: ArrayBuffer): Promise<unknown> {
    return this.run("readwrite", (table) => table.put(data, keyOf(url)));
  }

  private async run<T>(mode: IDBTransactionMode, action: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await (this.database ??= this.connect());
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(TABLE, mode);
      const operation = action(transaction.objectStore(TABLE));
      transaction.oncomplete = () => resolve(operation.result);
      // A full disk aborts the transaction without an error in the request
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? operation.error);
    });
  }

  private async connect(): Promise<IDBDatabase> {
    try {
      const database = await openDatabase(this.name);
      // Let another tab delete or upgrade it, and open it again when needed
      database.onversionchange = database.onclose = () => {
        database.close();
        this.database = undefined;
      };
      return database;
    } catch (error) {
      this.database = undefined;
      throw error;
    }
  }
}

export default Store;
