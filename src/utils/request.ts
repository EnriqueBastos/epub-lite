import { decodeText } from "./decode";
import { parseText } from "./markup";
import { Path, withoutQuery } from "./path";

export { decodeText } from "./decode";
export { parseText } from "./markup";

export type RequestType = "blob" | "binary" | "text" | "json" | "xml" | "opf" | "ncx" | "xhtml" | "html" | "htm" | "svg" | (string & {});
export type RequestHeaders = Record<string, string>;
export type RequestMethod = (url: string, type?: string, withCredentials?: boolean, headers?: RequestHeaders) => Promise<any>;

interface Download {
  responseType: XMLHttpRequestResponseType;
  withCredentials?: boolean;
  headers?: RequestHeaders;
}

/** Type of a file for `parseText`, from its extension. */
export const typeOf = (url: string): string => new Path(withoutQuery(url)).extension.toLowerCase();

/** The text of a file, parsed as its type says. */
export const parseBytes = (bytes: Uint8Array, type: string, charset?: string): any => parseText(decodeText(bytes, charset), type);

/** Local files answer with status 0. */
const isSuccessful = ({ status, response }: XMLHttpRequest): boolean => (status ? status >= 200 && status < 300 : !!response);

const charsetOf = (xhr: XMLHttpRequest): string | undefined =>
  /charset=["']?([^\s"';]+)/i.exec(xhr.getResponseHeader("Content-Type") ?? "")?.[1];

/** With an XMLHttpRequest rather than fetch, which cannot read the file:// urls of packaged apps. */
function download(url: string, { responseType, withCredentials, headers }: Download): Promise<XMLHttpRequest> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const fail = (message: string) =>
      reject(Object.assign(new Error(`${message}: ${url}`), { status: xhr.status, response: xhr.response }));

    xhr.open("GET", url);
    xhr.responseType = responseType;
    xhr.withCredentials = !!withCredentials;
    for (const name in headers) xhr.setRequestHeader(name, headers[name]);
    xhr.onerror = () => fail("Network error");
    xhr.onload = () => (isSuccessful(xhr) ? resolve(xhr) : fail(`Request failed with status ${xhr.status}`));
    xhr.send();
  });
}

/** Downloads a file as `type`: "blob", "binary", "text" or a file extension; without it, the extension of the url. */
export async function request(
  url: string,
  type?: RequestType | null,
  withCredentials?: boolean,
  headers?: RequestHeaders,
): Promise<any> {
  const kind = type || typeOf(url);
  const xhr = await download(url, {
    responseType: kind === "blob" ? "blob" : "arraybuffer",
    withCredentials,
    headers: kind === "json" ? { Accept: "application/json", ...headers } : headers,
  });
  if (kind === "blob" || kind === "binary") return xhr.response;
  return parseBytes(new Uint8Array(xhr.response), kind, charsetOf(xhr));
}

export default request;
