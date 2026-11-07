/* Clipboard access for the local web app. Both calls reject when the browser
   refuses: an unfocused document, or a permission the person declined. */

export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

export async function copyPng(blob: Blob): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
