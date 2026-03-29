import { Component } from "react";
import { COLORS, TYPOGRAPHY } from "../tokens";

const STYLES = {
  container: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    background: COLORS.bgApp,
    color: COLORS.textDefault,
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: TYPOGRAPHY.sizeMd,
    gap: "12px",
  },
  title: {
    color: COLORS.danger,
    fontSize: TYPOGRAPHY.sizeXl,
    fontWeight: TYPOGRAPHY.weightBold,
  },
  message: {
    color: COLORS.textMuted,
    maxWidth: "480px",
    textAlign: "center",
    wordBreak: "break-word",
  },
  name: {
    color: COLORS.accentLight,
    fontSize: TYPOGRAPHY.sizeBase,
  },
  btn: {
    background: COLORS.accent,
    border: "none",
    color: "white",
    padding: "6px 16px",
    borderRadius: "4px",
    fontSize: "12px",
    cursor: "pointer",
    fontFamily: "monospace",
  },
};

export default class ErrorBoundary extends Component {
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
    this.handleRetry = this.handleRetry.bind(this);
  }

  componentDidCatch(error, info) {
    console.error(`[ErrorBoundary:${this.props.name}]`, error, info);
  }

  handleRetry() {
    this.setState({ hasError: false, error: null });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={STYLES.container}>
          <div style={STYLES.title}>Erreur inattendue</div>
          {this.props.name && (
            <div style={STYLES.name}>Vue : {this.props.name}</div>
          )}
          <div style={STYLES.message}>
            {this.state.error?.message ?? "Une erreur inconnue est survenue."}
          </div>
          <button style={STYLES.btn} onClick={this.handleRetry}>
            Reessayer
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
