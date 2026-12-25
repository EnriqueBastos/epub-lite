import { Emitter } from "./utils/emitter";

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function required<T>(url: string, file: Promise<T>): Promise<T> {
  const found = await file;
  if (!found) throw new Error(`File not found: ${url}`);
  return found;
}

/** What Archive and Store share: files looked up by url and handed out as text, blobs, documents or object URLs. */
export abstract class FileSource extends Emitter {
  // Only object URLs are kept: they are short strings, and the bytes stay out of the JavaScript heap
  private urls = new Map<string, Promise<string>>();

  /** When there is no such file Archive rejects and Store gives undefined, which the types of epub.js do not tell either. */
  abstract getBlob(url: string, mimeType?: string): Promise<Blob>;
  abstract getText(url: string): Promise<string>;

  async getBase64(url: string, mimeType?: string): Promise<string> {
    const blob = await this.getBlob(url, mimeType);
    return blob && blobToDataUrl(blob);
  }

  /** The same object URL is given for the same file until it is revoked. */
  createUrl(url: string, options?: { base64?: boolean }): Promise<string> {
    return options?.base64 ? required(url, this.getBase64(url)) : (this.urls.get(url) ?? this.createObjectUrl(url));
  }

  revokeUrl(url: string): void {
    this.urls.get(url)?.then(URL.revokeObjectURL, () => {});
    this.urls.delete(url);
  }

  destroy(): void {
    for (const url of [...this.urls.keys()]) this.revokeUrl(url);
  }

  private createObjectUrl(url: string): Promise<string> {
    const created = required(url, this.getBlob(url)).then(URL.createObjectURL);
    this.urls.set(url, created);
    created.catch(() => this.urls.delete(url));
    return created;
  }
}
