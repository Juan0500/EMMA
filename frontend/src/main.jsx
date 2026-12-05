import {createSessionFetch} from './session-fetch.mjs'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

if(!window.__emmaSessionFetch){window.fetch=createSessionFetch(window.fetch.bind(window),{origin:window.location.origin,onRecovered:()=>window.dispatchEvent(new Event('emma-demo-recovered'))});window.__emmaSessionFetch=true;}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
