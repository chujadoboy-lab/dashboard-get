import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './work.css'
import WorkBoard from './WorkBoard.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WorkBoard />
  </StrictMode>,
)
