import { Component, type ReactNode } from 'react';
import { EmptyState } from './ui';

/** When a page fails, such as one that could not be loaded, the menu stays and the other pages work. */
export default class PageBoundary extends Component<{ page: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidUpdate(before: { page: string }) {
    if (this.state.failed && before.page !== this.props.page) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmptyState
        kind="error" title="This page could not be shown"
        message="Reload to try again. If a new version was just installed, this gets it."
        action={{ label: 'Reload', onClick: () => window.location.reload() }}
      />
    );
  }
}
