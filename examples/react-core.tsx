import { useEffect, useRef, useState } from "react";
import ePub, { type Rendition } from "epub-lite";

export function Reader({ src }: { src: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [rendition, setRendition] = useState<Rendition>();

  useEffect(() => {
    const book = ePub(src);
    const rendition = book.renderTo(container.current!, { width: "100%", height: "100%" });
    rendition.display();
    setRendition(rendition);
    return () => book.destroy();
  }, [src]);

  return (
    <>
      <div ref={container} style={{ height: "80vh" }} />
      <button onClick={() => rendition?.prev()}>Previous</button>
      <button onClick={() => rendition?.next()}>Next</button>
      <button onClick={() => rendition?.themes.fontSize("120%")}>Larger text</button>
    </>
  );
}
