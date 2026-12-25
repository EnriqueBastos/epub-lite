<script lang="ts">
  import type { EpubViewerElement, EpubViewerEventMap } from "epub-lite/element";
  import "epub-lite/element";

  let { src }: { src: string } = $props();

  let viewer: EpubViewerElement;
  let location = $state<string>();
  let fontSize = $state(100);

  const saveLocation = ({ detail }: EpubViewerEventMap["relocated"]) => (location = detail.start.cfi);
</script>

<epub-viewer
  bind:this={viewer}
  {src}
  {location}
  font-size="{fontSize}%"
  style="height: 80vh"
  onrelocated={saveLocation}
></epub-viewer>
<button onclick={() => viewer.prev()}>Previous</button>
<button onclick={() => viewer.next()}>Next</button>
<button onclick={() => (fontSize += 10)}>Larger text</button>
