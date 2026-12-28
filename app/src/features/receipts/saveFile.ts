/**
 * Hands a file to the browser as a download. Receipts are never shown inside the app: they come
 * from other people, and a download can't run anything in ancora's page.
 */
export function saveFile(file: Blob, name: string): void {
	const url = URL.createObjectURL(file);
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	link.click();
	URL.revokeObjectURL(url);
}
