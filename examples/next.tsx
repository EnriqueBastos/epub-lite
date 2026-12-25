"use client";

import dynamic from "next/dynamic";

// The server can render <epub-viewer>, but React does not listen to the events of a custom element that comes from it
export const Reader = dynamic(() => import("./react").then(({ Reader }) => Reader), { ssr: false });
