const { createObjectURL, revokeObjectURL } = URL;
const sizes = new Map();
let created = 0;

URL.createObjectURL = (blob) => {
  const url = createObjectURL.call(URL, blob);
  sizes.set(url, blob.size);
  created++;
  return url;
};

URL.revokeObjectURL = (url) => {
  sizes.delete(url);
  revokeObjectURL.call(URL, url);
};

export const blobs = () => ({ created, live: sizes.size, bytes: [...sizes.values()].reduce((sum, size) => sum + size, 0) });
