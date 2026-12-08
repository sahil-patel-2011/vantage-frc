import { markImage } from "../mark-image";

/** The icon "Add to Home Screen" puts on an iPhone (180×180, the size iOS asks for). */
export function GET() {
  return markImage(180);
}
