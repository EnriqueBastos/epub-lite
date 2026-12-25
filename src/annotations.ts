import { EpubCFI } from "./epubcfi";
import { EVENTS } from "./utils/constants";
import { Emitter } from "./utils/emitter";

export type AnnotationType = "highlight" | "underline" | "mark";

/** What annotations need from a view. */
export interface AnnotatedView {
  index: number;
  highlight(cfiRange: string, data?: object, cb?: (event: any) => void, className?: string, styles?: object): unknown;
  underline(cfiRange: string, data?: object, cb?: (event: any) => void, className?: string, styles?: object): unknown;
  mark(cfiRange: string, data?: object, cb?: (event: any) => void): unknown;
  unhighlight(cfiRange: string): void;
  ununderline(cfiRange: string): void;
  unmark(cfiRange: string): void;
}

interface Host {
  views(): { forEach(callback: (view: any) => void): void };
  hooks: Record<"render" | "unloaded", { register(task: (view: any) => unknown): void }>;
}

export interface AnnotationOptions {
  type: AnnotationType;
  cfiRange: string;
  data?: object;
  sectionIndex?: number;
  cb?: (event: any) => void;
  className?: string;
  styles?: object;
}

const UNDO = { highlight: "unhighlight", underline: "ununderline", mark: "unmark" } as const;

/** Emits `attach` and `detach` with what the view returned. */
export class Annotation extends Emitter implements AnnotationOptions {
  type!: AnnotationType;
  cfiRange!: string;
  data?: object;
  sectionIndex?: number;
  cb?: (event: any) => void;
  className?: string;
  styles?: object;
  /** What the view returned, while the chapter is on screen. */
  mark: any;

  constructor(options: AnnotationOptions) {
    super();
    Object.assign(this, options);
  }

  update(data: object): void {
    this.data = data;
  }

  attach(view: AnnotatedView): unknown {
    const { type, cfiRange, data, cb, className, styles } = this;
    this.mark = type === "mark" ? view.mark(cfiRange, data, cb) : view[type](cfiRange, data, cb, className, styles);
    this.emit(EVENTS.ANNOTATION.ATTACH, this.mark);
    return this.mark;
  }

  detach(view?: AnnotatedView): void {
    view?.[UNDO[this.type]](this.cfiRange);
    this.mark = undefined;
    this.emit(EVENTS.ANNOTATION.DETACH, undefined);
  }

  /** Not implemented, as in epub.js. */
  text(): void {}
}

/** Remembers the annotations of the book, and puts them in every chapter that is rendered. */
export class Annotations {
  private byKey = new Map<string, Annotation>();
  private hidden = false;

  constructor(public rendition: Host) {
    rendition.hooks.render.register(this.inject.bind(this));
    rendition.hooks.unloaded.register(this.clear.bind(this));
  }

  /** The same range can have one annotation of each type; adding it again replaces it. */
  add(type: AnnotationType, cfiRange: string, data?: object, cb?: (event: any) => void, className?: string, styles?: object): Annotation {
    const range = String(cfiRange);
    this.remove(range, type);
    const annotation = new Annotation({ type, cfiRange: range, data, sectionIndex: new EpubCFI(range).spinePos, cb, className, styles });
    this.byKey.set(type + range, annotation);
    if (!this.hidden) this.viewsOf(annotation).forEach((view) => annotation.attach(view));
    return annotation;
  }

  /** Removes the annotation of a type, or without type all the ones of that range. */
  remove(cfiRange: string, type?: AnnotationType): void {
    for (const kind of type ? [type] : Object.keys(UNDO)) {
      const annotation = this.byKey.get(kind + cfiRange);
      this.byKey.delete(kind + cfiRange);
      if (annotation) this.viewsOf(annotation).forEach((view) => annotation.detach(view));
    }
  }

  highlight(cfiRange: string, data?: object, cb?: (event: any) => void, className?: string, styles?: object): Annotation {
    return this.add("highlight", cfiRange, data, cb, className, styles);
  }

  underline(cfiRange: string, data?: object, cb?: (event: any) => void, className?: string, styles?: object): Annotation {
    return this.add("underline", cfiRange, data, cb, className, styles);
  }

  mark(cfiRange: string, data?: object, cb?: (event: any) => void): Annotation {
    return this.add("mark", cfiRange, data, cb);
  }

  each(callback: (annotation: Annotation, index: number, all: Annotation[]) => void, context?: unknown): void {
    [...this.byKey.values()].forEach(callback, context);
  }

  /** Hook: puts the annotations of a chapter in its view. */
  inject(view: AnnotatedView): void {
    if (!this.hidden) this.annotationsOf(view).forEach((annotation) => annotation.attach(view));
  }

  /** Hook: takes them out. */
  clear(view: AnnotatedView): void {
    this.annotationsOf(view).forEach((annotation) => annotation.detach(view));
  }

  show(): void {
    if (!this.hidden) return;
    this.hidden = false;
    this.rendition.views().forEach((view) => this.inject(view));
  }

  /** Takes all annotations off the page, without forgetting them, until `show()`. */
  hide(): void {
    this.hidden = true;
    this.rendition.views().forEach((view) => this.clear(view));
  }

  private annotationsOf(view: AnnotatedView): Annotation[] {
    return [...this.byKey.values()].filter(({ sectionIndex }) => sectionIndex === view.index);
  }

  private viewsOf({ sectionIndex }: Annotation): AnnotatedView[] {
    const views: AnnotatedView[] = [];
    this.rendition.views().forEach((view) => view.index === sectionIndex && views.push(view));
    return views;
  }
}

export default Annotations;
