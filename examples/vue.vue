<script setup lang="ts">
import { ref, useTemplateRef } from "vue";
import type { EpubViewerElement } from "epub-lite/element";
import "epub-lite/element";

// vite.config.ts: vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === "epub-viewer" } } })

defineProps<{ src: string }>();

const viewer = useTemplateRef<EpubViewerElement>("viewer");
const location = ref<string>();
const fontSize = ref(100);
</script>

<template>
  <epub-viewer
    ref="viewer"
    :src="src"
    :location="location"
    :font-size="`${fontSize}%`"
    style="height: 80vh"
    @relocated="location = $event.detail.start.cfi"
  />
  <button @click="viewer?.prev()">Previous</button>
  <button @click="viewer?.next()">Next</button>
  <button @click="fontSize += 10">Larger text</button>
</template>
