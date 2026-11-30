import { describe, expect, it } from "vitest";

import { insertTextAtSelection, setTextIntoInput } from "../src/set-text";

describe("setTextIntoInput", () => {
  it("uses the native setter and emits an input event for textareas", () => {
    const textarea = document.createElement("textarea");
    const inputEvents: Event[] = [];
    textarea.value = "before";
    textarea.addEventListener("beforeinput", (event) =>
      inputEvents.push(event),
    );
    textarea.addEventListener("input", (event) => inputEvents.push(event));

    setTextIntoInput(textarea, "after");

    expect(textarea.value).toBe("after");
    expect(inputEvents).toHaveLength(2);
    expect(inputEvents[0].type).toBe("beforeinput");
    expect(inputEvents[1].type).toBe("input");
    expect(inputEvents.every((event) => event.bubbles)).toBe(true);
  });

  it("updates contenteditable inputs and emits input", () => {
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const inputEvents: Event[] = [];
    editable.addEventListener("input", (event) => inputEvents.push(event));

    setTextIntoInput(editable, "masked text");

    expect(editable.textContent).toBe("masked text");
    expect(inputEvents).toHaveLength(1);
  });

  it("replaces the selected text when pasting into a textarea", () => {
    const textarea = document.createElement("textarea");
    textarea.value = "hello unsafe world";
    textarea.setSelectionRange(6, 12);

    insertTextAtSelection(textarea, "[REDACTED]");

    expect(textarea.value).toBe("hello [REDACTED] world");
    expect(textarea.selectionStart).toBe(16);
    expect(textarea.selectionEnd).toBe(16);
  });
});
