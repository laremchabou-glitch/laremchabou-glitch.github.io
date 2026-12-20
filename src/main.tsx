import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider } from './store';
import { App } from './App';
import './styles.css';
import { bootError, startWatchdog } from './boot';

/** A crash during start-up shows the rescue panel instead of a blank page. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { bootError(e); }
  render() { return this.state.failed ? null : this.props.children; }
}

startWatchdog();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Guard>
      <AppProvider>
        <App />
      </AppProvider>
    </Guard>
  </StrictMode>
);
