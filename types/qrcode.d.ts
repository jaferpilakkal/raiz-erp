// `qrcode` ships no types; this declares the one call the cards use (lib/documents/cards.ts).
declare module "qrcode" {
  type Options = {
    type?: "png";
    margin?: number;
    width?: number;
    scale?: number;
    errorCorrectionLevel?: "L" | "M" | "Q" | "H";
  };
  const QRCode: { toBuffer(text: string, options?: Options): Promise<Buffer> };
  export default QRCode;
}
