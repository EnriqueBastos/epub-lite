import { Component, CUSTOM_ELEMENTS_SCHEMA, input, signal } from "@angular/core";
import "epub-lite/element";

@Component({
  selector: "app-reader",
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <epub-viewer
      #viewer
      [src]="src()"
      [location]="location()"
      [fontSize]="fontSize() + '%'"
      style="height: 80vh"
      (relocated)="location.set($event.detail.start.cfi)"
    ></epub-viewer>
    <button (click)="viewer.prev()">Previous</button>
    <button (click)="viewer.next()">Next</button>
    <button (click)="fontSize.set(fontSize() + 10)">Larger text</button>
  `,
})
export class Reader {
  readonly src = input.required<string>();
  readonly location = signal<string | undefined>(undefined);
  readonly fontSize = signal(100);
}
