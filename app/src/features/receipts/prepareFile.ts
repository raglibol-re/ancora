import { MAX_RECEIPT_BYTES, RECEIPT_FILE_TYPES } from "../../domain/receipts.ts";
import { err, ok, type Result } from "../../domain/result.ts";

/** Enough to read small print on a photographed A4 page. */
const LONGEST_SIDE = 2400;
const JPEG_QUALITY = 0.85;

/**
 * The file as it is stored. A PDF stays exactly as it came. A photo is made smaller, which also
 * drops what cameras hide in it (place, device).
 */
export async function prepareFile(file: File): Promise<Result<File, string>> {
	if (!RECEIPT_FILE_TYPES.has(file.type)) return err("Use a PDF or a JPG, PNG or WebP picture.");
	if (file.type === "application/pdf") {
		return file.size > MAX_RECEIPT_BYTES
			? err("The file is larger than 3 MB. Choose a smaller one.")
			: ok(file);
	}
	const bitmap = await createImageBitmap(file).catch(() => null);
	if (!bitmap) return err("This picture couldn't be read. Try another photo or a PDF.");
	const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(bitmap.width * scale);
	canvas.height = Math.round(bitmap.height * scale);
	const context = canvas.getContext("2d");
	if (!context) return err("This browser can't process images. Try another browser.");
	// JPEG has no transparency; without a ground, clear areas would turn black.
	context.fillStyle = "white";
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();
	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
	);
	if (!blob) return err("This picture couldn't be read. Try another photo or a PDF.");
	const name = `${file.name.replace(/\.[^.]*$/, "")}.jpg`;
	return ok(new File([blob], name, { type: "image/jpeg" }));
}
