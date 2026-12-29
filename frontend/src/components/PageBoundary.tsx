import { Component, type ReactNode } from 'react';
import { EmptyState } from './ui';

/** When a page fails, such as one that could not be loaded, the menu stays and the other pages work. */
export default class PageBoundary extends Component<{ page: string; title?: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidUpdate(before: { page: string }) {
    if (this.state.failed && before.page !== this.props.page) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmptyState
        kind="error" title={this.props.title ?? 'This page could not be shown'}
        message="Try again. If that doesn't help, reload the application: a new version may have been installed."
        action={{ label: 'Try again', onClick: () => this.setState({ failed: false }) }}
      />
    );
  }
}
