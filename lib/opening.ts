/**
 * What an installed app shows while it opens (ADR-062): the logo on the brand's deep purple. The first page of the app
 * takes a moment, and until it answers a phone keeps what it has, which was an empty screen. So the app opens on this
 * page instead: a few lines and one picture, kept near the reader by the host, that go on to the first page at once
 * and stay in view until it is there.
 */
const DEEP = "#361f53"; // brand-deep: this page has no stylesheet to take it from
const LOGO = { width: 240, height: 80 };

export const openingPage = (to: "/portals" | "/family") =>
  new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${DEEP}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${to}">
<title>Raiz</title>
<style>
html{height:100%;background:${DEEP}}
body{height:100%;margin:0;display:grid;place-items:center}
img{display:block}
</style>
</head>
<body><img src="/brand/logo-deep.png" alt="Raiz is opening" width="${LOGO.width}" height="${LOGO.height}"></body>
</html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );

/**
 * The same picture for the moment before: an iPhone shows it from the press on the icon until the first page is there.
 * It takes one only in the exact size of its screen (points, and pixels to a point), upright. A size that is missing
 * opens on an empty screen as before.
 */
export const SCREENS = [
  [320, 568, 2], // SE of 2016
  [375, 667, 2], // 8, SE
  [414, 736, 3], // 8 Plus
  [375, 812, 3], // X, XS, 11 Pro, 12 and 13 mini
  [414, 896, 2], // XR, 11
  [414, 896, 3], // XS Max, 11 Pro Max
  [390, 844, 3], // 12, 13, 14, 16e
  [428, 926, 3], // 12 and 13 Pro Max, 14 Plus
  [393, 852, 3], // 14 Pro, 15, 16
  [430, 932, 3], // 14 Pro Max, 15 and 16 Plus
  [402, 874, 3], // 16 Pro, 17
  [420, 912, 3], // Air
  [440, 956, 3], // 16 and 17 Pro Max
] as const;

const fileOf = ([w, h, x]: (typeof SCREENS)[number]) => `${w * x}x${h * x}.png`;
export const OPENING_FILES = SCREENS.map(fileOf);

/** The links an iPhone reads when the app is put on its home screen. */
export const startupImages = SCREENS.map((s) => ({
  url: `/opening/${fileOf(s)}`,
  media: `(device-width: ${s[0]}px) and (device-height: ${s[1]}px) and (-webkit-device-pixel-ratio: ${s[2]}) and (orientation: portrait)`,
}));

/** One of `OPENING_FILES`, drawn; null for any other name. */
export async function openingImage(file: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const screen = SCREENS.find((s) => fileOf(s) === file);
  if (!screen) return null;
  const { default: sharp } = await import("sharp");
  const [w, h, x] = screen;
  const logo = await sharp("public/brand/logo-deep.png")
    .resize(LOGO.width * x, LOGO.height * x)
    .toBuffer();
  const png = await sharp({ create: { width: w * x, height: h * x, channels: 3, background: DEEP } })
    .composite([{ input: logo }])
    .png({ palette: true })
    .toBuffer();
  return new Uint8Array(png);
}
