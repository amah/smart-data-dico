import { Component, type ReactNode } from 'react';
import { EmptyState } from '../ui';

/** Whether boxes show their attributes. Kept in the browser. */
export const ATTRIBUTES_SHOWN = 'sdd-diagram-attributes';

/** Says that a diagram can't be drawn, instead of taking the whole page away. */
export default class DiagramBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private readonly retry = () => {
    // The names alone are the least that can go wrong.
    localStorage.removeItem(ATTRIBUTES_SHOWN);
    this.setState({ failed: false });
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmptyState
        kind="error"
        title="This diagram can't be drawn"
        message="Something in the model stops it. Try again with names only, or choose another diagram above."
        action={{ label: 'Try with names only', onClick: this.retry }}
      />
    );
  }
}
