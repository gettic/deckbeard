// The 6 digits from an authenticator app. OTPAuth (https://github.com/hectorm/otpauth) does the counting, uqr (https://github.com/unjs/uqr) the picture to scan.
import { Secret, TOTP } from "otpauth";
import { encode } from "uqr";

const PERIOD = 30;
const clock = (secret, name = "") => new TOTP({ issuer: "Deckbeard", label: name, algorithm: "SHA1", digits: 6, period: PERIOD, secret });

export const newSecret = () => new Secret({ size: 20 }).base32;
/** What the app needs to know: as text, and as the rows of a QR code (1 is dark). Made here, so nobody else ever sees it. */
export function invitation(secret, name) {
  const link = clock(secret, name).toString();
  return { key: secret, link, picture: encode(link, { ecc: "M", border: 4 }).data.map((row) => row.map(Number).join("")) };
}
/** Which half minute these digits belong to, or null if they are wrong. One before and one after also count, for clocks that are a little off. */
export function momentOf(secret, code, now) {
  const token = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(token)) return null;
  const off = clock(secret).validate({ token, timestamp: now, window: 1 });
  return off === null ? null : Math.floor(now / 1000 / PERIOD) + off;
}
