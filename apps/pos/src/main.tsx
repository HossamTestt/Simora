import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { applyTheme } from './lib/theme';
import db from './lib/db/schema';
import type { BrandSettings } from './types/pos';

applyTheme();
// Re-apply the tenant's synced colours (if any) as soon as the local DB is readable.
db.metadata
  .get('brand_settings')
  .then((meta) => applyTheme((meta?.value as BrandSettings | undefined)?.theme ?? {}))
  .catch(() => {});

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
