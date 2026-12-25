import { createSignal } from "solid-js";
import "epub-lite/element";

export function Reader(props) {
  let viewer;
  const [location, setLocation] = createSignal();
  const [fontSize, setFontSize] = createSignal(100);

  return (
    <>
      <epub-viewer
        ref={(element) => (viewer = element)}
        src={props.src}
        location={location()}
        font-size={`${fontSize()}%`}
        style={{ height: "80vh" }}
        onRelocated={(event) => setLocation(event.detail.start.cfi)}
      />
      <button onClick={() => viewer.prev()}>Previous</button>
      <button onClick={() => viewer.next()}>Next</button>
      <button onClick={() => setFontSize(fontSize() + 10)}>Larger text</button>
    </>
  );
}
