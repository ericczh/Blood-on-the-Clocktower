import { Routes, Route, NavLink } from 'react-router-dom'
import { ROUTES } from './lib/constants'
import Home from './pages/Home'
import Characters from './pages/Characters'
import CharacterEdit from './pages/CharacterEdit'
import Scripts from './pages/Scripts'
import ScriptDetail from './pages/ScriptDetail'
import ScriptEdit from './pages/ScriptEdit'
import GamePage from './pages/Game'

function Nav() {
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '')
  return (
    <nav className="nav">
      <NavLink to={ROUTES.home} className={cls} end>首页</NavLink>
      <NavLink to={ROUTES.characters} className={cls}>角色库</NavLink>
      <NavLink to={ROUTES.scripts} className={cls}>板子管理</NavLink>
    </nav>
  )
}

export default function App() {
  return (
    <>
      <Nav />
      <main className="px-4 py-6">
        <Routes>
          <Route path={ROUTES.home} element={<Home />} />
          <Route path={ROUTES.characters} element={<Characters />} />
          <Route path={ROUTES.characterNew} element={<CharacterEdit />} />
          <Route path="/characters/:id/edit" element={<CharacterEdit />} />
          <Route path={ROUTES.scripts} element={<Scripts />} />
          <Route path={ROUTES.scriptNew} element={<ScriptEdit />} />
          <Route path="/scripts/:id" element={<ScriptDetail />} />
          <Route path="/scripts/:id/edit" element={<ScriptEdit />} />
          <Route path="/games/:id" element={<GamePage />} />
        </Routes>
      </main>
    </>
  )
}
