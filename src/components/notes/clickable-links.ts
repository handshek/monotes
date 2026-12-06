import { Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { linkAt } from "@/lib/editor-links";

/* Cmd+click on macOS, Ctrl+click elsewhere: Ctrl+click on a Mac opens the context menu. */
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const modifierHeld = (event: MouseEvent | KeyboardEvent) => (isMac ? event.metaKey : event.ctrlKey);
const modifierKey = isMac ? "Meta" : "Control";

/* The link under the pointer, in document offsets. */
function linkAtCoords(view: EditorView, x: number, y: number) {
  const pos = view.posAtCoords({ x, y });
  if (pos === null) return null;
  const line = view.state.doc.lineAt(pos);
  // posAtCoords rounds to the nearest gap between characters; use the character under the pointer.
  const box = view.coordsAtPos(pos, 1);
  const char = box && x < box.left && pos > line.from ? pos - 1 : pos;
  const link = linkAt(line.text, char - line.from);
  return link ? { from: line.from + link.from, to: line.from + link.to, href: link.href } : null;
}

function openLink(href: string) {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.click();
}

const setHover = StateEffect.define<{ from: number; to: number } | null>();
const hoverMark = Decoration.mark({ class: "cm-link-hover" });

const hoverField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setHover)) {
        return effect.value ? Decoration.set([hoverMark.range(effect.value.from, effect.value.to)]) : Decoration.none;
      }
    }
    return tr.docChanged ? Decoration.none : marks;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/* Underlines the link under the pointer while the modifier is held. */
const hoverTracker = ViewPlugin.fromClass(
  class {
    pointer: { x: number; y: number } | null = null;
    held = false;
    /* "from:to" of the underlined link, or "" when none is. */
    hoverKey = "";

    constructor(readonly view: EditorView) {
      window.addEventListener("keydown", this.onKey);
      window.addEventListener("keyup", this.onKey);
      window.addEventListener("blur", this.clear);
    }

    onKey = (event: KeyboardEvent) => {
      if (event.key === modifierKey) this.refresh(modifierHeld(event));
    };

    clear = () => this.refresh(false);

    /* Text moved under a still pointer: look again once this update has finished. */
    update(update: ViewUpdate) {
      if (update.docChanged) this.hoverKey = "";
      if (this.held && (update.docChanged || update.geometryChanged || update.viewportChanged)) {
        requestAnimationFrame(() => this.refresh(this.held));
      }
    }

    refresh(held: boolean) {
      this.held = held;
      if (!this.view.dom.isConnected) return;
      const link = held && this.pointer ? linkAtCoords(this.view, this.pointer.x, this.pointer.y) : null;
      const key = link ? `${link.from}:${link.to}` : "";
      if (key === this.hoverKey) return;
      this.hoverKey = key;
      this.view.dispatch({ effects: setHover.of(link) });
    }

    destroy() {
      window.removeEventListener("keydown", this.onKey);
      window.removeEventListener("keyup", this.onKey);
      window.removeEventListener("blur", this.clear);
    }
  },
  {
    eventHandlers: {
      mousemove(event) {
        this.pointer = { x: event.clientX, y: event.clientY };
        this.refresh(modifierHeld(event));
      },
      mouseleave() {
        this.pointer = null;
        this.refresh(false);
      },
    },
  },
);

/* Opens http(s) and mailto links with Cmd/Ctrl+click. A plain click still places the cursor. */
export function clickableLinks(): Extension {
  return [
    hoverField,
    hoverTracker,
    // Ahead of Vim and the default selection handling, so a modified click on a link doesn't move the cursor.
    Prec.highest(
      EditorView.domEventHandlers({
        mousedown(event, view) {
          if (event.button !== 0 || !modifierHeld(event)) return false;
          const link = linkAtCoords(view, event.clientX, event.clientY);
          if (!link) return false;
          event.preventDefault();
          openLink(link.href);
          return true;
        },
      }),
    ),
    EditorView.theme({
      ".cm-link-hover": {
        cursor: "pointer",
        textDecoration: "underline",
        textUnderlineOffset: "0.2em",
        textDecorationColor: "var(--text-3)",
      },
    }),
  ];
}
