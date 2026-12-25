import { useRef, useState } from "react";
import type { EpubViewerElement, EpubViewerJSX } from "epub-lite/element";
import "epub-lite/element";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "epub-viewer": DetailedHTMLProps<HTMLAttributes<EpubViewerElement>, EpubViewerElement> & EpubViewerJSX;
    }
  }
}

export function Reader({ src }: { src: string }) {
  const viewer = useRef<EpubViewerElement>(null);
  const [location, setLocation] = useState<string | null>(null);
  const [fontSize, setFontSize] = useState(100);

  return (
    <>
      <epub-viewer
        ref={viewer}
        src={src}
        location={location}
        font-size={`${fontSize}%`}
        style={{ height: "80vh" }}
        onrelocated={({ detail }) => setLocation(detail.start.cfi)}
      />
      <button onClick={() => viewer.current?.prev()}>Previous</button>
      <button onClick={() => viewer.current?.next()}>Next</button>
      <button onClick={() => setFontSize(fontSize + 10)}>Larger text</button>
    </>
  );
}
