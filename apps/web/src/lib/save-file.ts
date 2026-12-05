/** Hands a file built in the browser to the device: the usual download of the browser. */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Safari starts the download after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
