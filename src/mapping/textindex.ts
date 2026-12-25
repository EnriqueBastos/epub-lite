import { textNodes } from "../utils/dom";
import { hasText } from "../utils/blanks";

interface TextIndex {
  nodes: Text[];
  observer: MutationObserver;
  stale: boolean;
}

const indexes = new WeakMap<Node, TextIndex>();

const isFresh = ({ stale, observer }: TextIndex): boolean => !stale && !observer.takeRecords().length;

function createIndex(root: Node): TextIndex {
  const index: TextIndex = {
    nodes: textNodes(root).filter((node) => hasText(node.data)),
    stale: false,
    observer: new MutationObserver(() => (index.stale = true)),
  };
  index.observer.observe(root, { childList: true, characterData: true, subtree: true });
  return index;
}

/** Text nodes with something in them, kept until the document changes. */
export function indexedText(root: Node): Text[] {
  const known = indexes.get(root);
  if (known && isFresh(known)) return known.nodes;
  known?.observer.disconnect();
  const index = createIndex(root);
  indexes.set(root, index);
  return index.nodes;
}
