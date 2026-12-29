import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Provider } from 'react-redux'
import App from './App.tsx'
import './index.css'
import { bootstrapApplication, getStore } from './kernel/bootstrap'
import { reduxAnswers, startModel } from './model/access'
import { serverSource } from './model/server'
import { offerElk } from './components/CytoscapeGraph/elk'

// @ts-expect-error - no types for cytoscape-elk
offerElk(() => import('cytoscape-elk'))

bootstrapApplication().then(() => {
  const store = getStore()
  startModel(serverSource, reduxAnswers(store))

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <Provider store={store}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </Provider>
    </React.StrictMode>,
  )
}).catch((error) => {
  console.error('Failed to bootstrap application:', error)
  // Render without store so the app doesn't show a blank page
  startModel(serverSource)
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>,
  )
})
