export type TextInputElement =
  HTMLInputElement | HTMLTextAreaElement | HTMLElement;

export function readTextFromInput(input: TextInputElement): string {
  if (
    input instanceof HTMLInputElement ||
    input instanceof HTMLTextAreaElement
  ) {
    return input.value;
  }
  return input.innerText || input.textContent || "";
}

export function setTextIntoInput(input: TextInputElement, value: string): void {
  dispatchBeforeInput(input, value);
  if (input instanceof HTMLTextAreaElement) {
    setNativeValue(input, value, HTMLTextAreaElement.prototype);
  } else if (input instanceof HTMLInputElement) {
    setNativeValue(input, value, HTMLInputElement.prototype);
  } else {
    input.textContent = value;
  }

  dispatchInput(input, value);
}

export function insertTextAtSelection(
  input: TextInputElement,
  value: string,
): void {
  if (
    input instanceof HTMLInputElement ||
    input instanceof HTMLTextAreaElement
  ) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const nextValue =
      input.value.slice(0, start) + value + input.value.slice(end);
    setTextIntoInput(input, nextValue);
    input.setSelectionRange(start + value.length, start + value.length);
    return;
  }

  dispatchBeforeInput(input, value);
  const selection = input.ownerDocument.getSelection();
  if (
    selection?.rangeCount &&
    (selection.anchorNode === input || input.contains(selection.anchorNode))
  ) {
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const textNode = input.ownerDocument.createTextNode(value);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  } else {
    input.append(input.ownerDocument.createTextNode(value));
  }

  dispatchInput(input, value);
}

function setNativeValue(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
  prototype: object,
): void {
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (!setter) throw new Error("Native input value setter is unavailable");
  setter.call(input, value);
}

function dispatchBeforeInput(input: TextInputElement, value: string): void {
  input.dispatchEvent(
    new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: value,
    }),
  );
}

function dispatchInput(input: TextInputElement, value: string): void {
  input.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      inputType: "insertText",
      data: value,
    }),
  );
}
