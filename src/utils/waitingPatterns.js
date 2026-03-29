/**
 * Patterns de detection d'attente d'entree utilisateur.
 * Module partage entre TerminalPane et useTerminalLifecycle
 * pour eviter les imports circulaires.
 */

export const WAITING_PATTERNS = [
  /\?\s*$/m,           // ligne finissant par "? "
  /\[y\/n\]/i,
  /\[Y\/n\]/,
  /\[y\/N\]/,
  /\(y\/n\)/i,
  /\(yes\/no\)/i,
  /\[yes\/no\]/i,
  /^>\s*$/m,           // prompt ">" seul en début de ligne (pas les chemins type C:\>)
  /press enter/i,
  /continue\?/i,
];

export function isWaitingForInput(tail) {
  return WAITING_PATTERNS.some((pattern) => pattern.test(tail));
}
