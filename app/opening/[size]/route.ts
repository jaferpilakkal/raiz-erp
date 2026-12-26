import { OPENING_FILES, openingImage } from "@/lib/opening";

// drawn once, when the app is built
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => OPENING_FILES.map((size) => ({ size }));

/** The logo at the size of one iPhone's screen, shown while the app opens (lib/opening.ts). */
export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const png = await openingImage((await params).size);
  return png
    ? new Response(png, { headers: { "content-type": "image/png" } })
    : new Response("Not found", { status: 404 });
}
