import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
// Font đóng gói kèm game (chơi offline được): tiêu đề, chữ thường, số
import '@fontsource/bungee/400.css'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/be-vietnam-pro/800.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
