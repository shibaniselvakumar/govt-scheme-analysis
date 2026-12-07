import HomeCitizen from './HomeCitizen'
import HomeSystemView from '../SystemUI/HomeSystemView'
import PageView from '../SystemUI/PageView'

function HomePage() {
  return (
    <PageView system={<HomeSystemView />}>
      <HomeCitizen />
    </PageView>
  )
}

export default HomePage
