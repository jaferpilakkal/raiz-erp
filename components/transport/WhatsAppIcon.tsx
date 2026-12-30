import { MessageCircle, Phone } from "lucide-react";

/** Lucide has no brand marks: its bubble with a receiver in it is the shape people know. */
export const WhatsAppIcon = () => (
  <span aria-hidden="true" className="relative inline-grid place-items-center">
    <MessageCircle />
    <Phone className="absolute size-2 fill-current" />
  </span>
);
