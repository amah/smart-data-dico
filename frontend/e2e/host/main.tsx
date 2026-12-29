/** A small application with the app in a part of its page, for `inside-host.spec.ts`. */
import { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import App from '../../src/App';
import { bootstrapApplication, getStore } from '../../src/kernel/bootstrap';
import { AppLook, type Theme } from '../../src/look';
import { AppBase } from '../../src/navigation';
import { reduxAnswers, startModel } from '../../src/model/access';
import { serverSource } from '../../src/model/server';
import { smallModel } from '../../src/test/smallModel';
import '../../src/host.css';

function HostPage() {
  const [theme, setTheme] = useState<Theme>('light');
  return (
    <>
      <header>
        <h1>Host</h1>
        <p className="card">Text of the host</p>
        <Link to="/site/other">Another page of the host</Link>{' '}
        <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>Change theme</button>
      </header>
      <Routes>
        <Route
          path="/site/models/*"
          element={
            <AppLook theme={theme} tokens={{ '--accent': 'rgb(0, 119, 102)' }}>
              <AppBase base="/site/models"><App /></AppBase>
            </AppLook>
          }
        />
        <Route path="*" element={<main>Another page</main>} />
      </Routes>
    </>
  );
}

await bootstrapApplication();
const host = document.getElementById('host')!;
// The model of the host itself, instead of our server.
startModel(host.dataset.model === 'memory' ? smallModel() : serverSource, reduxAnswers(getStore()));
ReactDOM.createRoot(host).render(
  <Provider store={getStore()}><BrowserRouter><HostPage /></BrowserRouter></Provider>,
);
