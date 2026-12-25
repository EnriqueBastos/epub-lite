export const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const within = (promise, ms, fallback) => Promise.race([promise, sleep(ms).then(() => fallback)]);

const nextTask = () => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = resolve;
  channel.port2.postMessage(0);
});

/** Resolves in the task after the next frame, when what was there before the call is on screen. */
export async function painted() {
  await frame();
  await nextTask();
}
