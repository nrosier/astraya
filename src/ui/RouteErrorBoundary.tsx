/**
 * @module RouteErrorBoundary
 * @purpose Route-level render error boundary: shows a recovery screen for a failed screen and resets when the route changes (#2112).
 * @conventions A class, because React still needs one for an error boundary; the recovery screen is a function component so it can use `useMessages`. The failure goes through `StatusMessage` (an alert). `React.lazy` caches a rejected import, so the recovery action is a full page reload, not an in-place retry. It wraps the screen slot only, so the header and rail stay usable.
 * @exports RouteErrorBoundary
 */
import { Component } from 'react';
import { errorDetail } from './api-error.js';
import { DocumentTitle } from './document-title.js';
import { useMessages } from './messages.js';
import { Button } from './primitives/Button.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { routeErrorBoundaryMessages } from './RouteErrorBoundary.messages.js';

interface RouteErrorBoundaryProps {
  readonly resetKey: string;
  readonly children: React.ReactNode;
}

interface RouteErrorBoundaryState {
  readonly failed: boolean;
  readonly error: unknown;
  readonly key: string;
}

function RouteErrorScreen({ error }: { readonly error: unknown }): React.JSX.Element {
  const t = useMessages(routeErrorBoundaryMessages);
  return (
    <main className="shell">
      <DocumentTitle heading={t.heading} />
      <h1>{t.heading}</h1>
      <StatusMessage kind="error" detail={errorDetail(error)}>
        {t.explanation}
      </StatusMessage>
      <div className="preferences-action-group">
        <Button
          variant="primary"
          onClick={() => {
            window.location.reload();
          }}
        >
          {t.reload}
        </Button>
        <a className="quiet" href="#/people">
          {t.toPeople}
        </a>
      </div>
    </main>
  );
}

export class RouteErrorBoundary extends Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  constructor(props: RouteErrorBoundaryProps) {
    super(props);
    this.state = { failed: false, error: undefined, key: props.resetKey };
  }

  static getDerivedStateFromError(error: unknown): Partial<RouteErrorBoundaryState> {
    return { failed: true, error };
  }

  static getDerivedStateFromProps(
    props: RouteErrorBoundaryProps,
    state: RouteErrorBoundaryState,
  ): Partial<RouteErrorBoundaryState> | null {
    return props.resetKey === state.key ? null : { failed: false, error: undefined, key: props.resetKey };
  }

  override render(): React.ReactNode {
    return this.state.failed ? <RouteErrorScreen error={this.state.error} /> : this.props.children;
  }
}
