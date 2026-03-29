import { COLORS, TYPOGRAPHY } from "../tokens";

const STYLE = {
  color: COLORS.danger,
  padding: "4px 12px",
  fontSize: TYPOGRAPHY.sizeBase,
  background: COLORS.bgError,
};

/**
 * InlineError -- affiche une erreur inline en haut d'un panneau.
 * @param {{ message: string }} props
 */
export default function InlineError({ message }) {
  if (!message) return null;
  return (
    <div style={STYLE} role="alert">
      {message}
    </div>
  );
}
