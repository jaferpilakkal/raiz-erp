// Browser only (owner, 7 Dec 2026, ADR-038): a phone camera's photo is often over 2 MB, so it is shrunk here with the
// platform's own canvas before it is sent, and a parent rarely meets the limit. The server checks every byte again.

/** A photo redrawn as a JPEG of `side` px at most; a PDF, or a photo this browser cannot read, comes back as chosen. */
export async function shrinkPhoto(file: File, side = 2000): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file); // upright: the camera's orientation is applied
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ? new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.jpg`, { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** A file box whose chosen photo is swapped for the shrunk one, so the form sends that (the student photo). */
export async function shrinkChosen(input: HTMLInputElement, side: number) {
  const chosen = input.files?.[0];
  if (!chosen) return;
  const small = await shrinkPhoto(chosen, side);
  if (small === chosen || input.files?.[0] !== chosen) return; // not a photo, or another was chosen meanwhile
  const swap = new DataTransfer();
  swap.items.add(small);
  input.files = swap.files;
}
