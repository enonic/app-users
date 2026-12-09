// The platform's `EmailValidator` has the last word: refuse here whatever it would refuse on save.
const ATOM = String.raw`[^\s\p{Cc}.()<>,;:\\"[\]@]+`;
// ? BMP only: XP checks the host per UTF-16 unit.
const LABEL = String.raw`(?:(?![\u{10000}-\u{10FFFF}])[\p{L}\p{Nd}-])+`;
const EMAIL = new RegExp(`^${ATOM}(?:\\.${ATOM})*@${LABEL}(?:\\.${LABEL})+$`, 'u');

export function isEmailAddress(value: string): boolean {
  return EMAIL.test(value);
}
