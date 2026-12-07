import EligibleSchemesCitizen from './EligibleSchemesCitizen'
import EligibilitySystemView from '../SystemUI/EligibilitySystemView'
import PageView from '../SystemUI/PageView'

function EligibleSchemesPage() {
  return (
    <PageView system={<EligibilitySystemView />}>
      <EligibleSchemesCitizen />
    </PageView>
  )
}

export default EligibleSchemesPage
