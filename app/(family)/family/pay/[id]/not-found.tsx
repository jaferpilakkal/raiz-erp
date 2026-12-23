import { LinkFrame } from "@/components/family/link";
import FamilyNotFound from "../../(home)/not-found";

// this page stands outside the parent's frame (see page.tsx), so its "not found" brings its own head
export default function PaymentNotFound() {
  return (
    <LinkFrame>
      <FamilyNotFound />
    </LinkFrame>
  );
}
