import { Routes, Route, NavLink, useLocation } from 'react-router-dom'
import { ROUTES } from './lib/constants'
import { useAuth } from './components/Auth'
import Home from './pages/Home'
import Characters from './pages/Characters'
import CharacterEdit from './pages/CharacterEdit'
import Scripts from './pages/Scripts'
import ScriptDetail from './pages/ScriptDetail'
import ScriptEdit from './pages/ScriptEdit'
import GamePage from './pages/Game'
import Me from './pages/Me'

function Nav() {
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '')
  const { user } = useAuth()
  return (
    <nav className="nav">
      <NavLink to={ROUTES.home} className={cls} end>首页</NavLink>
      <NavLink to={ROUTES.characters} className={cls}>角色库</NavLink>
      <NavLink to={ROUTES.scripts} className={cls}>板子管理</NavLink>
      <NavLink to={ROUTES.me} className={cls} style={{ marginLeft: 'auto' }}>{user ? `👤 ${user.nickname}` : '个人'}</NavLink>
    </nav>
  )
}

export default function App() {
  // 对局页是全屏魔典,自带返回按钮,不留顶部导航条占位
  const isGrimoire = /^\/games\//.test(useLocation().pathname)
  return (
    <>
      {!isGrimoire && <Nav />}
      <main className={isGrimoire ? '' : 'px-4 py-6'}>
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
          <Route path={ROUTES.me} element={<Me />} />
        </Routes>
      </main>
    </>
  )
}
