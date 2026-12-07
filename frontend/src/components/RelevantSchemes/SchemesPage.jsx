import RelevantSchemesDisplay from './RelevantSchemesDisplay'
import DiscoverSystemView from '../SystemUI/DiscoverSystemView'
import PageView from '../SystemUI/PageView'

function SchemesPage() {
  return (
    <PageView system={<DiscoverSystemView />}>
      <RelevantSchemesDisplay />
    </PageView>
  )
}

export default SchemesPage
