import { useRoutes } from 'react-router-dom'
import { ToastViewport } from './components/ui/ToastViewport'
import { routes } from './routes'

export default function App() {
  const element = useRoutes(routes)
  return (
    <>
      {element}
      <ToastViewport />
    </>
  )
}