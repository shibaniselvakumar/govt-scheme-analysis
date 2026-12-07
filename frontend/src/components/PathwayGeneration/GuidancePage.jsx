import GuidanceCitizen from './GuidanceCitizen'
import GuidanceSystemView from '../SystemUI/GuidanceSystemView'
import PageView from '../SystemUI/PageView'

function GuidancePage() {
  return (
    <PageView system={<GuidanceSystemView />}>
      <GuidanceCitizen />
    </PageView>
  )
}

export default GuidancePage
