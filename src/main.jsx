import React from 'react';
import ReactDOM from 'react-dom/client';
import { FujiProvider, ToastProvider, Toaster } from '@fujiui/react';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <FujiProvider
      defaultTheme="dark"
      defaultMaterial="solid"
      defaultRadius="soft"
      defaultElevation="regular"
      persist
      className="min-h-screen"
    >
      <ToastProvider>
        <App />
        <Toaster position="bottom-right" />
      </ToastProvider>
    </FujiProvider>
  </React.StrictMode>
);
