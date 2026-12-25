import { qs } from "./utils/dom";

/** Reads META-INF/container.xml, which says where the package document is. */
export class Container {
  packagePath = "";
  directory = "";
  encoding = "";

  constructor(containerDocument?: Document) {
    if (containerDocument) this.parse(containerDocument);
  }

  parse(containerDocument: Document): void {
    const rootfile =
      qs(containerDocument, "rootfile[media-type='application/oebps-package+xml']") ?? qs(containerDocument, "rootfile");
    if (!rootfile) throw new Error("No RootFile Found");

    this.packagePath = rootfile.getAttribute("full-path") ?? "";
    this.directory = this.packagePath.slice(0, Math.max(0, this.packagePath.lastIndexOf("/"))) || ".";
    this.encoding = (containerDocument as { xmlEncoding?: string }).xmlEncoding ?? "";
  }

  destroy(): void {}
}
