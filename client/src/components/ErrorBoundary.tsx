import { Component, ReactNode } from "react";
import { Button } from "@mui/material";

// If one screen crashes the rest of the app stays usable and the person can recover with one click.
export default class ErrorBoundary extends Component<{ children: ReactNode; inline?: boolean }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(e: Error) { console.error("UI error:", e); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: 32, textAlign: "center" }}>
        <h3>Something went wrong on this screen</h3>
        <p style={{ color: "#64748b" }}>{this.state.error.message}</p>
        <Button variant="contained" onClick={() => this.setState({ error: null })} sx={{ mr: 1 }}>Try again</Button>
        {!this.props.inline && <Button onClick={() => (window.location.href = "/")}>Go to home</Button>}
      </div>
    );
  }
}
