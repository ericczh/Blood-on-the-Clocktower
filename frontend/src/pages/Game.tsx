import { useParams } from 'react-router-dom'
import Grimoire from '../grimoire/Grimoire'

/** 对局页 = 官方魔典复刻(全屏圆桌)。实现都在 grimoire/ 下。 */
export default function GamePage() {
  const { id } = useParams()
  return <Grimoire gid={id!} />
}
