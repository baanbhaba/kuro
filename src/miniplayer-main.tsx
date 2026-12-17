import React from 'react';
import ReactDOM from 'react-dom/client';
import { MiniPlayerApp } from './MiniPlayerApp';
import { ErrorBoundary } from './components/Common/ErrorBoundary';
import './styles/theme.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <MiniPlayerApp />
    </ErrorBoundary>
  </React.StrictMode>
);
